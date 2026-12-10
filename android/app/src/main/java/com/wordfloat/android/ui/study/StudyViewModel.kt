package com.wordfloat.android.ui.study

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.data.remote.dto.StudyStatsDto
import com.wordfloat.android.data.repository.StudyRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class StudyUiState(
    val stats: StudyStatsDto? = null,
    val statsLoading: Boolean = false,
    val statsError: ApiResult.Failure? = null,
    val creating: Boolean = false,
    val createError: ApiResult.Failure? = null,
    val createdSessionId: Long? = null,
)

class StudyViewModel(private val studyRepository: StudyRepository) : ViewModel() {

    private val _state = MutableStateFlow(StudyUiState(statsLoading = true))
    val state: StateFlow<StudyUiState> = _state.asStateFlow()

    init {
        refreshStats()
    }

    fun refreshStats() {
        viewModelScope.launch {
            _state.update { it.copy(statsLoading = true, statsError = null) }
            when (val result = studyRepository.stats()) {
                is ApiResult.Success -> _state.update {
                    it.copy(statsLoading = false, stats = result.data)
                }
                is ApiResult.Failure -> _state.update {
                    it.copy(statsLoading = false, statsError = result)
                }
            }
        }
    }

    fun startSession() {
        if (_state.value.creating) return
        viewModelScope.launch {
            _state.update { it.copy(creating = true, createError = null) }
            when (val result = studyRepository.createSession()) {
                is ApiResult.Success -> _state.update {
                    it.copy(creating = false, createdSessionId = result.data.id)
                }
                is ApiResult.Failure -> _state.update {
                    it.copy(creating = false, createError = result)
                }
            }
        }
    }

    fun consumeCreatedSession() = _state.update { it.copy(createdSessionId = null) }
}