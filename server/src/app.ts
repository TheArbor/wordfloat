import Fastify, { type FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import type { DatabaseConnection } from "./db/database";
import { migrateDatabase, openDatabase } from "./db/database";
import { loadConfig } from "./config";
import { AppError } from "./lib/errors";
import { AuthService } from "./modules/auth/authService";
import { registerAuthRoutes } from "./modules/auth/authRoutes";
import { SqliteUserRepository } from "./modules/auth/userRepository";
import { createDefinitionProvider } from "./modules/ai/definitionProviderFactory";
import type { DefinitionProvider } from "./modules/ai/definitionProvider";
import { registerHealthRoutes } from "./modules/health/healthRoutes";
import { SqliteWordRepository } from "./modules/words/wordRepository";
import { WordService } from "./modules/words/wordService";
import { registerWordRoutes } from "./modules/words/wordRoutes";

export interface BuildAppOptions {
  config: ReturnType<typeof loadConfig>;
  /** 测试注入用；不传则按配置创建 OpenAI 兼容适配器 */
  definitionProvider?: DefinitionProvider;
  /** 测试注入用（如 :memory:）；不传则按 DATABASE_PATH 打开文件库 */
  database?: DatabaseConnection;
}

/**
 * 组装 Fastify 应用。所有外部依赖在此注入，便于测试替换 AI provider 与数据库。
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const db = options.database ?? openDatabase(config.databasePath);
  migrateDatabase(db);

  const definitionProvider = options.definitionProvider ?? createDefinitionProvider(config.ai);
  const app = Fastify({
    logger:
      config.nodeEnv === "test"
        ? false
        : {
            level: config.logLevel,
          },
  });

  app.decorateRequest("authUser", null);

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

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({
      error: { code: "NOT_FOUND", message: "接口不存在" },
    });
  });

  const userRepository = new SqliteUserRepository(db);
  const wordRepository = new SqliteWordRepository(db);

  registerHealthRoutes(app, db);
  registerAuthRoutes(app, {
    config,
    authService: new AuthService(userRepository),
  });
  registerWordRoutes(app, {
    config,
    wordService: new WordService(wordRepository, definitionProvider),
  });

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}