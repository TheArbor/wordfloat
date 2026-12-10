import type { User } from "@wordfloat/contracts";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import type { AppConfig } from "../../config";
import { AppError } from "../../lib/errors";

export interface AuthUser {
  id: number;
  username: string;
  tokenVersion: number;
}

export function signAuthToken(user: User, config: AppConfig): string {
  const options: SignOptions = {
    subject: String(user.id),
    expiresIn: config.jwtExpiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign(
    { username: user.username, tokenType: "access", tv: user.tokenVersion },
    config.jwtSecret,
    options,
  );
}

/** 校验 Bearer token 并返回最小用户信息；任何异常统一转为 401。 */
export function verifyAuthToken(token: string, config: AppConfig): AuthUser {
  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new AppError(401, "AUTH_INVALID", "登录已过期，请重新登录");
  }
  if (typeof payload === "string" || !payload.sub || payload.tokenType !== "access") {
    throw new AppError(401, "AUTH_INVALID", "登录凭证无效");
  }
  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError(401, "AUTH_INVALID", "登录凭证无效");
  }
  return {
    id: userId,
    username: typeof payload.username === "string" ? payload.username : "",
    tokenVersion: typeof payload.tv === "number" ? payload.tv : -1,
  };
}