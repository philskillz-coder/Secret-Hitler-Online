import type { WebSocket } from "ws";
import {
  type ClientCommand,
  type LobbyPacket,
  type ServerPacket,
  DEFAULT_ICON,
  LOBBY_CODE_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from "@sh/shared";
import { CpuPlayer } from "../game/bot.js";
import { SecretHitlerGame } from "../game/engine.js";

const CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTWXYZ";
const LOBBY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const PLAYER_GRACE_MS = 5_000; // 5 seconds grace before removing disconnected player from pre-game lobby
const CPU_ACTION_DELAY_MS = 2_000;

export interface ConnectionInfo {
  socket: WebSocket;
  username: string;
  token?: string;
}

export interface LoginCheckResult {
  ok: boolean;
  status: number;
  message: string;
}

export class Lobby {
  public readonly code: string;
  private game: SecretHitlerGame | null = null;
  private bots: CpuPlayer[] = [];

  // Active socket connections keyed by username
  private connections = new Map<string, ConnectionInfo>();
  // Ordered list of human players in the lobby (preserved during grace period)
  private lobbyMembers: string[] = [];
  // Human players belonging to the current game
  private gameMembers = new Set<string>();
  // Icons and preferred icons
  private icons = new Map<string, string>();
  private preferredIcons = new Map<string, string>();
  // Reconnect tokens keyed by username
  private tokens = new Map<string, string>();

  private disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private cpuTimer: ReturnType<typeof setTimeout> | null = null;
  private expiresAt: number = Date.now() + LOBBY_TIMEOUT_MS;

  constructor(code: string) {
    this.code = code;
    this.touch();
  }

  touch(): void {
    this.expiresAt = Date.now() + LOBBY_TIMEOUT_MS;
  }

  hasTimedOut(): boolean {
    return Date.now() >= this.expiresAt;
  }

  isInGame(): boolean {
    return this.game !== null;
  }

  isFull(): boolean {
    return this.lobbyMembers.length >= MAX_PLAYERS;
  }

  private isSocketOpen(socket: WebSocket | undefined): boolean {
    return socket !== undefined && socket.readyState === 1; // WebSocket.OPEN
  }

  private isTokenValid(username: string, token?: string): boolean {
    if (!token) return false;
    return this.tokens.get(username) === token;
  }

  hasOpenConnection(username: string): boolean {
    return this.isSocketOpen(this.connections.get(username)?.socket);
  }

  checkLogin(username: string, token?: string): LoginCheckResult {
    if (this.isInGame()) {
      if (!this.gameMembers.has(username)) {
        return { ok: false, status: 409, message: "The lobby is currently in a game." };
      }
      if (this.hasOpenConnection(username) && !this.isTokenValid(username, token)) {
        return {
          ok: false,
          status: 403,
          message: `There is already a user with the name '${username}' in the lobby.`,
        };
      }
      return { ok: true, status: 200, message: "Rejoining active game." };
    }

    // Pre-game lobby
    if (this.hasOpenConnection(username)) {
      if (this.isTokenValid(username, token)) {
        return { ok: true, status: 200, message: "Reconnecting to lobby." };
      }
      return {
        ok: false,
        status: 403,
        message: `There is already a user with the name '${username}' in the lobby.`,
      };
    }

    if (this.isFull() && !this.lobbyMembers.includes(username)) {
      return { ok: false, status: 422, message: "The lobby is currently full." };
    }

    return { ok: true, status: 200, message: "Login valid." };
  }

  connectUser(socket: WebSocket, username: string, token?: string): LoginCheckResult {
    const check = this.checkLogin(username, token);
    if (!check.ok) {
      return check;
    }

    // Cancel any pending grace-period removal
    const pendingTimer = this.disconnectTimers.get(username);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.disconnectTimers.delete(username);
    }

    // Replace existing stale/matching-token socket cleanly
    const existing = this.connections.get(username);
    if (existing && existing.socket !== socket) {
      this.connections.delete(username);
      if (this.isSocketOpen(existing.socket)) {
        try {
          existing.socket.close(1000, "Replaced by a newer connection.");
        } catch {
          // ignore
        }
      }
    }

    this.connections.set(username, { socket, username, token });
    if (token) {
      this.tokens.set(username, token);
    }
    if (!this.lobbyMembers.includes(username)) {
      this.lobbyMembers.push(username);
    }
    if (!this.icons.has(username)) {
      const preferred = this.preferredIcons.get(username);
      if (preferred && this.isIconAvailable(preferred, username)) {
        this.icons.set(username, preferred);
      } else {
        this.icons.set(username, DEFAULT_ICON);
      }
    }

    this.touch();
    this.broadcastState();
    return check;
  }

  disconnectUser(socket: WebSocket, username: string): void {
    const current = this.connections.get(username);
    // Only act if this socket is still the active socket for the user
    if (!current || current.socket !== socket) {
      return;
    }

    this.connections.delete(username);

    // Schedule grace-period cleanup for pre-game lobby members
    const existingTimer = this.disconnectTimers.get(username);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(username);
      if (!this.connections.has(username)) {
        if (!this.isInGame()) {
          this.lobbyMembers = this.lobbyMembers.filter((u) => u !== username);
          this.icons.delete(username);
        }
        this.broadcastState();
      }
    }, PLAYER_GRACE_MS);
    this.disconnectTimers.set(username, timer);

    this.broadcastState();
  }

  private isIconAvailable(iconId: string, forUsername: string): boolean {
    if (iconId === DEFAULT_ICON) return true;
    for (const [name, assigned] of this.icons.entries()) {
      if (name !== forUsername && assigned === iconId) {
        return false;
      }
    }
    return true;
  }

  private sendPacket(socket: WebSocket, packet: ServerPacket): void {
    if (!this.isSocketOpen(socket)) return;
    try {
      socket.send(JSON.stringify(packet));
    } catch {
      // Ignore send errors on closing sockets
    }
  }

  private getIconsObject(): Record<string, string> {
    return Object.fromEntries(this.icons.entries());
  }

  private getConnectedUserSet(): Set<string> {
    const connected = new Set<string>();
    for (const [name, info] of this.connections.entries()) {
      if (this.isSocketOpen(info.socket)) {
        connected.add(name);
      }
    }
    return connected;
  }

  sendStateToUser(username: string): void {
    const conn = this.connections.get(username);
    if (!conn) return;

    const connected = this.getConnectedUserSet();
    if (this.game) {
      const packet = this.game.toPlayerView(
        this.code,
        username,
        this.getIconsObject(),
        connected
      );
      this.sendPacket(conn.socket, packet);
    } else {
      const packet: LobbyPacket = {
        type: "lobby",
        code: this.code,
        usernames: [...this.lobbyMembers],
        icons: this.getIconsObject(),
        connectedUsers: Array.from(connected),
      };
      this.sendPacket(conn.socket, packet);
    }
  }

  broadcastState(): void {
    for (const username of this.connections.keys()) {
      this.sendStateToUser(username);
    }

    if (this.game && this.game.hasGameFinished()) {
      this.clearCpuTimer();
      this.game = null;
      this.bots = [];
      this.gameMembers.clear();
      return;
    }

    this.scheduleCpuIfNeeded();
  }

  private scheduleCpuIfNeeded(): void {
    if (!this.game || this.bots.length === 0) return;

    for (const bot of this.bots) {
      bot.update(this.game);
    }

    let didAct = false;
    for (const bot of this.bots) {
      if (this.game.getState() === "CHANCELLOR_VOTING") {
        const voted = bot.act(this.game);
        if (voted && this.game.getState() !== "CHANCELLOR_VOTING") {
          didAct = true;
          break;
        }
      } else {
        if (bot.act(this.game)) {
          didAct = true;
          break;
        }
      }
    }

    if (didAct) {
      this.clearCpuTimer();
      this.cpuTimer = setTimeout(() => {
        this.cpuTimer = null;
        this.broadcastState();
      }, CPU_ACTION_DELAY_MS);
    }
  }

  private clearCpuTimer(): void {
    if (this.cpuTimer) {
      clearTimeout(this.cpuTimer);
      this.cpuTimer = null;
    }
  }

  handleCommand(socket: WebSocket, username: string, cmd: ClientCommand): void {
    const conn = this.connections.get(username);
    if (!conn || conn.socket !== socket) {
      this.sendPacket(socket, { type: "error", message: "Not authenticated in this lobby." });
      return;
    }

    this.touch();

    if (cmd.command === "ping") {
      this.sendPacket(socket, { type: "pong" });
      return;
    }

    if (cmd.command === "get-state") {
      this.sendStateToUser(username);
      return;
    }

    try {
      switch (cmd.command) {
        case "select-icon": {
          if (this.isIconAvailable(cmd.icon, username)) {
            this.icons.set(username, cmd.icon);
            this.preferredIcons.set(username, cmd.icon);
          }
          break;
        }
        case "start-game": {
          this.startNewGame(username);
          break;
        }
        case "nominate-chancellor": {
          this.requirePresident(username);
          this.game!.nominateChancellor(cmd.target);
          break;
        }
        case "register-vote": {
          this.requireGame();
          this.game!.registerVote(username, cmd.vote);
          break;
        }
        case "register-president-choice": {
          this.requirePresident(username);
          this.game!.presidentDiscardPolicy(cmd.choice);
          break;
        }
        case "register-chancellor-choice": {
          this.requireChancellor(username);
          this.game!.chancellorEnactPolicy(cmd.choice);
          break;
        }
        case "chancellor-veto": {
          this.requireChancellor(username);
          this.game!.chancellorVeto();
          break;
        }
        case "president-veto": {
          this.requirePresident(username);
          this.game!.presidentialVeto(cmd.veto);
          break;
        }
        case "register-execution": {
          this.requirePresident(username);
          this.game!.executePlayer(cmd.target);
          break;
        }
        case "register-special-election": {
          this.requirePresident(username);
          this.game!.electNextPresident(cmd.target);
          break;
        }
        case "get-investigation": {
          this.requirePresident(username);
          const party = this.game!.investigatePlayer(cmd.target);
          this.sendPacket(socket, {
            type: "investigation",
            target: cmd.target,
            party,
          });
          break;
        }
        case "register-peek": {
          this.requirePresident(username);
          this.game!.endPeek();
          break;
        }
        case "end-term": {
          this.requirePresident(username);
          this.game!.endPresidentialTerm();
          break;
        }
      }

      this.sendPacket(socket, { type: "ok" });
      this.broadcastState();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Action failed.";
      this.sendPacket(socket, { type: "error", message });
    }
  }

  private requireGame(): SecretHitlerGame {
    if (!this.game) {
      throw new Error("No game is currently in progress.");
    }
    return this.game;
  }

  private requirePresident(username: string): void {
    const game = this.requireGame();
    if (game.getCurrentPresident() !== username) {
      throw new Error(`Player '${username}' is not currently president.`);
    }
  }

  private requireChancellor(username: string): void {
    const game = this.requireGame();
    if (game.getCurrentChancellor() !== username) {
      throw new Error(`Player '${username}' is not currently chancellor.`);
    }
  }

  private startNewGame(requestedBy: string): void {
    if (this.game) {
      throw new Error("A game is already in progress.");
    }
    if (this.lobbyMembers.length === 0 || this.lobbyMembers[0] !== requestedBy) {
      throw new Error("Only the host (first player) can start the game.");
    }
    if (this.lobbyMembers.length > MAX_PLAYERS) {
      throw new Error("Too many players in lobby.");
    }
    for (const member of this.lobbyMembers) {
      if ((this.icons.get(member) ?? DEFAULT_ICON) === DEFAULT_ICON) {
        throw new Error("All players must select a portrait before starting.");
      }
    }

    this.gameMembers = new Set(this.lobbyMembers);
    const botNames = new Set<string>();
    this.bots = [];

    let botIndex = 1;
    while (this.gameMembers.size + botNames.size < MIN_PLAYERS) {
      const botName = `Bot ${botIndex++}`;
      if (!this.gameMembers.has(botName)) {
        botNames.add(botName);
        this.bots.push(new CpuPlayer(botName));
        // Assign an available portrait to bots
        for (let p = 1; p <= 20; p++) {
          const iconId = `p${p}`;
          if (this.isIconAvailable(iconId, botName)) {
            this.icons.set(botName, iconId);
            break;
          }
        }
      }
    }

    const allNames = [...this.lobbyMembers, ...botNames];
    for (let i = allNames.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allNames[i], allNames[j]] = [allNames[j], allNames[i]];
    }

    this.game = new SecretHitlerGame(allNames, botNames);
    for (const bot of this.bots) {
      bot.initialize(this.game);
    }
  }

  destroy(reason = "The lobby has timed out."): void {
    this.clearCpuTimer();
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
    for (const info of this.connections.values()) {
      if (this.isSocketOpen(info.socket)) {
        try {
          info.socket.close(1000, reason);
        } catch {
          // ignore
        }
      }
    }
    this.connections.clear();
  }
}

export class LobbyManager {
  private lobbies = new Map<string, Lobby>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => this.removeInactiveLobbies(), 60_000);
    this.cleanupInterval.unref?.();
  }

  createLobby(): Lobby {
    this.removeInactiveLobbies();
    let code = this.generateCode();
    while (this.lobbies.has(code)) {
      code = this.generateCode();
    }
    const lobby = new Lobby(code);
    this.lobbies.set(code, lobby);
    return lobby;
  }

  getLobby(code: string): Lobby | undefined {
    return this.lobbies.get(code.toUpperCase());
  }

  removeInactiveLobbies(): void {
    for (const [code, lobby] of this.lobbies.entries()) {
      if (lobby.hasTimedOut()) {
        lobby.destroy("The lobby has timed out.");
        this.lobbies.delete(code);
      }
    }
  }

  private generateCode(): string {
    let out = "";
    for (let i = 0; i < LOBBY_CODE_LENGTH; i++) {
      out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }

  close(): void {
    clearInterval(this.cleanupInterval);
    for (const lobby of this.lobbies.values()) {
      lobby.destroy("Server shutting down.");
    }
    this.lobbies.clear();
  }
}
