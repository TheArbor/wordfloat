package com.wordfloat.android.service

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.Toast
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.ComposeView
import androidx.core.app.ServiceCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.wordfloat.android.R
import com.wordfloat.android.WordFloatApplication
import com.wordfloat.android.core.AppContainer
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.overlay.FloatingOverlay
import com.wordfloat.android.overlay.FloatingPosition
import com.wordfloat.android.overlay.LookupState
import com.wordfloat.android.ui.theme.WordFloatTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * 前台服务：用 TYPE_APPLICATION_OVERLAY 承载可拖动悬浮球与查词输入条。
 * - 悬浮球窗口 WRAP_CONTENT + NOT_FOCUSABLE，不会抢焦点
 * - 打开输入条后窗口切为全屏可聚焦，IME inset 用于让输入条跟随键盘
 */
class FloatingBallService : Service() {

    private lateinit var container: AppContainer
    private lateinit var windowManager: WindowManager
    private lateinit var rootView: FrameLayout
    private lateinit var composeView: ComposeView
    private lateinit var overlayOwner: OverlayLifecycleOwner

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val panelOpen = MutableStateFlow(false)
    private val imeInsetPx = MutableStateFlow(0)
    private val lookupInput = MutableStateFlow("")
    private val lookupState = MutableStateFlow<LookupState>(LookupState.Idle)

    private lateinit var overlayParams: WindowManager.LayoutParams
    private var overlayAttached = false
    private var lookupJob: Job? = null

    private var ballX = 0f
    private var ballY = 0f

    override fun onCreate() {
        super.onCreate()
        container = (application as WordFloatApplication).container
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager

        NotificationHelper.ensureChannel(this)
        val started = runCatching {
            ServiceCompat.startForeground(
                this,
                NotificationHelper.NOTIFICATION_ID,
                NotificationHelper.build(this),
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                } else {
                    0
                },
            )
        }.isSuccess
        if (!started) {
            stopSelf()
            return
        }

        container.settings.setFloatingBallEnabled(true)

        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "缺少悬浮窗权限，请先在设置中授权", Toast.LENGTH_LONG).show()
            container.settings.setFloatingBallEnabled(false)
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == NotificationHelper.ACTION_STOP) {
            shutdown()
            return START_NOT_STICKY
        }
        if (!Settings.canDrawOverlays(this)) {
            container.settings.setFloatingBallEnabled(false)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!overlayAttached) {
            runCatching { attachOverlay() }.onFailure {
                Toast.makeText(this, "悬浮窗创建失败：${it.message}", Toast.LENGTH_LONG).show()
                container.settings.setFloatingBallEnabled(false)
                stopSelf()
            }
        }
        return START_STICKY
    }

    private fun attachOverlay() {
        val size = dp(BALL_WINDOW_DP)
        val (screenWidth, screenHeight) = displaySize()
        val saved = container.settings.current
        val start = if (saved.ballX >= 0 && saved.ballY >= 0) {
            FloatingPosition.clamp(
                saved.ballX,
                saved.ballY,
                screenWidth,
                screenHeight,
                size,
                size,
                dp(BALL_MARGIN_DP),
            )
        } else {
            FloatingPosition.initial(screenWidth, screenHeight, size, dp(BALL_MARGIN_DP))
        }
        ballX = start.x.toFloat()
        ballY = start.y.toFloat()

        overlayOwner = OverlayLifecycleOwner().apply { create() }

        rootView = FrameLayout(this)
        composeView = ComposeView(this).apply {
            setViewTreeLifecycleOwner(overlayOwner)
            setViewTreeViewModelStoreOwner(overlayOwner)
            setViewTreeSavedStateRegistryOwner(overlayOwner)
            setContent {
                val open by panelOpen.collectAsState()
                val ime by imeInsetPx.collectAsState()
                val input by lookupInput.collectAsState()
                val state by lookupState.collectAsState()
                WordFloatTheme {
                    FloatingOverlay(
                        panelOpen = open,
                        imeInsetPx = ime,
                        input = input,
                        state = state,
                        onInputChange = { lookupInput.value = it },
                        onSubmit = ::submitLookup,
                        onRetry = ::submitLookup,
                        onOpen = ::openPanel,
                        onClosePanel = ::closePanel,
                        onCloseService = ::shutdown,
                        onDrag = ::handleDrag,
                    )
                }
            }
        }
        rootView.addView(
            composeView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )

        ViewCompat.setOnApplyWindowInsetsListener(rootView) { _, insets ->
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom
            @Suppress("DEPRECATION")
            val legacy = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                insets.systemWindowInsetBottom
            } else {
                0
            }
            imeInsetPx.value = maxOf(ime, bars, legacy)
            insets
        }

        overlayParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            BALL_FLAGS,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = start.x
            y = start.y
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        windowManager.addView(rootView, overlayParams)
        overlayAttached = true
    }

    private fun openPanel() {
        if (panelOpen.value || !overlayAttached) return
        panelOpen.value = true
        persistBallPosition()
        overlayParams.width = WindowManager.LayoutParams.MATCH_PARENT
        overlayParams.height = WindowManager.LayoutParams.MATCH_PARENT
        overlayParams.x = 0
        overlayParams.y = 0
        overlayParams.flags = 0
        overlayParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        updateLayout()
        rootView.requestApplyInsets()
        rootView.requestFocus()
    }

    private fun closePanel() {
        if (!panelOpen.value || !overlayAttached) return
        panelOpen.value = false
        imeInsetPx.value = 0
        runCatching {
            val imm = getSystemService(InputMethodManager::class.java)
            imm?.hideSoftInputFromWindow(rootView.windowToken, 0)
        }
        overlayParams.width = WindowManager.LayoutParams.WRAP_CONTENT
        overlayParams.height = WindowManager.LayoutParams.WRAP_CONTENT
        overlayParams.flags = BALL_FLAGS
        overlayParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_STATE_UNSPECIFIED
        persistBallPosition()
        overlayParams.x = ballX.roundToInt()
        overlayParams.y = ballY.roundToInt()
        updateLayout()
    }

    private fun handleDrag(delta: Offset) {
        if (panelOpen.value || !overlayAttached) return
        val size = dp(BALL_WINDOW_DP)
        val (screenWidth, screenHeight) = displaySize()
        val moved = FloatingPosition.clamp(
            (ballX + delta.x).roundToInt(),
            (ballY + delta.y).roundToInt(),
            screenWidth,
            screenHeight,
            size,
            size,
            dp(BALL_MARGIN_DP),
        )
        ballX = moved.x.toFloat()
        ballY = moved.y.toFloat()
        overlayParams.x = moved.x
        overlayParams.y = moved.y
        updateLayout()
    }

    private fun submitLookup() {
        val word = lookupInput.value.trim()
        if (word.isEmpty()) {
            lookupState.value = LookupState.Error("", "请先输入要查询的英文单词")
            return
        }
        if (word.length > 64 || !WORD_REGEX.matches(word)) {
            lookupState.value = LookupState.Error(
                word,
                "请输入合法的英文单词（字母开头，可含连字符或撇号，最多 64 个字符）",
            )
            return
        }

        lookupJob?.cancel()
        lookupJob = serviceScope.launch {
            lookupState.value = LookupState.Loading(word)
            when (val result = container.wordRepository.add(word)) {
                is ApiResult.Success -> lookupState.value =
                    LookupState.Success(result.data.word, result.data.created)
                is ApiResult.Failure -> lookupState.value =
                    LookupState.Error(word, result.message)
            }
        }
    }

    private fun shutdown() {
        persistBallPosition()
        container.settings.setFloatingBallEnabled(false)
        stopSelf()
    }

    private fun persistBallPosition() {
        if (overlayAttached) {
            container.settings.saveBallPosition(ballX.roundToInt(), ballY.roundToInt())
        }
    }

    private fun updateLayout() {
        if (!overlayAttached) return
        runCatching { windowManager.updateViewLayout(rootView, overlayParams) }
    }

    private fun displaySize(): Pair<Int, Int> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = windowManager.currentWindowMetrics.bounds
            bounds.width() to bounds.height()
        } else {
            @Suppress("DEPRECATION")
            val point = android.graphics.Point().also { windowManager.defaultDisplay.getRealSize(it) }
            point.x to point.y
        }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).roundToInt()

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // 旋转后把悬浮球拉回可视区域
        if (!overlayAttached || panelOpen.value) return
        val size = dp(BALL_WINDOW_DP)
        val (screenWidth, screenHeight) = displaySize()
        val clamped = FloatingPosition.clamp(
            ballX.roundToInt(),
            ballY.roundToInt(),
            screenWidth,
            screenHeight,
            size,
            size,
            dp(BALL_MARGIN_DP),
        )
        ballX = clamped.x.toFloat()
        ballY = clamped.y.toFloat()
        overlayParams.x = clamped.x
        overlayParams.y = clamped.y
        updateLayout()
    }

    override fun onDestroy() {
        persistBallPosition()
        lookupJob?.cancel()
        if (overlayAttached) {
            runCatching { windowManager.removeView(rootView) }
            overlayAttached = false
            runCatching { overlayOwner.destroy() }
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private companion object {
        const val BALL_WINDOW_DP = 72
        const val BALL_MARGIN_DP = 4
        val WORD_REGEX = Regex("^[A-Za-z][A-Za-z'\\-]*$")

        val BALL_FLAGS =
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
    }
}