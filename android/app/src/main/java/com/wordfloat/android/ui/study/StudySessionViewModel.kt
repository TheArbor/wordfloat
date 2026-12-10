package com.wordfloat.android.ui.study

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.data.remote.dto.StudyAttemptResultDto
import com.wordfloat.android.data.remote.dto.StudySessionDetailDto
import com.wordfloat.android.data.remote.dto.StudyTranslationDto
import com.wordfloat.android.data.repository.StudyRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class StudySessionUiState(
    val loading: Boolean = true,
    val session: StudySessionDetailDto? = null,
    val loadError: ApiResult.Failure? = null,
    val translations: Map<Long, String> = emptyMap(),
    val submitting: Boolean = false,
    val submitError: ApiResult.Failure? = null,
    val localError: String? = null,
    val result: StudyAttemptResultDto? = null,
)

class StudySessionViewModel(
    private val studyRepository: StudyRepository,
    private val sessionId: Long,
) : ViewModel() {

    private val _state = MutableStateFlow(StudySessionUiState())
    val state: StateFlow<StudySessionUiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, loadError = null) }
            when (val result = studyRepository.getSession(sessionId)) {
                is ApiResult.Success -> _state.update {
                    it.copy(
                        loading = false,
                        session = result.data,
                        result = result.data.attempt,
                    )
                }
                is ApiResult.Failure -> _state.update {
                    it.copy(loading = false, loadError = result)
                }
            }
        }
    }

    fun onTranslationChange(materialId: Long, text: String) = _state.update {
        it.copy(translations = it.translations + (materialId to text), localError = null)
    }

    fun submit() {
        val current = _state.value
        val session = current.session ?: return
        if (current.submitting) return
        if (current.result != null) return

        val materials = session.materials.sortedBy { it.position }
        val missing = materials.count { current.translations[it.id].isNullOrBlank() }
        if (missing > 0) {
            _state.update {
                it.copy(localError = "还有 $missing 篇材料没有填写翻译（共 ${materials.size} 篇）")
            }
            return
        }

        viewModelScope.launch {
            _state.update { it.copy(submitting = true, submitError = null, localError = null) }
            val payload = materials.map { material ->
                StudyTranslationDto(material.id, current.translations[material.id].orEmpty().trim())
            }
            when (val result = studyRepository.submitAttempt(sessionId, payload)) {
                is ApiResult.Success -> _state.update { it.copy(submitting = false, result = result.data) }
                is ApiResult.Failure -> _state.update { it.copy(submitting = false, submitError = result) }
            }
        }
    }
}