package com.wordfloat.android.ui.words

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.data.remote.dto.WordRecordDto
import com.wordfloat.android.data.repository.WordRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class WordDetailUiState(
    val loading: Boolean = true,
    val word: WordRecordDto? = null,
    val error: String? = null,
    val deleting: Boolean = false,
    val deleted: Boolean = false,
    val deleteError: String? = null,
)

class WordDetailViewModel(
    private val wordRepository: WordRepository,
    private val wordId: Long,
) : ViewModel() {

    private val _state = MutableStateFlow(WordDetailUiState())
    val state: StateFlow<WordDetailUiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = wordRepository.get(wordId)) {
                is ApiResult.Success -> _state.update { it.copy(loading = false, word = result.data) }
                is ApiResult.Failure -> _state.update { it.copy(loading = false, error = result.message) }
            }
        }
    }

    fun delete() {
        if (_state.value.deleting) return
        viewModelScope.launch {
            _state.update { it.copy(deleting = true, deleteError = null) }
            when (val result = wordRepository.delete(wordId)) {
                is ApiResult.Success -> _state.update { it.copy(deleting = false, deleted = true) }
                is ApiResult.Failure -> _state.update {
                    it.copy(deleting = false, deleteError = result.message)
                }
            }
        }
    }
}