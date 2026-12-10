package com.wordfloat.android.core

import android.content.Context
import com.wordfloat.android.data.local.SettingsStore
import com.wordfloat.android.data.local.TokenStore
import com.wordfloat.android.data.remote.ApiFactory
import com.wordfloat.android.data.repository.AuthRepository
import com.wordfloat.android.data.repository.StudyRepository
import com.wordfloat.android.data.repository.WordRepository
import com.wordfloat.android.domain.SessionManager

/** 手动依赖容器：Application 级别单例，Activity / Service / ViewModel 共用。 */
class AppContainer(context: Context) {

    val settings = SettingsStore(context)
    private val tokenStore = TokenStore(context)
    val sessionManager = SessionManager(tokenStore)
    private val apiFactory = ApiFactory(settings, sessionManager)

    val authRepository = AuthRepository(apiFactory, sessionManager)
    val wordRepository = WordRepository(apiFactory)
    val studyRepository = StudyRepository(apiFactory)
}