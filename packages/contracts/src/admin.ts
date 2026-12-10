import { z } from "zod";
import { userRoleSchema, userSchema, userStatusSchema } from "./auth";

/** 管理后台用户视图（比桌面端 User 多分组 / 统计 / 最近登录信息）。 */
export const adminUserSchema = userSchema.extend({
  groupId: z.number().int().positive().nullable(),
  groupName: z.string().nullable(),
  lastLoginAt: z.string().nullable(),
  remark: z.string(),
  deletedAt: z.string().nullable(),
  wordCount: z.number().int(),
  masteredCount: z.number().int(),
  sessionCount: z.number().int(),
  lastStudyAt: z.string().nullable(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserAiConfigSchema = z.object({
  source: z.enum(["platform", "self"]),
  providerName: z.string(),
  modelKey: z.string(),
  displayName: z.string(),
  keyHint: z.string(),
});
export type AdminUserAiConfig = z.infer<typeof adminUserAiConfigSchema>;

export const adminUserDetailSchema = adminUserSchema.extend({
  aiConfig: adminUserAiConfigSchema.nullable(),
});
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>;

export const adminLoginRequestSchema = z.object({
  identifier: z.string().trim().min(1, "请输入用户名或邮箱").max(254),
  password: z.string().min(1, "请输入密码").max(72),
});
export type AdminLoginRequest = z.infer<typeof adminLoginRequestSchema>;

export const adminSessionSchema = z.object({
  user: adminUserSchema,
  /** 写操作需要放在 X-CSRF-Token 头 */
  csrfToken: z.string(),
});
export type AdminSession = z.infer<typeof adminSessionSchema>;

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(64).optional(),
  role: userRoleSchema.optional(),
  status: userStatusSchema.optional(),
  groupId: z.coerce.number().int().positive().optional(),
  createdFrom: z.string().optional(),
  createdTo: z.string().optional(),
  hasProvider: z.enum(["true", "false"]).optional(),
  includeDeleted: z.enum(["true", "false"]).default("false"),
  sort: z.enum(["created_at", "last_login_at", "word_count"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

export const adminUserListResponseSchema = z.object({
  items: z.array(adminUserSchema),
  page: z.number().int(),
  size: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

export const adminUpdateUserRequestSchema = z
  .object({
    username: z.string().trim().min(2).max(32).optional(),
    email: z.string().trim().email().max(254).optional(),
    remark: z.string().trim().max(500).optional(),
    role: userRoleSchema.optional(),
    status: userStatusSchema.optional(),
    /** null 表示移出分组 */
    groupId: z.number().int().positive().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "至少提供一个要修改的字段");
export type AdminUpdateUserRequest = z.infer<typeof adminUpdateUserRequestSchema>;

export const adminCreateUserRequestSchema = z.object({
  username: z.string().trim().min(2).max(32),
  email: z.string().trim().email().max(254),
  /** 省略时服务端生成一次性临时密码 */
  password: z.string().min(8).max(72).optional(),
  role: userRoleSchema.default("user"),
  groupId: z.number().int().positive().nullable().optional(),
});
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>;

export const adminCreateUserResponseSchema = z.object({
  user: adminUserSchema,
  /** 未传初始密码时返回一次；传了密码则为 null */
  tempPassword: z.string().nullable(),
});
export type AdminCreateUserResponse = z.infer<typeof adminCreateUserResponseSchema>;

export const adminBulkUsersRequestSchema = z
  .object({
    userIds: z.array(z.number().int().positive()).min(1).max(200),
    action: z.enum(["enable", "disable", "setGroup"]),
    groupId: z.number().int().positive().nullable().optional(),
  })
  .refine((value) => value.action !== "setGroup" || value.groupId !== undefined, {
    message: "批量改分组必须提供 groupId",
  });
export type AdminBulkUsersRequest = z.infer<typeof adminBulkUsersRequestSchema>;

export const adminBulkUsersResponseSchema = z.object({
  updated: z.number().int(),
});
export type AdminBulkUsersResponse = z.infer<typeof adminBulkUsersResponseSchema>;

export const adminForceLogoutResponseSchema = z.object({
  userId: z.number().int().positive(),
  tokenVersion: z.number().int(),
});
export type AdminForceLogoutResponse = z.infer<typeof adminForceLogoutResponseSchema>;

export const adminResetPasswordResponseSchema = z.object({
  userId: z.number().int().positive(),
  /** 明文临时密码只返回一次 */
  tempPassword: z.string(),
});
export type AdminResetPasswordResponse = z.infer<typeof adminResetPasswordResponseSchema>;

export const deleteAdminUserResponseSchema = z.object({
  deleted: z.literal(true),
  id: z.number().int().positive(),
});
export type DeleteAdminUserResponse = z.infer<typeof deleteAdminUserResponseSchema>;

export const groupSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  description: z.string(),
  memberCount: z.number().int(),
  modelCount: z.number().int(),
  createdAt: z.string(),
});
export type Group = z.infer<typeof groupSchema>;

export const groupMemberSchema = z.object({
  id: z.number().int().positive(),
  username: z.string(),
  email: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
});
export type GroupMember = z.infer<typeof groupMemberSchema>;

export const groupMembersResponseSchema = z.object({
  items: z.array(groupMemberSchema),
});
export type GroupMembersResponse = z.infer<typeof groupMembersResponseSchema>;

export const removeGroupMembersRequestSchema = z.object({
  userIds: z.array(z.number().int().positive()).min(1).max(200),
});
export type RemoveGroupMembersRequest = z.infer<typeof removeGroupMembersRequestSchema>;

export const adminDeleteGroupQuerySchema = z.object({
  strategy: z.enum(["reject", "migrate"]).default("reject"),
  targetGroupId: z.coerce.number().int().positive().optional(),
});
export type AdminDeleteGroupQuery = z.infer<typeof adminDeleteGroupQuerySchema>;

export const groupListResponseSchema = z.object({
  items: z.array(groupSchema),
});
export type GroupListResponse = z.infer<typeof groupListResponseSchema>;

export const createGroupRequestSchema = z.object({
  name: z.string().trim().min(1, "请输入分组名称").max(64),
  description: z.string().trim().max(500).default(""),
});
export type CreateGroupRequest = z.infer<typeof createGroupRequestSchema>;

export const updateGroupRequestSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  description: z.string().trim().max(500).optional(),
});
export type UpdateGroupRequest = z.infer<typeof updateGroupRequestSchema>;

export const deleteGroupResponseSchema = z.object({
  deleted: z.literal(true),
  id: z.number().int().positive(),
});
export type DeleteGroupResponse = z.infer<typeof deleteGroupResponseSchema>;

export const auditEntrySchema = z.object({
  id: z.number().int().positive(),
  actorUserId: z.number().int().positive().nullable(),
  actorUsername: z.string().nullable(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string().nullable(),
  detail: z.unknown().nullable(),
  createdAt: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditQuerySchema = z.object({
  actor: z.coerce.number().int().positive().optional(),
  action: z.string().trim().max(64).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(30),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditListResponseSchema = z.object({
  items: z.array(auditEntrySchema),
  page: z.number().int(),
  size: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type AuditListResponse = z.infer<typeof auditListResponseSchema>;