import crypto from "node:crypto";
import type { AdminSession, AdminUser, User } from "@wordfloat/contracts";
import type { FastifyRequest } from "fastify";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { AppConfig } from "../../config";
import { AppError } from "../../lib/errors";
import type { AuthService } from "../auth/authService";
import type { UserRepository } from "../auth/userRepository";
import type { AdminUserRepository } from "./adminUserRepository";

export const ADMIN_COOKIE_NAME = "wordfloat_admin";
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

interface FailureRecord {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

interface AdminTokenPayload extends JwtPayload {
  role?: string;
  csrf?: string;
  tv?: number;
}

export interface AdminSessionContext {
  user: AdminUser;
  csrfToken: string;
}

export interface AdminLoginResult extends AdminSession {
  /** 只下发给浏览器 Set-Cookie，不进入 JSON */
  cookieToken: string;
}

declare module "fastify" {
  interface FastifyRequest {
    adminSession: AdminSessionContext | null;
  }
}

/**
 * 后台会话：HttpOnly cookie + CSRF token。
 * 与桌面端 Bearer JWT 完全分离，但复用同一套用户密码校验。
 */
export class AdminSessionService {
  private readonly failures = new Map<string, FailureRecord>();

  constructor(
    private readonly users: UserRepository,
    private readonly adminUsers: AdminUserRepository,
    private readonly authService: AuthService,
    private readonly config: AppConfig,
  ) {}

  async login(identifier: string, password: string, ip: string): Promise<AdminLoginResult> {
    const throttleKey = `${identifier.toLowerCase()}|${ip}`;
    this.assertNotLocked(throttleKey);

    let user: User;
    try {
      user = await this.authService.login({ identifier, password });
    } catch (error) {
      this.recordFailure(throttleKey);
      throw error;
    }

    if (user.role !== "admin") {
      this.recordFailure(throttleKey);
      throw new AppError(403, "ADMIN_FORBIDDEN", "该账号不是管理员");
    }
    if (user.status !== "active") {
      this.recordFailure(throttleKey);
      throw new AppError(403, "AUTH_DISABLED", "账号已被禁用");
    }

    const adminUser = this.adminUsers.get(user.id);
    if (!adminUser) {
      this.recordFailure(throttleKey);
      throw new AppError(403, "ADMIN_FORBIDDEN", "管理员账号不存在");
    }

    this.failures.delete(throttleKey);
    const csrfToken = crypto.randomBytes(24).toString("base64url");
    return {
      user: adminUser,
      csrfToken,
      cookieToken: this.signSession(adminUser.id, csrfToken, adminUser.tokenVersion),
    };
  }

  readSession(request: FastifyRequest): AdminSessionContext {
    const token = request.cookies?.[ADMIN_COOKIE_NAME];
    if (!token) {
      const header = request.headers.authorization;
      if (header?.startsWith("Bearer ")) {
        const bearer = header.slice("Bearer ".length).trim();
        if (bearer) {
          try {
            const authUser = this.authService.authenticateToken(bearer, this.config);
            const user = this.adminUsers.get(authUser.id);
            if (user && user.role !== "admin") {
              throw new AppError(403, "ADMIN_FORBIDDEN", "该账号不是管理员");
            }
          } catch (error) {
            if (error instanceof AppError && error.statusCode === 403) throw error;
          }
        }
      }
      throw new AppError(401, "AUTH_REQUIRED", "请先登录管理后台");
    }

    let payload: AdminTokenPayload;
    try {
      const verified = jwt.verify(token, this.config.jwtSecret);
      if (typeof verified === "string") throw new Error("invalid");
      payload = verified;
    } catch {
      throw new AppError(401, "AUTH_INVALID", "管理后台登录已过期，请重新登录");
    }

    const userId = Number(payload.sub);
    if (
      !Number.isInteger(userId) ||
      userId <= 0 ||
      payload.role !== "admin" ||
      !payload.csrf ||
      payload.tokenType !== "admin" ||
      typeof payload.tv !== "number"
    ) {
      throw new AppError(401, "AUTH_INVALID", "管理后台会话无效");
    }

    const user = this.adminUsers.get(userId);
    if (
      !user ||
      user.role !== "admin" ||
      user.status !== "active" ||
      user.tokenVersion !== payload.tv
    ) {
      throw new AppError(403, "ADMIN_FORBIDDEN", "管理员权限已失效");
    }
    return { user, csrfToken: payload.csrf };
  }

  requireCsrf(request: FastifyRequest): void {
    const session = request.adminSession;
    if (!session) {
      throw new AppError(401, "AUTH_REQUIRED", "请先登录管理后台");
    }
    const header = request.headers["x-csrf-token"];
    if (typeof header !== "string" || header !== session.csrfToken) {
      throw new AppError(403, "ADMIN_FORBIDDEN", "CSRF 校验失败");
    }
  }

  clearCookie(request: FastifyRequest): void {
    void request;
  }

  private signSession(userId: number, csrf: string, tokenVersion: number): string {
    return jwt.sign(
      { role: "admin", csrf, tokenType: "admin", tv: tokenVersion },
      this.config.jwtSecret,
      {
        subject: String(userId),
        expiresIn: `${this.config.admin.sessionHours}h`,
      },
    );
  }

  private assertNotLocked(key: string): void {
    const failure = this.failures.get(key);
    if (!failure) return;
    if (failure.lockedUntil > Date.now()) {
      const seconds = Math.ceil((failure.lockedUntil - Date.now()) / 1000);
      throw new AppError(429, "ADMIN_LOCKED", `尝试次数过多，请 ${seconds} 秒后再试`);
    }
    if (Date.now() - failure.firstAt > FAILURE_WINDOW_MS) {
      this.failures.delete(key);
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const current = this.failures.get(key);
    if (!current || now - current.firstAt > FAILURE_WINDOW_MS) {
      this.failures.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
      return;
    }
    current.count += 1;
    if (current.count >= MAX_FAILURES) {
      current.lockedUntil = now + LOCK_MS;
    }
  }
}