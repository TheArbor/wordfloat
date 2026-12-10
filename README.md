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
- **AI 辅助学习窗口**：5 句 + 2 篇短文组卷、逐篇翻译、一次批改、掌握进度与证据展示
- 单词本按「未掌握 / 已掌握」筛选；悬浮窗释义卡片标注掌握状态
- 账号注册 / 登录；JWT 由主进程 `safeStorage` 加密落盘，渲染进程拿不到 token
- 临时密码登录后提示并引导修改密码
- 设置：服务端地址、全局快捷键、失焦自动隐藏、开机自启
- **设置 → AI**：当前生效模型、模型选择、自配供应商、连接测试、导入模型、版本化免责声明
- 托盘图标与菜单（显示/隐藏、打开单词本、退出）
- 中文界面，简洁深色风格

**服务端（Fastify + TypeScript + SQLite）**

- 注册 / 登录（用户名或邮箱）、JWT 鉴权、zod 请求校验、基础限流
- 单词幂等入库：同一用户同一单词只调用一次 AI
- AI 失败返回 502 且不落库
- AI 调用抽象为 `DefinitionProvider` 接口，换供应商只改适配器
- **学习功能**：NewsSource / StudyMaterialProvider / TranslationGrader 三组接口，均有 OpenAI 兼容与 mock 实现
- 掌握度状态机独立模块：连续两次 correct 才 mastered，半对/错清零回退，已掌握词 10% 抽检
- 证据校验：evidence 去空白后必须是用户译文的子串，否则记为 unverified 且不计 streak
- **同域 Web 管理后台 `/admin`**：用户管理、分组、审计日志、HttpOnly cookie + CSRF、登录锁定
- **用户管理增强**：新增用户（一次性临时密码）、完整用户详情、强制下线、软删除、
  批量启用/禁用/改分组、分组成员与迁移删除、CSV 导出。
- **模型与供应商配置**：平台/用户供应商、AES-256-GCM Key 加密、分组模型授权、统一默认模型解析
- SQLite 迁移脚本、健康检查、Dockerfile / docker-compose、中文部署文档

## 架构

```
┌────────────────────────── Windows 桌面（Electron） ──────────────────────────┐
│  Renderer (React)                     Main Process                            │
│  FloatApp / LibraryApp  ── IPC ──▶    AppController                           │
│  StudyApp / AuthForm / WordsPanel     ├─ TokenStore（safeStorage 加密 JWT）    │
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
│  /api/study/* ──▶ StudyService ─┬▶ NewsService ──▶ RssNewsSource（国内英文源） │
│                                 ├▶ StudyMaterialProvider（接口）              │
│                                 ├▶ TranslationGrader（接口）                  │
│                                 ├▶ wordMastery（唯一状态机）                  │
│                                 └▶ study_* / word_judgments / news_items     │
│  /api/admin/* ──▶ AdminService / AdminSessionService（cookie + CSRF）          │
│  /api/ai/*    ──▶ AiCatalogService ──▶ ModelResolver ──▶ providers/models     │
│  /api/admin/ai/* ─▶ 平台供应商/模型/分组授权/用户供应商                       │
│  /admin/*     ──▶ @fastify/static ──▶ admin-web/dist                          │
└───────────────────────────────────────────────────────────────────────────────┘
```

AI 调用的唯一解析入口是 `ModelResolver.resolveForUser(userId)`：自配默认模型优先，
否则回落到分组授权的平台模型（平台默认优先），都没有则明确报错；不存在静默 mock 回退。

管理后台单独放在 `admin-web/`（React + Vite + TS），构建产物由同一 Fastify 服务在 `/admin`
下托管；桌面端不增加管理页。

关键边界：

- **AI Key 只在服务端**。桌面端只访问自己的服务端。
- **JWT 只在主进程**。渲染进程通过 `window.wordfloat` IPC 调用，不接触 token，也不写 localStorage。
- **契约先行**。`packages/contracts` 用 zod 定义服务端请求/响应与单词结构，桌面端复用类型；
  `desktop/src/shared/desktopApi.ts` 定义完整 IPC 接口。
- **幂等**。`POST /api/words` 先查重，命中直接返回；并发撞唯一约束时回查，AI 只调用一次。

## AI 辅助学习

一轮学习包含 **5 个句子 + 2 篇短文**（每篇 100–140 词），目标词共 20 个，来自未掌握词库
（开始一轮要求未掌握词 ≥ 30 个）。已掌握词每轮按 10% 概率抽检，抽检错误会退回 learning。

掌握规则：

- `correct`：连续正确 +1；连续 2 次 → `mastered`
- `partial` / `wrong`：streak 清零；已掌握词退回 `learning`
- `unverified`：evidence 去空白后不是用户译文子串，状态和 streak 不变

材料与批改链路：

1. `NewsSource` 从 CGTN / Global Times 等国内可访问英文源的 RSS 读取摘要（只存标题、摘要、
   链接、来源、发布时间，缓存 24 小时）。
2. `StudyMaterialProvider` 基于摘要与指定目标词生成 7 篇材料。
3. 服务端确定性校验：目标词必须真实出现、短文 100–140 词、目标词密度 3%–6%、来源 URL 匹配；
   不通过重试 1 次，仍不通过返回 `STUDY_MATERIAL_INVALID`，不静默降级。
4. `TranslationGrader` 逐词返回 verdict / evidence / correction；服务端校验 evidence 后交给
   `wordMastery` 状态机更新掌握度。

本地无真实 AI Key 时可设 `STUDY_PROVIDER_MODE=mock`，使用确定性 mock 新闻/材料/批改跑通整轮。
真实 RSS 默认配置见 `server/.env.example` 的 `NEWS_RSS_FEEDS`。

## 管理后台

服务端内建同域管理后台，不新增独立服务：

```bash
npm run build:admin-web      # 构建 admin-web/dist
npm run dev:admin            # 可选：Vite 开发服务器（5175，代理 /api 到 3000）
npm run build                # 一次构建 contracts/server/desktop/admin-web
```

启动服务后访问 `http://127.0.0.1:3000/admin`（会跳转到 `/admin/`）。

- 首个注册用户自动成为 admin；升级已有库时迁移会把 id 最小的用户提升为 admin；
  `ADMIN_USERNAME` 指定的用户名在服务启动时也会被提权。
- 后台使用 HttpOnly + SameSite=Lax cookie，与桌面端 Bearer JWT 互不影响；写操作必须携带
  `X-CSRF-Token`。
- 连续登录失败 5 次锁定 15 分钟。
- 硬保护：不能修改自己的角色/状态、不能删除自己、不能降级/禁用/删除最后一个 admin（409）。
- 用户创建：用户名 + 邮箱 + 角色 + 可选分组；不填初始密码时生成一次性临时密码（仅返回一次），
  所有新建用户 `must_change_password=1`，首次登录必须改密。
- 用户列表：用户名/邮箱/ID 搜索，角色/状态/分组/注册时间范围/是否自配 AI 供应商筛选，
  按注册时间/最后登录/词条数排序；列含词条数与已掌握数；支持批量启用/禁用/改分组（写审计）。
- 用户详情：可改用户名/邮箱/备注；只读展示词条/已掌握/学习轮次/最近学习/最后登录/注册时间，
  以及 AI 配置概览（平台/自配 + 名称 + Key 掩码，不回明文）。
- 安全：JWT 携带 `token_version`，重置密码/强制下线/禁用/改角色会自增，旧 token 立即 401；
  后台会话同样校验。软删除写入 `deleted_at` 并禁用，登录返回 403，默认列表隐藏，
  可用 `includeDeleted=true` 查看；数据保留，不提供硬删除接口。
- CSV 导出：ID/用户名/邮箱/角色/状态/分组/词条数/注册时间/最后登录，不含密码与 Key；
  导入未实现。
- 用户/分组/审计日志页面；重置密码只显示一次临时密码，并强制用户下次改密。
- 分组：成员列表、批量移出成员；删除非空分组必须显式指定迁移目标分组，并显示
  成员数与可用模型数。
- 「AI 管理」页：平台供应商/模型增删改、启用/平台默认、分组授权矩阵、用户供应商只读与禁用。

![管理后台登录](docs/screenshots/admin-login.png)

## 模型与供应商

平台模型按分组授权给用户；用户也可以添加自己的供应商（先同意版本化免责声明）。
一个用户只有一个统一默认模型，所有查词/学习/批改都通过同一个 `ModelResolver.resolveForUser`。

- **Key 安全**：AES-256-GCM 加密入库；优先 `CREDENTIALS_KEY`（base64 32 字节），未配置时
  自动在 `DATABASE_PATH` 同目录生成 `credentials.key` 并在启动日志提示。接口只返回 keyHint。
- **解析顺序**：用户选中的自配默认模型 → 分组授权的平台模型（平台默认优先）→ 明确报错
  `AI_MODEL_NOT_CONFIGURED`；不会静默回退 mock 或其他模型。
- **环境变量引导**：`providers` 表为空时，服务端用 `AI_BASE_URL/AI_API_KEY/AI_MODEL` 自动创建
  一个平台引导供应商与模型；之后全部由数据库管理。
- **用户接口**：`/api/ai/providers*`、`/api/ai/models`、`/api/ai/settings`、`/api/ai/consent`。
- **管理接口**：`/api/admin/ai/providers*`、`/api/admin/ai/models*`、`/api/admin/ai/user-providers*`、
  `/api/admin/groups/:id/models`。

桌面端在「设置 → AI」管理当前模型、供应商、测试连接、导入模型和免责声明；
admin-web 的「AI 管理」页管理平台供应商/模型、分组授权矩阵和用户供应商。

## 目录结构

```
wordfloat-phase1/
├─ packages/contracts/          # 两端共享 API 契约（zod schema + 类型）
├─ server/                      # Fastify + better-sqlite3 服务
│  ├─ src/{config,app,index}.ts
│  ├─ src/modules/{auth,words,ai,aiConfig,news,study,admin,health}/
│  ├─ migrations/001_init.sql, 002_study.sql, 003_admin.sql, 004_ai_config.sql,
│  │             005_user_management.sql
│  ├─ tests/                    # 鉴权/幂等/AI/学习/管理后台/RSS 定向测试
│  ├─ scripts/mock-ai-server.mjs、smoke.mjs、admin-smoke.mjs、admin-users-smoke.mjs、ai-smoke.mjs
│  ├─ Dockerfile / docker-compose.yml / .env.example / README.md
├─ desktop/                     # Electron + React + TypeScript
│  ├─ src/main/                 # 主进程（窗口、托盘、会话、API、IPC）
│  ├─ src/preload/              # contextBridge
│  ├─ src/shared/desktopApi.ts  # IPC 契约
│  ├─ src/renderer/             # React 界面（Float / Library / Study）
│  ├─ electron-builder.yml
│  └─ README.md
├─ admin-web/                   # 同域管理后台（React + Vite + TS）
│  ├─ src/App.tsx               # 登录 / 用户 / 分组 / 审计
│  └─ dist/                     # 由服务端 /admin 托管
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
| `npm run build` | 构建 contracts + admin-web + server + desktop |
| `npm run test:server` | 服务端定向测试（11 文件 35 用例） |
| `npm run dev:server` | 服务端开发模式（tsx watch） |
| `npm run dev:desktop` | 桌面端开发模式（electron-vite） |
| `npm run dev:admin` | 管理后台 Vite 开发服务器（5175） |
| `npm run build:admin-web` | 只构建管理后台产物 |
| `npm run mock:ai` | 本地 OpenAI 兼容 Mock（端口 4010） |
| `npm run smoke:server` | 服务端全链路冒烟（需服务已启动） |
| `npm run smoke:admin` | 管理后台 HTTP 全链路冒烟（需空库服务已启动） |
| `npm run smoke:admin-users` | 用户管理全链路冒烟（新增/下线/软删除/导出，需空库服务已启动） |
| `npm run smoke:ai` | 模型/供应商 HTTP 全链路冒烟（需空库 + mock AI） |
| `npm run package:win` | electron-builder 打包 NSIS + portable |
| `./server/deploy.sh` | 服务端一键 Docker 部署（Linux/macOS） |
| `npm run deploy:server` | 服务端一键 Docker 部署（Windows PowerShell） |

服务端详细说明（环境变量、API 契约、Docker、Nginx 反代）见
[`server/README.md`](server/README.md)；桌面端结构见 [`desktop/README.md`](desktop/README.md)；
管理后台见 [`admin-web/README.md`](admin-web/README.md)。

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
Test Files  11 passed (11)
Tests       32 passed (32)
Duration    2.20s
```

覆盖：鉴权、幂等、AI 失败、学习材料/evidence/状态机/RSS、管理后台用户/分组/审计/CSRF/最后一个 admin 等。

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

**10. AI 辅助学习**

```text
$ npm run test:server
Test Files  11 passed (11)
Tests       32 passed (32)
```

覆盖并通过：

- 连续两轮全对 → 20 个目标词 mastered，第三轮因未掌握仅剩 10 个返回 409（还差 20 个）
- 半对轮次清零 streak，之后仍需连续两轮 correct 才 mastered
- evidence 不在译文中 → verdict=unverified、verified=false、streak 不变、得分 90
- 材料过短/目标词缺失/来源不一致/目标词被替换 → 校验失败；mock provider 第一次故意不合格时自动重试一次，始终不合格时返回 502 `STUDY_MATERIAL_INVALID`
- RSS fixture 解析、话题过滤与错误 XML 报错

真实 Electron 学习窗口冒烟（服务端用 `STUDY_PROVIDER_MODE=mock`）：

```text
开始面板：全部 30 / 未掌握 30 / 已掌握 0
点击「开始一轮学习」→ 7 篇材料（5 句 + 2 短文），20 个目标词，目标词高亮
填写 7 篇译文 → 提交 → 本轮批改完成，100/100，逐词显示 verdict、证据、正确译法与 1/2 streak
```

真实 RSS 可达性（本机直连）：

```text
$ node -e "...new RssNewsSource({feeds:[CGTN china, CGTN world]}).fetch([],7)..."
items=80
China  | 2026-12-09T02:52:49.000Z | Art exhibition showcases creativity of young people with disabilities | https://news.cgtn.com/...
China  | 2026-12-09T02:29:01.000Z | Airshow China highlights advances in China's military modernization | https://news.cgtn.com/...
World  | 2026-12-09T00:26:42.000Z | Russia warns Japan against deploying hypersonic missiles in Hokkaido | https://news.cgtn.com/...
```

截图见 [`docs/screenshots/study-start.png`](docs/screenshots/study-start.png)、
[`study-workspace.png`](docs/screenshots/study-workspace.png)、
[`study-result.png`](docs/screenshots/study-result.png)。

**11. 用户管理与 Web 管理后台**

```text
$ npm run build
 contracts ✓ / admin-web ✓ / server ✓ / desktop ✓

$ npm run test:server
Test Files  11 passed (11)
Tests       32 passed (32)
```

新增用例覆盖：非 admin 后台登录 403、普通用户 Bearer 访问后台 403、不能修改自己的角色/状态、
不能删除自己、最后一个 admin 降级/删除 409、禁用用户登录 403、重置密码后 mustChangePassword、
改密、分组 CRUD 与成员数、审计日志写入。

真实 HTTP 全链路（空数据库、临时端口 3103）：

```text
$ BASE_URL=http://127.0.0.1:3103 node server/scripts/admin-smoke.mjs
WordFloat 管理后台冒烟：http://127.0.0.1:3103

✓ /admin/ 200 hasRoot=true
✓ 注册 admin_xxx=admin, member_xxx=user
✓ 后台会话 cookie=true csrf=true
✓ 用户列表 total=2
✓ 禁用用户 status=disabled
✓ 被禁用登录 403 AUTH_DISABLED
✓ 建分组 id=1 分配 groupId=1
✓ 审计日志 actions=user.group,group.create,user.status

管理后台 HTTP 全链路通过。
```

服务端同域托管：`GET /admin` → 302 `/admin/`；`GET /admin/` 200；`/admin/assets/*` 200。
管理后台登录页截图见 [`docs/screenshots/admin-login.png`](docs/screenshots/admin-login.png)。

**12. 模型与供应商配置**

```text
$ npm run test:server
Test Files  11 passed (11)
Tests       32 passed (32)
```

新增用例覆盖：AES-256-GCM Key 加密入库且接口不回明文、未同意免责不能添加供应商、
非本人不能修改他人供应商、分组授权生效、解析顺序（自配默认优先 / 平台回落 / 全部不可用报错）。

真实 HTTP 全链路（空库 + 本地 mock OpenAI 上游）：

```text
$ BASE_URL=http://127.0.0.1:3105 MOCK_BASE_URL=http://127.0.0.1:4010 node server/scripts/ai-smoke.mjs
✓ 注册 admin / member
✓ 后台会话
✓ 平台供应商 keyHint=sk-…abcd model=2
✓ 分组授权平台模型并分配用户
✓ 用户可见模型=mock-model
✓ 平台模型查词成功
✓ 自配供应商 keyHint=sk-…wxyz
✓ 自配模型查词成功
✓ 管理员禁用自配后回落平台模型
✓ 全部禁用后查词返回 409 AI_MODEL_NOT_CONFIGURED
✓ 全部禁用后可用模型为空

模型与供应商 HTTP 全链路通过。
```

**13. 用户管理增强（新增 / 详情 / token 失效 / 软删除 / 批量 / CSV）**

```text
$ npm run build
 contracts ✓ / admin-web ✓ / server ✓ / desktop ✓

$ npm run test:server
Test Files  11 passed (11)
Tests       35 passed (35)
```

新增用例覆盖：`token_version` 使旧 token 401、软删除后登录 403、默认列表隐藏软删除用户、
`includeDeleted=true` 可见、编辑用户名/邮箱冲突 409、批量改分组写入 `user.bulk_group` 审计、
分组有成员时删除 409（需先移出或显式迁移）、迁移删除后成员归属正确、CSV 不含密码/Key。

迁移 005 兼容性：在只应用过 001–004 的库上执行迁移，`token_version` / `deleted_at` / `remark`
自动补齐，既有用户保留且默认 `token_version=0`。

真实 HTTP 全链路（空数据库、临时端口 3107）：

```text
$ BASE_URL=http://127.0.0.1:3107 node server/scripts/admin-users-smoke.mjs
✓ admin 注册并登录后台
✓ 新增用户 id=2 tempPassword=wf-Hue…
✓ 临时密码登录，mustChangePassword=true
✓ 改密完成，正常登录
✓ 强制下线后旧 token 返回 401
✓ 编辑邮箱与备注
✓ 批量改分组
✓ 软删除后登录 403
✓ 默认列表隐藏、includeDeleted=true 可见
✓ CSV 导出字段正确且不含密码/Key

用户管理 HTTP 全链路通过。
```

### 未验证

- **真实 AI Key 调用**：本次全部使用本地 Mock AI，未产生真实模型费用；真实模型能否稳定产出
  符合长度/密度/词形约束的 7 篇材料尚未验证（已实现重试与明确报错）。
- **真实部署环境下的 RSS 可达性**：本机可直连 CGTN RSS；部署到国内服务器时仍需确认出口网络、
  频控与 RSS 源长期可用性（默认源可配置）。
- **Docker 部署全链路**：当前版本镜像已成功构建，用临时环境变量启动容器后
  `/api/health` 返回 ok、`/admin/` 返回 200；但未使用真实 `.env`、持久化卷和 Nginx 做完整
  compose 部署验证。
- **NSIS 安装包的实际安装/卸载**：安装包已生成，但未在干净机器上执行安装流程。
- **Nginx 反向代理与真实云服务器部署**：仅提供配置示例；后台 `/admin`、cookie Secure、
  CSRF 在 HTTPS/Nginx 下的行为未做真实环境验证。
- **管理后台浏览器端全流程**：已完成 admin-web 构建、同域静态托管、登录页渲染截图；用户/分组/
  审计/AI 管理页面的前端交互主要通过服务端 HTTP 测试覆盖，未做浏览器端 E2E 自动化。
- **真实供应商 Key 连通**：模型配置全链路使用本地 mock OpenAI 上游；未用真实 OpenAI/中转 Key
  验证计费、限流、模型导入和批处理稳定性。
- **生产密钥运维**：未验证 `CREDENTIALS_KEY` 丢失/轮换流程；生成 `credentials.key` 后必须备份，
  丢失将无法解密已存 Key。
- **桌面设置 AI 页面**：代码与构建通过，未在真实 Electron 窗口中完成添加供应商、滚动免责声明、
  导入模型、切换默认模型的完整 UI 流程。
- **管理后台密码重置后的桌面端提示**：代码与构建已通过，未在真实 Electron 窗口中完整走一次
  “管理员重置 → 临时密码登录 → 强制改密”的 UI 流程。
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
