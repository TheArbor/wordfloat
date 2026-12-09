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
  "WORD_NOT_FOUND",
  "AI_UPSTREAM_ERROR",
  "RATE_LIMITED",
  "NOT_FOUND",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];