package com.wordfloat.android.ui.settings

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.wordfloat.android.core.AppContainer
import com.wordfloat.android.data.local.SettingsStore
import com.wordfloat.android.service.FloatingBallService
import com.wordfloat.android.ui.components.SectionLabel
import com.wordfloat.android.ui.theme.WfError
import com.wordfloat.android.ui.theme.WfSuccess
import com.wordfloat.android.ui.theme.WfWarning
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

@Composable
fun SettingsScreen(container: AppContainer) {
    val context = LocalContext.current
    val settings by container.settings.settings.collectAsStateWithLifecycle()
    val session by container.sessionManager.session.collectAsStateWithLifecycle()

    var serverUrlInput by remember(settings.serverUrl) { mutableStateOf(settings.serverUrl) }
    var urlError by remember { mutableStateOf<String?>(null) }

    var overlayGranted by remember { mutableStateOf(Settings.canDrawOverlays(context)) }
    var notificationsGranted by remember { mutableStateOf(hasNotificationPermission(context)) }
    var batteryIgnoring by remember { mutableStateOf(isIgnoringBatteryOptimizations(context)) }
    var pendingEnable by remember { mutableStateOf(false) }

    fun startFloatingService() {
        container.settings.setFloatingBallEnabled(true)
        runCatching {
            ContextCompat.startForegroundService(
                context,
                Intent(context, FloatingBallService::class.java),
            )
        }.onFailure {
            container.settings.setFloatingBallEnabled(false)
            Toast.makeText(context, "悬浮球启动失败：${it.message}", Toast.LENGTH_LONG).show()
        }
    }

    val overlayLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) {
        overlayGranted = Settings.canDrawOverlays(context)
        if (pendingEnable) {
            pendingEnable = false
            if (overlayGranted) startFloatingService()
        }
    }

    val notificationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        notificationsGranted = granted
        // 通知被拒也不阻断悬浮球（Android 13+ 前台服务通知不可见，但服务仍可运行）
        if (pendingEnable) {
            pendingEnable = false
            startFloatingService()
        }
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        overlayGranted = Settings.canDrawOverlays(context)
        notificationsGranted = hasNotificationPermission(context)
        batteryIgnoring = isIgnoringBatteryOptimizations(context)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("设置", style = MaterialTheme.typography.headlineSmall)

        SettingsCard(title = "服务端") {
            OutlinedTextField(
                value = serverUrlInput,
                onValueChange = {
                    serverUrlInput = it
                    urlError = null
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("服务端地址") },
                isError = urlError != null,
                supportingText = {
                    Text(
                        urlError ?: "模拟器用 http://10.0.2.2:3000；真机填电脑局域网地址，如 http://192.168.1.10:3000",
                    )
                },
            )
            Button(
                onClick = {
                    val normalized = SettingsStore.normalizeServerUrl(serverUrlInput)
                    if (normalized.toHttpUrlOrNull() == null) {
                        urlError = "地址格式不正确，需要 http(s)://主机:端口"
                    } else {
                        container.settings.setServerUrl(normalized)
                        Toast.makeText(context, "服务端地址已保存", Toast.LENGTH_SHORT).show()
                    }
                },
                shape = RoundedCornerShape(12.dp),
            ) {
                Text("保存地址")
            }
        }

        SettingsCard(title = "悬浮查词") {
            SettingSwitchRow(
                title = "显示悬浮球",
                subtitle = "常驻前台服务，点击悬浮球即可查词",
                checked = settings.floatingBallEnabled,
                onCheckedChange = { enabled ->
                    if (!enabled) {
                        context.stopService(Intent(context, FloatingBallService::class.java))
                        container.settings.setFloatingBallEnabled(false)
                    } else if (!Settings.canDrawOverlays(context)) {
                        pendingEnable = true
                        overlayLauncher.launch(
                            Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:${context.packageName}"),
                            ),
                        )
                    } else if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted) {
                        pendingEnable = true
                        notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        startFloatingService()
                    }
                },
            )

            StatusLine(
                text = if (overlayGranted) "悬浮窗权限已授权" else "未授权「显示在其他应用上层」",
                ok = overlayGranted,
            )
            if (!overlayGranted) {
                OutlinedButton(
                    onClick = {
                        pendingEnable = false
                        overlayLauncher.launch(
                            Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:${context.packageName}"),
                            ),
                        )
                    },
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text("去授权悬浮窗")
                }
            }

            if (Build.VERSION.SDK_INT >= 33) {
                StatusLine(
                    text = if (notificationsGranted) "通知权限已授权" else "未授权通知，前台服务通知将不可见",
                    ok = notificationsGranted,
                )
                if (!notificationsGranted) {
                    OutlinedButton(
                        onClick = {
                            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        },
                        shape = RoundedCornerShape(12.dp),
                    ) {
                        Text("开启通知权限")
                    }
                }
            }

            StatusLine(
                text = if (batteryIgnoring) {
                    "已加入电池优化白名单"
                } else {
                    "未加入电池优化白名单，悬浮球可能被系统清理"
                },
                ok = batteryIgnoring,
            )
            OutlinedButton(
                onClick = {
                    runCatching {
                        context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                    }.onFailure {
                        Toast.makeText(context, "无法打开电池优化设置", Toast.LENGTH_SHORT).show()
                    }
                },
                shape = RoundedCornerShape(12.dp),
            ) {
                Text("打开电池优化设置")
            }
            Text(
                text = "在列表中找到 WordFloat，选择「不限制」或「允许后台活动」。",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        SettingsCard(title = "自启动") {
            SettingSwitchRow(
                title = "开机自动开启悬浮球",
                subtitle = "需要同时开启悬浮球并授予悬浮窗权限（BOOT_COMPLETED）",
                checked = settings.autoStartEnabled,
                onCheckedChange = container.settings::setAutoStartEnabled,
            )
        }

        SettingsCard(title = "账号") {
            val user = session?.user
            if (user != null) {
                Text(user.username, style = MaterialTheme.typography.titleMedium)
                Text(
                    user.email,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            OutlinedButton(
                onClick = {
                    context.stopService(Intent(context, FloatingBallService::class.java))
                    container.settings.setFloatingBallEnabled(false)
                    container.authRepository.logout()
                },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
            ) {
                Text("退出登录", color = WfError)
            }
            Text(
                text = "JWT 保存在 EncryptedSharedPreferences 中，退出登录会立即清除。",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Text(
            text = "WordFloat Android 0.1.0",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            SectionLabel(title)
            content()
        }
    }
}

@Composable
private fun SettingSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(
                subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun StatusLine(text: String, ok: Boolean) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelSmall,
        color = if (ok) WfSuccess else WfWarning,
    )
}

private fun hasNotificationPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 33) return true
    return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.POST_NOTIFICATIONS,
    ) == PackageManager.PERMISSION_GRANTED
}

private fun isIgnoringBatteryOptimizations(context: Context): Boolean {
    val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return powerManager.isIgnoringBatteryOptimizations(context.packageName)
}