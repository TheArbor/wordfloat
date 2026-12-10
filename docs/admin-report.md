# 用户管理与 Web 管理后台交付报告

## 交付范围

服务端内建同域 `/admin` 管理后台（React + Vite + TS，`admin-web/` 构建产物由
`@fastify/static` 下发），桌面端不新增管理页。包含用户管理、分组、审计日志、HttpOnly cookie
会话 + CSRF、登录锁定、临时密码改密。**未 commit、未 push，未修改 `server/.env`。**

## 改动文件

### contracts

- `packages/contracts/src/admin.ts`（新增）：admin session / user / group / audit 契约
- `packages/contracts/src/auth.ts`：User 增加 role/status/mustChangePassword；authResponse 增加
  mustChangePassword；新增改密请求/响应
- `packages/contracts/src/index.ts`、`error.ts`：导出与新增错误码
- `packages/contracts/src/word.ts`：保持学习功能字段

### server

- `server/migrations/003_admin.sql`（新增）：
  - users 增加 role/status/group_id/last_login_at/must_change_password
  - groups、admin_audit_log
  - 已有库无 admin 时提升 id 最小用户为 admin
- `server/src/modules/auth/`
  - `authService.ts`：首个用户 admin、禁用登录 403、last_login_at、改密
  - `authRoutes.ts`：登录/注册返回 mustChangePassword
  - `passwordRoutes.ts`（新增）：Bearer 或后台 cookie 改密（cookie 路径校验 CSRF）
  - `userRepository.ts`：角色/状态/改密/最后登录/提权
  - `tokens.ts`：access token 增加 tokenType，避免与 admin cookie token 混用
- `server/src/modules/admin/`（新增）
  - `adminUserRepository.ts`、`groupRepository.ts`、`auditRepository.ts`
  - `adminService.ts`：用户/分组/审计业务与自锁/最后 admin 保护
  - `adminSessionService.ts`：cookie JWT、CSRF、登录失败锁定
  - `adminRoutes.ts`：后台会话与全部管理接口
- `server/src/app.ts`：cookie 插件、admin 依赖、密码路由、admin 路由、`/admin` 静态托管
- `server/src/config.ts`：ADMIN_USERNAME / ADMIN_COOKIE_SECURE / ADMIN_SESSION_HOURS
- `server/.env.example`、`server/Dockerfile`、`server/README.md`
- `server/tests/admin.test.ts`（新增）

### admin-web

- 新增 `admin-web/`：Vite + React + TS，`base=/admin/`
  - 登录、用户列表（搜索/角色/状态/分组/分页/启用禁用/改角色/分配分组/重置密码/删除）
  - 分组管理、审计日志
  - 临时密码强制改密 banner
  - 普通 CSS 深色风格
- `admin-web/README.md`

### desktop（仅最小改密提示，不动窗口/托盘/悬浮逻辑）

- `desktop/src/shared/desktopApi.ts`：changePassword IPC
- `desktop/src/main/serverApi.ts`、`appController.ts`、`ipc.ts`、`preload/index.ts`
- `desktop/src/renderer/src/components/PasswordChangeForm.tsx`（新增）
- `desktop/src/renderer/src/components/FloatApp.tsx`：mustChangePassword 时显示改密表单

### docs

- `README.md`、`server/README.md`、`admin-web/README.md`
- `docs/screenshots/admin-login.png`

## 验证

环境：Windows 10 19045，Node 24.22.2，npm 12.2.1。

### 构建

```text
$ npm run build
contracts ✓
admin-web tsc + vite build ✓ (dist ~239 kB JS)
server tsc ✓
desktop tsc --noEmit x2 + electron-vite build ✓
```

### 服务端测试

```text
$ npm run test:server
Test Files  11 passed (11)
Tests       32 passed (32)
```

新增覆盖：非 admin 后台登录 403、普通用户 Bearer 后台 403、不能修改自己角色/状态、不能删除自己、
最后一个 admin 降级/删除 409、禁用用户登录 403、重置密码后 mustChangePassword、Bearer 与
cookie+CSRF 改密、分组 CRUD/成员数、审计日志写入。

### 真实 HTTP 全链路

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

### 静态托管与页面

```text
GET /admin  → 302 /admin/
GET /admin/ → 200，包含 <div id="root">
GET /admin/assets/*.js → 200
```

管理后台登录页已用 headless Chrome 截图确认渲染正常：
`docs/screenshots/admin-login.png`。

### 迁移

在已有 001 数据（2 个用户、无 admin）的 SQLite 上执行 002 + 003：

```text
applied=002_study.sql,003_admin.sql
oldest → admin, second → user
```

### Docker

当前镜像构建成功；临时环境变量启动容器后：

```text
health=ok admin=200
```

## 未验证

- 真实云服务器部署、HTTPS、`ADMIN_COOKIE_SECURE=true`、Nginx 下 `/admin` 反代及 cookie 行为。
- 管理后台浏览器端完整 E2E（用户/分组/审计交互）；已做构建、静态托管、登录页截图与 HTTP 全链路。
- 管理员重置密码后，在真实 Electron 窗口中完整走“临时密码登录 → 强制改密”的 UI 流程
  （代码与构建已通过，服务端测试覆盖改密接口）。
- 真实生产数据量下的分页/审计性能。