import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type {
  AdminBulkUsersRequest,
  AdminBulkUsersResponse,
  AdminCreateUserRequest,
  AdminCreateUserResponse,
  AdminForceLogoutResponse,
  AdminResetPasswordResponse,
  AdminUpdateUserRequest,
  AdminUser,
  AdminUserAiConfig,
  AdminUserDetail,
  AdminUserListResponse,
  AdminUsersQuery,
  AuditListResponse,
  AuditQuery,
  CreateGroupRequest,
  DeleteAdminUserResponse,
  DeleteGroupResponse,
  Group,
  GroupListResponse,
  GroupMember,
  GroupMembersResponse,
  UpdateGroupRequest,
} from "@wordfloat/contracts";
import { AppError, isUniqueViolation } from "../../lib/errors";
import type { UserRepository } from "../auth/userRepository";
import type { AdminUserRepository } from "./adminUserRepository";
import type { AuditRepository } from "./auditRepository";
import type { GroupRepository } from "./groupRepository";

export interface AdminServiceOptions {
  users: AdminUserRepository;
  userAuth: UserRepository;
  groups: GroupRepository;
  audits: AuditRepository;
  /** 用户详情里的 AI 配置概览；不返回任何 Key 明文 */
  aiOverview?: (userId: number) => AdminUserAiConfig | null;
  now?: () => Date;
}

/**
 * 管理后台业务逻辑：用户/分组/审计。
 * 所有越权、自锁、最后 admin 保护都在这里判定，路由只做校验与转发。
 */
export class AdminService {
  private readonly now: () => Date;

  constructor(private readonly options: AdminServiceOptions) {
    this.now = options.now ?? (() => new Date());
  }

  listUsers(query: AdminUsersQuery): AdminUserListResponse {
    const result = this.options.users.list(query);
    return {
      items: result.items,
      page: query.page,
      size: query.size,
      total: result.total,
      totalPages: Math.ceil(result.total / query.size),
    };
  }

  getUserDetail(userId: number): AdminUserDetail {
    const user = this.options.users.get(userId);
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    return {
      ...user,
      aiConfig: this.options.aiOverview?.(userId) ?? null,
    };
  }

  async createUser(
    actorId: number,
    input: AdminCreateUserRequest,
  ): Promise<AdminCreateUserResponse> {
    if (input.groupId) {
      if (!this.options.groups.get(input.groupId)) {
        throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
      }
    }
    const tempPassword = input.password ? null : generateTempPassword();
    const password = input.password ?? tempPassword!;
    const hash = await bcrypt.hash(password, 10);

    let userId: number;
    try {
      const created = this.options.userAuth.create({
        username: input.username,
        email: input.email.toLowerCase(),
        passwordHash: hash,
        createdAt: this.now().toISOString(),
        role: input.role,
        status: "active",
        mustChangePassword: true,
      });
      userId = created.id;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "AUTH_CONFLICT", "用户名或邮箱已被占用");
      }
      throw error;
    }
    if (input.groupId) {
      this.options.users.update(userId, { groupId: input.groupId });
    }
    this.audit(actorId, "user.create", "user", userId, {
      username: input.username,
      role: input.role,
      groupId: input.groupId ?? null,
    });
    const user = this.options.users.get(userId);
    if (!user) throw new Error("创建用户后未找到记录");
    return { user, tempPassword };
  }

  updateUser(
    actorId: number,
    targetId: number,
    patch: AdminUpdateUserRequest,
  ): AdminUser {
    const target = this.options.users.get(targetId);
    if (!target) {
      throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    }
    if (target.deletedAt) {
      throw new AppError(409, "ADMIN_CONFLICT", "用户已软删除");
    }

    if (actorId === targetId && (patch.role !== undefined || patch.status !== undefined)) {
      throw new AppError(409, "ADMIN_CONFLICT", "不能修改自己的角色或状态");
    }

    if (patch.groupId !== undefined && patch.groupId !== null) {
      if (!this.options.groups.get(patch.groupId)) {
        throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
      }
    }

    const removingAdmin =
      target.role === "admin" &&
      (patch.role === "user" || patch.status === "disabled");
    if (removingAdmin && this.options.users.countAdmins() <= 1) {
      throw new AppError(409, "ADMIN_CONFLICT", "不能移除或降级最后一个管理员");
    }

    let updated: AdminUser;
    try {
      updated = this.options.users.update(targetId, patch);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "AUTH_CONFLICT", "用户名或邮箱已被占用");
      }
      throw error;
    }

    if (patch.role !== undefined && patch.role !== target.role) {
      this.options.userAuth.bumpTokenVersion(targetId);
      this.audit(actorId, "user.role", "user", targetId, {
        from: target.role,
        to: patch.role,
      });
    }
    if (patch.status !== undefined && patch.status !== target.status) {
      if (patch.status === "disabled") {
        this.options.userAuth.bumpTokenVersion(targetId);
      }
      this.audit(actorId, "user.status", "user", targetId, {
        from: target.status,
        to: patch.status,
      });
    }
    if (patch.groupId !== undefined && patch.groupId !== target.groupId) {
      this.audit(actorId, "user.group", "user", targetId, {
        from: target.groupId,
        to: patch.groupId,
      });
    }
    if (
      patch.username !== undefined ||
      patch.email !== undefined ||
      patch.remark !== undefined
    ) {
      this.audit(actorId, "user.profile", "user", targetId, {
        username: patch.username,
        email: patch.email,
        remark: patch.remark,
      });
    }
    return this.options.users.get(targetId) ?? updated;
  }

  async resetPassword(actorId: number, targetId: number): Promise<AdminResetPasswordResponse> {
    const target = this.options.users.get(targetId);
    if (!target) throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    if (target.deletedAt) throw new AppError(409, "ADMIN_CONFLICT", "用户已软删除");
    const tempPassword = generateTempPassword();
    const hash = await bcrypt.hash(tempPassword, 10);
    this.options.userAuth.updatePassword(targetId, hash, true);
    this.options.userAuth.bumpTokenVersion(targetId);
    this.audit(actorId, "user.reset_password", "user", targetId, {
      username: target.username,
    });
    return { userId: targetId, tempPassword };
  }

  forceLogout(actorId: number, targetId: number): AdminForceLogoutResponse {
    const target = this.options.users.get(targetId);
    if (!target) throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    const tokenVersion = this.options.userAuth.bumpTokenVersion(targetId);
    this.audit(actorId, "user.force_logout", "user", targetId, {
      username: target.username,
    });
    return { userId: targetId, tokenVersion };
  }

  softDeleteUser(actorId: number, targetId: number): DeleteAdminUserResponse {
    if (actorId === targetId) {
      throw new AppError(409, "ADMIN_CONFLICT", "不能删除自己");
    }
    const target = this.options.users.get(targetId);
    if (!target) throw new AppError(404, "USER_NOT_FOUND", "用户不存在");
    if (target.role === "admin" && this.options.users.countAdmins() <= 1) {
      throw new AppError(409, "ADMIN_CONFLICT", "不能删除最后一个管理员");
    }
    if (target.deletedAt) {
      throw new AppError(409, "ADMIN_CONFLICT", "用户已软删除");
    }
    this.options.userAuth.softDelete(targetId, this.now().toISOString());
    this.audit(actorId, "user.delete", "user", targetId, {
      username: target.username,
      email: target.email,
      softDeleted: true,
    });
    return { deleted: true, id: targetId };
  }

  bulkUsers(actorId: number, input: AdminBulkUsersRequest): AdminBulkUsersResponse {
    const ids = [...new Set(input.userIds)];
    const targets = ids.map((id) => {
      const user = this.options.users.get(id);
      if (!user) throw new AppError(404, "USER_NOT_FOUND", `用户 ${id} 不存在`);
      if (user.deletedAt) throw new AppError(409, "ADMIN_CONFLICT", `用户 ${id} 已软删除`);
      return user;
    });

    if (input.action === "setGroup") {
      if (input.groupId && !this.options.groups.get(input.groupId)) {
        throw new AppError(404, "GROUP_NOT_FOUND", "目标分组不存在");
      }
    }

    if (input.action === "disable") {
      if (targets.some((user) => user.id === actorId)) {
        throw new AppError(409, "ADMIN_CONFLICT", "不能禁用自己");
      }
      const adminTargets = targets.filter(
        (user) => user.role === "admin" && user.status === "active",
      );
      if (this.options.users.countAdmins() - adminTargets.length < 1) {
        throw new AppError(409, "ADMIN_CONFLICT", "不能禁用全部管理员");
      }
    }

    for (const user of targets) {
      if (input.action === "setGroup") {
        this.options.users.update(user.id, { groupId: input.groupId ?? null });
        this.audit(actorId, "user.bulk_group", "user", user.id, {
          from: user.groupId,
          to: input.groupId ?? null,
        });
      } else {
        const status = input.action === "enable" ? "active" : "disabled";
        if (user.status !== status) {
          this.options.users.update(user.id, { status });
          if (status === "disabled") this.options.userAuth.bumpTokenVersion(user.id);
          this.audit(actorId, "user.bulk_status", "user", user.id, {
            from: user.status,
            to: status,
          });
        }
      }
    }
    return { updated: targets.length };
  }

  exportUsersCsv(query: AdminUsersQuery): string {
    const users = this.options.users.listForExport(query);
    const header = [
      "ID",
      "用户名",
      "邮箱",
      "角色",
      "状态",
      "分组",
      "词条数",
      "注册时间",
      "最后登录",
    ];
    const lines = users.map((user) =>
      [
        user.id,
        user.username,
        user.email,
        user.role,
        user.deletedAt ? "deleted" : user.status,
        user.groupName ?? "",
        user.wordCount,
        user.createdAt,
        user.lastLoginAt ?? "",
      ]
        .map(csvValue)
        .join(","),
    );
    return [header.join(","), ...lines].join("\r\n");
  }

  listGroups(): GroupListResponse {
    return { items: this.options.groups.list() };
  }

  createGroup(actorId: number, input: CreateGroupRequest): Group {
    let group: Group;
    try {
      group = this.options.groups.create(
        input.name,
        input.description,
        this.now().toISOString(),
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "GROUP_CONFLICT", "分组名称已存在");
      }
      throw error;
    }
    this.audit(actorId, "group.create", "group", group.id, { name: group.name });
    return group;
  }

  updateGroup(actorId: number, groupId: number, input: UpdateGroupRequest): Group {
    if (!this.options.groups.get(groupId)) {
      throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
    }
    let group: Group;
    try {
      group = this.options.groups.update(groupId, input);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "GROUP_CONFLICT", "分组名称已存在");
      }
      throw error;
    }
    this.audit(actorId, "group.update", "group", groupId, input);
    return group;
  }

  deleteGroup(
    actorId: number,
    groupId: number,
    strategy: "reject" | "migrate" = "reject",
    targetGroupId?: number,
  ): DeleteGroupResponse {
    const group = this.options.groups.get(groupId);
    if (!group) throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");

    if (group.memberCount > 0) {
      if (strategy === "reject") {
        throw new AppError(
          409,
          "ADMIN_CONFLICT",
          `分组仍有 ${group.memberCount} 名成员，请先移出成员或指定迁移分组`,
        );
      }
      if (!targetGroupId) {
        throw new AppError(400, "VALIDATION_ERROR", "迁移分组必须指定目标分组");
      }
      if (targetGroupId === groupId) {
        throw new AppError(400, "VALIDATION_ERROR", "不能迁移到被删除的分组本身");
      }
      if (!this.options.groups.get(targetGroupId)) {
        throw new AppError(404, "GROUP_NOT_FOUND", "目标分组不存在");
      }
      this.options.groups.deleteWithReassign(groupId, targetGroupId);
    } else {
      this.options.groups.delete(groupId);
    }
    this.audit(actorId, "group.delete", "group", groupId, {
      strategy,
      targetGroupId: targetGroupId ?? null,
    });
    return { deleted: true, id: groupId };
  }

  listGroupMembers(groupId: number): GroupMembersResponse {
    if (!this.options.groups.get(groupId)) {
      throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
    }
    return { items: this.options.groups.listMembers(groupId) };
  }

  removeGroupMembers(
    actorId: number,
    groupId: number,
    userIds: number[],
  ): { removed: number } {
    if (!this.options.groups.get(groupId)) {
      throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
    }
    const removed = this.options.groups.removeMembers(groupId, [...new Set(userIds)]);
    this.audit(actorId, "group.members_remove", "group", groupId, {
      userIds: [...new Set(userIds)],
    });
    return { removed };
  }

  listAudit(query: AuditQuery): AuditListResponse {
    const result = this.options.audits.list(query);
    return {
      items: result.items,
      page: query.page,
      size: query.size,
      total: result.total,
      totalPages: Math.ceil(result.total / query.size),
    };
  }

  private audit(
    actorId: number,
    action: string,
    targetType: string,
    targetId: number,
    detail: unknown,
  ): void {
    this.options.audits.write({
      actorUserId: actorId,
      action,
      targetType,
      targetId: String(targetId),
      detail,
      createdAt: this.now().toISOString(),
    });
  }
}

function generateTempPassword(): string {
  return `wf-${crypto.randomBytes(8).toString("base64url")}`;
}

function csvValue(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}