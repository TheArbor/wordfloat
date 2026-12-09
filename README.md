# WordFloat 英语生词悬浮窗

一个 Windows 桌面英语生词工具 + 可自部署的云端生词本。输入英文单词回车，服务端调用 AI 生成
音标 / 词性释义 / 例句 / 记忆提示，并保存到属于你的 SQLite 词库。

![悬浮窗结果](docs/screenshots/float-result.png)

![单词本](docs/screenshots/library.png)

## 功能

**桌面端（Electron + React + TypeScript）**

- 无边框透明置顶悬浮窗，可拖动；收起 360×120，展开 360×440
- 输入英文单词回车提交；加载态、错误提示、保留输入、重试
- 展示音标、词性 + 中文释义、例句、记忆提示
- 独立单词本窗口：搜索、滚动加载、总数与最近同步时间、详情、删除
- 账号注册 / 登录；JWT 由主进程 `safeStorage` 加密落盘，渲染进程拿不到 token
- 设置：服务端地址、全局快捷键、失焦自动隐藏、开机自启
- 托盘图标与菜单（显示/隐藏、打开单词本、退出）
- 中文界面，简洁深色风格

**服务端（Fastify + TypeScript + SQLite）**

- 注册 / 登录（用户名或邮箱）、JWT 鉴权、zod 请求校验、基础限流
- 单词幂等入库：同一用户同一单词只调用一次 AI
- AI 失败返回 502 且不落库
- AI 调用抽象为 `DefinitionProvider` 接口，换供应商只改适配器
- SQLite 迁移脚本、健康检查、Dockerfile / docker-compose、中文部署文档

## 架构

```
┌────────────────────────── Windows 桌面（Electron） ──────────────────────────┐
│  Renderer (React)                     Main Process                            │
│  FloatApp / LibraryApp  ── IPC ──▶    AppController                           │
│  AuthForm / WordsPanel                ├─ TokenStore（safeStorage 加密 JWT）    │
│  SettingsPanel                        ├─ SettingsStore（settings.json）       │
│                                       ├─ ServerApi（fetch + Bearer token）    │
│                                       └─ WindowManager（窗口/托盘/全局快捷键） │
└──────────────────────────────────────────┬───────────────────────────────────┘
                                           │ HTTPS / JSON
                                           ▼
┌────────────────────────── 服务端（Fastify，用户自部署） ──────────────────────┐
│  /api/auth/*  ──▶ AuthService ──▶ users（SQLite）                             │
│  /api/words/* ──▶ WordService ─┬▶ words（UNIQUE(user_id, normalized_word)）   │
│                                └▶ DefinitionProvider（接口）                  │
│                                        └─ OpenAICompatibleProvider ──▶ AI     │
└───────────────────────────────────────────────────────────────────────────────┘
```

关键边界：

- **AI Key 只在服务端**。桌面端只访问自己的服务端。
- **JWT 只在主进程**。渲染进程通过 `window.wordfloat` IPC 调用，不接触 token，也不写 localStorage。
- **契约先行**。`packages/contracts` 用 zod 定义服务端请求/响应与单词结构，桌面端复用类型；
  `desktop/src/shared/desktopApi.ts` 定义完整 IPC 接口。
- **幂等**。`POST /api/words` 先查重，命中直接返回；并发撞唯一约束时回查，AI 只调用一次。

## 目录结构

```
wordfloat-phase1/
├─ packages/contracts/          # 两端共享 API 契约（zod schema + 类型）
├─ server/                      # Fastify + better-sqlite3 服务
│  ├─ src/{config,app,index}.ts
│  ├─ src/modules/{auth,words,ai,health}/
│  ├─ migrations/001_init.sql
│  ├─ tests/                    # 鉴权 / 幂等 / AI 失败 3 个定向测试
│  ├─ scripts/mock-ai-server.mjs
│  ├─ scripts/smoke.mjs
│  ├─ Dockerfile / docker-compose.yml / .env.example / README.md
├─ desktop/                     # Electron + React + TypeScript
│  ├─ src/main/                 # 主进程（窗口、托盘、会话、API、IPC）
│  ├─ src/preload/              # contextBridge
│  ├─ src/shared/desktopApi.ts  # IPC 契约
│  ├─ src/renderer/             # React 界面
│  ├─ electron-builder.yml
│  └─ README.md
└─ docs/screenshots/
```

## 快速开始

要求 Node.js >= 20.19（推荐 22 LTS）。仓库使用 npm workspaces，**在根目录安装依赖**：

```bash
npm install
```

### 1. 一键部署服务端（Docker，推荐）

```bash
# Linux / macOS
AI_API_KEY=sk-xxx AI_MODEL=gpt-4o-mini ./server/deploy.sh

# Windows PowerShell
$env:AI_API_KEY="sk-xxx"; $env:AI_MODEL="gpt-4o-mini"; .\server\deploy.ps1
```

脚本会自动生成 `.env` 与随机 `JWT_SECRET`、构建并启动容器、轮询健康检查；首次也可直接运行后
按提示输入 AI Key。日常运维用 `status / logs / restart / update / down`，详见
[`server/README.md`](server/README.md#docker-部署)。

### 2. 本地开发服务端（Mock AI，无需真实 Key）

如果只是想验证链路，用本地 Mock AI：

终端 1：

```bash
npm run mock:ai
```

终端 2：

```bash
# PowerShell
$env:JWT_SECRET="dev-only-secret-change-me-32chars"
$env:AI_BASE_URL="http://127.0.0.1:4010/v1"
$env:AI_API_KEY="mock"
$env:AI_MODEL="mock-model"
npm run dev:server
```

也可以复制 `server/.env.example` 为 `server/.env` 后填写，启动时自动加载。健康检查：
`http://127.0.0.1:3000/api/health`。

### 3. 启动桌面端

```bash
npm run dev:desktop
```

首次启动显示登录/注册引导。注册后输入 `serendipity` 回车，即可看到 AI 释义。
真实使用前在设置页把服务端地址改成你的部署地址，并在服务端配置真实 AI Key。

### 4. 打包 Windows 安装包

```bash
npm run package:win
```

产物：

- `desktop/release/WordFloat-0.1.0-x64.exe`（NSIS 安装包）
- `desktop/release/WordFloat-0.1.0-portable.exe`（绿色便携版）
- `desktop/release/win-unpacked/WordFloat.exe`（免安装目录版）

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run build` | 构建 contracts + server + desktop |
| `npm run test:server` | 服务端定向测试（3 文件 7 用例） |
| `npm run dev:server` | 服务端开发模式（tsx watch） |
| `npm run dev:desktop` | 桌面端开发模式（electron-vite） |
| `npm run mock:ai` | 本地 OpenAI 兼容 Mock（端口 4010） |
| `npm run smoke:server` | 服务端全链路冒烟（需服务已启动） |
| `npm run package:win` | electron-builder 打包 NSIS + portable |
| `./server/deploy.sh` | 服务端一键 Docker 部署（Linux/macOS） |
| `npm run deploy:server` | 服务端一键 Docker 部署（Windows PowerShell） |

服务端详细说明（环境变量、API 契约、Docker、Nginx 反代）见
[`server/README.md`](server/README.md)；桌面端结构见 [`desktop/README.md`](desktop/README.md)。

## 验证记录

验证时间：2026-12-09。环境：Windows 10 19045 x64，Node.js 24.22.2，npm 12.2.1，Electron 45.6.2。

### 已验证

**1. 构建通过**

```text
$ npm run build
build:contracts  tsc -p tsconfig.json        ✓
server           tsc -p tsconfig.json        ✓
desktop          tsc --noEmit x2 + electron-vite build
  out/main/index.js      22.45 kB
  out/preload/index.js    2.51 kB
  out/renderer/index.html + assets
```

**2. 定向测试通过**

```text
$ npm run test:server
Test Files  3 passed (3)
Tests       7 passed (7)
Duration    1.17s
```

覆盖：注册/登录（用户名与邮箱）、重复注册 409、错误密码 401、无 token/伪造 token 401、
重复加词幂等（AI 只调用 1 次）、用户数据隔离、列表/搜索/详情/删除、AI 失败 502 且不落库、重试成功。

**3. 服务端本地全链路（Mock AI）**

```text
$ BASE_URL=http://127.0.0.1:3100 CHECK_AI_STATS=1 node server/scripts/smoke.mjs
✓ 健康检查: wordfloat-server
✓ 注册: smoke_xxx
✓ 登录: user id=1
✓ 加词: id=1, meanings=2
✓ 重复加词: 命中已有记录，未新建
✓ AI 调用次数: 新增 1 次（重复加词未调用）
✓ 列表: total=1, brief=（mock）serendipity 的名词释义
✓ 详情: phonetic=/serendipity/
✓ 删除: id=1
✓ 删除后列表: total=0
全部冒烟步骤通过。
```

**4. AI 失败处理（真实 HTTP 链路）**

```text
POST /api/words {"word":"zzfail"}
→ 502 {"error":{"code":"AI_UPSTREAM_ERROR","message":"生成释义失败：AI 服务返回 HTTP 500..."}}
失败后列表 total: 0
```

**5. 桌面端 UI 冒烟（electron-vite dev + CDP 自动化）**

在真实 Electron 窗口中完成：

- 未登录登录引导 → 通过「注册」表单创建账号
- 输入 `serendipity` 回车 → 窗口从 120 展开到 440，展示 mock 释义、例句、记忆提示
- 隐藏后通过 IPC 重新显示，窗口仍保持 440（修复了 Windows 隐藏期间尺寸回退）
- 打开单词本窗口 → 显示「共 1 个单词 · 最近同步 16:08:56」
- 切换到设置页 → 服务端地址、快捷键、失焦隐藏、开机自启、退出登录均渲染正常
- 截图见 [`docs/screenshots/`](docs/screenshots/)

**6. JWT 加密落盘**

登录后检查 `%APPDATA%\@wordfloat\desktop\session.enc`：

```text
size: 419 bytes
contains JWT marker eyJ: False
{"encryptedToken":"djEwiIZo7JAMVkYqzuy...","user":{...}}
```

确认 token 不是明文，且渲染进程从未获得 token。

**7. Windows 打包**

```text
$ npm run package:win
• building target=nsis     → release\WordFloat-0.1.0-x64.exe (122 MB)
• building target=portable → release\WordFloat-0.1.0-portable.exe (111 MB)
• release\win-unpacked\WordFloat.exe 已启动，登录引导界面正常渲染
```

安装包已成功构建；`win-unpacked` 版本已实际启动验证。未执行安装/卸载流程。

**8. Docker 配置语法**

```text
$ docker compose -f server/docker-compose.yml config --quiet
compose config ok
```

**9. 一键部署脚本**

```text
$ bash -n server/deploy.sh
bash syntax ok

$ AI_API_KEY=test-key AI_MODEL=gpt-4o-mini DRY_RUN=1 bash server/deploy.sh
[wordfloat] 已自动生成 JWT_SECRET（仅首次）
[wordfloat] AI 配置已就绪：https://api.openai.com/v1 / gpt-4o-mini
[wordfloat] Dry run：将执行 docker compose ... up -d --build

$ .\server\deploy.ps1 up -DryRun
[wordfloat] AI endpoint ready: https://api.openai.com/v1 / gpt-4o-mini
[wordfloat] Dry run: docker compose ... up -d --build
```

脚本已覆盖 `.env` 自动创建、JWT 自动生成、环境变量/交互式 AI Key、`up/update/down/restart/logs/status`
与健康检查轮询。

### 未验证

- **真实 AI Key 调用**：本次全部使用本地 Mock AI，未产生真实模型费用。
- **Docker 镜像构建/运行**：本机 Docker CLI 存在，但 Docker daemon 未运行
  （`dockerDesktopLinuxEngine` 管道不可用），因此未执行 `docker compose build/up`；
  一键部署脚本的 Docker 部分只做了 dry-run，真实拉起容器需在启用 Docker 的机器上验证。
- **NSIS 安装包的实际安装/卸载**：安装包已生成，但未在干净机器上执行安装流程。
- **Nginx 反向代理与真实云服务器部署**：仅提供配置示例。
- **全局快捷键 `Ctrl+Alt+W`**：在本机注册失败（组合键被其他程序占用），日志输出
  `全局快捷键注册失败`；更换组合键的逻辑已实现，但未在本机成功验证一次注册。
  这是环境占用而非代码错误，干净环境中通常可用。

## 设计说明

- **为什么选 Fastify**：插件作用域、结构化日志、统一错误处理和限流接入比 Express 更内聚；
  本项目需要清晰的鉴权边界和统一错误响应，Fastify 的钩子/插件模型更合适。
- **Provider 抽象**：`DefinitionProvider` 只有 `generate(word)`；`OpenAICompatibleProvider`
  负责 `/chat/completions`、超时、JSON 提取与 schema 校验。业务层没有任何供应商判断。
- **AI 输出校验**：模型返回的 JSON 会先经过 `wordDefinitionSchema` 校验，结构不符按 502 处理。
- **失败语义**：AI 失败不写库；桌面端保留输入并显示服务端错误文案，错误卡片提供重试。
- **安全**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；生产模式注入
  CSP；主进程只允许本地页面导航；token 加密存储。

## 已知限制与建议下一步

1. **快捷键占用**：默认 `Ctrl+Alt+W` 若被占用，设置页保存时会返回明确错误并保留旧快捷键；
   建议下一步在设置中提供「自动选择可用组合键」。
2. **AI 成本与延迟**：每次新词调用一次模型；可增加服务端缓存/全站共享词库，但需处理版权与隐私。
3. **离线能力**：桌面端未缓存词库，断网时只能查看当前结果；可增加本地只读缓存。
4. **登录安全**：当前只有 access token，无刷新 token/设备管理；建议增加 refresh token 与吊销列表。
5. **Docker/真实部署**：代码与配置已就绪，但需在启用 Docker 的机器或云服务器上做一次实际构建、
   反向代理与 HTTPS 验证。
6. **自动化测试**：只保留三个定向服务端测试；桌面端目前靠手动/CDP 冒烟，未引入 E2E 测试框架。