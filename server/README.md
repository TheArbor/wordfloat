# WordFloat 服务端

英语生词悬浮窗的云端生词本服务：账号、JWT 鉴权、单词入库、AI 释义生成与 SQLite 存储。
**桌面端不持有 AI Key**，所有模型调用都发生在服务端。

## 技术选型

- **Fastify 5**：相比 Express 内置 schema 管线、结构化日志、插件作用域与性能更好；本项目的限流、错误处理用插件/钩子表达更集中。Express 更“无结构”，在需要明确鉴权边界与统一错误格式时收益不大。
- **better-sqlite3**：同步 API 简单直接，单文件零运维；配合 WAL 足以支撑个人/小团队使用，Docker 单容器即可部署。
- **zod**：请求体与 AI 输出都用同一套 schema 校验，契约定义在 `packages/contracts`，桌面端复用类型。
- **AI Provider 接口**：业务层只依赖 `DefinitionProvider`，换供应商只新增适配器，不写 `if (provider === ...)` 分支。

## 目录结构

```
server/
├─ src/
│  ├─ index.ts                  # 启动入口（dotenv → 配置 → 建库 → 监听）
│  ├─ app.ts                    # Fastify 组装与依赖注入
│  ├─ config.ts                 # 环境变量 zod 校验 → AppConfig
│  ├─ db/database.ts            # SQLite 连接 + 迁移器
│  ├─ lib/errors.ts             # AppError / parseWith / 唯一约束识别
│  ├─ modules/
│  │  ├─ auth/                  # 用户仓库、注册登录、JWT、鉴权中间件、路由
│  │  ├─ words/                 # 单词仓库、幂等入库服务、路由
│  │  ├─ ai/                    # DefinitionProvider 接口 + OpenAI 兼容适配器
│  │  └─ health/                # 健康检查
│  └─ scripts/migrate-cli.ts
├─ tests/                       # 鉴权 / 幂等 / AI 失败三个定向测试
├─ migrations/001_init.sql
├─ scripts/mock-ai-server.mjs   # 本地 OpenAI 兼容 Mock（无需真实 Key）
├─ scripts/smoke.mjs            # 注册→登录→加词→列表→详情→删除
├─ Dockerfile
├─ docker-compose.yml
└─ .env.example
```

## 环境变量

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `PORT` | 否 | `3000` | 服务端口 |
| `HOST` | 否 | `0.0.0.0` | 监听地址 |
| `DATABASE_PATH` | 否 | `./data/wordfloat.db` | SQLite 文件路径，目录会自动创建 |
| `JWT_SECRET` | 是 | - | 至少 16 字符，生产务必随机长串 |
| `JWT_EXPIRES_IN` | 否 | `7d` | JWT 有效期 |
| `AI_BASE_URL` | 是 | - | OpenAI 兼容地址，如 `https://api.openai.com/v1` |
| `AI_API_KEY` | 是 | - | 模型 Key，仅保存在服务端 |
| `AI_MODEL` | 是 | - | 模型名，如 `gpt-4o-mini` |
| `AI_TIMEOUT_MS` | 否 | `30000` | AI 请求超时 |
| `LOG_LEVEL` | 否 | `info` | pino 日志级别 |
| `RATE_LIMIT_MAX` | 否 | `120` | 每 IP 每窗口最大请求数 |
| `RATE_LIMIT_WINDOW_MS` | 否 | `60000` | 限流窗口毫秒数 |

生成 JWT 密钥：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## 本地运行

要求 Node.js >= 20.19（推荐 22 LTS）。仓库使用 npm workspaces，**请在仓库根目录安装依赖**。

```bash
npm install
cp server/.env.example server/.env   # Windows PowerShell: Copy-Item server/.env.example server/.env
# 编辑 server/.env，至少填写 JWT_SECRET、AI_BASE_URL、AI_API_KEY、AI_MODEL
npm run build:contracts
npm run dev -w @wordfloat/server
```

启动时自动执行 `migrations/*.sql`，无需手动建表。健康检查：

```bash
curl http://127.0.0.1:3000/api/health
# {"status":"ok","service":"wordfloat-server","time":"...","uptimeSeconds":1}
```

手动迁移（可选）：

```bash
npm run migrate -w @wordfloat/server
```

## 用本地 Mock AI 跑通全链路（无需真实 Key）

`scripts/mock-ai-server.mjs` 实现了最小 OpenAI Chat Completions 响应，并统计调用次数，
可验证「重复添加同一单词不会重复调用 AI」。

终端 1：

```bash
npm run mock:ai
# [mock-ai] 已启动：http://127.0.0.1:4010/v1（统计接口 /__stats）
```

终端 2（PowerShell）：

```powershell
$env:PORT="3000"
$env:DATABASE_PATH="./server/data/dev.db"
$env:JWT_SECRET="dev-only-secret-change-me-32chars"
$env:AI_BASE_URL="http://127.0.0.1:4010/v1"
$env:AI_API_KEY="mock"
$env:AI_MODEL="mock-model"
npm run dev -w @wordfloat/server
```

或者直接在 `server/.env` 里指向 mock。随后跑冒烟脚本：

```bash
# PowerShell
$env:BASE_URL="http://127.0.0.1:3000"; $env:CHECK_AI_STATS="1"; node server/scripts/smoke.mjs
# bash
BASE_URL=http://127.0.0.1:3000 CHECK_AI_STATS=1 node server/scripts/smoke.mjs
```

Mock 对单词 `zzfail` 返回 HTTP 500，可用于手工验证失败处理：

```bash
curl -X POST http://127.0.0.1:3000/api/words \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"word":"zzfail"}'
# 502 {"error":{"code":"AI_UPSTREAM_ERROR","message":"生成释义失败：..."}}
```

## 使用真实 AI Key

把 `.env` 中的 `AI_BASE_URL / AI_API_KEY / AI_MODEL` 换成你的服务即可，代码不做供应商分支：

```dotenv
# OpenAI
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini

# 任意 OpenAI 兼容中转
AI_BASE_URL=https://your-proxy.example.com/v1
AI_MODEL=deepseek-chat
```

验证真实调用：

```bash
TOKEN=...  # 登录接口返回的 token
curl -X POST http://127.0.0.1:3000/api/words \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"word":"resilient"}'
```

> 说明：本次交付的验证使用本地 Mock AI，未使用真实 Key 发起计费调用。

## API 契约

所有响应 JSON；非 2xx 统一为：

```json
{ "error": { "code": "AUTH_INVALID", "message": "用户名/邮箱或密码不正确", "details": null } }
```

鉴权：除注册/登录/健康检查外，均需 `Authorization: Bearer <JWT>`。

| 方法 | 路径 | 请求 | 成功响应 |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | `{ username, email, password }` | `201 { token, user }` |
| POST | `/api/auth/login` | `{ identifier, password }`（用户名或邮箱） | `200 { token, user }` |
| GET | `/api/words?q=&page=1&size=20` | 查询参数 | `200 { items, page, size, total, totalPages, serverTime }` |
| POST | `/api/words` | `{ word }` | 新词 `201 { word, created:true }`；已存在 `200 { word, created:false }` |
| GET | `/api/words/:id` | - | `200 WordRecord` |
| DELETE | `/api/words/:id` | - | `200 { deleted:true, id }` |
| GET | `/api/health` | - | `200 { status:"ok", service, time, uptimeSeconds }` |

`WordRecord`：

```json
{
  "id": 1,
  "word": "serendipity",
  "phonetic": "/ˌserənˈdɪpəti/",
  "meanings": [{ "partOfSpeech": "n.", "translation": "意外发现美好事物的运气" }],
  "examples": [{ "en": "It was pure serendipity.", "zh": "那纯属机缘巧合。" }],
  "mnemonic": "serene + dip：平静地偶遇惊喜",
  "createdAt": "2026-12-09T08:00:00.000Z"
}
```

错误码：`VALIDATION_ERROR`、`BAD_REQUEST`、`AUTH_REQUIRED`、`AUTH_INVALID`、`AUTH_CONFLICT`、
`WORD_NOT_FOUND`、`AI_UPSTREAM_ERROR`、`RATE_LIMITED`、`NOT_FOUND`、`INTERNAL_ERROR`。

### 幂等与失败语义

- 单词按 `(user_id, normalized_word)` 唯一；大小写/首尾空白归一化。
- 已存在直接返回，不调用 AI；并发插入撞唯一约束时回查已有记录。
- AI 失败返回 `502 AI_UPSTREAM_ERROR`，**不落库**；客户端保留输入并重试。
- 列表、详情、删除都带 `user_id` 条件，用户之间完全隔离。

## Docker 部署

### 一键部署（推荐）

脚本会自动完成：检查 Docker → 创建 `.env` → 生成随机 `JWT_SECRET` → 校验 AI 配置 →
`docker compose up -d --build` → 轮询 `/api/health` 并打印状态。

Linux / macOS：

```bash
chmod +x server/deploy.sh

# 方式一：环境变量传入 AI 配置
AI_API_KEY=sk-xxx AI_MODEL=gpt-4o-mini ./server/deploy.sh

# 方式二：直接运行，首次会交互式要求输入 AI Key
./server/deploy.sh
```

Windows PowerShell：

```powershell
# 方式一：环境变量传入
$env:AI_API_KEY="sk-xxx"; $env:AI_MODEL="gpt-4o-mini"; .\server\deploy.ps1

# 方式二：直接运行，首次会交互式要求输入 AI Key
powershell -ExecutionPolicy Bypass -File server\deploy.ps1

# 或使用 npm 脚本
npm run deploy:server
```

日常运维：

```bash
./server/deploy.sh status     # 容器状态 + 健康检查
./server/deploy.sh logs       # 跟踪日志
./server/deploy.sh restart    # 重启
./server/deploy.sh update     # 重新构建并滚动更新
./server/deploy.sh down       # 停止容器（保留数据卷）
```

只想检查配置、不执行 docker 命令时加 `--dry-run`（PowerShell 为 `-DryRun`）。

> 脚本只会在缺少 Docker / Compose / daemon 时失败，不会执行 `down -v`，数据卷 `wordfloat-data` 始终保留。
> 如果使用云服务器，记得在安全组放行端口，或只监听本机并由 Nginx 反代（见下文）。

### 手动部署

```bash
cd server
cp .env.example .env        # 填好 JWT_SECRET 与 AI 配置
docker compose up -d --build
docker compose logs -f
```

- 构建上下文是仓库根目录（服务端依赖 `packages/contracts` 工作区）。
- SQLite 数据保存在命名卷 `wordfloat-data`，容器重建不丢。
- 服务只暴露 3000，建议前面挂 Nginx 并启用 HTTPS。
- 健康检查：`GET /api/health`。

## Nginx 反向代理示例

```nginx
server {
    listen 80;
    server_name word.example.com;

    location /api/ {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

用 certbot 申请证书后，把 `listen 80` 改成 `listen 443 ssl` 并补充证书路径即可。
桌面端设置里的服务端地址填 `https://word.example.com`。

## 验证命令

```bash
npm run build -w @wordfloat/server   # tsc 构建
npm test -w @wordfloat/server        # vitest 定向测试（3 个文件 7 个用例）
node server/scripts/smoke.mjs        # 需服务与 mock AI 已启动
```

## 安全建议

- 生产环境必须使用强随机 `JWT_SECRET` 与 HTTPS。
- AI Key 只放在服务端环境变量，绝不写入桌面端或前端代码。
- 对外部署时按需收紧 `RATE_LIMIT_MAX`，并定期备份 `wordfloat.db`（含 `-wal` 文件）。
- JWT 有效期默认 7 天；需要强制下线时轮换 `JWT_SECRET`。