import { buildServer } from "./app.js";

const port = Number(process.env.PORT ?? 6600);
const host = process.env.HOST ?? "0.0.0.0";

const { app } = await buildServer({ logger: true });

try {
  await app.listen({ port, host });
  app.log.info(`Secret Hitler Online server listening on http://${host}:${port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
