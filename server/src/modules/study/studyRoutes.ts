import { submitStudyAttemptRequestSchema } from "@wordfloat/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AuthService } from "../auth/authService";
import { createAuthGuard, requireAuth } from "../auth/authGuard";
import type { StudyService } from "./studyService";

const sessionIdParamSchema = z.object({
  id: z.coerce.number().int().positive("学习轮次 ID 不合法"),
});

export interface StudyRoutesDeps {
  config: AppConfig;
  studyService: StudyService;
  authService: AuthService;
}

export function registerStudyRoutes(app: FastifyInstance, deps: StudyRoutesDeps): void {
  const guard = createAuthGuard(deps.config, (token) =>
    deps.authService.authenticateToken(token, deps.config),
  );

  app.post("/api/study/sessions", { preHandler: guard }, async (request, reply) => {
    const user = requireAuth(request);
    const session = await deps.studyService.startSession(user.id);
    reply.status(201).send(session);
  });

  app.get("/api/study/sessions/:id", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(sessionIdParamSchema, request.params, "学习轮次 ID 不合法");
    return deps.studyService.getSession(user.id, params.id);
  });

  app.post("/api/study/sessions/:id/attempts", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    const params = parseWith(sessionIdParamSchema, request.params, "学习轮次 ID 不合法");
    const body = parseWith(
      submitStudyAttemptRequestSchema,
      request.body,
      "请提交全部 7 篇材料的翻译",
    );
    return deps.studyService.submitAttempt(user.id, params.id, body.translations);
  });

  app.get("/api/study/stats", { preHandler: guard }, async (request) => {
    const user = requireAuth(request);
    return deps.studyService.stats(user.id);
  });
}