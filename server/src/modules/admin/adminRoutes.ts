import {
  adminBulkUsersRequestSchema,
  adminCreateUserRequestSchema,
  adminDeleteGroupQuerySchema,
  adminLoginRequestSchema,
  adminUpdateUserRequestSchema,
  adminUsersQuerySchema,
  auditQuerySchema,
  createGroupRequestSchema,
  removeGroupMembersRequestSchema,
  updateGroupRequestSchema,
} from "@wordfloat/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AdminService } from "./adminService";
import {
  ADMIN_COOKIE_NAME,
  type AdminSessionContext,
  type AdminSessionService,
} from "./adminSessionService";

const idParamSchema = z.object({
  id: z.coerce.number().int().positive("ID 不合法"),
});

export interface AdminRoutesDeps {
  config: AppConfig;
  adminService: AdminService;
  adminAuth: AdminSessionService;
}

export function registerAdminRoutes(app: FastifyInstance, deps: AdminRoutesDeps): void {
  const adminGuard = async (request: FastifyRequest): Promise<void> => {
    request.adminSession = deps.adminAuth.readSession(request);
  };
  const csrfGuard = async (request: FastifyRequest): Promise<void> => {
    deps.adminAuth.requireCsrf(request);
  };
  const writeGuards = [adminGuard, csrfGuard];

  app.post(
    "/api/admin/session",
    { config: { rateLimit: { max: 10, timeWindow: 15 * 60 * 1000 } } },
    async (request, reply) => {
      const input = parseWith(adminLoginRequestSchema, request.body, "登录信息不合法");
      const result = await deps.adminAuth.login(
        input.identifier,
        input.password,
        request.ip,
      );
      reply.setCookie(ADMIN_COOKIE_NAME, result.cookieToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: deps.config.admin.cookieSecure,
        maxAge: deps.config.admin.sessionHours * 3600,
      });
      return { user: result.user, csrfToken: result.csrfToken };
    },
  );

  app.get("/api/admin/session", { preHandler: adminGuard }, async (request) => {
    const session = requireAdminSession(request);
    return { user: session.user, csrfToken: session.csrfToken };
  });

  app.delete("/api/admin/session", async (request, reply) => {
    reply.clearCookie(ADMIN_COOKIE_NAME, { path: "/" });
    return { loggedOut: true };
  });

  app.get("/api/admin/users", { preHandler: adminGuard }, async (request) => {
    const session = requireAdminSession(request);
    void session;
    const query = parseWith(adminUsersQuerySchema, request.query, "用户查询参数不合法");
    return deps.adminService.listUsers(query);
  });

  app.get("/api/admin/users/export", { preHandler: adminGuard }, async (request, reply) => {
    const query = parseWith(adminUsersQuerySchema, request.query, "导出查询参数不合法");
    const csv = deps.adminService.exportUsersCsv(query);
    reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", 'attachment; filename="wordfloat-users.csv"')
      .send(`\uFEFF${csv}`);
  });

  app.post("/api/admin/users", { preHandler: writeGuards }, async (request, reply) => {
    const session = requireAdminSession(request);
    const body = parseWith(
      adminCreateUserRequestSchema,
      request.body,
      "新增用户参数不合法",
    );
    const result = await deps.adminService.createUser(session.user.id, body);
    reply.status(201).send(result);
  });

  app.post("/api/admin/users/bulk", { preHandler: writeGuards }, async (request) => {
    const session = requireAdminSession(request);
    const body = parseWith(
      adminBulkUsersRequestSchema,
      request.body,
      "批量操作参数不合法",
    );
    return deps.adminService.bulkUsers(session.user.id, body);
  });

  app.get("/api/admin/users/:id", { preHandler: adminGuard }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "用户 ID 不合法");
    return deps.adminService.getUserDetail(params.id);
  });

  app.patch("/api/admin/users/:id", { preHandler: writeGuards }, async (request) => {
    const session = requireAdminSession(request);
    const params = parseWith(idParamSchema, request.params, "用户 ID 不合法");
    const body = parseWith(
      adminUpdateUserRequestSchema,
      request.body,
      "用户修改参数不合法",
    );
    return deps.adminService.updateUser(session.user.id, params.id, body);
  });

  app.post(
    "/api/admin/users/:id/reset-password",
    { preHandler: writeGuards },
    async (request) => {
      const session = requireAdminSession(request);
      const params = parseWith(idParamSchema, request.params, "用户 ID 不合法");
      return deps.adminService.resetPassword(session.user.id, params.id);
    },
  );

  app.delete("/api/admin/users/:id", { preHandler: writeGuards }, async (request) => {
    const session = requireAdminSession(request);
    const params = parseWith(idParamSchema, request.params, "用户 ID 不合法");
    return deps.adminService.softDeleteUser(session.user.id, params.id);
  });

  app.post(
    "/api/admin/users/:id/force-logout",
    { preHandler: writeGuards },
    async (request) => {
      const session = requireAdminSession(request);
      const params = parseWith(idParamSchema, request.params, "用户 ID 不合法");
      return deps.adminService.forceLogout(session.user.id, params.id);
    },
  );

  app.get("/api/admin/groups", { preHandler: adminGuard }, async (request) => {
    void request;
    return deps.adminService.listGroups();
  });

  app.post("/api/admin/groups", { preHandler: writeGuards }, async (request, reply) => {
    const session = requireAdminSession(request);
    const body = parseWith(createGroupRequestSchema, request.body, "分组参数不合法");
    const group = deps.adminService.createGroup(session.user.id, body);
    reply.status(201).send(group);
  });

  app.patch("/api/admin/groups/:id", { preHandler: writeGuards }, async (request) => {
    const session = requireAdminSession(request);
    const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
    const body = parseWith(updateGroupRequestSchema, request.body, "分组参数不合法");
    return deps.adminService.updateGroup(session.user.id, params.id, body);
  });

  app.delete("/api/admin/groups/:id", { preHandler: writeGuards }, async (request) => {
    const session = requireAdminSession(request);
    const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
    const query = parseWith(
      adminDeleteGroupQuerySchema,
      request.query,
      "删除分组参数不合法",
    );
    return deps.adminService.deleteGroup(
      session.user.id,
      params.id,
      query.strategy,
      query.targetGroupId,
    );
  });

  app.get("/api/admin/groups/:id/members", { preHandler: adminGuard }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
    return deps.adminService.listGroupMembers(params.id);
  });

  app.post(
    "/api/admin/groups/:id/members/remove",
    { preHandler: writeGuards },
    async (request) => {
      const session = requireAdminSession(request);
      const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
      const body = parseWith(
        removeGroupMembersRequestSchema,
        request.body,
        "移出成员参数不合法",
      );
      return deps.adminService.removeGroupMembers(
        session.user.id,
        params.id,
        body.userIds,
      );
    },
  );

  app.get("/api/admin/audit", { preHandler: adminGuard }, async (request) => {
    void request;
    const query = parseWith(auditQuerySchema, request.query, "审计查询参数不合法");
    return deps.adminService.listAudit(query);
  });
}

function requireAdminSession(request: FastifyRequest): AdminSessionContext {
  if (!request.adminSession) {
    throw new Error("adminSession 未初始化");
  }
  return request.adminSession;
}