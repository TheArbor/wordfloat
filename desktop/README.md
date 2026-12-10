# WordFloat 桌面端

Electron + React + TypeScript（electron-vite 构建）的英语生词悬浮窗。

## 开发

在仓库根目录安装依赖后：

```bash
npm run dev:desktop
# 或 npm run dev -w @wordfloat/desktop
```

首次启动会显示登录/注册引导；服务端地址默认 `http://127.0.0.1:3000`，可在设置页修改。

## 构建与打包

```bash
npm run build:desktop     # 类型检查 + electron-vite build，产物在 desktop/out
npm run package:win       # electron-builder 生成 NSIS 安装包与 portable 版，产物在 desktop/release
```

Windows 打包配置见 `desktop/electron-builder.yml`（x64，NSIS + portable）。
图标资源：`desktop/build/icon.png`（512×512）与 `desktop/resources/{icon,tray}.png`。

## 结构

```
desktop/src/
├─ main/                 # 主进程
│  ├─ index.ts           # 生命周期、单实例、CSP、快捷键/自启
│  ├─ windowManager.ts   # 悬浮窗/单词本窗口/托盘/全局快捷键
│  ├─ appController.ts   # 会话状态、设置副作用、业务编排
│  ├─ serverApi.ts       # 带 JWT 的 HTTP 客户端（仅主进程）
│  ├─ tokenStore.ts      # safeStorage 加密 JWT 落盘
│  ├─ settingsStore.ts   # settings.json 原子写入
│  └─ ipc.ts             # IPC handler
├─ preload/index.ts      # contextBridge 暴露 window.wordfloat
├─ shared/desktopApi.ts  # IPC 接口与设置类型（契约）
└─ renderer/             # React 界面
   ├─ FloatApp           # 360×120 / 360×440 悬浮窗
   ├─ LibraryApp         # 单词本 / 设置独立窗口
   ├─ StudyApp           # AI 辅助学习独立窗口（组卷/翻译/批改结果）
   ├─ AuthForm           # 登录注册
   ├─ WordsPanel         # 搜索、掌握状态筛选、加载更多、详情、删除
   └─ SettingsPanel      # 服务端地址、快捷键、失焦隐藏、开机自启
```

## 设计要点

- **JWT 不进入渲染进程**：token 只存在主进程内存，并通过 `safeStorage`（Windows DPAPI）加密写入
  `%APPDATA%/WordFloat/session.enc`；渲染进程所有请求走 IPC，由主进程携带 token 发出。
- **AI Key 不在客户端**：桌面端只调用自己的服务端。
- **失败不丢词**：查询失败时保留输入与上次提交的单词，错误卡片提供「重试」。
- **临时密码**：管理员重置密码后，登录返回 `mustChangePassword`，悬浮窗显示改密表单，
  修改成功后恢复正常输入。
- **契约先行**：`src/shared/desktopApi.ts` 定义完整 IPC 接口；服务端响应类型来自
  `packages/contracts`，避免两端字段漂移。
- **AI 设置**：设置页可查看当前生效模型、选择默认模型、管理自配供应商、测试连接、从
  `/models` 导入模型；添加供应商前必须滚动阅读并同意服务端版本化免责声明。
- **界面**：无边框透明置顶窗口，`-webkit-app-region: drag` 拖动，托盘菜单与全局快捷键显隐。

## 本地数据

Windows 下位于 `%APPDATA%/WordFloat/`：

- `settings.json`：服务端地址、快捷键、失焦隐藏、开机自启
- `session.enc`：safeStorage 加密后的 JWT + 用户展示信息

## 已知限制

- 全局快捷键默认 `Ctrl+Alt+W`；若被其他软件占用，注册会失败，请在设置中换一个组合键。
- 开机自启在开发模式下可能指向 `electron.exe`，只有安装版行为完全正确。
- 本次已成功构建 NSIS 与 portable 安装包，并启动 `win-unpacked` 版本验证界面；未执行安装/卸载流程。