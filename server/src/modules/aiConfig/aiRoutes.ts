import {
  acceptAiConsentRequestSchema,
  createAiProviderRequestSchema,
  updateAiProviderRequestSchema,
  updateAiSettingsRequestSchema,
} from "@wordfloat/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AuthService } from "../auth/authService";
import { createAuthGuard, requireAuth } from "../auth/authGuard";
import type { AiCatalogService } from "./aiCatalogService";

const idParamSchema = z.object({
  id: z.coerce.number().int().positive("ID 不合法"),
});

const testBodySchema = z.object({
  modelId: z.number().int().positive().optional(),
});

export interface AiRoutesDeps {
  config: AppConfig;
  aiService: AiCatalogService;
  authService: AuthService;
}

export function registerAiRoutes(app: FastifyInstance, deps: AiRoutesDeps): void {
  const guard = createAuthGuard(deps.config, (token) =>
    deps.authService.authenticateToken(token, deps.config),
  );

  app.get("/api/ai/consent", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    return deps.aiService.getConsent(user.id);
  });

  app.post("/api/ai/consent", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const body = parseWith(
      acceptAiConsentRequestSchema,
      request.body,
      "免责声明确认不合法",
    );
    return deps.aiService.acceptConsent(user.id, body, request.ip);
  });

  app.get("/api/ai/providers", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    return deps.aiService.listUserProviders(user.id);
  });

  app.post("/api/ai/providers", { preHandler: guard }, async (request, reply) => {
    const user = requireAuth(request);
    const body = parseWith(
      createAiProviderRequestSchema,
      request.body,
      "供应商参数不合法",
    );
    const provider = deps.aiService.createUserProvider(user.id, body);
    reply.status(201).send(provider);
  });

  app.patch("/api/ai/providers/:id", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    const body = parseWith(
      updateAiProviderRequestSchema,
      request.body,
      "供应商参数不合法",
    );
    return deps.aiService.updateUserProvider(user.id, params.id, body);
  });

  app.delete("/api/ai/providers/:id", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    return deps.aiService.deleteUserProvider(user.id, params.id);
  });

  app.post("/api/ai/providers/:id/test", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    const body = parseWith(testBodySchema, request.body ?? {}, "测试参数不合法");
    return deps.aiService.testUserProvider(user.id, params.id, body.modelId);
  });

  app.post("/api/ai/providers/:id/import-models", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "供应商 ID 不合法");
    return deps.aiService.importModels(user.id, params.id);
  });

  app.get("/api/ai/models", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    return deps.aiService.listUserModels(user.id);
  });

  app.patch("/api/ai/settings", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const body = parseWith(
      updateAiSettingsRequestSchema,
      request.body,
      "默认模型参数不合法",
    );
    return deps.aiService.updateSettings(user.id, body);
  });
}