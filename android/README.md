# WordFloat Android

WordFloat 的 Android 客户端：悬浮查词 + 云端单词本 + 学习功能骨架。

技术栈：Kotlin 2.0 + Jetpack Compose（Material3）+ Gradle Kotlin DSL + Retrofit + kotlinx.serialization +
协程/Flow。界面沿用桌面端的深色风格（主色 `#5b9dff` / `#7c5cff`，背景 `#0b0f14`）。

## 已实现

- **账号**：登录 / 注册调用现有服务端 `POST /api/auth/login`、`POST /api/auth/register`；
  JWT 与会话用户保存在 `EncryptedSharedPreferences`（Android Keystore AES256-GCM），退出登录即清除。
  服务端地址可在登录页和设置页修改，默认 `http://10.0.2.2:3000`（模拟器访问宿主机）。
- **悬浮球 / 悬浮查词**：
  - `SYSTEM_ALERT_WINDOW` 权限引导；悬浮球可拖动（屏幕坐标计算 + 边界钳制），可关闭。
  - 点击悬浮球打开输入条，输入英文单词回车 → `POST /api/words`；
    展示音标、词性 + 中文释义、例句、记忆提示和掌握状态。
  - 失败保留输入、显示可读中文错误并可重试；不会把失败当成功。
  - 前台服务 `FloatingBallService` 常驻，`foregroundServiceType="specialUse"`
    （`FOREGROUND_SERVICE_SPECIAL_USE` + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`），带低优先级通知渠道。
  - 输入条使用 IME inset + 底部内边距跟随键盘（详见「已知限制」）。
- **单词本**：搜索（350ms 防抖）、滚动分页加载、总数与最近同步时间、详情、删除；
  掌握状态读取服务端 `masteryState`，缺失/未知时按 `learning` 处理。
- **设置**：服务端地址、悬浮球开关、开机自启（`BOOT_COMPLETED`）、电池优化白名单引导、退出登录。
- **学习（页面骨架 + 接口层）**：一轮 5 句 + 2 短篇的材料列表、逐篇翻译输入、提交批改与结果展示 UI 已完成；
  `StudyRepository` / Retrofit 接口 / DTO 已按上游契约定义。服务端接口未上线前，界面明确显示
  「待联调」状态和真实 HTTP 错误，**不伪造成功数据**。

## 目录结构

```
android/
├─ gradlew / gradlew.bat / gradle/wrapper/     # Gradle wrapper 8.9
├─ settings.gradle.kts / build.gradle.kts
├─ gradle/libs.versions.toml                   # 版本目录
└─ app/
   ├─ build.gradle.kts
   └─ src/
      ├─ main/AndroidManifest.xml
      ├─ main/java/com/wordfloat/android/
      │  ├─ WordFloatApplication.kt / core/AppContainer.kt
      │  ├─ data/local/{SettingsStore,TokenStore}.kt
      │  ├─ data/remote/{WordFloatApi,ApiFactory,ApiCall,ApiErrorMapper,ApiResult}.kt
      │  ├─ data/remote/dto/{Auth,Word,Study}Dtos.kt
      │  ├─ data/repository/{Auth,Word,Study}Repository.kt
      │  ├─ domain/{MasteryState,SessionManager}.kt
      │  ├─ overlay/{FloatingOverlay,FloatingPosition,LookupState}.kt
      │  ├─ service/{FloatingBallService,BootReceiver,NotificationHelper,OverlayLifecycleOwner}.kt
      │  └─ ui/  (auth / words / study / settings / theme / components)
      └─ test/java/com/wordfloat/android/       # 悬浮球位置、错误映射 2 个单元测试
```

## 构建

要求：

- JDK 17 或更高（AGP 8.7.3 + Gradle 8.9；本机用 JDK 21 也验证通过）
- Android SDK Platform 35 + Build-Tools 35.0.0
- `android/local.properties` 中的 `sdk.dir` 指向本机 SDK（已生成，不入库）

```powershell
cd android
.\gradlew.bat assembleDebug
```

产物：

```text
app/build/outputs/apk/debug/app-debug.apk   11.24 MB（11,789,648 字节）
```

其他命令：

```powershell
.\gradlew.bat testDebugUnitTest   # 2 个单元测试
.\gradlew.bat lintDebug           # Android Lint（0 error）
```

## 安装与运行

```powershell
adb devices
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

首次使用：

1. 启动服务端（默认端口 3000），模拟器保持默认地址 `http://10.0.2.2:3000`；
   真机在登录页/设置里改成电脑局域网地址，例如 `http://192.168.1.10:3000`（手机与电脑同一网段）。
2. 注册或登录。
3. 设置 → 打开「显示悬浮球」，按引导授予「显示在其他应用上层」和通知权限；
   建议把 WordFloat 加入电池优化白名单。
4. 回到桌面点击悬浮球 → 输入 `serendipity` 回车 → 查看释义；单词会写入单词本。

## 权限

| 权限 | 用途 |
| --- | --- |
| `INTERNET` | 访问自部署 REST API |
| `SYSTEM_ALERT_WINDOW` | 悬浮球与输入条 |
| `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_SPECIAL_USE` | 悬浮窗前台服务常驻（Android 14+ 类型声明） |
| `POST_NOTIFICATIONS` | 前台服务通知（Android 13+ 运行时申请） |
| `RECEIVE_BOOT_COMPLETED` | 开机自启恢复悬浮球 |

## 学习接口联调说明

客户端调用的接口（与上游计划一致）：

```text
POST /api/study/sessions
GET  /api/study/sessions/:id
POST /api/study/sessions/:id/attempts   body: { translations: [{ materialId, text }] }（固定 7 篇）
GET  /api/study/stats
```

DTO 字段对齐 `server/migrations/002_study.sql` 与 `packages/contracts/src/study.ts` 的草案
（session/material/judgment/stats）。接口就绪后只需联调，不需要改页面结构。

## 验证记录

验证时间：2026-12-10，Windows 10 x64，Android SDK 35，JDK 21（另用 JDK 17 构建通过）。

- `gradlew assembleDebug`：BUILD SUCCESSFUL，APK 11.24 MB。
- `gradlew testDebugUnitTest`：2 个测试通过（悬浮球边界钳制、HTTP 错误中文映射）。
- `gradlew lintDebug`：0 error（仅剩依赖版本提示等 warning）。
- `aapt2 dump badging`：package `com.wordfloat.android`，minSdk 26，targetSdk 35，权限与本文一致。

**未做真机 / 模拟器验证**：本机 SDK 未安装 emulator 与系统镜像，`adb devices` 无设备。
因此以下行为只经过编译/静态检查，需在设备上复核：

- 悬浮球拖动与关闭、输入条随键盘上移（IME inset）的实际表现；
- 悬浮窗 / 通知 / 电池优化权限引导流程；
- 开机自启、前台服务在厂商 ROM 上的保活；
- `EncryptedSharedPreferences` 在该设备 Keystore 上的写入。

安装命令见上文；需要模拟器时先安装 emulator 与一个系统镜像并创建 AVD。

## 已知限制

- **明文 HTTP**：为了直连自部署服务端（模拟器 `http://10.0.2.2:3000`、局域网 IP），
  manifest 开启了 `usesCleartextTraffic`；正式对外部署建议使用 HTTPS。
- **键盘跟随**：输入条使用 `WindowInsets.ime` 底部 inset 内边距 + `ADJUST_RESIZE`。
  Android 11+ 通常正确；Android 8–10 依赖系统对 overlay 窗口的 resize 行为，未在设备上验证。
- **学习功能**：服务端接口未上线，提交/统计都会显示「待联调」错误，不会展示假成绩。
- **AI 延迟**：`POST /api/words` 的读超时设为 90s，服务端真实 AI 生成较慢时仍可能超时。
- **release 签名**：未配置签名，当前只产出 debug APK。