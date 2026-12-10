import { z } from "zod";
import { authResponseSchema, loginRequestSchema, registerRequestSchema, userSchema } from "./auth";
import { masteryStateSchema } from "./study";
import { wordRecordSchema, wordSummarySchema } from "./word";

export * from "./admin";
export * from "./aiConfig";
export * from "./study";
export {
  authResponseSchema,
  changePasswordRequestSchema,
  changePasswordResponseSchema,
  loginRequestSchema,
  registerRequestSchema,
  userRoleSchema,
  userSchema,
  userStatusSchema,
} from "./auth";
export type {
  AuthResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  LoginRequest,
  RegisterRequest,
  User,
  UserRole,
  UserStatus,
} from "./auth";
export {
  exampleSchema,
  meaningSchema,
  wordDefinitionSchema,
  wordRecordSchema,
  wordSummarySchema,
} from "./word";
export type { Example, Meaning, WordDefinition, WordRecord, WordSummary } from "./word";
export { ERROR_CODES, errorResponseSchema } from "./error";
export type { ErrorCode, ErrorResponse } from "./error";

/* ------------------------------------------------------------------ */
/* 单词接口                                                            */
/* ------------------------------------------------------------------ */

/** POST /api/words 请求体 */
export const addWordRequestSchema = z.object({
  word: z
    .string()
    .trim()
    .min(1, "请输入单词")
    .max(64, "单词过长")
    .regex(/^[A-Za-z][A-Za-z'-]*$/, "请输入英文单词"),
});
export type AddWordRequest = z.infer<typeof addWordRequestSchema>;

/** POST /api/words 响应体；created=false 表示命中已有记录，未调用 AI。 */
export const addWordResponseSchema = z.object({
  word: wordRecordSchema,
  created: z.boolean(),
});
export type AddWordResponse = z.infer<typeof addWordResponseSchema>;

/** GET /api/words 查询参数 */
export const listWordsQuerySchema = z.object({
  q: z.string().trim().max(64).optional(),
  /** 按掌握状态过滤；不传表示全部 */
  state: masteryStateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListWordsQuery = z.infer<typeof listWordsQuerySchema>;

/** GET /api/words 响应体 */
export const listWordsResponseSchema = z.object({
  items: z.array(wordSummarySchema),
  page: z.number().int(),
  size: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
  /** 服务端生成响应的时间，桌面端据此显示「最近同步」 */
  serverTime: z.string(),
});
export type ListWordsResponse = z.infer<typeof listWordsResponseSchema>;

export const deleteWordResponseSchema = z.object({
  deleted: z.boolean(),
  id: z.number().int(),
});
export type DeleteWordResponse = z.infer<typeof deleteWordResponseSchema>;

/* ------------------------------------------------------------------ */
/* 健康检查                                                            */
/* ------------------------------------------------------------------ */

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  time: z.string(),
  uptimeSeconds: z.number(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** 桌面端内置的错误码（网络层 / IPC 层）。 */
export type ClientErrorCode =
  | "NETWORK_ERROR"
  | "UNAUTHORIZED"
  | "NOT_CONFIGURED"
  | "STORAGE_ERROR"
  | "UNKNOWN_ERROR";