# WordFloat 管理后台（admin-web）

React + Vite + TypeScript 的同域管理后台，构建产物由服务端 `@fastify/static` 在 `/admin/` 托管。
不接入组件库，全部使用普通 CSS，深色风格与桌面端一致（#0b0f14 / #5b9dff）。

## 本地开发

```bash
npm install
npm run build:contracts
npm run dev:admin          # Vite 5175，/api 代理到 http://127.0.0.1:3000
```

同时在另一个终端启动服务端：

```bash
npm run dev:server
```

## 构建并由服务端托管

```bash
npm run build:admin-web
npm run dev:server
# 浏览器打开 http://127.0.0.1:3000/admin
```

生产构建：

```bash
npm run build              # contracts + admin-web + server + desktop
```

## 页面

- 登录：管理员账号密码，连续失败 5 次锁定 15 分钟
- 用户：用户名/邮箱/ID 搜索，角色/状态/分组/注册时间/是否自配供应商筛选，注册时间/最后登录/词条数
  排序，批量勾选启用/禁用/改分组；「新增用户」弹窗支持角色、分组与可选初始密码，未填密码时
  展示一次性临时密码与复制按钮，并提示首次登录需改密
- 用户详情：可编辑用户名/邮箱/备注；只读统计（词条/已掌握/学习轮次/最近学习/最后登录/注册）；
  AI 配置概览只显示平台/自配、供应商与模型名称和 Key 掩码；支持重置密码、强制下线、
  启用/禁用、改角色/分组、软删除
- 分组：增删改、成员数与可用模型数、成员列表、批量移出成员；删除非空分组时必须输入迁移目标分组
- 审计日志：时间、操作人、动作、目标、详情
- AI 管理：平台供应商与模型（启停、设默认、删除）、分组授权矩阵、用户自配供应商只读列表与禁用
- 导出：按当前筛选导出用户 CSV（ID/用户名/邮箱/角色/状态/分组/词条数/注册时间/最后登录），
  不含密码与 Key；导入未实现，导出仅用于运营统计/备份核对

## 设计系统

- 设计令牌集中在 `admin-web/src/styles.css`：间距 4/8/12/16/24、控件高 36px、
  圆角 8/10/12/16、三级文本色、边框/聚焦环/语义色。
- 公共组件在 `admin-web/src/ui.tsx`：Button、TextInput、Select、Field、Checkbox、Badge、
  Modal、EmptyState、LoadingState、Notice、SearchInput、DateInput、Pagination。
- 页面统一使用这些组件；筛选区第一行是搜索 + 「更多筛选」，日期范围与「包含已删除」收在
  折叠面板内，排序通过点击表头切换。
- 响应式：<1100px 筛选折行、表格横向滚动；<760px 表单一列、弹窗全宽。
- 界面截图见 [`docs/screenshots/admin-ui/`](../docs/screenshots/admin-ui/)，
  说明见 [`docs/admin-ui-redesign.md`](../docs/admin-ui-redesign.md)。

后台使用 HttpOnly cookie + `X-CSRF-Token`；桌面端 JWT 与后台会话互不影响。
首个注册用户会自动成为 admin。升级已有库时，迁移会把 id 最小的用户提升为 admin；
`ADMIN_USERNAME` 也可指定管理员用户名。