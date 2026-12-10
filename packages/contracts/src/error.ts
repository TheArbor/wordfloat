import { z } from "zod";

/** 统一的错误响应体：所有非 2xx 响应都遵循该结构。 */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "BAD_REQUEST",
  "AUTH_REQUIRED",
  "AUTH_INVALID",
  "AUTH_CONFLICT",
  "AUTH_DISABLED",
  "ADMIN_FORBIDDEN",
  "ADMIN_LOCKED",
  "ADMIN_CONFLICT",
  "USER_NOT_FOUND",
  "GROUP_NOT_FOUND",
  "GROUP_CONFLICT",
  "WORD_NOT_FOUND",
  "AI_UPSTREAM_ERROR",
  "AI_MODEL_NOT_CONFIGURED",
  "AI_CONSENT_REQUIRED",
  "AI_PROVIDER_NOT_FOUND",
  "AI_MODEL_NOT_FOUND",
  "AI_FORBIDDEN",
  "AI_IMPORT_UNSUPPORTED",
  "AI_KEY_UNAVAILABLE",
  "RATE_LIMITED",
  "NOT_FOUND",
  "INTERNAL_ERROR",
  "STUDY_NOT_READY",
  "STUDY_SESSION_NOT_FOUND",
  "STUDY_INVALID_TRANSLATION",
  "STUDY_MATERIAL_INVALID",
  "NEWS_UNAVAILABLE",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];