# AI 辅助学习功能交付报告

## 交付范围

在 WordFloat 现有工程上实现「AI 辅助学习」：一轮 = 5 个句子 + 2 篇短文（100–140 词），
一次提交 7 篇翻译并批改；连续两次 correct 才 mastered，partial/wrong 清零回退，已掌握词按
10% 概率抽检；evidence 去空白后必须命中用户译文，否则 unverified、不计 streak。

**未 commit、未 push。`server/.env` 未做任何修改。**

## 改动文件

### contracts

- `packages/contracts/src/study.ts`（新增）：session / material / judgment / attempt / stats
- `packages/contracts/src/word.ts`：WordRecord / WordSummary 增加掌握度字段
- `packages/contracts/src/index.ts`：导出 study 契约，`listWordsQuerySchema` 增加 state
- `packages/contracts/src/error.ts`：新增 study/news 错误码

### server

- `server/migrations/002_study.sql`（新增）：掌握度列、news_items、study_sessions、
  study_passages、study_attempts、word_judgments
- `server/src/config.ts`：study/news 配置
- `server/src/app.ts`：注入新闻源、学习 AI provider、study service 与路由
- `server/src/modules/news/`（新增）
  - NewsSource 接口、RssNewsSource、MockNewsSource、news_items 24h 缓存、NewsService
- `server/src/modules/study/`（新增）
  - wordMastery 状态机、materialValidation、evidence、studyRepository、studyService、studyRoutes
- `server/src/modules/ai/`（新增）
  - chatClient、modelJson、studyPrompts、StudyMaterialProvider（OpenAI + mock）、
    TranslationGrader（OpenAI + mock）、studyProviderFactory
- `server/src/modules/words/wordRepository.ts`：掌握度字段、state 筛选、updateMastery
- `server/tests/`：材料校验、evidence、状态机、RSS fixture、完整轮次测试
- `server/.env.example`、`server/README.md`

### desktop

- `desktop/src/shared/desktopApi.ts`：study IPC、state 筛选、openStudy/openExternal
- `desktop/src/main/serverApi.ts`、`appController.ts`、`ipc.ts`、`windowManager.ts`、`preload/index.ts`
- `desktop/src/renderer/src/components/StudyApp.tsx`（新增）
- `desktop/src/renderer/src/utils/highlight.tsx`（新增）
- `desktop/src/renderer/src/components/WordsPanel.tsx`、`WordCard.tsx`、`LibraryApp.tsx`、`styles.css`
- `desktop/README.md`

### docs

- `README.md`、`docs/screenshots/study-*.png`

## 验证

- `npm run build` 通过（contracts/server/desktop/admin-web）。
- `npm run test:server`：11 个文件 32 个用例通过（当前版本含管理后台与 AI 配置测试）。
- mock 完整两轮：两轮全对后 20 个目标词 mastered；第三轮因未掌握不足返回 409。
- 半对轮次清零 streak，之后仍需连续两次 correct 才 mastered。
- evidence 不在译文中 → unverified、verified=false、streak 不变、得分 90。
- 材料不合格自动重试一次；始终不合格返回 502 `STUDY_MATERIAL_INVALID`，不落 session。
- 真实 Electron 学习窗口：30 个未掌握词 → 7 篇材料 → 提交 → 100/100 批改结果。
- 真实 CGTN RSS 拉取 80 条摘要；默认四源逐个实测 world/china/business/Global Times 可达。
- 旧库 002 迁移通过。

## 未验证

- 真实 AI Key 下的材料生成/批改质量与稳定性。
- 部署到国内服务器后的 RSS 出口网络、频控与源长期可用性。
- 真实云端部署、Nginx 反代、Docker Compose 全链路（真实 `.env` + 持久卷）。
- 安装包未重新打包。