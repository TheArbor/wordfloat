import { loginRequestSchema, registerRequestSchema } from "@wordfloat/contracts";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../../config";
import { parseWith } from "../../lib/errors";
import type { AuthService } from "./authService";
import { signAuthToken } from "./tokens";

export interface AuthRoutesDeps {
  config: AppConfig;
  authService: AuthService;
}

const AUTH_RATE_LIMIT = { max: 20, timeWindow: 15 * 60 * 1000 };

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  app.post(
    "/api/auth/register",
    { config: { rateLimit: AUTH_RATE_LIMIT } },
    async (request, reply) => {
      const input = parseWith(registerRequestSchema, request.body, "注册信息不合法");
      const user = await deps.authService.register(input);
      reply.status(201).send({
        token: signAuthToken(user, deps.config),
        user,
        mustChangePassword: user.mustChangePassword,
      });
    },
  );

  app.post(
    "/api/auth/login",
    { config: { rateLimit: AUTH_RATE_LIMIT } },
    async (request) => {
      const input = parseWith(loginRequestSchema, request.body, "登录信息不合法");
      const user = await deps.authService.login(input);
      return {
        token: signAuthToken(user, deps.config),
        user,
        mustChangePassword: user.mustChangePassword,
      };
    },
  );
}