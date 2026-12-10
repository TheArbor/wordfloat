import { addWordRequestSchema, listWordsQuerySchema } from "@wordfloat/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AuthService } from "../auth/authService";
import { createAuthGuard, requireAuth } from "../auth/authGuard";
import type { WordService } from "./wordService";

const idParamSchema = z.object({
  id: z.coerce.number().int().positive("单词 ID 不合法"),
});

export interface WordRoutesDeps {
  config: AppConfig;
  wordService: WordService;
  authService: AuthService;
}

export function registerWordRoutes(app: FastifyInstance, deps: WordRoutesDeps): void {
  const guard = createAuthGuard(deps.config, (token) =>
    deps.authService.authenticateToken(token, deps.config),
  );

  app.get("/api/words", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const query = parseWith(listWordsQuerySchema, request.query, "查询参数不合法");
    const result = deps.wordService.list(user.id, query);
    return {
      items: result.items,
      page: query.page,
      size: query.size,
      total: result.total,
      totalPages: Math.ceil(result.total / query.size),
      serverTime: new Date().toISOString(),
    };
  });

  app.post("/api/words", { preHandler: guard }, async (request, reply) => {
    const user = requireAuth(request);
    const body = parseWith(addWordRequestSchema, request.body, "请输入合法的英文单词");
    const result = await deps.wordService.add(user.id, body.word);
    reply.status(result.created ? 201 : 200).send(result);
  });

  app.get("/api/words/:id", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "单词 ID 不合法");
    return deps.wordService.get(user.id, params.id);
  });

  app.delete("/api/words/:id", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(idParamSchema, request.params, "单词 ID 不合法");
    deps.wordService.remove(user.id, params.id);
    return { deleted: true, id: params.id };
  });
}