import Fastify, { type FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import fastifyCookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseConnection } from "./db/database";
import { migrateDatabase, openDatabase } from "./db/database";
import { loadConfig } from "./config";
import { AppError } from "./lib/errors";
import { AuthService } from "./modules/auth/authService";
import { registerAuthRoutes } from "./modules/auth/authRoutes";
import { registerPasswordRoutes } from "./modules/auth/passwordRoutes";
import { SqliteUserRepository } from "./modules/auth/userRepository";
import { createDefinitionProvider } from "./modules/ai/definitionProviderFactory";
import type { DefinitionProvider } from "./modules/ai/definitionProvider";
import { createStudyAiProviders } from "./modules/ai/studyProviderFactory";
import type { StudyMaterialProvider } from "./modules/ai/studyMaterialProvider";
import type { TranslationGrader } from "./modules/ai/translationGrader";
import { registerHealthRoutes } from "./modules/health/healthRoutes";
import { createNewsSource } from "./modules/news/newsFactory";
import { SqliteNewsRepository } from "./modules/news/newsRepository";
import { NewsService } from "./modules/news/newsService";
import type { NewsSource } from "./modules/news/newsSource";
import { SqliteStudyRepository } from "./modules/study/studyRepository";
import { StudyService } from "./modules/study/studyService";
import { registerStudyRoutes } from "./modules/study/studyRoutes";
import { SqliteWordRepository } from "./modules/words/wordRepository";
import { WordService } from "./modules/words/wordService";
import { registerWordRoutes } from "./modules/words/wordRoutes";
import { AdminService } from "./modules/admin/adminService";
import { SqliteAdminUserRepository } from "./modules/admin/adminUserRepository";
import { SqliteAuditRepository } from "./modules/admin/auditRepository";
import { SqliteGroupRepository } from "./modules/admin/groupRepository";
import { AdminSessionService } from "./modules/admin/adminSessionService";
import { registerAdminRoutes } from "./modules/admin/adminRoutes";
import { SqliteAiCatalogRepository } from "./modules/aiConfig/aiCatalogRepository";
import { AiCatalogService } from "./modules/aiConfig/aiCatalogService";
import { ModelResolver } from "./modules/aiConfig/modelResolver";
import { bootstrapAiFromEnv } from "./modules/aiConfig/aiBootstrap";
import type { CredentialCipher } from "./modules/aiConfig/credentialCipher";
import { loadCredentialCipher } from "./modules/aiConfig/credentialCipher";
import { registerAiRoutes } from "./modules/aiConfig/aiRoutes";
import { registerAdminAiRoutes } from "./modules/aiConfig/adminAiRoutes";

export interface BuildAppOptions {
  config: ReturnType<typeof loadConfig>;
  /** 测试注入用；不传则按配置创建 OpenAI 兼容适配器 */
  definitionProvider?: DefinitionProvider;
  /** 测试注入用（如 :memory:）；不传则按 DATABASE_PATH 打开文件库 */
  database?: DatabaseConnection;
  /** 学习功能可注入的新闻源与 AI 实现 */
  newsSource?: NewsSource;
  studyMaterialProvider?: StudyMaterialProvider;
  translationGrader?: TranslationGrader;
  random?: () => number;
  now?: () => Date;
  /** 测试或自定义部署时指定 admin-web 构建目录 */
  adminWebDist?: string;
  /** 测试注入凭据加密器；不传则从 CREDENTIALS_KEY 或 credentials.key 加载 */
  credentialCipher?: CredentialCipher;
  /** 测试中可关闭 AI_* 环境变量引导建库 */
  bootstrapAiFromEnv?: boolean;
}

/**
 * 组装 Fastify 应用。所有外部依赖在此注入，便于测试替换 AI provider 与数据库。
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const db = options.database ?? openDatabase(config.databasePath);
  migrateDatabase(db);

  const now = options.now ?? (() => new Date());
  const adminWebDist =
    options.adminWebDist ?? path.resolve(__dirname, "../../admin-web/dist");
  const adminWebReady = fs.existsSync(path.join(adminWebDist, "index.html"));
  const app = Fastify({
    logger:
      config.nodeEnv === "test"
        ? false
        : {
            level: config.logLevel,
          },
  });

  app.decorateRequest("authUser", null);
  app.decorateRequest("adminSession", null);

  const loadedCipher = options.credentialCipher
    ? { cipher: options.credentialCipher, generated: false, keyPath: null }
    : loadCredentialCipher(config.databasePath, config.credentialsKey);
  const credentialCipher = loadedCipher.cipher;
  if (loadedCipher.generated) {
    app.log.warn(
      { keyPath: loadedCipher.keyPath },
      "未配置 CREDENTIALS_KEY，已生成 credentials.key；请备份该文件",
    );
  }

  await app.register(fastifyCookie);

  await app.register(rateLimit, {
    global: true,
    max: config.rateLimit.max,
    timeWindow: config.rateLimit.windowMs,
    errorResponseBuilder: (_request, context) => ({
      error: {
        code: "RATE_LIMITED",
        message: `请求过于频繁，请 ${context.after} 后再试`,
      },
    }),
  });

  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof AppError) {
      reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      });
      return;
    }
    // Fastify 自身的请求解析错误（空 JSON body、非法 content-type 等）
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode: unknown }).statusCode)
        : 0;
    if (Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500) {
      reply.status(statusCode).send({
        error: { code: "BAD_REQUEST", message: "请求格式不正确" },
      });
      return;
    }
    request.log.error({ err: error }, "未处理的服务器错误");
    reply.status(500).send({
      error: { code: "INTERNAL_ERROR", message: "服务器内部错误" },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url === "/admin") {
      reply.redirect("/admin/");
      return;
    }
    if (adminWebReady && request.url.startsWith("/admin/")) {
      reply.sendFile("index.html");
      return;
    }
    reply.status(404).send({
      error: { code: "NOT_FOUND", message: "接口不存在" },
    });
  });

  const userRepository = new SqliteUserRepository(db);
  const wordRepository = new SqliteWordRepository(db);

  if (config.admin.username) {
    const bootstrapUser = userRepository.findByIdentifier(config.admin.username);
    if (bootstrapUser && bootstrapUser.role !== "admin") {
      userRepository.promoteToAdmin(bootstrapUser.id);
    }
  }
  const authService = new AuthService(userRepository, {
    adminUsername: config.admin.username,
  });

  const adminUserRepository = new SqliteAdminUserRepository(db);
  const groupRepository = new SqliteGroupRepository(db);
  const auditRepository = new SqliteAuditRepository(db);
  const adminAuth = new AdminSessionService(
    userRepository,
    adminUserRepository,
    authService,
    config,
  );

  const aiCatalogRepository = new SqliteAiCatalogRepository(db);
  if (options.bootstrapAiFromEnv !== false) {
    const seeded = bootstrapAiFromEnv(aiCatalogRepository, credentialCipher, config);
    if (seeded.created) {
      app.log.info(
        { providerId: seeded.providerId, modelId: seeded.modelId },
        "providers 表为空，已从 AI_* 环境变量建立平台引导供应商与模型",
      );
    }
  }
  const aiCatalogService = new AiCatalogService({
    repository: aiCatalogRepository,
    groups: groupRepository,
    cipher: credentialCipher,
    now,
  });
  const modelResolver = new ModelResolver(aiCatalogRepository, credentialCipher);
  const definitionProvider =
    options.definitionProvider ??
    createDefinitionProvider(modelResolver, config.ai.timeoutMs);
  const adminService = new AdminService({
    users: adminUserRepository,
    userAuth: userRepository,
    groups: groupRepository,
    audits: auditRepository,
    aiOverview: (userId) => modelResolver.describeForUser(userId),
    now,
  });

  const newsRepository = new SqliteNewsRepository(db);
  const newsSource = options.newsSource ?? createNewsSource(config);
  const studyAi = createStudyAiProviders(config, modelResolver);
  const newsService = new NewsService(newsRepository, newsSource, {
    cacheHours: config.news.cacheHours,
    sinceDays: config.news.sinceDays,
    now,
  });
  const studyRepository = new SqliteStudyRepository(db);
  const studyService = new StudyService({
    words: wordRepository,
    news: newsService,
    materials: options.studyMaterialProvider ?? studyAi.materialProvider,
    grader: options.translationGrader ?? studyAi.translationGrader,
    repository: studyRepository,
    newsTopics: config.news.topics,
    reviewSampleRate: config.study.reviewSampleRate,
    random: options.random,
    now,
  });

  registerHealthRoutes(app, db);
  registerAuthRoutes(app, {
    config,
    authService,
  });
  registerPasswordRoutes(app, { config, authService, adminAuth });
  registerAdminRoutes(app, { config, adminService, adminAuth });
  registerAiRoutes(app, { config, aiService: aiCatalogService, authService });
  registerAdminAiRoutes(app, {
    config,
    aiService: aiCatalogService,
    adminAuth,
  });
  registerWordRoutes(app, {
    config,
    wordService: new WordService(wordRepository, definitionProvider),
    authService,
  });
  registerStudyRoutes(app, { config, studyService, authService });

  if (adminWebReady) {
    await app.register(fastifyStatic, {
      root: adminWebDist,
      prefix: "/admin/",
    });
  }

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}