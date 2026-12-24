import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { WebSocket } from "ws";
import {
  ClientCommandSchema,
  MAX_USERNAME_LENGTH,
  PING_INTERVAL_MS,
} from "@sh/shared";
import { LobbyManager } from "./lobby/manager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ServerOptions {
  logger?: boolean;
  staticDir?: string;
}

export async function buildServer(
  options: ServerOptions = {}
): Promise<{ app: FastifyInstance; lobbyManager: LobbyManager }> {
  const app = Fastify({ logger: options.logger ?? false });
  const lobbyManager = new LobbyManager();

  await app.register(cors, { origin: true });
  await app.register(websocket, {
    options: {
      maxPayload: 64 * 1024,
    },
  });

  // Track liveness for every WebSocket using native WS ping/pong frames
  const aliveSockets = new WeakMap<WebSocket, boolean>();
  const wsHeartbeat = setInterval(() => {
    for (const client of app.websocketServer.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
  }, PING_INTERVAL_MS);
  wsHeartbeat.unref?.();

  app.addHook("onClose", async () => {
    clearInterval(wsHeartbeat);
    lobbyManager.close();
  });

  // ---- REST API ----

  app.get("/api/ping", async () => ({ ok: true }));

  app.post("/api/lobbies", async (_req, reply) => {
    const lobby = lobbyManager.createLobby();
    return reply.code(200).send({ code: lobby.code });
  });

  app.get<{
    Querystring: { lobby?: string; name?: string; token?: string };
  }>("/api/check-login", async (req, reply) => {
    const code = req.query.lobby?.trim().toUpperCase();
    const name = req.query.name?.trim();
    const token = req.query.token?.trim();

    if (!code || !name || name.length > MAX_USERNAME_LENGTH) {
      return reply.code(400).send({ error: "Lobby code and valid name are required." });
    }

    const lobby = lobbyManager.getLobby(code);
    if (!lobby) {
      return reply.code(404).send({ error: "No such lobby found." });
    }

    const result = lobby.checkLogin(name, token);
    if (!result.ok) {
      return reply.code(result.status).send({ error: result.message });
    }
    return reply.code(200).send({ ok: true, message: result.message });
  });

  // ---- WebSocket ----

  app.get<{
    Querystring: { lobby?: string; name?: string; token?: string };
  }>("/ws", { websocket: true }, (socket, req) => {
    const code = req.query.lobby?.trim().toUpperCase();
    const name = req.query.name?.trim();
    const token = req.query.token?.trim();

    if (!code || !name || name.length > MAX_USERNAME_LENGTH) {
      socket.close(1002, "Lobby and valid name must be specified.");
      return;
    }

    const lobby = lobbyManager.getLobby(code);
    if (!lobby) {
      socket.close(1002, `The lobby '${code}' does not exist.`);
      return;
    }

    const result = lobby.connectUser(socket, name, token);
    if (!result.ok) {
      socket.close(1002, result.message);
      return;
    }

    aliveSockets.set(socket, true);
    socket.on("pong", () => {
      aliveSockets.set(socket, true);
    });

    socket.on("message", (raw: Buffer | string) => {
      aliveSockets.set(socket, true);
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        socket.send(JSON.stringify({ type: "error", message: "Invalid JSON payload." }));
        return;
      }

      const parsed = ClientCommandSchema.safeParse(parsedJson);
      if (!parsed.success) {
        socket.send(
          JSON.stringify({
            type: "error",
            message: "Invalid command: " + parsed.error.issues[0]?.message,
          })
        );
        return;
      }

      lobby.handleCommand(socket, name, parsed.data);
    });

    socket.on("close", () => {
      lobby.disconnectUser(socket, name);
    });

    socket.on("error", (err: Error) => {
      app.log.warn({ err, code, name }, "WebSocket error");
    });
  });

  // ---- Static Frontend (Production Single-Container Mode) ----
  const staticDir =
    options.staticDir ?? path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(staticDir)) {
    await app.register(fastifyStatic, {
      root: staticDir,
      prefix: "/",
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/") || req.url.startsWith("/ws")) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return { app, lobbyManager };
}
