package com.wordfloat.android.overlay

data class BallPosition(val x: Int, val y: Int)

/** 悬浮球位置的纯计算，便于单元测试。 */
object FloatingPosition {

    /**
     * 把悬浮球限制在屏幕可见范围内：左右/上下各留 [margin]，屏幕小于球时退化为 [margin]。
     */
    fun clamp(
        x: Int,
        y: Int,
        screenWidth: Int,
        screenHeight: Int,
        viewWidth: Int,
        viewHeight: Int,
        margin: Int = 0,
    ): BallPosition {
        val maxX = (screenWidth - viewWidth - margin).coerceAtLeast(margin)
        val maxY = (screenHeight - viewHeight - margin).coerceAtLeast(margin)
        return BallPosition(
            x = x.coerceIn(margin, maxX),
            y = y.coerceIn(margin, maxY),
        )
    }

    /** 初始位置：右侧中部偏上，避开常见键盘与导航栏。 */
    fun initial(
        screenWidth: Int,
        screenHeight: Int,
        viewSize: Int,
        margin: Int = 0,
    ): BallPosition = BallPosition(
        x = (screenWidth - viewSize - margin).coerceAtLeast(margin),
        y = (screenHeight / 3).coerceIn(margin, (screenHeight - viewSize - margin).coerceAtLeast(margin)),
    )
}