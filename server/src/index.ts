import dotenv from "dotenv";
import { buildApp } from "./app";
import { loadConfig } from "./config";

async function main(): Promise<void> {
  dotenv.config({ quiet: true });
  const config = loadConfig();
  const app = await buildApp({ config });

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, "收到退出信号，正在关闭服务");
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "关闭服务失败");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    {
      port: config.port,
      databasePath: config.databasePath,
      aiBaseUrl: config.ai.baseUrl,
      aiModel: config.ai.model,
    },
    "WordFloat 服务已启动",
  );
}

main().catch((error) => {
  console.error("[wordfloat] 启动失败：", error instanceof Error ? error.message : error);
  process.exit(1);
});