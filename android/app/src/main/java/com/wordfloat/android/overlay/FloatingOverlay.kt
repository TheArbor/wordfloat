package com.wordfloat.android.overlay

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInteropFilter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.view.MotionEvent
import com.wordfloat.android.domain.MasteryState
import com.wordfloat.android.ui.components.ErrorCard
import com.wordfloat.android.ui.components.MasteryChip
import com.wordfloat.android.ui.theme.WfPrimary
import com.wordfloat.android.ui.theme.WfSecondary
import com.wordfloat.android.ui.theme.WfSuccess
import kotlinx.coroutines.delay

/**
 * 悬浮窗内容：未打开面板时只有可拖动的悬浮球；打开后是全屏遮罩 + 底部输入条。
 * 输入条通过 [imeInsetPx] 跟随键盘上移，避免被顶出屏幕。
 */
@Composable
fun FloatingOverlay(
    panelOpen: Boolean,
    imeInsetPx: Int,
    input: String,
    state: LookupState,
    onInputChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onRetry: () -> Unit,
    onOpen: () -> Unit,
    onClosePanel: () -> Unit,
    onCloseService: () -> Unit,
    onDrag: (Offset) -> Unit,
) {
    if (!panelOpen) {
        FloatingBall(onOpen = onOpen, onCloseService = onCloseService, onDrag = onDrag)
        return
    }

    val density = LocalDensity.current
    val imeBottom = with(density) { imeInsetPx.toDp() }
    val focusRequester = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        delay(120)
        runCatching { focusRequester.requestFocus() }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // 点击输入条以外的区域关闭面板
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0x73000000))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onClosePanel,
                ),
        )

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(horizontal = 12.dp)
                .padding(bottom = imeBottom + 12.dp)
                .heightIn(max = 560.dp)
                .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(20.dp))
                // 消费面板内部的点击，避免点空白处误触发遮罩关闭
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "悬浮查词",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = onClosePanel, modifier = Modifier.size(28.dp)) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "收起",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            OutlinedTextField(
                value = input,
                onValueChange = onInputChange,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester),
                singleLine = true,
                placeholder = { Text("输入英文单词，回车查词") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                trailingIcon = {
                    IconButton(onClick = onSubmit) {
                        Text("查词", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { onSubmit() }),
                shape = RoundedCornerShape(14.dp),
            )

            when (state) {
                LookupState.Idle -> Text(
                    text = "支持字母、连字符和撇号，例如 serendipity",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                is LookupState.Loading -> Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.size(10.dp))
                    Text(
                        text = "正在生成「${state.word}」的释义…",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                is LookupState.Error -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    ErrorCard(message = state.message, onRetry = onRetry)
                    Text(
                        text = "输入已保留，可直接重试",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                is LookupState.Success -> LookupResult(state)
            }
        }
    }
}

@Composable
private fun LookupResult(state: LookupState.Success) {
    val word = state.word
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = word.word,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            MasteryChip(MasteryState.fromWire(word.masteryState))
        }
        if (word.phonetic.isNotBlank()) {
            Text(
                text = word.phonetic,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        word.meanings.forEach { meaning ->
            Row {
                Text(
                    text = meaning.partOfSpeech,
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.width(52.dp),
                )
                Text(
                    text = meaning.translation,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        word.examples.forEach { example ->
            Column {
                Text(example.en, style = MaterialTheme.typography.bodyMedium)
                Text(
                    example.zh,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        if (word.mnemonic.isNotBlank()) {
            Text(
                text = "记忆提示：${word.mnemonic}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(
            text = if (state.created) "已加入单词本" else "单词本中已有该词",
            style = MaterialTheme.typography.labelSmall,
            color = WfSuccess,
        )
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun FloatingBall(
    onOpen: () -> Unit,
    onCloseService: () -> Unit,
    onDrag: (Offset) -> Unit,
) {
    val touchSlop = LocalViewConfiguration.current.touchSlop
    val dragState = remember { DragState() }

    Box(modifier = Modifier.size(72.dp)) {
        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .size(56.dp)
                .background(
                    Brush.linearGradient(listOf(WfSecondary, WfPrimary)),
                    CircleShape,
                )
                // 用 rawX/rawY 计算位移：窗口跟着手指移动时，局部坐标会「追平」手指，
                // 只有屏幕坐标的变化量才能得到稳定拖动。
                .pointerInteropFilter { event ->
                    when (event.actionMasked) {
                        MotionEvent.ACTION_DOWN -> {
                            dragState.lastX = event.rawX
                            dragState.lastY = event.rawY
                            dragState.traveled = 0f
                            dragState.dragging = false
                            true
                        }
                        MotionEvent.ACTION_MOVE -> {
                            val dx = event.rawX - dragState.lastX
                            val dy = event.rawY - dragState.lastY
                            dragState.lastX = event.rawX
                            dragState.lastY = event.rawY
                            dragState.traveled += kotlin.math.abs(dx) + kotlin.math.abs(dy)
                            if (!dragState.dragging && dragState.traveled > touchSlop) {
                                dragState.dragging = true
                            }
                            if (dragState.dragging) onDrag(Offset(dx, dy))
                            true
                        }
                        MotionEvent.ACTION_UP -> {
                            if (!dragState.dragging) onOpen()
                            true
                        }
                        else -> true
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "W",
                color = Color.White,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
            )
        }

        // 小关闭按钮，误触概率低且不挡住拖动区域
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .size(20.dp)
                .background(Color(0xE61B2430), CircleShape)
                .clickable(onClick = onCloseService),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "×",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 13.sp,
            )
        }
    }
}

private class DragState {
    var lastX: Float = 0f
    var lastY: Float = 0f
    var traveled: Float = 0f
    var dragging: Boolean = false
}