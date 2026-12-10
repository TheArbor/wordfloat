# 管理后台界面重做报告

## 目标

只改 `admin-web`（视觉与交互），不动服务端接口、业务逻辑与桌面端。统一设计令牌与公共组件，
修掉筛选区、工具栏、表格、新增用户弹窗、用户详情等问题，并补齐响应式。

**未 commit、未 push；未改 `server/.env`、未动 `android/`。**

## 设计令牌（`admin-web/src/styles.css`）

- 间距：`--space-1: 4px` / `--space-2: 8px` / `--space-3: 12px` / `--space-4: 16px` / `--space-6: 24px`
- 控件：`--control-h: 36px`
- 圆角：`--radius-sm: 8px` / `--radius-md: 10px` / `--radius-lg: 12px` / `--radius-xl: 16px`
- 边框：`--border-subtle` / `--border` / `--border-strong`
- 文本三级：`--text-1` / `--text-2` / `--text-3`
- 语义色：`--accent (#5b9dff)` / `--accent-2 (#7c5cff)` / `--danger` / `--success` / `--warning`
- 聚焦环：`--focus-ring`（统一 `:focus-visible`）
- 表面：`--bg` / `--surface-1/2/3` / `--surface-hover`

## 公共组件（`admin-web/src/ui.tsx`，新增）

`Button`（primary / secondary / ghost / danger，md 36 / sm 32）、`TextInput`、`Select`、
`Field`（label 在上 + hint/error）、`Checkbox`（小方框 + 主色描边勾选）、`Badge`、
`Modal`（统一头/体/底、两列网格、Esc 关闭）、`EmptyState`、`LoadingState`、`Notice`、
`SearchInput`、`DateInput`（空值显示「开始/结束日期」而非 `年/月/日`）、`Pagination`。

## 逐条修复

1. **筛选区**：第一行左侧搜索框（放宽），右侧「更多筛选」；角色/状态/分组/AI 配置一行排列；
   日期范围、包含已删除、重置收进可折叠的「更多筛选」面板。
2. **工具栏主次**：页面标题 + 右侧「导出 CSV」「新增用户」；搜索与筛选项分级，不再 9 个控件平铺。
3. **表格**：数字列右对齐并使用等宽数字；时间列等宽；行高 44px；hover 高亮；操作列固定右侧
   （<1100px 时保留固定宽度、随表格横向滚动，不被压缩）；表头可点击切换排序（注册时间/
   最后登录/词条数），移除两个排序下拉。
4. **新增用户弹窗**：label 在上、输入全宽、两列对齐；邮箱仅 placeholder，不会被默认值填充；
   初始密码右侧「生成」按钮；底部按钮右对齐；创建成功展示账号 + 一次性临时密码 + 复制 +
   「首次登录必须改密」提示。
5. **用户详情**：身份区 + 六项只读统计 + AI 配置概览 + 基本资料两列表单 + 账号操作区，
   所有按钮/提示统一到公共组件。
6. **一致性**：用户列表、详情、分组、审计、AI 管理、登录页全部切到同一套令牌与组件；
   空状态、加载态、错误/成功提示统一。
7. **响应式**：<1100px 筛选折行、表格横向滚动、操作列固定宽度；<760px 表单一列、
   弹窗全宽、导航换行。

## 改动文件

- `admin-web/src/ui.tsx`（新增）：公共组件与设计令牌消费
- `admin-web/src/UsersPage.tsx`：重写页面结构、筛选、批量条、表格排序、创建/详情/临时密码弹窗
- `admin-web/src/GroupsPage.tsx`：重写页面、成员弹窗、删除分组迁移弹窗（替换 `window.prompt`）
- `admin-web/src/App.tsx`：登录页、临时密码横幅、审计页、AI 管理页统一到新组件
- `admin-web/src/styles.css`：设计令牌 + 组件样式 + 响应式
- `admin-web/README.md`、`docs/admin-ui-redesign.md`

## 验证

环境：Windows 10 19045，Node 24.22.2，npm 12.2.1。

### 构建与测试

```text
$ npm run build
contracts ✓ / admin-web ✓ / server ✓ / desktop ✓

$ npm run test:server
Test Files  11 passed (11)
Tests       35 passed (35)
```

### 页面截图

使用 Electron 离屏窗口（`capturePage`）加载真实服务端 `/admin/`，登录后逐页截图，
保存在 [`docs/screenshots/admin-ui/`](screenshots/admin-ui/)：

| 文件 | 内容 |
| --- | --- |
| `01-login.png` | 登录页 |
| `02-users-default.png` | 用户列表默认态（1440×960） |
| `03-users-more-filters.png` | 展开「更多筛选」（日期快捷项 + 开始/结束日期 + 包含已删除） |
| `04-create-user.png` | 新增用户弹窗（两列、生成按钮、邮箱 placeholder） |
| `05-user-detail.png` | 用户详情弹窗（统计、AI 概览、两列资料、账号操作） |
| `06-groups.png` | 分组页（成员数/可用模型数） |
| `07-ai-admin.png` | AI 管理页（供应商/模型/分组授权） |
| `08-audit.png` | 审计日志 |
| `09-users-after.png` | 关闭弹窗后的用户列表 |
| `10-users-1024.png` | 1024px 响应式：筛选折行、表格横向滚动 |
| `11-users-1024-more.png` | 1024px 展开更多筛选 |

截图可核对：控件高度一致（36px 表单/32px 表格操作）、间距统一、数字列右对齐、
复选框为小方框描边勾选、弹窗两列对齐、空状态与提示条统一。

## 未验证

- 真实浏览器（Chrome/Edge）下的完整手工走查；截图来自 Electron 内置 Chromium。
- 触屏/移动端手势与超长用户名/邮箱的极端换行。
- 浅色主题（本次仅深色）。