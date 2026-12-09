import type { FastifyInstance } from "fastify";
import type { DatabaseConnection } from "../../db/database";

/** 健康检查：同时探测数据库可用性，供部署探针和桌面端「测试连接」使用。 */
export function registerHealthRoutes(app: FastifyInstance, db: DatabaseConnection): void {
  app.get("/api/health", async () => {
    db.prepare("SELECT 1").get();
    return {
      status: "ok" as const,
      service: "wordfloat-server",
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  });
}