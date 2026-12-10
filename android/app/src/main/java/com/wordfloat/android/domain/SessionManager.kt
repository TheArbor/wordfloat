package com.wordfloat.android.domain

import com.wordfloat.android.data.local.TokenStore
import com.wordfloat.android.data.remote.dto.AuthResponse
import com.wordfloat.android.data.remote.dto.UserDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class AuthSession(
    val token: String,
    val user: UserDto,
)

/** 登录态唯一来源：token 落盘在 TokenStore，内存中通过 StateFlow 暴露给界面。 */
class SessionManager(private val tokenStore: TokenStore) {

    private val _session = MutableStateFlow(
        tokenStore.token()?.takeIf { it.isNotBlank() }?.let { token ->
            tokenStore.user()?.let { AuthSession(token, it) }
        },
    )
    val session: StateFlow<AuthSession?> = _session.asStateFlow()

    val currentToken: String? get() = _session.value?.token

    fun save(response: AuthResponse) {
        tokenStore.save(response.token, response.user)
        _session.value = AuthSession(response.token, response.user)
    }

    fun logout() {
        tokenStore.clear()
        _session.value = null
    }

    /** 任意请求返回 401 时清空本地会话，界面自动回到登录页。 */
    fun onUnauthorized() {
        if (_session.value != null) {
            tokenStore.clear()
            _session.value = null
        }
    }
}