package com.wordfloat.android.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.wordfloat.android.core.AppContainer
import com.wordfloat.android.ui.auth.AuthViewModel
import com.wordfloat.android.ui.auth.LoginScreen
import com.wordfloat.android.ui.settings.SettingsScreen
import com.wordfloat.android.ui.study.StudyScreen
import com.wordfloat.android.ui.study.StudySessionScreen
import com.wordfloat.android.ui.study.StudySessionViewModel
import com.wordfloat.android.ui.study.StudyViewModel
import com.wordfloat.android.ui.words.WordDetailScreen
import com.wordfloat.android.ui.words.WordDetailViewModel
import com.wordfloat.android.ui.words.WordsScreen
import com.wordfloat.android.ui.words.WordsViewModel

private const val ROUTE_WORDS = "words"
private const val ROUTE_WORD_DETAIL = "words/{id}"
private const val ROUTE_STUDY = "study"
private const val ROUTE_STUDY_SESSION = "study/session/{id}"
private const val ROUTE_SETTINGS = "settings"

private data class TopLevelDestination(
    val route: String,
    val label: String,
    val icon: ImageVector,
)

@Composable
fun WordFloatRoot(container: AppContainer) {
    val session by container.sessionManager.session.collectAsStateWithLifecycle()

    if (session == null) {
        val authViewModel: AuthViewModel = viewModel(
            factory = viewModelFactory {
                initializer { AuthViewModel(container.authRepository, container.settings) }
            },
        )
        LoginScreen(authViewModel)
    } else {
        MainScaffold(container)
    }
}

@Composable
private fun MainScaffold(container: AppContainer) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    val destinations = listOf(
        TopLevelDestination(ROUTE_WORDS, "单词本", Icons.AutoMirrored.Filled.List),
        TopLevelDestination(ROUTE_STUDY, "学习", Icons.Filled.PlayArrow),
        TopLevelDestination(ROUTE_SETTINGS, "设置", Icons.Filled.Settings),
    )
    val showBottomBar = destinations.any { it.route == currentRoute }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                    destinations.forEach { destination ->
                        NavigationBarItem(
                            selected = currentRoute == destination.route,
                            onClick = {
                                navController.navigate(destination.route) {
                                    popUpTo(navController.graph.findStartDestination().id) {
                                        saveState = true
                                    }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(destination.icon, contentDescription = destination.label) },
                            label = { Text(destination.label) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = MaterialTheme.colorScheme.primary,
                                selectedTextColor = MaterialTheme.colorScheme.primary,
                                unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                indicatorColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                            ),
                        )
                    }
                }
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = ROUTE_WORDS,
            modifier = Modifier.padding(innerPadding),
        ) {
            composable(ROUTE_WORDS) {
                val wordsViewModel: WordsViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer { WordsViewModel(container.wordRepository) }
                    },
                )
                WordsScreen(
                    viewModel = wordsViewModel,
                    onOpenWord = { id -> navController.navigate("words/$id") },
                )
            }

            composable(
                route = ROUTE_WORD_DETAIL,
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { entry ->
                val wordId = entry.arguments?.getLong("id") ?: 0L
                val detailViewModel: WordDetailViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer { WordDetailViewModel(container.wordRepository, wordId) }
                    },
                )
                WordDetailScreen(
                    viewModel = detailViewModel,
                    onBack = { navController.popBackStack() },
                )
            }

            composable(ROUTE_STUDY) {
                val studyViewModel: StudyViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer { StudyViewModel(container.studyRepository) }
                    },
                )
                StudyScreen(
                    viewModel = studyViewModel,
                    onOpenSession = { id -> navController.navigate("study/session/$id") },
                )
            }

            composable(
                route = ROUTE_STUDY_SESSION,
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { entry ->
                val sessionId = entry.arguments?.getLong("id") ?: 0L
                val sessionViewModel: StudySessionViewModel = viewModel(
                    factory = viewModelFactory {
                        initializer { StudySessionViewModel(container.studyRepository, sessionId) }
                    },
                )
                StudySessionScreen(
                    viewModel = sessionViewModel,
                    onBack = { navController.popBackStack() },
                )
            }

            composable(ROUTE_SETTINGS) {
                SettingsScreen(container)
            }
        }
    }
}