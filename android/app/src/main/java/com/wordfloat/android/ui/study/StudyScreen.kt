package com.wordfloat.android.ui.study

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.ui.components.ErrorCard
import com.wordfloat.android.ui.components.PendingCard
import com.wordfloat.android.ui.components.SectionLabel
import com.wordfloat.android.util.TimeFormat

@Composable
fun StudyScreen(
    viewModel: StudyViewModel,
    onOpenSession: (Long) -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(state.createdSessionId) {
        state.createdSessionId?.let { sessionId ->
            viewModel.consumeCreatedSession()
            onOpenSession(sessionId)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("学习", style = MaterialTheme.typography.headlineSmall)
            Text(
                "一轮 5 句 + 2 短篇，逐篇提交翻译，查看批改结果与单词掌握变化",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        PendingCard(
            title = "服务端学习接口待联调",
            detail = "客户端已完成页面骨架、DTO 与 Repository 层。服务端 POST /api/study/sessions、" +
                "GET /api/study/sessions/:id、POST /api/study/sessions/:id/attempts、" +
                "GET /api/study/stats 由上游任务实现中；接口就绪前点击开始会显示真实的待联调错误，" +
                "不会伪造学习结果。",
        )

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile(
                label = "总词数",
                value = state.stats?.totalWords?.toString(),
                modifier = Modifier.weight(1f),
            )
            StatTile(
                label = "学习中",
                value = state.stats?.learningCount?.toString(),
                modifier = Modifier.weight(1f),
            )
            StatTile(
                label = "已掌握",
                value = state.stats?.masteredCount?.toString(),
                modifier = Modifier.weight(1f),
            )
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = MaterialTheme.colorScheme.surface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                SectionLabel("学习进度")
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    Column {
                        Text(
                            text = state.stats?.sessionsCompleted?.toString() ?: "—",
                            style = MaterialTheme.typography.titleLarge,
                        )
                        Text(
                            "已完成轮次",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Column {
                        Text(
                            text = TimeFormat.dateTime(state.stats?.lastSessionAt) ?: "—",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Text(
                            "最近一次学习",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                when (val error = state.statsError) {
                    null -> {
                        if (state.statsLoading) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    "正在读取学习统计…",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        } else {
                            Text(
                                "统计已同步",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    else -> {
                        if (error.pendingIntegration) {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    "统计接口尚未上线（${error.httpStatus?.let { "HTTP $it" } ?: (error.code ?: "待联调")}）",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                TextButton(onClick = viewModel::refreshStats) { Text("重新检查") }
                            }
                        } else {
                            ErrorCard(message = error.message, onRetry = viewModel::refreshStats)
                        }
                    }
                }
            }
        }

        state.createError?.let { error ->
            if (error.pendingIntegration) {
                PendingCard(
                    title = "创建学习轮次失败：接口尚未就绪",
                    detail = "${error.message}（${error.httpStatus?.let { "HTTP $it" } ?: error.code ?: "待联调"}）",
                )
            } else {
                ErrorCard(message = error.message)
            }
        }

        Button(
            onClick = viewModel::startSession,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            enabled = !state.creating,
            shape = RoundedCornerShape(14.dp),
        ) {
            if (state.creating) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
            } else {
                Text("开始一轮学习", fontWeight = FontWeight.SemiBold)
            }
        }

        Text(
            text = "接口约定：每轮固定 7 篇材料（5 句 + 2 短篇），提交时需带全部 translations。",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun StatTile(label: String, value: String?, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = value ?: "—",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}