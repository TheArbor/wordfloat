# 模型与供应商配置体系交付报告

## 交付范围

把写死在 `AI_*` 的模型配置改为可管理的供应商 + 模型体系：平台/用户供应商、AES-256-GCM
Key 加密、模型目录、分组授权、统一默认模型解析、桌面设置 AI 页、admin-web AI 管理页。
**未 commit、未 push，未修改 `server/.env`。**

## 改动文件

### contracts

- `packages/contracts/src/aiConfig.ts`（新增）：provider / model / consent / settings / admin AI schema
- `packages/contracts/src/index.ts`：导出 AI 配置契约
- `packages/contracts/src/error.ts`：AI_MODEL_NOT_CONFIGURED / AI_CONSENT_REQUIRED 等错误码

### server

- `server/migrations/004_ai_config.sql`（新增）：providers、models、user_ai_settings、
  group_model_access、consent_records；models 增加 `is_platform_default`
- `server/src/config.ts`：CREDENTIALS_KEY；AI_* 改为可选引导配置
- `server/src/modules/aiConfig/`（新增）
  - `credentialCipher.ts`：AES-256-GCM、credentials.key 自动生成、keyHint
  - `aiCatalogRepository.ts`：供应商/模型/授权/默认/免责声明查询
  - `aiCatalogService.ts`：用户与管理员业务逻辑、Key 加密、测试连接、导入模型、分组授权
  - `modelResolver.ts`：唯一 `resolveForUser` 解析逻辑
  - `aiBootstrap.ts`：providers 为空时用 AI_* 建平台引导供应商/模型
  - `aiRoutes.ts`、`adminAiRoutes.ts`
- `server/src/modules/ai/`
  - `definitionProvider.ts`、`openaiCompatibleProvider.ts`、`definitionProviderFactory.ts`：
    三个 AI 接口改为按 userId 解析模型
  - `chatClientFactory.ts`（新增）
  - `studyMaterialProvider.ts`、`translationGrader.ts`、OpenAI/mock 实现、`studyProviderFactory.ts`
- `server/src/modules/words/wordService.ts`、`study/studyService.ts`：传递 userId，透传
  `AI_MODEL_NOT_CONFIGURED` 而不是包装成 502
- `server/src/app.ts`：凭据加密器、AI 目录服务、解析器、AI 路由、启动引导
- `server/tests/ai.config.test.ts`、`ai.credential.test.ts`（新增）
- `server/scripts/ai-smoke.mjs`（新增）
- `server/.env.example`、`server/README.md`、`server/scripts/...`

### desktop

- `desktop/src/shared/desktopApi.ts`：AI IPC
- `desktop/src/main/serverApi.ts`、`appController.ts`、`ipc.ts`、`preload/index.ts`
- `desktop/src/renderer/src/components/AiSettingsSection.tsx`（新增）
- `desktop/src/renderer/src/components/SettingsPanel.tsx`：接入「AI 模型」区
- `desktop/src/renderer/src/styles.css`、`desktop/README.md`

### admin-web

- `admin-web/src/App.tsx`：新增「AI 管理」页（平台供应商/模型、分组矩阵、用户供应商）
- `admin-web/src/api.ts`：支持 PUT
- `admin-web/src/styles.css`
- `admin-web/README.md`

### docs

- `README.md`、`docs/ai-config-report.md`

## 验证

环境：Windows 10 19045，Node 24.22.2，npm 12.2.1。

### 构建

```text
$ npm run build
contracts ✓
admin-web tsc + vite build ✓
server tsc ✓
desktop tsc --noEmit x2 + electron-vite build ✓
```

### 服务端测试

```text
$ npm run test:server
Test Files  11 passed (11)
Tests       32 passed (32)
```

新增覆盖：AES-256-GCM 加密入库且接口不返回明文、未同意免责不能添加供应商、非本人不能修改
他人供应商、分组授权生效、解析顺序（自配默认优先 / 平台回落 / 全部不可用明确报错）、
credentials.key 自动生成与复用。

### 真实 HTTP 全链路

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

### 其他

- 迁移 004 在内存库/旧库结构上随测试执行；`is_platform_default` 唯一索引保证单平台默认。
- Key 加密测试覆盖自动生成 `credentials.key` 与二次加载解密。
- 桌面端/admin-web 构建通过；admin-web 静态托管沿用上一轮 `/admin` 验证。

## 未验证

- 真实 OpenAI/中转供应商 Key 的连通、计费、限流、`/models` 导入差异与长文本稳定性。
- 生产环境 `CREDENTIALS_KEY` 丢失/轮换流程；`credentials.key` 必须备份。
- 桌面「设置 → AI」完整 UI 流程（添加供应商、滚动免责声明、导入模型、切换默认）未做真实
  Electron 窗口 E2E。
- admin-web「AI 管理」页的浏览器端完整 E2E；API 与构建已验证。
- 真实部署、HTTPS、Nginx 下 `/admin` 与 API 反代。