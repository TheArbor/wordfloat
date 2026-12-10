package com.wordfloat.android.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val WordFloatColors = darkColorScheme(
    primary = WfPrimary,
    onPrimary = WfOnAccent,
    primaryContainer = Color(0xFF1B3A66),
    onPrimaryContainer = Color(0xFFD8E7FF),
    secondary = WfSecondary,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFF2E2560),
    onSecondaryContainer = Color(0xFFE4DBFF),
    background = WfBackground,
    onBackground = WfTextPrimary,
    surface = WfSurface,
    onSurface = WfTextPrimary,
    surfaceVariant = WfSurfaceHigh,
    onSurfaceVariant = WfTextSecondary,
    outline = WfOutline,
    outlineVariant = Color(0xFF1E2937),
    error = WfError,
    onError = Color(0xFF2B0710),
    errorContainer = Color(0xFF3A1520),
    onErrorContainer = Color(0xFFFFD9DF),
)

/** WordFloat 固定深色主题，与桌面端配色（#5b9dff / #7c5cff / #0b0f14）保持一致。 */
@Composable
fun WordFloatTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = WordFloatColors,
        typography = WordFloatTypography,
        content = content,
    )
}