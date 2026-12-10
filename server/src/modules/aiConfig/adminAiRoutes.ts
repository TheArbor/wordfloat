import {
  adminCreateAiModelRequestSchema,
  adminUpdateAiModelRequestSchema,
  adminUpdateUserProviderRequestSchema,
  createAiProviderRequestSchema,
  updateAiProviderRequestSchema,
  updateGroupModelsRequestSchema,
} from "@wordfloat/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AdminSessionService } from "../admin/adminSessionService";
import type { AiCatalogService } from "./aiCatalogService";

const idParamSchema = z.object({
  id: z.coerce.number().int().positive("ID 不合法"),
});

export interface AdminAiRoutesDeps {
  config: AppConfig;
  aiService: AiCatalogService;
  adminAuth: AdminSessionService;
}

export function registerAdminAiRoutes(
  app: FastifyInstance,
  deps: AdminAiRoutesDeps,
): void {
  const adminGuard = async (request: FastifyRequest): Promise<void> => {
    request.adminSession = deps.adminAuth.readSession(request);
  };
  const csrfGuard = async (request: FastifyRequest): Promise<void> => {
    deps.adminAuth.requireCsrf(request);
  };
  const writeGuards = [adminGuard, csrfGuard];

  app.get("/api/admin/ai/providers", { preHandler: adminGuard }, async () =>
    deps.aiService.adminListProviders(),
  );

  app.post("/api/admin/ai/providers", { preHandler: writeGuards }, async (request, reply) => {
    const body = parseWith(
      createAiProviderRequestSchema,
      request.body,
      "平台供应商参数不合法",
    );
    reply.status(201).send(deps.aiService.adminCreateProvider(body));
  });

  app.patch("/api/admin/ai/providers/:id", { preHandler: writeGuards }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    const body = parseWith(
      updateAiProviderRequestSchema,
      request.body,
      "平台供应商参数不合法",
    );
    return deps.aiService.adminUpdateProvider(params.id, body);
  });

  app.delete("/api/admin/ai/providers/:id", { preHandler: writeGuards }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    return deps.aiService.adminDeleteProvider(params.id);
  });

  app.get("/api/admin/ai/models", { preHandler: adminGuard }, async () => ({
    items: deps.aiService.adminListModels(),
  }));

  app.post("/api/admin/ai/models", { preHandler: writeGuards }, async (request, reply) => {
    const body = parseWith(
      adminCreateAiModelRequestSchema,
      request.body,
      "平台模型参数不合法",
    );
    reply.status(201).send(deps.aiService.adminCreateModel(body));
  });

  app.patch("/api/admin/ai/models/:id", { preHandler: writeGuards }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "模型 ID 不合法");
    const body = parseWith(
      adminUpdateAiModelRequestSchema,
      request.body,
      "平台模型参数不合法",
    );
    return deps.aiService.adminUpdateModel(params.id, body);
  });

  app.delete("/api/admin/ai/models/:id", { preHandler: writeGuards }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "模型 ID 不合法");
    return deps.aiService.adminDeleteModel(params.id);
  });

  app.get("/api/admin/ai/user-providers", { preHandler: adminGuard }, async () =>
    deps.aiService.adminListUserProviders(),
  );

  app.patch(
    "/api/admin/ai/user-providers/:id",
    { preHandler: writeGuards },
    async (request) => {
      const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
      const body = parseWith(
        adminUpdateUserProviderRequestSchema,
        request.body,
        "供应商状态参数不合法",
      );
      return deps.aiService.adminSetUserProviderStatus(params.id, body);
    },
  );

  app.get("/api/admin/groups/:id/models", { preHandler: adminGuard }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
    return deps.aiService.adminGetGroupModels(params.id);
  });

  app.put("/api/admin/groups/:id/models", { preHandler: writeGuards }, async (request) => {
    const params = parseWith(idParamSchema, request.params, "分组 ID 不合法");
    const body = parseWith(
      updateGroupModelsRequestSchema,
      request.body,
      "分组授权参数不合法",
    );
    return deps.aiService.adminSetGroupModels(params.id, body);
  });
}