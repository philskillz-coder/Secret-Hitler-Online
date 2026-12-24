import type { Identity, PolicyType } from "@sh/shared";
import type { InternalPlayer, SecretHitlerGame } from "./engine.js";

const MAX_REPUTATION = 5;

export class CpuPlayer {
  public readonly name: string;
  private reputation = new Map<string, number>();
  private knownRoles = new Map<string, Identity>();
  private myIdentity: Identity = "LIBERAL";
  private lastUpdatedRound = 1;
  private chancellorChoicesGiven: PolicyType[] = [];
  private readonly rng: () => number;

  constructor(name: string, rng: () => number = Math.random) {
    this.name = name;
    this.rng = rng;
  }

  initialize(game: SecretHitlerGame): void {
    this.reputation.clear();
    this.knownRoles.clear();
    this.lastUpdatedRound = 1;

    const players = game.getPlayers();
    for (const p of players) {
      this.reputation.set(p.username, 0);
    }

    const me = game.getPlayer(this.name);
    this.myIdentity = me.identity;
    this.knownRoles.set(this.name, me.identity);

    if (
      me.identity === "FASCIST" ||
      (me.identity === "HITLER" && players.length <= 6)
    ) {
      for (const p of players) {
        this.knownRoles.set(p.username, p.identity);
      }
    }
  }

  private adjustReputation(username: string, delta: number): void {
    const current = this.reputation.get(username) ?? 0;
    const next = Math.max(-MAX_REPUTATION, Math.min(MAX_REPUTATION, current + delta));
    this.reputation.set(username, next);
  }

  private getEffectiveReputation(username: string): number {
    const known = this.knownRoles.get(username);
    if (known) {
      return known === "LIBERAL" ? MAX_REPUTATION : -MAX_REPUTATION;
    }
    return this.reputation.get(username) ?? 0;
  }

  update(game: SecretHitlerGame): void {
    if (
      game.getRound() > this.lastUpdatedRound &&
      game.getState() === "POST_LEGISLATIVE"
    ) {
      const lastPolicy = game.getLastEnactedPolicy();
      if (!lastPolicy || game.didElectionTrackerAdvance()) {
        return;
      }

      const pres = game.getCurrentPresident();
      const chanc = game.getCurrentChancellor();
      if (!chanc) return;

      if (this.name === pres && this.chancellorChoicesGiven.length === 2) {
        if (this.chancellorChoicesGiven[0] !== this.chancellorChoicesGiven[1]) {
          this.adjustReputation(chanc, lastPolicy === "FASCIST" ? -3 : 3);
        }
      } else if (this.name !== chanc) {
        const delta = lastPolicy === "LIBERAL" ? 1 : -1;
        this.adjustReputation(pres, delta);
        this.adjustReputation(chanc, delta);
      }

      this.lastUpdatedRound = game.getRound();
    }
  }

  act(game: SecretHitlerGame): boolean {
    if (!game.getPlayer(this.name).alive) {
      return false;
    }

    switch (game.getState()) {
      case "CHANCELLOR_NOMINATION":
        return this.handleNomination(game);
      case "CHANCELLOR_VOTING":
        return this.handleVoting(game);
      case "LEGISLATIVE_PRESIDENT":
        return this.handleLegislativePresident(game);
      case "LEGISLATIVE_CHANCELLOR":
        return this.handleLegislativeChancellor(game);
      case "LEGISLATIVE_PRESIDENT_VETO":
        return this.handlePresidentVeto(game);
      case "PRESIDENTIAL_POWER_PEEK":
        return this.handlePeek(game);
      case "PRESIDENTIAL_POWER_INVESTIGATE":
        return this.handleInvestigate(game);
      case "PRESIDENTIAL_POWER_EXECUTION":
        return this.handleExecution(game);
      case "PRESIDENTIAL_POWER_ELECTION":
        return this.handleSpecialElection(game);
      case "POST_LEGISLATIVE":
        return this.handleEndTerm(game);
      default:
        return false;
    }
  }

  private pickWeighted(
    candidates: InternalPlayer[],
    weights: { fascist: number; hitler: number; liberal: number; unknown: number }
  ): string {
    const scored = candidates.map((p) => {
      const known = this.knownRoles.get(p.username);
      let w = weights.unknown;
      if (known === "FASCIST") w = weights.fascist;
      else if (known === "HITLER") w = weights.hitler;
      else if (known === "LIBERAL") w = weights.liberal;
      else {
        const rep = this.reputation.get(p.username) ?? 0;
        const t = (rep + MAX_REPUTATION) / (2 * MAX_REPUTATION);
        w = t * weights.liberal + (1 - t) * weights.fascist + 0.05;
      }
      return { username: p.username, weight: Math.max(0.01, w) };
    });

    const total = scored.reduce((sum, s) => sum + s.weight, 0);
    let r = this.rng() * total;
    for (const s of scored) {
      r -= s.weight;
      if (r <= 0) return s.username;
    }
    return scored[scored.length - 1].username;
  }

  private handleNomination(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;

    const living = game.getLivingPlayerCount();
    const eligible = game.getPlayers().filter((p) => {
      if (!p.alive || p.username === this.name) return false;
      if (p.username === game.getLastChancellor()) return false;
      if (living > 5 && p.username === game.getLastPresident()) return false;
      return true;
    });

    const hitlerCanWin = game.getNumFascistPolicies() >= 3;
    let target: string;
    if (this.myIdentity === "FASCIST") {
      target = hitlerCanWin
        ? this.pickWeighted(eligible, { fascist: 0.35, hitler: 1.5, liberal: 0.15, unknown: 0.05 })
        : this.pickWeighted(eligible, { fascist: 1, hitler: 0.25, liberal: 0.5, unknown: 0.25 });
    } else if (this.myIdentity === "HITLER") {
      target = this.pickWeighted(eligible, { fascist: 0.5, hitler: 0, liberal: 1, unknown: 0.25 });
    } else {
      target = this.pickWeighted(eligible, { fascist: 0.05, hitler: 0.01, liberal: 1, unknown: 0.2 });
    }

    game.nominateChancellor(target);
    return true;
  }

  private handleVoting(game: SecretHitlerGame): boolean {
    if (game.hasPlayerVoted(this.name)) return false;

    const pres = game.getCurrentPresident();
    const chanc = game.getCurrentChancellor();
    if (!chanc) return false;

    const hitlerCanWin = game.getNumFascistPolicies() >= 3;
    const fascistDanger = game.getNumLiberalPolicies() >= 4;

    if (
      (this.myIdentity === "FASCIST" || this.myIdentity === "HITLER") &&
      hitlerCanWin &&
      game.getPlayer(chanc).identity === "HITLER"
    ) {
      game.registerVote(this.name, this.rng() <= 0.99);
      return true;
    }

    let presRep = this.getEffectiveReputation(pres);
    let chancRep = this.getEffectiveReputation(chanc);
    if (this.myIdentity === "HITLER") {
      if (pres === this.name) presRep = MAX_REPUTATION;
      if (chanc === this.name) chancRep = MAX_REPUTATION;
    }

    const combined = presRep + chancRep;
    const t = (combined + 2 * MAX_REPUTATION) / (4 * MAX_REPUTATION);

    if (this.myIdentity === "FASCIST" || (this.myIdentity === "HITLER" && fascistDanger)) {
      const fProb = fascistDanger ? 0.9 : 0.8;
      const lProb = fascistDanger ? 0.25 : 0.6;
      const prob = t * lProb + (1 - t) * fProb;
      game.registerVote(this.name, this.rng() <= prob);
      return true;
    }

    const minIndiv = hitlerCanWin ? -2 : -3;
    const minComb = hitlerCanWin ? -1 : -2;
    if (presRep < minIndiv || chancRep < minIndiv || combined < minComb) {
      game.registerVote(this.name, this.rng() <= 0.05);
    } else {
      const prob = 2 * t - t * t;
      game.registerVote(this.name, this.rng() <= prob);
    }
    return true;
  }

  private handleLegislativePresident(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    const choices = game.getPresidentLegislativeChoices();
    const wantDiscard: PolicyType =
      this.myIdentity === "LIBERAL" ? "FASCIST" : "LIBERAL";
    const idx = choices.indexOf(wantDiscard);
    const discardIdx = idx >= 0 ? idx : 0;

    this.chancellorChoicesGiven = choices.filter((_, i) => i !== discardIdx);
    game.presidentDiscardPolicy(discardIdx);
    return true;
  }

  private handleLegislativeChancellor(game: SecretHitlerGame): boolean {
    if (game.getCurrentChancellor() !== this.name) return false;
    const choices = game.getChancellorLegislativeChoices();

    const wantEnact: PolicyType =
      this.myIdentity === "LIBERAL" ? "LIBERAL" : "FASCIST";
    const idx = choices.indexOf(wantEnact);

    // Consider veto if 5 fascist policies enacted and forced to enact unwanted policy
    if (
      idx === -1 &&
      game.getNumFascistPolicies() === 5 &&
      !game.didVetoOccurThisTurn()
    ) {
      game.chancellorVeto();
      return true;
    }

    game.chancellorEnactPolicy(idx >= 0 ? idx : 0);
    return true;
  }

  private handlePresidentVeto(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    const choices = game.getChancellorLegislativeChoices();
    const allFascist = choices.every((c) => c === "FASCIST");
    const allLiberal = choices.every((c) => c === "LIBERAL");

    const approve =
      this.myIdentity === "LIBERAL" ? allFascist : allLiberal;
    game.presidentialVeto(approve);
    return true;
  }

  private handlePeek(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    game.endPeek();
    return true;
  }

  private handleInvestigate(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    const candidates = game
      .getPlayers()
      .filter((p) => p.alive && !p.investigated && p.username !== this.name);
    if (candidates.length === 0) return false;

    const target = candidates[Math.floor(this.rng() * candidates.length)].username;
    const party = game.investigatePlayer(target);
    this.knownRoles.set(target, party);
    return true;
  }

  private handleExecution(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    const candidates = game
      .getPlayers()
      .filter((p) => p.alive && p.username !== this.name);

    const target =
      this.myIdentity === "LIBERAL"
        ? this.pickWeighted(candidates, { fascist: 1, hitler: 1.5, liberal: 0.05, unknown: 0.2 })
        : this.pickWeighted(candidates, { fascist: 0.1, hitler: 0.01, liberal: 1.5, unknown: 0.3 });

    game.executePlayer(target);
    return true;
  }

  private handleSpecialElection(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    const candidates = game
      .getPlayers()
      .filter((p) => p.alive && p.username !== this.name);

    const target =
      this.myIdentity === "LIBERAL"
        ? this.pickWeighted(candidates, { fascist: 0.05, hitler: 0.01, liberal: 1, unknown: 0.25 })
        : this.pickWeighted(candidates, { fascist: 1, hitler: 0.5, liberal: 0.15, unknown: 0.2 });

    game.electNextPresident(target);
    return true;
  }

  private handleEndTerm(game: SecretHitlerGame): boolean {
    if (game.getCurrentPresident() !== this.name) return false;
    game.endPresidentialTerm();
    return true;
  }
}
