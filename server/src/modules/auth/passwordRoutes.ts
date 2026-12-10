import { changePasswordRequestSchema } from "@wordfloat/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AppConfig } from "../../config";
import { AppError, parseWith } from "../../lib/errors";
import type { AdminSessionService } from "../admin/adminSessionService";
import type { AuthService } from "./authService";

export interface PasswordRoutesDeps {
  config: AppConfig;
  authService: AuthService;
  adminAuth: AdminSessionService;
}

/**
 * 修改密码同时支持：
 * - 桌面端 Authorization: Bearer <JWT>
 * - 管理后台 HttpOnly cookie 会话
 */
export function registerPasswordRoutes(
  app: FastifyInstance,
  deps: PasswordRoutesDeps,
): void {
  app.post("/api/auth/password", async (request) => {
    const userId = resolveUserId(request, deps);
    const input = parseWith(
      changePasswordRequestSchema,
      request.body,
      "修改密码参数不合法",
    );
    await deps.authService.changePassword(
      userId,
      input.currentPassword,
      input.newPassword,
    );
    return { changed: true };
  });
}

function resolveUserId(request: FastifyRequest, deps: PasswordRoutesDeps): number {
  const header = request.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const token = header.slice("Bearer ".length).trim();
    if (token) return deps.authService.authenticateToken(token, deps.config).id;
  }
  if (request.cookies?.wordfloat_admin) {
    const session = deps.adminAuth.readSession(request);
    const header = request.headers["x-csrf-token"];
    if (typeof header !== "string" || header !== session.csrfToken) {
      throw new AppError(403, "ADMIN_FORBIDDEN", "CSRF 校验失败");
    }
    return session.user.id;
  }
  throw new AppError(401, "AUTH_REQUIRED", "请先登录");
}