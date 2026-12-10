package com.wordfloat.android.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.wordfloat.android.WordFloatApplication

/** 开机自启：仅在用户开启「悬浮球 + 开机自启」且已授权悬浮窗时恢复前台服务。 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        val app = context.applicationContext as? WordFloatApplication ?: return
        val settings = app.container.settings.current
        if (!settings.floatingBallEnabled || !settings.autoStartEnabled) return
        if (!Settings.canDrawOverlays(context)) return

        runCatching {
            ContextCompat.startForegroundService(
                context,
                Intent(context, FloatingBallService::class.java),
            )
        }
    }
}