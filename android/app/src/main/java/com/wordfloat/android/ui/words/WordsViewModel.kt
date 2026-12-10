package com.wordfloat.android.ui.words

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.data.remote.dto.WordSummaryDto
import com.wordfloat.android.data.repository.WordRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class WordsUiState(
    val query: String = "",
    val items: List<WordSummaryDto> = emptyList(),
    val total: Int = 0,
    val serverTime: String = "",
    val loading: Boolean = false,
    val loadingMore: Boolean = false,
    val endReached: Boolean = false,
    val error: String? = null,
)

class WordsViewModel(private val wordRepository: WordRepository) : ViewModel() {

    private val _state = MutableStateFlow(WordsUiState())
    val state: StateFlow<WordsUiState> = _state.asStateFlow()

    private var refreshJob: Job? = null
    private var searchJob: Job? = null
    private var nextPage = 1

    init {
        refresh()
    }

    fun onQueryChange(value: String) {
        _state.update { it.copy(query = value) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(SEARCH_DEBOUNCE_MS)
            refresh()
        }
    }

    fun refresh() {
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = wordRepository.list(_state.value.query, null, page = 1)) {
                is ApiResult.Success -> {
                    nextPage = 2
                    _state.update {
                        it.copy(
                            loading = false,
                            items = result.data.items,
                            total = result.data.total,
                            serverTime = result.data.serverTime,
                            endReached = result.data.items.size >= result.data.total,
                        )
                    }
                }
                is ApiResult.Failure -> _state.update { it.copy(loading = false, error = result.message) }
            }
        }
    }

    fun loadMore() {
        val current = _state.value
        if (current.loading || current.loadingMore || current.endReached) return
        val query = current.query
        viewModelScope.launch {
            _state.update { it.copy(loadingMore = true) }
            when (val result = wordRepository.list(query, null, page = nextPage)) {
                is ApiResult.Success -> {
                    if (_state.value.query != query) return@launch
                    nextPage += 1
                    _state.update { state ->
                        val merged = state.items + result.data.items
                        state.copy(
                            loadingMore = false,
                            items = merged,
                            total = result.data.total,
                            serverTime = result.data.serverTime,
                            endReached = merged.size >= result.data.total,
                        )
                    }
                }
                is ApiResult.Failure -> _state.update {
                    it.copy(loadingMore = false, error = result.message)
                }
            }
        }
    }

    private companion object {
        const val SEARCH_DEBOUNCE_MS = 350L
    }
}