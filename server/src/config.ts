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

export interface StudyConfig {
  /** openai：真实材料生成/批改；mock：本地确定性实现 */
  providerMode: "openai" | "mock";
  aiTimeoutMs: number;
  /** 每轮从已掌握词中抽检的概率（0-1） */
  reviewSampleRate: number;
}

export interface NewsConfig {
  feeds: string[];
  timeoutMs: number;
  cacheHours: number;
  /** 为空表示不按话题过滤 */
  topics: string[];
  sinceDays: number;
}

export interface AdminConfig {
  /** 启动时把该用户名提升为 admin（存在则生效） */
  username: string | null;
  /** HTTPS 部署时设置 true，cookie 加 Secure */
  cookieSecure: boolean;
  sessionHours: number;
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
  study: StudyConfig;
  news: NewsConfig;
  admin: AdminConfig;
  /** base64 32 字节；为空时启动会生成 credentials.key */
  credentialsKey: string | null;
}

const DEFAULT_NEWS_FEEDS = [
  "https://www.cgtn.com/subscribe/rss/section/world.xml",
  "https://www.cgtn.com/subscribe/rss/section/china.xml",
  "https://www.cgtn.com/subscribe/rss/section/business.xml",
  "https://www.globaltimes.cn/rss/outbrain.xml",
].join(",");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default("./data/wordfloat.db"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET 至少 16 个字符"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  LOG_LEVEL: z.string().default("info"),
  AI_BASE_URL: z
    .string()
    .default("")
    .refine((value) => value === "" || /^https?:\/\//.test(value), "AI_BASE_URL 必须是 http(s) URL"),
  AI_API_KEY: z.string().default(""),
  AI_MODEL: z.string().default(""),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  STUDY_PROVIDER_MODE: z.enum(["openai", "mock"]).default("openai"),
  STUDY_AI_TIMEOUT_MS: z.coerce.number().int().min(5000).default(120000),
  STUDY_REVIEW_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
  STUDY_NEWS_SINCE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  NEWS_RSS_FEEDS: z.string().default(DEFAULT_NEWS_FEEDS),
  NEWS_TIMEOUT_MS: z.coerce.number().int().min(1000).default(8000),
  NEWS_CACHE_HOURS: z.coerce.number().int().min(1).default(24),
  NEWS_TOPICS: z.string().default(""),
  ADMIN_USERNAME: z.string().default(""),
  ADMIN_COOKIE_SECURE: z.string().default("false"),
  ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  CREDENTIALS_KEY: z.string().default(""),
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
    study: {
      providerMode: value.STUDY_PROVIDER_MODE,
      aiTimeoutMs: value.STUDY_AI_TIMEOUT_MS,
      reviewSampleRate: value.STUDY_REVIEW_SAMPLE_RATE,
    },
    news: {
      feeds: splitList(value.NEWS_RSS_FEEDS),
      timeoutMs: value.NEWS_TIMEOUT_MS,
      cacheHours: value.NEWS_CACHE_HOURS,
      topics: splitList(value.NEWS_TOPICS),
      sinceDays: value.STUDY_NEWS_SINCE_DAYS,
    },
    admin: {
      username: value.ADMIN_USERNAME.trim() || null,
      cookieSecure: value.ADMIN_COOKIE_SECURE === "true",
      sessionHours: value.ADMIN_SESSION_HOURS,
    },
    credentialsKey: value.CREDENTIALS_KEY.trim() || null,
  };
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}