import { z } from "zod";

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const LOBBY_CODE_LENGTH = 4;
export const MAX_USERNAME_LENGTH = 12;
export const DEFAULT_ICON = "p_default";

export const PING_INTERVAL_MS = 15_000;
export const PONG_TIMEOUT_MS = 10_000;
export const RECONNECT_BASE_DELAY_MS = 500;
export const RECONNECT_MAX_DELAY_MS = 5_000;
export const MAX_AUTO_RECONNECT_ATTEMPTS = 15;

export const IdentitySchema = z.enum(["LIBERAL", "FASCIST", "HITLER"]);
export type Identity = z.infer<typeof IdentitySchema>;

export const PolicyTypeSchema = z.enum(["LIBERAL", "FASCIST"]);
export type PolicyType = z.infer<typeof PolicyTypeSchema>;

export const PresidentialPowerSchema = z.enum([
  "NONE",
  "PEEK",
  "INVESTIGATE",
  "EXECUTION",
  "ELECTION",
]);
export type PresidentialPower = z.infer<typeof PresidentialPowerSchema>;

export const GamePhaseSchema = z.enum([
  "SETUP",
  "CHANCELLOR_NOMINATION",
  "CHANCELLOR_VOTING",
  "LEGISLATIVE_PRESIDENT",
  "LEGISLATIVE_CHANCELLOR",
  "LEGISLATIVE_PRESIDENT_VETO",
  "PRESIDENTIAL_POWER_PEEK",
  "PRESIDENTIAL_POWER_INVESTIGATE",
  "PRESIDENTIAL_POWER_EXECUTION",
  "PRESIDENTIAL_POWER_ELECTION",
  "POST_LEGISLATIVE",
  "LIBERAL_VICTORY_POLICY",
  "LIBERAL_VICTORY_EXECUTION",
  "FASCIST_VICTORY_POLICY",
  "FASCIST_VICTORY_ELECTION",
]);
export type GamePhase = z.infer<typeof GamePhaseSchema>;

export interface PlayerView {
  alive: boolean;
  investigated: boolean;
  id?: Identity;
  isBot: boolean;
  connected: boolean;
}

export interface LobbyPacket {
  type: "lobby";
  code: string;
  usernames: string[];
  icons: Record<string, string>;
  connectedUsers: string[];
}

export interface GameStatePacket {
  type: "game";
  code: string;
  state: GamePhase;
  lastState: GamePhase;
  round: number;
  playerOrder: string[];
  players: Record<string, PlayerView>;
  icons: Record<string, string>;
  president: string;
  chancellor: string | null;
  lastPresident: string | null;
  lastChancellor: string | null;
  targetUser: string | null;
  electionTracker: number;
  electionTrackerAdvanced: boolean;
  lastPolicy: PolicyType | null;
  drawSize: number;
  discardSize: number;
  fascistPolicies: number;
  liberalPolicies: number;
  userVotes: Record<string, boolean>;
  vetoOccurred: boolean;
  presidentChoices?: PolicyType[];
  chancellorChoices?: PolicyType[];
  peek?: PolicyType[];
}

export interface InvestigationPacket {
  type: "investigation";
  target: string;
  party: "LIBERAL" | "FASCIST";
}

export interface OkPacket {
  type: "ok";
}

export interface PongPacket {
  type: "pong";
}

export interface ErrorPacket {
  type: "error";
  message: string;
}

export type ServerPacket =
  | LobbyPacket
  | GameStatePacket
  | InvestigationPacket
  | OkPacket
  | PongPacket
  | ErrorPacket;

export const ClientCommandSchema = z.discriminatedUnion("command", [
  z.object({ command: z.literal("ping") }),
  z.object({ command: z.literal("get-state") }),
  z.object({ command: z.literal("start-game") }),
  z.object({ command: z.literal("select-icon"), icon: z.string().min(1).max(32) }),
  z.object({ command: z.literal("nominate-chancellor"), target: z.string().min(1) }),
  z.object({ command: z.literal("register-vote"), vote: z.boolean() }),
  z.object({ command: z.literal("register-president-choice"), choice: z.number().int().min(0).max(2) }),
  z.object({ command: z.literal("register-chancellor-choice"), choice: z.number().int().min(0).max(1) }),
  z.object({ command: z.literal("chancellor-veto") }),
  z.object({ command: z.literal("president-veto"), veto: z.boolean() }),
  z.object({ command: z.literal("register-execution"), target: z.string().min(1) }),
  z.object({ command: z.literal("register-special-election"), target: z.string().min(1) }),
  z.object({ command: z.literal("get-investigation"), target: z.string().min(1) }),
  z.object({ command: z.literal("register-peek") }),
  z.object({ command: z.literal("end-term") }),
]);

export type ClientCommand = z.infer<typeof ClientCommandSchema>;

export function isVictoryPhase(phase: GamePhase): boolean {
  return (
    phase === "LIBERAL_VICTORY_POLICY" ||
    phase === "LIBERAL_VICTORY_EXECUTION" ||
    phase === "FASCIST_VICTORY_POLICY" ||
    phase === "FASCIST_VICTORY_ELECTION"
  );
}
