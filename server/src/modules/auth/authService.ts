import type { LoginRequest, RegisterRequest, User } from "@wordfloat/contracts";
import bcrypt from "bcryptjs";
import { AppError, isUniqueViolation } from "../../lib/errors";
import type { UserRepository } from "./userRepository";

const PASSWORD_HASH_ROUNDS = 10;

/**
 * 账号服务：注册、登录。HTTP 层只负责解析请求和签发 token。
 */
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hashRounds: number = PASSWORD_HASH_ROUNDS,
  ) {}

  async register(input: RegisterRequest): Promise<User> {
    const passwordHash = await bcrypt.hash(input.password, this.hashRounds);
    try {
      return this.users.create({
        username: input.username,
        email: input.email.toLowerCase(),
        passwordHash,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "AUTH_CONFLICT", "用户名或邮箱已被注册");
      }
      throw error;
    }
  }

  async login(input: LoginRequest): Promise<User> {
    const found = this.users.findByIdentifier(input.identifier);
    if (!found) {
      throw new AppError(401, "AUTH_INVALID", "用户名/邮箱或密码不正确");
    }
    const matched = await bcrypt.compare(input.password, found.passwordHash);
    if (!matched) {
      throw new AppError(401, "AUTH_INVALID", "用户名/邮箱或密码不正确");
    }
    return {
      id: found.id,
      username: found.username,
      email: found.email,
      createdAt: found.createdAt,
    };
  }
}