package com.wordfloat.android

import android.app.Application
import com.wordfloat.android.core.AppContainer

class WordFloatApplication : Application() {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}