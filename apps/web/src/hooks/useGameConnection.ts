import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ClientCommand,
  type GameStatePacket,
  type InvestigationPacket,
  type LobbyPacket,
  type ServerPacket,
  LOBBY_CODE_LENGTH,
  MAX_AUTO_RECONNECT_ATTEMPTS,
  PING_INTERVAL_MS,
  PONG_TIMEOUT_MS,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
} from "@sh/shared";

export type ConnectionStatus = "idle" | "connected" | "reconnecting" | "disconnected";
export type ViewPage = "login" | "lobby" | "game";

const TOKEN_KEY = "sh_reconnect_token";
const SESSION_KEY = "sh_active_session";
const NAME_KEY = "sh_saved_name";

function getOrCreateToken(): string {
  try {
    const existing = sessionStorage.getItem(TOKEN_KEY);
    if (existing) return existing;
    const token =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem(TOKEN_KEY, token);
    return token;
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

function saveSession(name: string, lobby: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ name, lobby }));
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // ignore storage errors
  }
}

function loadSession(): { name: string; lobby: string } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.name === "string" &&
      typeof parsed.lobby === "string" &&
      parsed.name.length > 0 &&
      parsed.lobby.length === LOBBY_CODE_LENGTH
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadSavedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function buildWsUrl(name: string, lobby: string, token: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws?lobby=${encodeURIComponent(lobby)}&name=${encodeURIComponent(name)}&token=${encodeURIComponent(token)}`;
}

export function useGameConnection() {
  const [page, setPage] = useState<ViewPage>("login");
  const [name, setName] = useState("");
  const [lobbyCode, setLobbyCode] = useState("");
  const [lobbyState, setLobbyState] = useState<LobbyPacket | null>(null);
  const [gameState, setGameState] = useState<GameStatePacket | null>(null);
  const [investigation, setInvestigation] = useState<InvestigationPacket | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle");
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [loginError, setLoginError] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const tokenRef = useRef(getOrCreateToken());
  const wsRef = useRef<WebSocket | null>(null);
  const shouldReconnectRef = useRef(false);
  const failedAttemptsRef = useRef(0);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pongTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCredsRef = useRef<{ name: string; lobby: string } | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const clearTimers = useCallback(() => {
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (pongTimeoutRef.current) {
      clearTimeout(pongTimeoutRef.current);
      pongTimeoutRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const closeSocketSilently = useCallback(() => {
    clearTimers();
    const ws = wsRef.current;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
      wsRef.current = null;
    }
  }, [clearTimers]);

  const sendPing = useCallback((ws: WebSocket) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ command: "ping" } satisfies ClientCommand));
    if (pongTimeoutRef.current) clearTimeout(pongTimeoutRef.current);
    pongTimeoutRef.current = setTimeout(() => {
      if (wsRef.current === ws) {
        ws.close();
      }
    }, PONG_TIMEOUT_MS);
  }, []);

  const openWebSocket = useCallback(
    (playerName: string, code: string, isReconnect = false) => {
      closeSocketSilently();
      activeCredsRef.current = { name: playerName, lobby: code };
      shouldReconnectRef.current = true;
      saveSession(playerName, code);

      setName(playerName);
      setLobbyCode(code);
      setLoginError("");
      if (!isReconnect) {
        setPage((prev) => (prev === "login" ? "lobby" : prev));
        setConnectionStatus("connected");
        setReconnectAttempt(0);
      } else {
        setConnectionStatus("reconnecting");
      }

      const ws = new WebSocket(buildWsUrl(playerName, code, tokenRef.current));
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        failedAttemptsRef.current = 0;
        setConnectionStatus("connected");
        setReconnectAttempt(0);
        if (isReconnect) {
          showToast("Reconnected!");
        }
        pingIntervalRef.current = setInterval(() => {
          if (wsRef.current === ws) sendPing(ws);
        }, PING_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        failedAttemptsRef.current = 0;
        if (pongTimeoutRef.current) {
          clearTimeout(pongTimeoutRef.current);
          pongTimeoutRef.current = null;
        }
        setConnectionStatus("connected");
        setReconnectAttempt(0);

        let packet: ServerPacket;
        try {
          packet = JSON.parse(event.data) as ServerPacket;
        } catch {
          return;
        }

        switch (packet.type) {
          case "lobby":
            setLobbyState(packet);
            setGameState(null);
            setPage("lobby");
            break;
          case "game":
            setGameState(packet);
            setPage("game");
            break;
          case "investigation":
            setInvestigation(packet);
            break;
          case "error":
            showToast(packet.message);
            break;
          case "ok":
          case "pong":
            break;
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current !== ws) return;
        clearTimers();
        wsRef.current = null;

        if (!shouldReconnectRef.current) {
          clearSession();
          setPage("login");
          setLobbyState(null);
          setGameState(null);
          setConnectionStatus("idle");
          setReconnectAttempt(0);
          return;
        }

        const reason = event.reason || "";
        const isTerminal =
          reason.includes("does not exist") ||
          reason.includes("has timed out") ||
          reason.includes("already in the lobby");

        if (isTerminal) {
          shouldReconnectRef.current = false;
          clearSession();
          setPage("login");
          setLobbyState(null);
          setGameState(null);
          setConnectionStatus("idle");
          setLoginError(reason);
          return;
        }

        if (failedAttemptsRef.current < MAX_AUTO_RECONNECT_ATTEMPTS) {
          failedAttemptsRef.current += 1;
          const attempt = failedAttemptsRef.current;
          const delay = Math.min(
            RECONNECT_BASE_DELAY_MS * Math.pow(2, attempt - 1),
            RECONNECT_MAX_DELAY_MS
          );
          setConnectionStatus("reconnecting");
          setReconnectAttempt(attempt);
          if (attempt === 1) {
            showToast("Connection lost — reconnecting...");
          }
          reconnectTimerRef.current = setTimeout(() => {
            const creds = activeCredsRef.current;
            if (shouldReconnectRef.current && creds) {
              openWebSocket(creds.name, creds.lobby, true);
            }
          }, delay);
        } else {
          setConnectionStatus("disconnected");
        }
      };
    },
    [clearTimers, closeSocketSilently, sendPing, showToast]
  );

  const reconnectNow = useCallback(() => {
    const creds = activeCredsRef.current;
    if (!creds) return;
    failedAttemptsRef.current = 0;
    shouldReconnectRef.current = true;
    setReconnectAttempt(1);
    openWebSocket(creds.name, creds.lobby, true);
  }, [openWebSocket]);

  const leaveLobby = useCallback(() => {
    shouldReconnectRef.current = false;
    activeCredsRef.current = null;
    clearSession();
    closeSocketSilently();
    setPage("login");
    setLobbyState(null);
    setGameState(null);
    setInvestigation(null);
    setConnectionStatus("idle");
    setReconnectAttempt(0);
  }, [closeSocketSilently]);

  const sendCommand = useCallback(
    (cmd: ClientCommand) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(cmd));
      } else if (cmd.command !== "ping") {
        showToast("Reconnecting to server...");
        if (connectionStatus === "disconnected") {
          reconnectNow();
        }
      }
    },
    [connectionStatus, reconnectNow, showToast]
  );

  const createLobby = useCallback(
    async (playerName: string): Promise<string | null> => {
      const trimmed = playerName.trim();
      if (!trimmed) return "Please enter your name.";
      try {
        const res = await fetch("/api/lobbies", { method: "POST" });
        if (!res.ok) return "Could not create lobby. Please try again.";
        const data = (await res.json()) as { code: string };
        openWebSocket(trimmed, data.code, false);
        return null;
      } catch {
        return "Could not reach the server. Please try again.";
      }
    },
    [openWebSocket]
  );

  const joinLobby = useCallback(
    async (playerName: string, rawCode: string): Promise<string | null> => {
      const trimmed = playerName.trim();
      const code = rawCode.trim().toUpperCase();
      if (!trimmed || code.length !== LOBBY_CODE_LENGTH) {
        return "Please enter a valid lobby code and name.";
      }
      try {
        const res = await fetch(
          `/api/check-login?lobby=${encodeURIComponent(code)}&name=${encodeURIComponent(trimmed)}&token=${encodeURIComponent(tokenRef.current)}`
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          return body.error || "Unable to join lobby.";
        }
        openWebSocket(trimmed, code, false);
        return null;
      } catch {
        return "Could not reach the server. Please try again.";
      }
    },
    [openWebSocket]
  );

  // Auto-rejoin after page refresh + instant recovery on online / tab visible
  useEffect(() => {
    const urlLobby = new URLSearchParams(window.location.search)
      .get("lobby")
      ?.trim()
      .toUpperCase()
      .slice(0, LOBBY_CODE_LENGTH);

    const saved = loadSession();
    if (saved && (!urlLobby || urlLobby === saved.lobby)) {
      joinLobby(saved.name, saved.lobby).then((err) => {
        if (err) {
          clearSession();
        }
      });
    }

    const onOnline = () => {
      if (
        shouldReconnectRef.current &&
        activeCredsRef.current &&
        (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN)
      ) {
        reconnectNow();
      }
    };

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        shouldReconnectRef.current &&
        activeCredsRef.current
      ) {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          reconnectNow();
        } else {
          sendPing(wsRef.current);
        }
      }
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      shouldReconnectRef.current = false;
      closeSocketSilently();
    };
  }, [closeSocketSilently, joinLobby, reconnectNow, sendPing]);

  return {
    page,
    name,
    lobbyCode,
    lobbyState,
    gameState,
    investigation,
    clearInvestigation: () => setInvestigation(null),
    connectionStatus,
    reconnectAttempt,
    loginError,
    toast,
    showToast,
    createLobby,
    joinLobby,
    leaveLobby,
    reconnectNow,
    sendCommand,
  };
}
