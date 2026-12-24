# Secret Hitler Online (TypeScript Edition)

Lightweight full-stack TypeScript rewrite using **Node.js 22**, **Fastify 5**, **`@fastify/websocket`**, **Vite 6**, **React 19**, **Tailwind CSS v4**, and **Zod**.

## Architecture

- `packages/shared`: Shared TypeScript types, constants, and Zod WebSocket schemas.
- `apps/server`: In-memory Fastify 5 + WebSocket server, Secret Hitler rules engine, CPU bots, and static SPA hosting in production.
- `apps/web`: Vite + React 19 + Tailwind CSS v4 frontend with automatic heartbeat, exponential-backoff reconnect, and session auto-rejoin.

## Local Development

```bash
pnpm install
pnpm --filter @sh/shared build
pnpm dev
```

- Backend: `http://localhost:6600` (`/api/ping`, `/ws`)
- Frontend (Vite dev server with proxy): `http://localhost:5173`

## Tests & Build

```bash
pnpm test
pnpm build
```

## Production (Single Docker Container)

```bash
docker compose up -d --build
```

The single container serves both the built React frontend and the Fastify API/WebSocket server on `127.0.0.1:6600`, ready to sit behind Nginx.
