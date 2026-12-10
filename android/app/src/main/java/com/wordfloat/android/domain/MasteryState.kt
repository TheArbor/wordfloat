package com.wordfloat.android.domain

/** 服务端 words.mastery_state；字段缺失或未知时按 learning 处理。 */
enum class MasteryState(val wireValue: String, val label: String) {
    LEARNING("learning", "学习中"),
    MASTERED("mastered", "已掌握"),
    ;

    companion object {
        fun fromWire(value: String?): MasteryState =
            entries.firstOrNull { it.wireValue == value } ?: LEARNING
    }
}