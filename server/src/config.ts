import { z } from "zod";

/**
 * 服务端运行配置。所有外部输入（环境变量）在这里一次性校验并收敛为强类型对象，
 * 其余模块只依赖 AppConfig，不直接读 process.env。
 */
export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface RateLimitConfig {
  max: number;
  windowMs: number;
}

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  host: string;
  port: number;
  databasePath: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  logLevel: string;
  ai: AiConfig;
  rateLimit: RateLimitConfig;
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default("./data/wordfloat.db"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET 至少 16 个字符"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  LOG_LEVEL: z.string().default("info"),
  AI_BASE_URL: z.string().url("AI_BASE_URL 必须是合法 URL"),
  AI_API_KEY: z.string().min(1, "缺少 AI_API_KEY"),
  AI_MODEL: z.string().min(1, "缺少 AI_MODEL"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`环境变量配置不合法：\n${lines.join("\n")}\n请参考 server/.env.example`);
  }
  const value = parsed.data;
  return {
    nodeEnv: value.NODE_ENV,
    host: value.HOST,
    port: value.PORT,
    databasePath: value.DATABASE_PATH,
    jwtSecret: value.JWT_SECRET,
    jwtExpiresIn: value.JWT_EXPIRES_IN,
    logLevel: value.LOG_LEVEL,
    ai: {
      baseUrl: value.AI_BASE_URL,
      apiKey: value.AI_API_KEY,
      model: value.AI_MODEL,
      timeoutMs: value.AI_TIMEOUT_MS,
    },
    rateLimit: {
      max: value.RATE_LIMIT_MAX,
      windowMs: value.RATE_LIMIT_WINDOW_MS,
    },
  };
}