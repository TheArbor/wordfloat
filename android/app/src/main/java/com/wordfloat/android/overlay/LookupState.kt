package com.wordfloat.android.overlay

import com.wordfloat.android.data.remote.dto.WordRecordDto

sealed interface LookupState {
    data object Idle : LookupState
    data class Loading(val word: String) : LookupState
    data class Error(val word: String, val message: String) : LookupState
    data class Success(val word: WordRecordDto, val created: Boolean) : LookupState
}