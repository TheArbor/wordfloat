package com.wordfloat.android.overlay

import org.junit.Assert.assertEquals
import org.junit.Test

class FloatingPositionTest {

    @Test
    fun clampsBallInsideScreenWithMargin() {
        assertEquals(
            BallPosition(4, 4),
            FloatingPosition.clamp(-30, -30, 1080, 1920, 72, 72, margin = 4),
        )
        assertEquals(
            BallPosition(1080 - 72 - 4, 1920 - 72 - 4),
            FloatingPosition.clamp(5000, 5000, 1080, 1920, 72, 72, margin = 4),
        )
        // 屏幕比悬浮球还小时退化为 margin，不会出现反向区间崩溃
        assertEquals(
            BallPosition(4, 4),
            FloatingPosition.clamp(20, 20, 40, 40, 72, 72, margin = 4),
        )
    }
}