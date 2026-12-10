package com.wordfloat.android.ui.words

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.wordfloat.android.data.remote.dto.WordRecordDto
import com.wordfloat.android.domain.MasteryState
import com.wordfloat.android.ui.components.ErrorCard
import com.wordfloat.android.ui.components.MasteryChip
import com.wordfloat.android.ui.components.SectionLabel
import com.wordfloat.android.ui.theme.WfSuccess
import com.wordfloat.android.util.TimeFormat

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WordDetailScreen(
    viewModel: WordDetailViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showDeleteDialog by remember { mutableStateOf(false) }

    LaunchedEffect(state.deleted) {
        if (state.deleted) onBack()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            TopAppBar(
                title = { Text(state.word?.word ?: "单词详情") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "返回")
                    }
                },
                actions = {
                    if (state.word != null) {
                        IconButton(onClick = { showDeleteDialog = true }, enabled = !state.deleting) {
                            Icon(Icons.Default.Delete, contentDescription = "删除单词")
                        }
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
                state.loading -> CircularProgressIndicator(modifier = Modifier.align(Alignment.Center))
                state.error != null -> ErrorCard(
                    message = state.error ?: "",
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(16.dp),
                    onRetry = viewModel::load,
                )
                else -> state.word?.let { word ->
                    WordDetailContent(
                        word = word,
                        deleting = state.deleting,
                        deleteError = state.deleteError,
                        onDelete = { showDeleteDialog = true },
                    )
                }
            }
        }
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("删除单词？") },
            text = { Text("将从你的云端单词本中移除「${state.word?.word.orEmpty()}」，此操作不可撤销。") },
            confirmButton = {
                TextButton(onClick = {
                    showDeleteDialog = false
                    viewModel.delete()
                }) {
                    Text("删除", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) { Text("取消") }
            },
        )
    }
}

@Composable
private fun WordDetailContent(
    word: WordRecordDto,
    deleting: Boolean,
    deleteError: String?,
    onDelete: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(word.word, style = MaterialTheme.typography.headlineSmall)
                if (word.phonetic.isNotBlank()) {
                    Text(
                        word.phonetic,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            MasteryChip(MasteryState.fromWire(word.masteryState))
        }

        if (word.correctStreak > 0) {
            Text(
                "已连续答对 ${word.correctStreak} 次",
                style = MaterialTheme.typography.labelSmall,
                color = WfSuccess,
            )
        }

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionLabel("释义")
            word.meanings.forEach { meaning ->
                Row {
                    Text(
                        text = meaning.partOfSpeech,
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.width(56.dp),
                    )
                    Text(
                        text = meaning.translation,
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        if (word.examples.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SectionLabel("例句")
                word.examples.forEach { example ->
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(example.en, style = MaterialTheme.typography.bodyLarge)
                        Text(
                            example.zh,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        if (word.mnemonic.isNotBlank()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SectionLabel("记忆提示")
                Text(word.mnemonic, style = MaterialTheme.typography.bodyLarge)
            }
        }

        deleteError?.let { ErrorCard(message = it) }

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            SectionLabel("记录")
            TimeFormat.dateTime(word.createdAt)?.let {
                Text(
                    "添加于 $it",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            TimeFormat.dateTime(word.lastGradedAt)?.let {
                Text(
                    "最近批改 $it",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        Spacer(Modifier.height(8.dp))
        OutlinedButton(
            onClick = onDelete,
            modifier = Modifier.fillMaxWidth(),
            enabled = !deleting,
        ) {
            if (deleting) {
                CircularProgressIndicator(
                    modifier = Modifier
                        .height(18.dp)
                        .width(18.dp),
                    strokeWidth = 2.dp,
                )
            } else {
                Text("删除这个单词", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}