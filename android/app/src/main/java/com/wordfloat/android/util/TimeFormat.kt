package com.wordfloat.android.util

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** 服务端时间是 ISO-8601（UTC），展示时转换为本地时间。 */
object TimeFormat {

    private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm:ss")
    private val dateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")

    fun time(iso: String?): String? = parse(iso)?.let { timeFormatter.format(it) }

    fun dateTime(iso: String?): String? = parse(iso)?.let { dateTimeFormatter.format(it) }

    private fun parse(iso: String?) = runCatching {
        if (iso.isNullOrBlank()) null else Instant.parse(iso).atZone(ZoneId.systemDefault())
    }.getOrNull()
}