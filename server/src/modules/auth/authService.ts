import type { LoginRequest, RegisterRequest, User } from "@wordfloat/contracts";
import bcrypt from "bcryptjs";
import type { AppConfig } from "../../config";
import { AppError, isUniqueViolation } from "../../lib/errors";
import { verifyAuthToken, type AuthUser } from "./tokens";
import type { UserRepository } from "./userRepository";

const PASSWORD_HASH_ROUNDS = 10;

export interface AuthServiceOptions {
  /** 启动时指定管理员用户名；注册/登录时匹配则提权 */
  adminUsername?: string | null;
}

/**
 * 账号服务：注册、登录、修改密码。
 * 桌面端使用 Bearer JWT；后台 cookie 会话复用这里的密码校验。
 */
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly options: AuthServiceOptions = {},
    private readonly hashRounds: number = PASSWORD_HASH_ROUNDS,
  ) {}

  async register(input: RegisterRequest): Promise<User> {
    const passwordHash = await bcrypt.hash(input.password, this.hashRounds);
    const firstUser = this.users.countUsers() === 0;

    let user: User;
    try {
      user = this.users.create({
        username: input.username,
        email: input.email.toLowerCase(),
        passwordHash,
        createdAt: new Date().toISOString(),
        role: firstUser ? "admin" : "user",
        status: "active",
        mustChangePassword: false,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "AUTH_CONFLICT", "用户名或邮箱已被注册");
      }
      throw error;
    }

    if (this.isBootstrapAdmin(user.username) && user.role !== "admin") {
      this.users.promoteToAdmin(user.id);
      return (await this.users.findById(user.id)) ?? { ...user, role: "admin" };
    }
    return user;
  }

  async login(input: LoginRequest): Promise<User> {
    const found = this.users.findByIdentifier(input.identifier);
    if (!found) {
      throw new AppError(401, "AUTH_INVALID", "用户名/邮箱或密码不正确");
    }
    if (found.status === "disabled") {
      throw new AppError(403, "AUTH_DISABLED", "账号已被禁用，请联系管理员");
    }
    if (found.deletedAt) {
      throw new AppError(403, "AUTH_DISABLED", "账号已删除");
    }

    const matched = await bcrypt.compare(input.password, found.passwordHash);
    if (!matched) {
      throw new AppError(401, "AUTH_INVALID", "用户名/邮箱或密码不正确");
    }

    const now = new Date().toISOString();
    this.users.updateLastLogin(found.id, now);
    return {
      id: found.id,
      username: found.username,
      email: found.email,
      createdAt: found.createdAt,
      role: found.role,
      status: found.status,
      mustChangePassword: found.mustChangePassword,
      tokenVersion: found.tokenVersion,
    };
  }

  /** 校验 Bearer token 并对数据库中的 token_version/status/deleted 做二次检查。 */
  authenticateToken(token: string, config: AppConfig): AuthUser {
    const claims = verifyAuthToken(token, config);
    const found = this.users.findById(claims.id);
    if (
      !found ||
      found.deletedAt ||
      found.status !== "active" ||
      found.tokenVersion !== claims.tokenVersion
    ) {
      throw new AppError(401, "AUTH_INVALID", "登录已失效，请重新登录");
    }
    return { id: found.id, username: found.username, tokenVersion: found.tokenVersion };
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const found = this.users.findById(userId);
    if (!found) {
      throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    }
    const matched = await bcrypt.compare(currentPassword, found.passwordHash);
    if (!matched) {
      throw new AppError(400, "AUTH_INVALID", "当前密码不正确");
    }
    const hash = await bcrypt.hash(newPassword, this.hashRounds);
    this.users.updatePassword(userId, hash, false);
  }

  private isBootstrapAdmin(username: string): boolean {
    return Boolean(
      this.options.adminUsername &&
        this.options.adminUsername.toLowerCase() === username.toLowerCase(),
    );
  }
}