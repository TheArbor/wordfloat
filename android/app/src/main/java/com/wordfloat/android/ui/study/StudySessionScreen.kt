package com.wordfloat.android.ui.study

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.wordfloat.android.data.remote.dto.StudyAttemptResultDto
import com.wordfloat.android.data.remote.dto.StudyMaterialDto
import com.wordfloat.android.data.remote.dto.WordJudgmentDto
import com.wordfloat.android.ui.components.ErrorCard
import com.wordfloat.android.ui.components.MasteryChip
import com.wordfloat.android.ui.components.PendingCard
import com.wordfloat.android.ui.theme.WfError
import com.wordfloat.android.ui.theme.WfSuccess
import com.wordfloat.android.ui.theme.WfWarning
import com.wordfloat.android.domain.MasteryState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StudySessionScreen(
    viewModel: StudySessionViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val session = state.session
    val materials = session?.materials?.sortedBy { it.position }.orEmpty()

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            TopAppBar(
                title = { Text("本轮学习") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "返回")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when {
                state.loading -> {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.Center))
                }
                state.loadError != null -> {
                    val error = state.loadError
                    if (error?.pendingIntegration == true) {
                        PendingCard(
                            title = "学习接口尚未就绪",
                            detail = "${error.message}。接口上线后这里会显示本轮 7 篇材料。",
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .padding(16.dp),
                        )
                    } else {
                        ErrorCard(
                            message = error?.message ?: "加载失败",
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .padding(16.dp),
                            onRetry = viewModel::load,
                        )
                    }
                }
                session != null -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    text = "共 ${materials.size} 篇材料",
                                    style = MaterialTheme.typography.titleMedium,
                                )
                                Text(
                                    text = "逐篇填写中文翻译，全部完成后提交批改",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }

                        val sentenceTotal = materials.count { it.kind == "sentence" }
                        val passageTotal = materials.count { it.kind == "passage" }
                        itemsIndexed(materials, key = { _, material -> material.id }) { index, material ->
                            MaterialCard(
                                material = material,
                                ordinal = materials.take(index + 1).count { it.kind == material.kind },
                                totalOfKind = if (material.kind == "sentence") sentenceTotal else passageTotal,
                                translation = state.translations[material.id].orEmpty(),
                                enabled = state.result == null,
                                onTranslationChange = { text ->
                                    viewModel.onTranslationChange(material.id, text)
                                },
                            )
                        }

                        state.localError?.let { message ->
                            item { ErrorCard(message = message) }
                        }

                        state.submitError?.let { error ->
                            item {
                                if (error.pendingIntegration) {
                                    PendingCard(
                                        title = "提交批改失败：服务端接口尚未就绪",
                                        detail = "${error.message}（${error.httpStatus?.let { "HTTP $it" } ?: error.code ?: "待联调"}）",
                                    )
                                } else {
                                    ErrorCard(message = error.message)
                                }
                            }
                        }

                        val filledCount = materials.count { !state.translations[it.id].isNullOrBlank() }
                        item {
                            if (state.result == null) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = "已填写 $filledCount / ${materials.size} 篇",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Button(
                                        onClick = viewModel::submit,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(50.dp),
                                        enabled = !state.submitting,
                                        shape = RoundedCornerShape(14.dp),
                                    ) {
                                        if (state.submitting) {
                                            CircularProgressIndicator(
                                                modifier = Modifier.size(20.dp),
                                                strokeWidth = 2.dp,
                                                color = MaterialTheme.colorScheme.onPrimary,
                                            )
                                        } else {
                                            Text("提交批改", fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                        }

                        state.result?.let { result ->
                            item { ResultCard(result) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MaterialCard(
    material: StudyMaterialDto,
    ordinal: Int,
    totalOfKind: Int,
    translation: String,
    enabled: Boolean,
    onTranslationChange: (String) -> Unit,
) {
    val kindLabel = if (material.kind == "passage") "短文" else "句子"
    val uriHandler = LocalUriHandler.current

    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "$kindLabel $ordinal / $totalOfKind",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f),
                )
                material.news?.let { news ->
                    Text(
                        text = news.source,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable {
                            runCatching { uriHandler.openUri(news.url) }
                        },
                    )
                }
            }

            Text(material.text, style = MaterialTheme.typography.bodyLarge)

            if (material.targetWords.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    material.targetWords.take(6).forEach { word ->
                        Box(
                            modifier = Modifier
                                .background(
                                    MaterialTheme.colorScheme.surfaceVariant,
                                    RoundedCornerShape(999.dp),
                                )
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = word,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }

            OutlinedTextField(
                value = translation,
                onValueChange = onTranslationChange,
                modifier = Modifier.fillMaxWidth(),
                minLines = 3,
                enabled = enabled,
                label = { Text("你的翻译") },
                placeholder = { Text("用中文翻译这篇材料") },
                shape = RoundedCornerShape(12.dp),
            )
        }
    }
}

@Composable
private fun ResultCard(result: StudyAttemptResultDto) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f)),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("批改结果", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Column {
                    Text(
                        text = formatScore(result.score),
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        "得分",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Column {
                    Text(
                        text = "+${result.newMasteredCount}",
                        style = MaterialTheme.typography.titleLarge,
                        color = WfSuccess,
                    )
                    Text(
                        "新掌握",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
            result.judgments.forEach { judgment ->
                JudgmentRow(judgment)
            }
        }
    }
}

@Composable
private fun JudgmentRow(judgment: WordJudgmentDto) {
    val (label, color) = when (judgment.verdict) {
        "correct" -> "正确" to WfSuccess
        "partial" -> "部分正确" to WfWarning
        "wrong" -> "错误" to WfError
        else -> "未验证" to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = judgment.word,
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.weight(1f),
            )
            Text(label, style = MaterialTheme.typography.labelLarge, color = color)
            Spacer(Modifier.width(8.dp))
            MasteryChip(MasteryState.fromWire(judgment.stateAfter))
        }
        if (judgment.correction.isNotBlank()) {
            Text(
                text = "修正：${judgment.correction}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else if (judgment.evidence.isNotBlank()) {
            Text(
                text = "依据：${judgment.evidence}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

private fun formatScore(score: Double): String {
    val rounded = kotlin.math.round(score * 10) / 10
    return if (rounded % 1.0 == 0.0) rounded.toInt().toString() else rounded.toString()
}