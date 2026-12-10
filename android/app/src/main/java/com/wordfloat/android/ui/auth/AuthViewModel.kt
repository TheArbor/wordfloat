package com.wordfloat.android.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wordfloat.android.data.local.AppSettings
import com.wordfloat.android.data.local.SettingsStore
import com.wordfloat.android.data.remote.ApiResult
import com.wordfloat.android.data.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

enum class AuthMode { LOGIN, REGISTER }

data class AuthUiState(
    val mode: AuthMode = AuthMode.LOGIN,
    val serverUrl: String = AppSettings.DEFAULT_SERVER_URL,
    val identifier: String = "",
    val username: String = "",
    val email: String = "",
    val password: String = "",
    val loading: Boolean = false,
    val error: String? = null,
)

class AuthViewModel(
    private val authRepository: AuthRepository,
    private val settings: SettingsStore,
) : ViewModel() {

    private val _state = MutableStateFlow(AuthUiState(serverUrl = settings.current.serverUrl))
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    fun selectMode(mode: AuthMode) = _state.update { it.copy(mode = mode, error = null) }

    fun onServerUrlChange(value: String) = _state.update { it.copy(serverUrl = value, error = null) }

    fun onIdentifierChange(value: String) = _state.update { it.copy(identifier = value, error = null) }

    fun onUsernameChange(value: String) = _state.update { it.copy(username = value, error = null) }

    fun onEmailChange(value: String) = _state.update { it.copy(email = value, error = null) }

    fun onPasswordChange(value: String) = _state.update { it.copy(password = value, error = null) }

    fun submit() {
        val current = _state.value
        if (current.loading) return

        val serverUrl = SettingsStore.normalizeServerUrl(current.serverUrl)
        if (serverUrl.toHttpUrlOrNull() == null) {
            _state.update { it.copy(error = "服务端地址格式不正确，请填写 http(s)://主机:端口") }
            return
        }
        validate(current)?.let { message ->
            _state.update { it.copy(error = message) }
            return
        }

        settings.setServerUrl(serverUrl)
        _state.update { it.copy(loading = true, error = null) }

        viewModelScope.launch {
            val result = when (current.mode) {
                AuthMode.LOGIN -> authRepository.login(current.identifier, current.password)
                AuthMode.REGISTER -> authRepository.register(
                    username = current.username,
                    email = current.email,
                    password = current.password,
                )
            }
            when (result) {
                is ApiResult.Success -> _state.update { it.copy(loading = false) }
                is ApiResult.Failure -> _state.update { it.copy(loading = false, error = result.message) }
            }
        }
    }

    private fun validate(state: AuthUiState): String? = when (state.mode) {
        AuthMode.LOGIN -> when {
            state.identifier.isBlank() -> "请输入用户名或邮箱"
            state.password.isBlank() -> "请输入密码"
            else -> null
        }
        AuthMode.REGISTER -> when {
            state.username.trim().length !in 2..32 -> "用户名需要 2–32 个字符"
            !EMAIL_REGEX.matches(state.email.trim()) -> "邮箱格式不正确"
            state.password.length < 8 -> "密码至少 8 位"
            state.password.length > 72 -> "密码最多 72 位"
            else -> null
        }
    }

    private companion object {
        val EMAIL_REGEX = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    }
}