import { describe, expect, it } from "vitest";
import { SecretHitlerGame } from "./engine.js";

describe("SecretHitlerGame", () => {
  it("assigns exact role counts for 5, 7, and 10 players", () => {
    const cases = [
      { count: 5, liberals: 3, fascists: 1, hitler: 1 },
      { count: 7, liberals: 4, fascists: 2, hitler: 1 },
      { count: 10, liberals: 6, fascists: 3, hitler: 1 },
    ];

    for (const c of cases) {
      const names = Array.from({ length: c.count }, (_, i) => `P${i + 1}`);
      const game = new SecretHitlerGame(names);
      const players = game.getPlayers();
      expect(players.filter((p) => p.identity === "LIBERAL")).toHaveLength(c.liberals);
      expect(players.filter((p) => p.identity === "FASCIST")).toHaveLength(c.fascists);
      expect(players.filter((p) => p.identity === "HITLER")).toHaveLength(c.hitler);
    }
  });

  it("enforces chancellor nomination rules and hides private legislative hands", () => {
    const names = ["P1", "P2", "P3", "P4", "P5"];
    const game = new SecretHitlerGame(names);

    expect(game.getState()).toBe("CHANCELLOR_NOMINATION");
    expect(game.getCurrentPresident()).toBe("P1");
    expect(() => game.nominateChancellor("P1")).toThrow();

    game.nominateChancellor("P2");
    expect(game.getState()).toBe("CHANCELLOR_VOTING");

    // Everyone votes JA
    for (const n of names) {
      game.registerVote(n, true);
    }
    expect(game.getState()).toBe("LEGISLATIVE_PRESIDENT");

    // President sees 3 choices; other players do NOT see presidentChoices
    const presView = game.toPlayerView("ABCD", "P1", {}, new Set(names));
    const otherView = game.toPlayerView("ABCD", "P3", {}, new Set(names));
    expect(presView.presidentChoices).toHaveLength(3);
    expect(otherView.presidentChoices).toBeUndefined();

    game.presidentDiscardPolicy(0);
    expect(game.getState()).toBe("LEGISLATIVE_CHANCELLOR");

    const chancView = game.toPlayerView("ABCD", "P2", {}, new Set(names));
    const presView2 = game.toPlayerView("ABCD", "P1", {}, new Set(names));
    expect(chancView.chancellorChoices).toHaveLength(2);
    expect(presView2.chancellorChoices).toBeUndefined();

    game.chancellorEnactPolicy(0);
    expect(game.getNumFascistPolicies() + game.getNumLiberalPolicies()).toBe(1);
    expect(game.getState()).toBe("POST_LEGISLATIVE");

    game.endPresidentialTerm();
    expect(game.getState()).toBe("CHANCELLOR_NOMINATION");
    expect(game.getCurrentPresident()).toBe("P2");

    // Term limit: P2 is now president, lastChancellor was P2; in 5-player game lastPresident (P1) IS eligible
    expect(() => game.nominateChancellor("P1")).not.toThrow();
  });

  it("advances election tracker and enacts chaos policy after 3 failed votes", () => {
    const names = ["P1", "P2", "P3", "P4", "P5"];
    const game = new SecretHitlerGame(names);

    for (let failed = 1; failed <= 3; failed++) {
      const pres = game.getCurrentPresident();
      const nominee = names.find((n) => n !== pres)!;
      game.nominateChancellor(nominee);
      for (const n of names) {
        game.registerVote(n, false);
      }
      expect(game.getState()).toBe("POST_LEGISLATIVE");
      if (failed < 3) {
        expect(game.getElectionTracker()).toBe(failed);
        expect(game.getNumFascistPolicies() + game.getNumLiberalPolicies()).toBe(0);
      } else {
        expect(game.getElectionTracker()).toBe(0);
        expect(game.getNumFascistPolicies() + game.getNumLiberalPolicies()).toBe(1);
      }
      game.endPresidentialTerm();
    }
  });
});
