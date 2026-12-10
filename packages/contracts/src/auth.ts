import { z } from "zod";

export const userRoleSchema = z.enum(["admin", "user"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const userStatusSchema = z.enum(["active", "disabled"]);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const userSchema = z.object({
  id: z.number().int().positive(),
  username: z.string(),
  email: z.string(),
  createdAt: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
  mustChangePassword: z.boolean(),
  /** 递增后旧 JWT 立即失效 */
  tokenVersion: z.number().int().min(0),
});
export type User = z.infer<typeof userSchema>;

export const registerRequestSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, "用户名至少 2 个字符")
    .max(32, "用户名最多 32 个字符")
    .regex(/^[\w\u4e00-\u9fa5-]+$/, "用户名只能包含字母、数字、下划线、连字符或中文"),
  email: z.string().trim().email("邮箱格式不正确").max(254),
  password: z.string().min(8, "密码至少 8 位").max(72, "密码最多 72 位"),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  /** 用户名或邮箱 */
  identifier: z.string().trim().min(1, "请输入用户名或邮箱").max(254),
  password: z.string().min(1, "请输入密码").max(72),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码").max(72),
  newPassword: z.string().min(8, "新密码至少 8 位").max(72),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const changePasswordResponseSchema = z.object({
  changed: z.literal(true),
});
export type ChangePasswordResponse = z.infer<typeof changePasswordResponseSchema>;

export const authResponseSchema = z.object({
  token: z.string(),
  user: userSchema,
  /** 临时密码登录后为 true；不阻止登录，但客户端应引导改密 */
  mustChangePassword: z.boolean(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;