import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { AppConfig } from "../../config";
import { AppError } from "../../lib/errors";
import { verifyAuthToken, type AuthUser } from "./tokens";

declare module "fastify" {
  interface FastifyRequest {
    authUser: AuthUser | null;
  }
}

/** 鉴权中间件：解析 Authorization: Bearer <jwt>，结果写入 request.authUser。 */
export function createAuthGuard(config: AppConfig): preHandlerHookHandler {
  return async (request) => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      throw new AppError(401, "AUTH_REQUIRED", "请先登录");
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppError(401, "AUTH_REQUIRED", "请先登录");
    }
    request.authUser = verifyAuthToken(token, config);
  };
}

/** 已通过 createAuthGuard 的处理器使用；理论上的兜底。 */
export function requireAuth(request: FastifyRequest): AuthUser {
  if (!request.authUser) {
    throw new AppError(401, "AUTH_REQUIRED", "请先登录");
  }
  return request.authUser;
}