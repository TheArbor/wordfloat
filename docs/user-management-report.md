# 用户管理增强交付报告

## 交付范围

在既有管理后台之上补全用户全生命周期管理：

- 新增用户（用户名/邮箱/角色/分组/可选初始密码，未填密码生成一次性临时密码）
- 用户列表搜索、筛选、排序、统计列与批量操作
- 用户详情（可编辑资料、只读学习统计、AI 配置概览）
- token 失效（`token_version`）、强制下线、重置密码
- 软删除（`deleted_at`）、默认列表隐藏、登录 403
- 分组：成员列表、批量移出、删除非空分组必须显式迁移
- 用户 CSV 导出（不含密码与 Key）

**未 commit、未 push，未修改 `server/.env`，未改动 `android/`。**

## 改动文件

### contracts

- `packages/contracts/src/auth.ts`：`userSchema` 增加 `tokenVersion`
- `packages/contracts/src/admin.ts`
  - `adminUserSchema` 增加 `remark`/`deletedAt`/`wordCount`/`masteredCount`/`sessionCount`/`lastStudyAt`
  - 新增 `adminUserAiConfigSchema`、`adminUserDetailSchema`
  - `adminUsersQuerySchema` 增加 `createdFrom`/`createdTo`/`hasProvider`/`includeDeleted`/`sort`/`order`
  - 新增 `adminCreateUserRequest/Response`、`adminBulkUsersRequest/Response`、
    `adminForceLogoutResponse`
  - `adminUpdateUserRequestSchema` 支持 `username`/`email`/`remark`
  - `groupSchema` 增加 `modelCount`；新增分组 `groupMemberSchema`、`groupMembersResponseSchema`、
    `removeGroupMembersRequestSchema`、`adminDeleteGroupQuerySchema`

### server

- `server/migrations/005_user_management.sql`（新增）
  - `users.token_version INTEGER NOT NULL DEFAULT 0`
  - `users.deleted_at TEXT`
  - `users.remark TEXT NOT NULL DEFAULT ''`
  - `deleted_at` / `created_at` 索引
- `server/src/modules/auth/tokens.ts`：JWT 写入/读取 `tv`（tokenVersion）
- `server/src/modules/auth/authService.ts`：`authenticateToken` 校验数据库中的
  `token_version`/`status`/`deleted_at`，不一致返回 401
- `server/src/modules/auth/authGuard.ts`：`createAuthGuard(config, authenticate)` 支持注入鉴权函数
- `server/src/modules/auth/userRepository.ts`：`token_version`/`deleted_at`/`remark` 映射，
  新增 `updateProfile`、`bumpTokenVersion`、`softDelete`
- `server/src/modules/auth/passwordRoutes.ts`：Bearer 校验改走 `AuthService.authenticateToken`
- `server/src/modules/words/wordRoutes.ts`、`study/studyRoutes.ts`、`aiConfig/aiRoutes.ts`：
  守卫接入 `AuthService.authenticateToken`
- `server/src/modules/admin/adminSessionService.ts`：后台 cookie JWT 写入并校验 `tv`，
  Bearer 预校验改走 `AuthService`
- `server/src/modules/admin/adminUserRepository.ts`（重写）：列表/导出查询、统计子查询、
  搜索/筛选/排序、`update` 支持资料字段、`countAdmins` 排除软删除
- `server/src/modules/admin/groupRepository.ts`（重写）：成员数/可用模型数、成员列表、
  批量移出、迁移删除事务
- `server/src/modules/admin/adminService.ts`（重写）：新增用户、详情、资料编辑、强制下线、
  软删除、批量操作、CSV 导出、分组成员/迁移删除，审计 `user.create`/`user.profile`/
  `user.force_logout`/`user.delete`/`user.bulk_status`/`user.bulk_group`/`group.members_remove`
- `server/src/modules/admin/adminRoutes.ts`：`GET/POST /api/admin/users`、
  `GET /api/admin/users/export`、`POST /api/admin/users/bulk`、`GET/PATCH/DELETE /api/admin/users/:id`、
  `POST /api/admin/users/:id/force-logout`、分组成员/移出接口、删除分组迁移参数
- `server/src/modules/aiConfig/modelResolver.ts`：新增 `describeForUser`，详情页只返回
  名称与 Key 掩码
- `server/src/app.ts`：守卫注入、`aiOverview` 接线
- `server/tests/admin.test.ts`：新增 3 组用例（创建/token 失效/软删除/CSV/批量/迁移删除）
- `server/scripts/admin-users-smoke.mjs`（新增）
- `server/README.md`

### admin-web

- `admin-web/src/UsersPage.tsx`（新增）：新增用户弹窗、临时密码展示与复制、筛选/排序/分页、
  批量操作、详情弹窗（资料编辑、统计、AI 概览、重置密码/强制下线/启禁用/改角色分组/软删除）
- `admin-web/src/GroupsPage.tsx`（新增）：成员数与可用模型数、成员列表、批量移出、
  删除非空分组必须输入迁移目标
- `admin-web/src/App.tsx`：接入新页面并移除旧内联用户/分组页
- `admin-web/src/styles.css`：筛选、批量条、详情、复制框等样式
- `admin-web/README.md`

### docs

- `README.md`、`docs/user-management-report.md`

## 关键行为

- 创建用户始终 `must_change_password=1`；未传密码时返回一次性临时密码（传了密码则为 `null`）。
- 用户名/邮箱大小写不敏感唯一，冲突 409 `AUTH_CONFLICT`（新建与编辑都覆盖）。
- 重置密码、强制下线、禁用、改角色都会自增 `token_version`；Bearer 与后台 cookie 都校验，
  旧 token 立即失效（Bearer 401）。
- 软删除 = `deleted_at` + `status=disabled` + `token_version+1`；登录 403、默认列表隐藏、
  数据保留；`includeDeleted=true` 可查看。不提供硬删除接口。
- 保护规则保持：不能改自己的角色/状态、不能删除自己、不能降级/禁用/删除最后一个 admin。
- 删除分组：有成员时必须 `strategy=migrate` + `targetGroupId`，否则 409；迁移在事务内完成。

## 验证

环境：Windows 10 19045，Node 24.22.2，npm 12.2.1。

### 构建

```text
$ npm run build
contracts ✓
admin-web tsc --noEmit + vite build ✓
server tsc ✓
desktop tsc --noEmit x2 + electron-vite build ✓
```

### 服务端测试

```text
$ npm run test:server
Test Files  11 passed (11)
Tests       35 passed (35)
```

新增覆盖：临时密码创建与首次改密标记、重复用户名/邮箱 409、`user.create` 审计、
`token_version` 旧 token 401、软删除登录 403、默认列表隐藏/`includeDeleted` 可见、
`hasProvider` 筛选、编辑用户名冲突 409、批量改分组与 `user.bulk_group` 审计、
非空分组删除 409、迁移删除后成员归属、CSV 字段与敏感信息排除。

### 迁移兼容性

在仅执行过 001–004 的 SQLite 库上应用 005：`token_version`/`deleted_at`/`remark` 自动补齐，
既有用户保留且 `token_version=0`。

```text
applied=002_study.sql,003_admin.sql,004_ai_config.sql,005_user_management.sql
[{"username":"oldest","role":"admin","status":"active","must_change_password":0}, ...]
```

### 真实 HTTP 全链路

空数据库、临时端口 3107（`STUDY_PROVIDER_MODE=mock`，未配置 AI Key）：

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

## 未验证

- admin-web 新增用户/详情/批量/分组成员交互的浏览器 E2E；API 与构建已验证。
- CSV 导入（未实现，仅文档说明导出用途）。
- 硬删除流程（未提供接口，仅文档说明离线清理）。
- 多实例部署下 `token_version` 的即时性（单实例 SQLite 直接读取，未做分布式缓存失效）。