import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ServerPacket } from "@sh/shared";
import { buildServer } from "./app.js";

function openWs(url: string): Promise<{ ws: WebSocket; messages: ServerPacket[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: ServerPacket[] = [];
    ws.addEventListener("message", (ev) => {
      messages.push(JSON.parse(String(ev.data)) as ServerPacket);
    });
    ws.addEventListener("open", () => resolve({ ws, messages }));
    ws.addEventListener("error", (err) => reject(err));
  });
}

async function waitForPacket<T extends ServerPacket["type"]>(
  messages: ServerPacket[],
  type: T,
  timeoutMs = 3000
): Promise<Extract<ServerPacket, { type: T }>> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = messages.find((m) => m.type === type);
    if (found) return found as Extract<ServerPacket, { type: T }>;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for packet '${type}'`);
}

describe("Fastify Server & WebSocket Reconnection", () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  it("supports lobby creation, game start with bots, ping/pong, immediate mid-game reconnect, and stale socket replacement", async () => {
    const built = await buildServer({ logger: false });
    app = built.app;
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace("http://", "ws://");

    // 1. Create lobby
    const createRes = await fetch(`${address}/api/lobbies`, { method: "POST" });
    expect(createRes.status).toBe(200);
    const { code } = (await createRes.json()) as { code: string };
    expect(code).toHaveLength(4);

    // 2. Connect Alice, pick portrait, start game
    const c1 = await openWs(`${wsBase}/ws?lobby=${code}&name=Alice&token=tok-alice`);
    await waitForPacket(c1.messages, "lobby");

    c1.ws.send(JSON.stringify({ command: "select-icon", icon: "p1" }));
    await waitForPacket(c1.messages, "ok");

    c1.ws.send(JSON.stringify({ command: "start-game" }));
    const gamePacket = await waitForPacket(c1.messages, "game");
    expect(gamePacket.playerOrder).toHaveLength(5);

    // 3. Ping / pong
    c1.ws.send(JSON.stringify({ command: "ping" }));
    await waitForPacket(c1.messages, "pong");

    // 4. Abrupt disconnect & immediate reconnect (<100ms)
    c1.ws.close();
    await new Promise((r) => setTimeout(r, 80));

    const checkImmediate = await fetch(
      `${address}/api/check-login?lobby=${code}&name=Alice&token=tok-alice`
    );
    expect(checkImmediate.status).toBe(200);

    const c2 = await openWs(`${wsBase}/ws?lobby=${code}&name=Alice&token=tok-alice`);
    await waitForPacket(c2.messages, "game");

    // 5. Stale socket replacement with matching token while c2 is still open
    let c2Closed = false;
    c2.ws.addEventListener("close", () => {
      c2Closed = true;
    });

    const checkReplace = await fetch(
      `${address}/api/check-login?lobby=${code}&name=Alice&token=tok-alice`
    );
    expect(checkReplace.status).toBe(200);

    const c3 = await openWs(`${wsBase}/ws?lobby=${code}&name=Alice&token=tok-alice`);
    await waitForPacket(c3.messages, "game");
    await new Promise((r) => setTimeout(r, 100));
    expect(c2Closed).toBe(true);

    // 6. Impostor with wrong token is rejected with 403
    const checkImpostor = await fetch(
      `${address}/api/check-login?lobby=${code}&name=Alice&token=wrong`
    );
    expect(checkImpostor.status).toBe(403);

    // 7. Invalid command returns error packet without closing socket
    c3.ws.send(JSON.stringify({ command: "not-a-real-command" }));
    await waitForPacket(c3.messages, "error");
    expect(c3.ws.readyState).toBe(WebSocket.OPEN);

    c3.ws.close();
  });
});
