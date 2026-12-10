import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { openDatabase, migrateDatabase } from "../src/db/database";
import { SqliteAdminUserRepository } from "../src/modules/admin/adminUserRepository";
import { AdminService } from "../src/modules/admin/adminService";
import { SqliteAuditRepository } from "../src/modules/admin/auditRepository";
import { SqliteGroupRepository } from "../src/modules/admin/groupRepository";
import { SqliteUserRepository } from "../src/modules/auth/userRepository";
import { FakeDefinitionProvider, testConfig } from "./helpers";

let runningApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(runningApps.map((app) => app.close()));
  runningApps = [];
});

interface Setup {
  app: FastifyInstance;
  adminToken: string;
  memberToken: string;
  adminId: number;
  memberId: number;
  cookie: string;
  csrf: string;
}

async function register(
  app: FastifyInstance,
  username: string,
): Promise<{ id: number; token: string }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: {
      username,
      email: `${username}@example.com`,
      password: "password123",
    },
  });
  expect(response.statusCode).toBe(201);
  const body = response.json();
  return { id: body.user.id, token: body.token };
}

async function login(app: FastifyInstance, identifier: string, password: string) {
  return app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { identifier, password },
  });
}

async function adminLogin(app: FastifyInstance, identifier: string, password: string) {
  return app.inject({
    method: "POST",
    url: "/api/admin/session",
    payload: { identifier, password },
  });
}

function cookieFrom(response: Awaited<ReturnType<typeof adminLogin>>): string {
  const raw = response.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : raw;
  return (first ?? "").split(";")[0] ?? "";
}

function adminHeaders(cookie: string, csrf: string): Record<string, string> {
  return { cookie, "x-csrf-token": csrf };
}

async function createAdminUser(
  app: FastifyInstance,
  cookie: string,
  csrf: string,
  payload: Record<string, unknown>,
) {
  return app.inject({
    method: "POST",
    url: "/api/admin/users",
    headers: adminHeaders(cookie, csrf),
    payload,
  });
}

async function setup(): Promise<Setup> {
  const app = await buildApp({
    config: testConfig(),
    database: openDatabase(":memory:"),
    definitionProvider: new FakeDefinitionProvider(),
  });
  runningApps.push(app);

  const admin = await register(app, "root_admin");
  const member = await register(app, "member_user");
  const session = await adminLogin(app, "root_admin", "password123");
  expect(session.statusCode).toBe(200);
  const sessionBody = session.json();

  return {
    app,
    adminToken: admin.token,
    memberToken: member.token,
    adminId: admin.id,
    memberId: member.id,
    cookie: cookieFrom(session),
    csrf: sessionBody.csrfToken,
  };
}

describe("管理后台", () => {
  it("首个用户是 admin；后台会话/列表/CSRF/禁用登录/改密", async () => {
    const { app, memberToken, adminId, memberId, cookie, csrf } = await setup();

    const current = await app.inject({
      method: "GET",
      url: "/api/admin/session",
      headers: { cookie },
    });
    expect(current.statusCode).toBe(200);
    expect(current.json().user.id).toBe(adminId);
    expect(current.json().csrfToken).toBe(csrf);

    const users = await app.inject({
      method: "GET",
      url: "/api/admin/users?page=1&size=20",
      headers: { cookie },
    });
    expect(users.statusCode).toBe(200);
    expect(users.json().total).toBe(2);
    expect(users.json().items.find((item: { id: number }) => item.id === adminId).role).toBe(
      "admin",
    );

    const withoutCsrf = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberId}`,
      headers: { cookie },
      payload: { status: "disabled" },
    });
    expect(withoutCsrf.statusCode).toBe(403);

    const disabled = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { status: "disabled" },
    });
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json().status).toBe("disabled");

    const disabledLogin = await login(app, "member_user", "password123");
    expect(disabledLogin.statusCode).toBe(403);
    expect(disabledLogin.json().error.code).toBe("AUTH_DISABLED");

    const nonAdminSession = await adminLogin(app, "member_user", "password123");
    expect(nonAdminSession.statusCode).toBe(403);

    const selfRole = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${adminId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { role: "user" },
    });
    expect(selfRole.statusCode).toBe(409);

    const selfStatus = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${adminId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { status: "disabled" },
    });
    expect(selfStatus.statusCode).toBe(409);

    const selfDelete = await app.inject({
      method: "DELETE",
      url: `/api/admin/users/${adminId}`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(selfDelete.statusCode).toBe(409);

    await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { status: "active" },
    });

    const reset = await app.inject({
      method: "POST",
      url: `/api/admin/users/${memberId}/reset-password`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(reset.statusCode).toBe(200);
    const tempPassword = reset.json().tempPassword as string;
    expect(tempPassword.length).toBeGreaterThan(8);

    const tempLogin = await login(app, "member_user", tempPassword);
    expect(tempLogin.statusCode).toBe(200);
    expect(tempLogin.json().mustChangePassword).toBe(true);
    const memberTempToken = tempLogin.json().token as string;

    const changed = await app.inject({
      method: "POST",
      url: "/api/auth/password",
      headers: { authorization: `Bearer ${memberTempToken}` },
      payload: { currentPassword: tempPassword, newPassword: "password456" },
    });
    expect(changed.statusCode).toBe(200);

    const newLogin = await login(app, "member_user", "password456");
    expect(newLogin.statusCode).toBe(200);
    expect(newLogin.json().mustChangePassword).toBe(false);

    const audit = await app.inject({
      method: "GET",
      url: "/api/admin/audit?page=1&size=50",
      headers: { cookie },
    });
    expect(audit.statusCode).toBe(200);
    const actions = audit.json().items.map((item: { action: string }) => item.action);
    expect(actions).toContain("user.status");
    expect(actions).toContain("user.reset_password");

    const loggedOut = await app.inject({
      method: "DELETE",
      url: "/api/admin/session",
      headers: { cookie },
    });
    expect(loggedOut.statusCode).toBe(200);
    expect(String(loggedOut.headers["set-cookie"] ?? "")).toContain("wordfloat_admin=;");
    expect((await app.inject({
      method: "GET",
      url: "/api/admin/session",
    })).statusCode).toBe(401);

    // 防止误判：Bearer token 不能直接访问后台；普通用户 token 返回 403
    const freshMemberLogin = await login(app, "member_user", "password456");
    const freshMemberToken = freshMemberLogin.json().token as string;
    expect(
      (await app.inject({
        method: "GET",
        url: "/api/admin/users",
        headers: { authorization: `Bearer ${freshMemberToken}` },
      })).statusCode,
    ).toBe(403);
  });

  it("分组 CRUD、成员数与用户分组分配、审计写入", async () => {
    const { app, memberId, cookie, csrf } = await setup();

    const created = await app.inject({
      method: "POST",
      url: "/api/admin/groups",
      headers: adminHeaders(cookie, csrf),
      payload: { name: "Learners A", description: "第一组" },
    });
    expect(created.statusCode).toBe(201);
    const groupId = created.json().id as number;

    const assigned = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${memberId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { groupId },
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().groupId).toBe(groupId);

    let groups = await app.inject({
      method: "GET",
      url: "/api/admin/groups",
      headers: { cookie },
    });
    expect(groups.json().items[0].memberCount).toBe(1);

    const updated = await app.inject({
      method: "PATCH",
      url: `/api/admin/groups/${groupId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { name: "Learners B" },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().name).toBe("Learners B");

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/admin/groups/${groupId}`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(deleted.statusCode).toBe(409);
    expect(deleted.json().error.code).toBe("ADMIN_CONFLICT");

    const removedMember = await app.inject({
      method: "POST",
      url: `/api/admin/groups/${groupId}/members/remove`,
      headers: adminHeaders(cookie, csrf),
      payload: { userIds: [memberId] },
    });
    expect(removedMember.statusCode).toBe(200);
    expect(removedMember.json().removed).toBe(1);

    const deletedAfterEmpty = await app.inject({
      method: "DELETE",
      url: `/api/admin/groups/${groupId}`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(deletedAfterEmpty.statusCode).toBe(200);

    groups = await app.inject({
      method: "GET",
      url: "/api/admin/groups",
      headers: { cookie },
    });
    expect(groups.json().items).toHaveLength(0);

    const audit = await app.inject({
      method: "GET",
      url: "/api/admin/audit?page=1&size=50",
      headers: { cookie },
    });
    const actions = audit.json().items.map((item: { action: string }) => item.action);
    expect(actions).toContain("group.create");
    expect(actions).toContain("user.group");
    expect(actions).toContain("group.delete");
  });

  it("后台 cookie + CSRF 可以修改自己的密码", async () => {
    const { app, cookie, csrf } = await setup();

    const changed = await app.inject({
      method: "POST",
      url: "/api/auth/password",
      headers: adminHeaders(cookie, csrf),
      payload: { currentPassword: "password123", newPassword: "password456" },
    });
    expect(changed.statusCode).toBe(200);

    const loginWithNew = await adminLogin(app, "root_admin", "password456");
    expect(loginWithNew.statusCode).toBe(200);

    const oldPassword = await adminLogin(app, "root_admin", "password123");
    expect(oldPassword.statusCode).toBe(401);
  });

  it("最后一个 admin 不能被降级或删除（服务层保护）", async () => {
    const db = openDatabase(":memory:");
    migrateDatabase(db);
    const userRepo = new SqliteUserRepository(db);
    const adminRepo = new SqliteAdminUserRepository(db);
    const admin = userRepo.create({
      username: "only_admin",
      email: "only_admin@example.com",
      passwordHash: "hash",
      createdAt: new Date().toISOString(),
      role: "admin",
      status: "active",
      mustChangePassword: false,
    });

    const service = new AdminService({
      users: adminRepo,
      userAuth: userRepo,
      groups: new SqliteGroupRepository(db),
      audits: new SqliteAuditRepository(db),
    });

    expect(() =>
      service.updateUser(999, admin.id, { role: "user" }),
    ).toThrowError(/最后一个管理员/);
    expect(() => service.softDeleteUser(999, admin.id)).toThrowError(/最后一个管理员/);
    db.close();
  });

  it("新增用户：临时密码、mustChange、重复 409、审计 user.create", async () => {
    const { app, cookie, csrf } = await setup();

    const created = await createAdminUser(app, cookie, csrf, {
      username: "created_user",
      email: "created_user@example.com",
      role: "user",
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().user.mustChangePassword).toBe(true);
    expect(created.json().tempPassword).toMatch(/^wf-/);

    const loginByTemp = await login(app, "created_user", created.json().tempPassword);
    expect(loginByTemp.statusCode).toBe(200);
    expect(loginByTemp.json().mustChangePassword).toBe(true);

    const duplicateUsername = await createAdminUser(app, cookie, csrf, {
      username: "created_user",
      email: "other@example.com",
    });
    expect(duplicateUsername.statusCode).toBe(409);

    const duplicateEmail = await createAdminUser(app, cookie, csrf, {
      username: "other_user",
      email: "created_user@example.com",
    });
    expect(duplicateEmail.statusCode).toBe(409);

    const audit = await app.inject({
      method: "GET",
      url: "/api/admin/audit?page=1&size=50",
      headers: { cookie },
    });
    expect(audit.json().items.some((item: { action: string }) => item.action === "user.create")).toBe(
      true,
    );
  });

  it("token_version 失效、软删除登录 403、默认列表隐藏、CSV 不含敏感字段", async () => {
    const { app, cookie, csrf } = await setup();

    const created = await createAdminUser(app, cookie, csrf, {
      username: "token_user",
      email: "token_user@example.com",
      password: "password123",
    });
    expect(created.statusCode).toBe(201);
    const userId = created.json().user.id as number;

    const userLogin = await login(app, "token_user", "password123");
    const oldToken = userLogin.json().token as string;
    expect(
      (await app.inject({
        method: "GET",
        url: "/api/words",
        headers: { authorization: `Bearer ${oldToken}` },
      })).statusCode,
    ).toBe(200);

    const noProvider = await app.inject({
      method: "GET",
      url: "/api/admin/users?q=token_user&hasProvider=false&page=1&size=20",
      headers: { cookie },
    });
    expect(noProvider.json().total).toBe(1);
    const withProvider = await app.inject({
      method: "GET",
      url: "/api/admin/users?q=token_user&hasProvider=true&page=1&size=20",
      headers: { cookie },
    });
    expect(withProvider.json().total).toBe(0);

    const forced = await app.inject({
      method: "POST",
      url: `/api/admin/users/${userId}/force-logout`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(forced.statusCode).toBe(200);
    expect(
      (await app.inject({
        method: "GET",
        url: "/api/words",
        headers: { authorization: `Bearer ${oldToken}` },
      })).statusCode,
    ).toBe(401);

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/admin/users/${userId}`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(deleted.statusCode).toBe(200);
    expect((await login(app, "token_user", "password123")).statusCode).toBe(403);

    const defaultList = await app.inject({
      method: "GET",
      url: "/api/admin/users?q=token_user&page=1&size=20",
      headers: { cookie },
    });
    expect(defaultList.json().total).toBe(0);

    const withDeleted = await app.inject({
      method: "GET",
      url: "/api/admin/users?q=token_user&includeDeleted=true&page=1&size=20",
      headers: { cookie },
    });
    expect(withDeleted.json().total).toBe(1);
    expect(withDeleted.json().items[0].deletedAt).toBeTypeOf("string");

    const csv = await app.inject({
      method: "GET",
      url: "/api/admin/users/export?q=token_user&includeDeleted=true",
      headers: { cookie },
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain("ID,用户名,邮箱");
    expect(csv.body).toContain("token_user");
    expect(csv.body).not.toContain("password123");
    expect(csv.body).not.toContain("API_KEY");
  });

  it("编辑用户名冲突 409、批量分组审计、分组迁移删除", async () => {
    const { app, cookie, csrf } = await setup();

    const first = await createAdminUser(app, cookie, csrf, {
      username: "bulk_a",
      email: "bulk_a@example.com",
      password: "password123",
    });
    const second = await createAdminUser(app, cookie, csrf, {
      username: "bulk_b",
      email: "bulk_b@example.com",
      password: "password123",
    });
    const firstId = first.json().user.id as number;
    const secondId = second.json().user.id as number;

    const conflict = await app.inject({
      method: "PATCH",
      url: `/api/admin/users/${secondId}`,
      headers: adminHeaders(cookie, csrf),
      payload: { username: "bulk_a" },
    });
    expect(conflict.statusCode).toBe(409);

    const groupA = await app.inject({
      method: "POST",
      url: "/api/admin/groups",
      headers: adminHeaders(cookie, csrf),
      payload: { name: "Bulk A", description: "" },
    });
    const groupB = await app.inject({
      method: "POST",
      url: "/api/admin/groups",
      headers: adminHeaders(cookie, csrf),
      payload: { name: "Bulk B", description: "" },
    });
    const groupAId = groupA.json().id as number;
    const groupBId = groupB.json().id as number;

    const bulk = await app.inject({
      method: "POST",
      url: "/api/admin/users/bulk",
      headers: adminHeaders(cookie, csrf),
      payload: { userIds: [firstId, secondId], action: "setGroup", groupId: groupAId },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json().updated).toBe(2);

    const audit = await app.inject({
      method: "GET",
      url: "/api/admin/audit?page=1&size=50",
      headers: { cookie },
    });
    expect(
      audit.json().items.filter((item: { action: string }) => item.action === "user.bulk_group"),
    ).toHaveLength(2);

    const migrate = await app.inject({
      method: "DELETE",
      url: `/api/admin/groups/${groupAId}?strategy=migrate&targetGroupId=${groupBId}`,
      headers: adminHeaders(cookie, csrf),
    });
    expect(migrate.statusCode).toBe(200);

    const membersB = await app.inject({
      method: "GET",
      url: `/api/admin/groups/${groupBId}/members`,
      headers: { cookie },
    });
    expect(membersB.json().items.map((item: { id: number }) => item.id).sort()).toEqual(
      [firstId, secondId].sort(),
    );
  });
});