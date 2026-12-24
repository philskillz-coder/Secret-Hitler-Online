import {
  type GamePhase,
  type GameStatePacket,
  type Identity,
  type PlayerView,
  type PolicyType,
  type PresidentialPower,
  MAX_PLAYERS,
  MIN_PLAYERS,
  isVictoryPhase,
} from "@sh/shared";

const NUM_FASCISTS_BY_PLAYERS: Record<number, number> = {
  5: 1,
  6: 1,
  7: 2,
  8: 2,
  9: 3,
  10: 3,
};

const NUM_FASCIST_POLICIES = 11;
const NUM_LIBERAL_POLICIES = 6;
const FASCIST_POLICIES_TO_WIN = 6;
const LIBERAL_POLICIES_TO_WIN = 5;
const MIN_POLICIES_FOR_HITLER_ELECTION_WIN = 3;
const MAX_FAILED_ELECTIONS = 3;
const MIN_DRAW_DECK_SIZE = 3;

export interface InternalPlayer {
  username: string;
  identity: Identity;
  alive: boolean;
  investigated: boolean;
  isBot: boolean;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class SecretHitlerGame {
  private readonly players: InternalPlayer[];
  private drawDeck: PolicyType[] = [];
  private discardDeck: PolicyType[] = [];

  private fascistPolicies = 0;
  private liberalPolicies = 0;
  private electionTracker = 0;

  private state: GamePhase = "CHANCELLOR_NOMINATION";
  private lastState: GamePhase = "SETUP";
  private round = 1;

  private currentPresident: string;
  private currentChancellor: string | null = null;
  private lastPresident: string | null = null;
  private lastChancellor: string | null = null;
  private lastEnactedPolicy: PolicyType | null = null;

  private nextPresidentAfterSpecial: string | null = null;
  private specialElectedPresident: string | null = null;
  private targetUser: string | null = null;

  private legislativePolicies: PolicyType[] = [];
  private electionTrackerAdvanced = false;
  private vetoOccurredThisTurn = false;
  private votes = new Map<string, boolean>();
  private readonly rng: () => number;

  constructor(
    playerNames: string[],
    botNames: Set<string> = new Set(),
    rng: () => number = Math.random
  ) {
    if (playerNames.length < MIN_PLAYERS || playerNames.length > MAX_PLAYERS) {
      throw new Error(
        `Game requires between ${MIN_PLAYERS} and ${MAX_PLAYERS} players (got ${playerNames.length}).`
      );
    }
    this.rng = rng;

    this.players = playerNames.map((username) => ({
      username,
      identity: "LIBERAL",
      alive: true,
      investigated: false,
      isBot: botNames.has(username),
    }));

    this.resetDeck();
    this.assignRoles();
    this.currentPresident = this.players[0].username;
  }

  private resetDeck(): void {
    this.drawDeck = [
      ...Array<PolicyType>(NUM_FASCIST_POLICIES).fill("FASCIST"),
      ...Array<PolicyType>(NUM_LIBERAL_POLICIES).fill("LIBERAL"),
    ];
    this.discardDeck = [];
    shuffle(this.drawDeck, this.rng);
  }

  private assignRoles(): void {
    const indices = this.players.map((_, idx) => idx);
    shuffle(indices, this.rng);

    const hitlerIndex = indices[0];
    this.players[hitlerIndex].identity = "HITLER";

    const numFascists = NUM_FASCISTS_BY_PLAYERS[this.players.length];
    for (let i = 1; i <= numFascists; i++) {
      this.players[indices[i]].identity = "FASCIST";
    }
  }

  private shuffleDiscardIntoDraw(): void {
    this.drawDeck.push(...this.discardDeck);
    this.discardDeck = [];
    shuffle(this.drawDeck, this.rng);
  }

  private getActivatedPower(enacted: PolicyType): PresidentialPower {
    if (enacted !== "FASCIST") {
      return "NONE";
    }
    const count = this.players.length;
    if (count <= 6) {
      if (this.fascistPolicies === 3) return "PEEK";
      if (this.fascistPolicies === 4 || this.fascistPolicies === 5) return "EXECUTION";
      return "NONE";
    }
    if (count <= 8) {
      if (this.fascistPolicies === 2) return "INVESTIGATE";
      if (this.fascistPolicies === 3) return "ELECTION";
      if (this.fascistPolicies === 4 || this.fascistPolicies === 5) return "EXECUTION";
      return "NONE";
    }
    // 9-10 players
    if (this.fascistPolicies === 1 || this.fascistPolicies === 2) return "INVESTIGATE";
    if (this.fascistPolicies === 3) return "ELECTION";
    if (this.fascistPolicies === 4 || this.fascistPolicies === 5) return "EXECUTION";
    return "NONE";
  }

  // ---- Observers ----

  getState(): GamePhase {
    return this.state;
  }

  getLastState(): GamePhase {
    return this.lastState;
  }

  getRound(): number {
    return this.round;
  }

  hasGameFinished(): boolean {
    return isVictoryPhase(this.state);
  }

  getPlayers(): ReadonlyArray<InternalPlayer> {
    return this.players;
  }

  getPlayer(username: string): InternalPlayer {
    const p = this.players.find((pl) => pl.username === username);
    if (!p) {
      throw new Error(`Player '${username}' does not exist.`);
    }
    return p;
  }

  hasPlayer(username: string): boolean {
    return this.players.some((pl) => pl.username === username);
  }

  getLivingPlayerCount(): number {
    return this.players.filter((p) => p.alive).length;
  }

  getCurrentPresident(): string {
    return this.currentPresident;
  }

  getCurrentChancellor(): string | null {
    return this.currentChancellor;
  }

  getLastPresident(): string | null {
    return this.lastPresident;
  }

  getLastChancellor(): string | null {
    return this.lastChancellor;
  }

  getLastEnactedPolicy(): PolicyType | null {
    return this.lastEnactedPolicy;
  }

  getNumFascistPolicies(): number {
    return this.fascistPolicies;
  }

  getNumLiberalPolicies(): number {
    return this.liberalPolicies;
  }

  getElectionTracker(): number {
    return this.electionTracker;
  }

  didElectionTrackerAdvance(): boolean {
    return this.electionTrackerAdvanced;
  }

  didVetoOccurThisTurn(): boolean {
    return this.vetoOccurredThisTurn;
  }

  hasPlayerVoted(username: string): boolean {
    return this.votes.has(username);
  }

  getVotes(): Record<string, boolean> {
    return Object.fromEntries(this.votes.entries());
  }

  getPresidentLegislativeChoices(): PolicyType[] {
    if (this.state !== "LEGISLATIVE_PRESIDENT") {
      throw new Error("President choices are only available in LEGISLATIVE_PRESIDENT.");
    }
    return [...this.legislativePolicies];
  }

  getChancellorLegislativeChoices(): PolicyType[] {
    if (
      this.state !== "LEGISLATIVE_CHANCELLOR" &&
      this.state !== "LEGISLATIVE_PRESIDENT_VETO"
    ) {
      throw new Error("Chancellor choices are only available in LEGISLATIVE_CHANCELLOR.");
    }
    return [...this.legislativePolicies];
  }

  getPeek(): PolicyType[] {
    if (this.state !== "PRESIDENTIAL_POWER_PEEK") {
      throw new Error("Peek is only available in PRESIDENTIAL_POWER_PEEK.");
    }
    return this.drawDeck.slice(0, 3);
  }

  // ---- Actions ----

  nominateChancellor(username: string): void {
    if (this.state !== "CHANCELLOR_NOMINATION") {
      throw new Error("Cannot nominate chancellor in current state.");
    }
    if (!this.hasPlayer(username)) {
      throw new Error(`Player '${username}' does not exist.`);
    }
    if (!this.getPlayer(username).alive) {
      throw new Error(`Player '${username}' is dead and cannot be nominated.`);
    }
    if (username === this.currentPresident) {
      throw new Error("President cannot nominate themselves as chancellor.");
    }
    const living = this.getLivingPlayerCount();
    if (
      username === this.lastChancellor ||
      (living > 5 && username === this.lastPresident)
    ) {
      throw new Error("Player is term-limited and cannot be nominated as chancellor.");
    }

    this.electionTrackerAdvanced = false;
    this.currentChancellor = username;
    this.lastState = this.state;
    this.state = "CHANCELLOR_VOTING";
    this.votes.clear();
  }

  registerVote(username: string, vote: boolean): void {
    if (this.state !== "CHANCELLOR_VOTING") {
      throw new Error("Cannot vote outside of CHANCELLOR_VOTING.");
    }
    const player = this.getPlayer(username);
    if (!player.alive) {
      throw new Error("Dead players cannot vote.");
    }
    if (this.votes.has(username)) {
      throw new Error(`Player '${username}' has already voted.`);
    }

    this.votes.set(username, vote);

    const livingPlayers = this.players.filter((p) => p.alive);
    if (livingPlayers.every((p) => this.votes.has(p.username))) {
      const yesCount = livingPlayers.filter((p) => this.votes.get(p.username) === true).length;
      if (yesCount > livingPlayers.length / 2) {
        this.lastChancellor = this.currentChancellor;
        this.lastPresident = this.currentPresident;

        if (
          this.currentChancellor &&
          this.getPlayer(this.currentChancellor).identity === "HITLER" &&
          this.fascistPolicies >= MIN_POLICIES_FOR_HITLER_ELECTION_WIN
        ) {
          this.lastState = this.state;
          this.state = "FASCIST_VICTORY_ELECTION";
        } else {
          this.startLegislativeSession();
        }
      } else {
        this.advanceElectionTracker();
      }
    }
  }

  private startLegislativeSession(): void {
    this.lastState = this.state;
    this.state = "LEGISLATIVE_PRESIDENT";

    if (this.drawDeck.length < MIN_DRAW_DECK_SIZE) {
      this.shuffleDiscardIntoDraw();
    }
    this.legislativePolicies = this.drawDeck.splice(0, 3);
  }

  presidentDiscardPolicy(index: number): void {
    if (this.state !== "LEGISLATIVE_PRESIDENT") {
      throw new Error("Cannot discard president policy in current state.");
    }
    if (index < 0 || index >= this.legislativePolicies.length) {
      throw new Error(`Invalid policy index: ${index}`);
    }
    const [discarded] = this.legislativePolicies.splice(index, 1);
    this.discardDeck.push(discarded);
    this.lastState = this.state;
    this.state = "LEGISLATIVE_CHANCELLOR";
  }

  chancellorEnactPolicy(index: number): void {
    if (this.state !== "LEGISLATIVE_CHANCELLOR") {
      throw new Error("Cannot enact chancellor policy in current state.");
    }
    if (index < 0 || index >= this.legislativePolicies.length) {
      throw new Error(`Invalid policy index: ${index}`);
    }
    const [enacted] = this.legislativePolicies.splice(index, 1);
    const [discarded] = this.legislativePolicies.splice(0, 1);
    if (discarded) {
      this.discardDeck.push(discarded);
    }
    this.vetoOccurredThisTurn = false;
    this.enactPolicy(enacted);
  }

  chancellorVeto(): void {
    if (this.state !== "LEGISLATIVE_CHANCELLOR") {
      throw new Error("Cannot veto outside of LEGISLATIVE_CHANCELLOR.");
    }
    if (this.fascistPolicies !== 5) {
      throw new Error("Veto power is only unlocked after 5 fascist policies.");
    }
    if (this.vetoOccurredThisTurn) {
      throw new Error("Veto was already proposed and denied this turn.");
    }
    this.vetoOccurredThisTurn = true;
    this.lastState = this.state;
    this.state = "LEGISLATIVE_PRESIDENT_VETO";
  }

  presidentialVeto(approve: boolean): void {
    if (this.state !== "LEGISLATIVE_PRESIDENT_VETO") {
      throw new Error("Cannot respond to veto in current state.");
    }
    if (approve) {
      this.discardDeck.push(...this.legislativePolicies);
      this.legislativePolicies = [];
      this.vetoOccurredThisTurn = false;
      this.advanceElectionTracker();
    } else {
      this.lastState = this.state;
      this.state = "LEGISLATIVE_CHANCELLOR";
    }
  }

  private advanceElectionTracker(): void {
    this.electionTrackerAdvanced = true;
    this.electionTracker += 1;

    if (this.electionTracker >= MAX_FAILED_ELECTIONS) {
      if (this.drawDeck.length < MIN_DRAW_DECK_SIZE) {
        this.shuffleDiscardIntoDraw();
      }
      const topPolicy = this.drawDeck.shift();
      if (!topPolicy) {
        throw new Error("Draw deck unexpectedly empty.");
      }
      this.electionTracker = 0;
      this.lastChancellor = null;
      this.lastPresident = null;
      this.enactPolicy(topPolicy, true);
    } else {
      this.concludePresidentialActions();
    }
  }

  private enactPolicy(policy: PolicyType, fromChaos = false): void {
    if (policy === "FASCIST") {
      this.fascistPolicies += 1;
    } else {
      this.liberalPolicies += 1;
    }
    this.electionTracker = 0;
    this.lastEnactedPolicy = policy;

    if (this.drawDeck.length < MIN_DRAW_DECK_SIZE) {
      this.shuffleDiscardIntoDraw();
    }

    if (this.fascistPolicies >= FASCIST_POLICIES_TO_WIN) {
      this.lastState = this.state;
      this.state = "FASCIST_VICTORY_POLICY";
      return;
    }
    if (this.liberalPolicies >= LIBERAL_POLICIES_TO_WIN) {
      this.lastState = this.state;
      this.state = "LIBERAL_VICTORY_POLICY";
      return;
    }

    if (fromChaos) {
      this.concludePresidentialActions();
      return;
    }

    this.lastState = this.state;
    const power = this.getActivatedPower(policy);
    switch (power) {
      case "PEEK":
        this.state = "PRESIDENTIAL_POWER_PEEK";
        break;
      case "INVESTIGATE":
        this.state = "PRESIDENTIAL_POWER_INVESTIGATE";
        break;
      case "ELECTION":
        this.state = "PRESIDENTIAL_POWER_ELECTION";
        break;
      case "EXECUTION":
        this.state = "PRESIDENTIAL_POWER_EXECUTION";
        break;
      case "NONE":
      default:
        this.state = "POST_LEGISLATIVE";
        break;
    }
  }

  endPeek(): void {
    if (this.state !== "PRESIDENTIAL_POWER_PEEK") {
      throw new Error("Cannot end peek in current state.");
    }
    this.concludePresidentialActions();
  }

  investigatePlayer(username: string): "LIBERAL" | "FASCIST" {
    if (this.state !== "PRESIDENTIAL_POWER_INVESTIGATE") {
      throw new Error("Cannot investigate in current state.");
    }
    if (username === this.currentPresident) {
      throw new Error("President cannot investigate themselves.");
    }
    const target = this.getPlayer(username);
    if (!target.alive) {
      throw new Error("Cannot investigate a dead player.");
    }
    if (target.investigated) {
      throw new Error("Player has already been investigated.");
    }
    target.investigated = true;
    this.targetUser = username;
    this.concludePresidentialActions();
    return target.identity === "LIBERAL" ? "LIBERAL" : "FASCIST";
  }

  executePlayer(username: string): void {
    if (this.state !== "PRESIDENTIAL_POWER_EXECUTION") {
      throw new Error("Cannot execute in current state.");
    }
    if (username === this.currentPresident) {
      throw new Error("President cannot execute themselves.");
    }
    const target = this.getPlayer(username);
    if (!target.alive) {
      throw new Error("Player is already dead.");
    }
    target.alive = false;
    this.targetUser = username;
    if (target.identity === "HITLER") {
      this.lastState = this.state;
      this.state = "LIBERAL_VICTORY_EXECUTION";
    } else {
      this.concludePresidentialActions();
    }
  }

  electNextPresident(username: string): void {
    if (this.state !== "PRESIDENTIAL_POWER_ELECTION") {
      throw new Error("Cannot hold special election in current state.");
    }
    if (username === this.currentPresident) {
      throw new Error("President cannot elect themselves.");
    }
    const target = this.getPlayer(username);
    if (!target.alive) {
      throw new Error("Cannot elect a dead player.");
    }
    this.targetUser = username;
    this.nextPresidentAfterSpecial = this.getNextAlivePlayer(this.currentPresident);
    this.specialElectedPresident = username;
    this.concludePresidentialActions();
  }

  private concludePresidentialActions(): void {
    this.lastState = this.state;
    this.state = "POST_LEGISLATIVE";
  }

  endPresidentialTerm(): void {
    if (this.state !== "POST_LEGISLATIVE") {
      throw new Error("Cannot end presidential term in current state.");
    }

    if (this.specialElectedPresident) {
      this.currentPresident = this.specialElectedPresident;
      this.specialElectedPresident = null;
    } else if (this.nextPresidentAfterSpecial) {
      let candidate = this.nextPresidentAfterSpecial;
      if (!this.getPlayer(candidate).alive) {
        candidate = this.getNextAlivePlayer(candidate);
      }
      this.currentPresident = candidate;
      this.nextPresidentAfterSpecial = null;
    } else {
      this.currentPresident = this.getNextAlivePlayer(this.currentPresident);
    }

    this.currentChancellor = null;
    this.lastState = this.state;
    this.state = "CHANCELLOR_NOMINATION";
    this.round += 1;
  }

  private getNextAlivePlayer(fromUsername: string): string {
    const startIdx = this.players.findIndex((p) => p.username === fromUsername);
    for (let offset = 1; offset <= this.players.length; offset++) {
      const candidate = this.players[(startIdx + offset) % this.players.length];
      if (candidate.alive) {
        return candidate.username;
      }
    }
    return fromUsername;
  }

  // ---- Serialization with strict hidden-information filtering ----

  toPlayerView(
    code: string,
    viewerName: string,
    icons: Record<string, string>,
    connectedUsers: Set<string>
  ): GameStatePacket {
    const viewer = this.getPlayer(viewerName);
    const showAllRoles =
      this.hasGameFinished() ||
      viewer.identity === "FASCIST" ||
      (viewer.identity === "HITLER" && this.players.length <= 6);

    const players: Record<string, PlayerView> = {};
    for (const p of this.players) {
      const view: PlayerView = {
        alive: p.alive,
        investigated: p.investigated,
        isBot: p.isBot,
        connected: p.isBot || connectedUsers.has(p.username),
      };
      if (p.username === viewerName || showAllRoles) {
        view.id = p.identity;
      }
      players[p.username] = view;
    }

    const packet: GameStatePacket = {
      type: "game",
      code,
      state: this.state,
      lastState: this.lastState,
      round: this.round,
      playerOrder: this.players.map((p) => p.username),
      players,
      icons: { ...icons },
      president: this.currentPresident,
      chancellor: this.currentChancellor,
      lastPresident: this.lastPresident,
      lastChancellor: this.lastChancellor,
      targetUser: this.targetUser,
      electionTracker: this.electionTracker,
      electionTrackerAdvanced: this.electionTrackerAdvanced,
      lastPolicy: this.lastEnactedPolicy,
      drawSize: this.drawDeck.length,
      discardSize: this.discardDeck.length,
      fascistPolicies: this.fascistPolicies,
      liberalPolicies: this.liberalPolicies,
      userVotes: this.getVotes(),
      vetoOccurred: this.vetoOccurredThisTurn,
    };

    if (
      this.state === "LEGISLATIVE_PRESIDENT" &&
      this.currentPresident === viewerName
    ) {
      packet.presidentChoices = this.getPresidentLegislativeChoices();
    }
    if (
      this.state === "LEGISLATIVE_CHANCELLOR" &&
      this.currentChancellor === viewerName
    ) {
      packet.chancellorChoices = this.getChancellorLegislativeChoices();
    }
    if (
      this.state === "PRESIDENTIAL_POWER_PEEK" &&
      this.currentPresident === viewerName
    ) {
      packet.peek = this.getPeek();
    }

    return packet;
  }
}
