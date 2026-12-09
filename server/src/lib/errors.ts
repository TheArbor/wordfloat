import type { ErrorCode } from "@wordfloat/contracts";
import type { z } from "zod";

/** 业务错误：统一携带 HTTP 状态码与稳定的错误码，由全局错误处理器序列化。 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** 校验请求参数并转换为契约类型，失败时抛出可读的 400 错误。 */
export function parseWith<S extends z.ZodTypeAny>(
  schema: S,
  data: unknown,
  message = "请求参数不正确",
): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", message, result.error.flatten());
  }
  return result.data;
}

/** better-sqlite3 唯一约束冲突识别（用于并发插入时的幂等兜底）。 */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && code.startsWith("SQLITE_CONSTRAINT");
}

/** 提取任意异常的可读信息，避免把内部细节直接抛给客户端时丢上下文。 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}