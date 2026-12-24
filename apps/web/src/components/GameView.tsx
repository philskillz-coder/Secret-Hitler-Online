import { useEffect, useState } from "react";
import {
  type ClientCommand,
  type GameStatePacket,
  type InvestigationPacket,
  type PolicyType,
  DEFAULT_ICON,
  isVictoryPhase,
} from "@sh/shared";
import portraits from "../assets";
import boardLiberal from "../assets/board-liberal.png";
import boardFascist56 from "../assets/board-fascist-5-6.png";
import boardFascist78 from "../assets/board-fascist-7-8.png";
import boardFascist910 from "../assets/board-fascist-9-10.png";
import policyLiberal from "../assets/policy-liberal.png";
import policyFascist from "../assets/policy-fascist.png";
import voteYes from "../assets/vote-yes.png";
import voteNo from "../assets/vote-no.png";
import victoryLiberalHeader from "../assets/victory-liberal-header.png";
import victoryFascistHeader from "../assets/victory-fascist-header.png";

interface GameViewProps {
  name: string;
  game: GameStatePacket;
  investigation: InvestigationPacket | null;
  onClearInvestigation: () => void;
  onSend: (cmd: ClientCommand) => void;
  onLeave: () => void;
}

function getFascistBoardImage(playerCount: number): string {
  if (playerCount <= 6) return boardFascist56;
  if (playerCount <= 8) return boardFascist78;
  return boardFascist910;
}

function getStatusText(game: GameStatePacket, me: string): string {
  switch (game.state) {
    case "CHANCELLOR_NOMINATION":
      return game.president === me
        ? "You are President — nominate a Chancellor."
        : `Waiting for President ${game.president} to nominate a Chancellor...`;
    case "CHANCELLOR_VOTING":
      return `Vote on President ${game.president} & Chancellor ${game.chancellor}.`;
    case "LEGISLATIVE_PRESIDENT":
      return game.president === me
        ? "Legislative Session — discard 1 of the 3 policies."
        : `President ${game.president} is selecting a policy to discard...`;
    case "LEGISLATIVE_CHANCELLOR":
      return game.chancellor === me
        ? "Legislative Session — choose 1 policy to enact."
        : `Chancellor ${game.chancellor} is choosing a policy to enact...`;
    case "LEGISLATIVE_PRESIDENT_VETO":
      return game.president === me
        ? `Chancellor ${game.chancellor} proposed a Veto — accept or deny?`
        : `President ${game.president} is deciding on ${game.chancellor}'s Veto...`;
    case "PRESIDENTIAL_POWER_PEEK":
      return game.president === me
        ? "Presidential Power — inspect the top 3 cards of the deck."
        : `President ${game.president} is peeking at the top 3 policies...`;
    case "PRESIDENTIAL_POWER_INVESTIGATE":
      return game.president === me
        ? "Presidential Power — choose a player to investigate."
        : `President ${game.president} is choosing a player to investigate...`;
    case "PRESIDENTIAL_POWER_ELECTION":
      return game.president === me
        ? "Special Election — choose the next President."
        : `President ${game.president} is choosing the next President...`;
    case "PRESIDENTIAL_POWER_EXECUTION":
      return game.president === me
        ? "Presidential Power — choose a player to execute."
        : `President ${game.president} is choosing a player to execute...`;
    case "POST_LEGISLATIVE":
      return game.president === me
        ? "End your Presidential term when ready."
        : `Waiting for President ${game.president} to end their term...`;
    case "LIBERAL_VICTORY_POLICY":
      return "LIBERALS WIN — 5 Liberal policies enacted!";
    case "LIBERAL_VICTORY_EXECUTION":
      return "LIBERALS WIN — Hitler has been executed!";
    case "FASCIST_VICTORY_POLICY":
      return "FASCISTS WIN — 6 Fascist policies enacted!";
    case "FASCIST_VICTORY_ELECTION":
      return "FASCISTS WIN — Hitler was elected Chancellor!";
    default:
      return "Game in progress...";
  }
}

export function GameView({
  name,
  game,
  investigation,
  onClearInvestigation,
  onSend,
  onLeave,
}: GameViewProps) {
  const [hideRoles, setHideRoles] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(true);
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<number | null>(null);

  // Reset local selections whenever phase or round changes
  useEffect(() => {
    setSelectedPlayer(null);
    setSelectedCard(null);
  }, [game.state, game.round]);

  const myPlayer = game.players[name];
  const isPresident = game.president === name;
  const isChancellor = game.chancellor === name;
  const isVictory = isVictoryPhase(game.state);
  const livingCount = Object.values(game.players).filter((p) => p.alive).length;

  const myVoted = Object.prototype.hasOwnProperty.call(game.userVotes, name);
  const showVotes =
    game.state !== "CHANCELLOR_VOTING" &&
    Object.keys(game.userVotes).length > 0 &&
    (game.lastState === "CHANCELLOR_VOTING" || game.electionTrackerAdvanced);

  // Determine which players can be selected in player-selection phases
  const needsPlayerSelection =
    isPresident &&
    (game.state === "CHANCELLOR_NOMINATION" ||
      game.state === "PRESIDENTIAL_POWER_INVESTIGATE" ||
      game.state === "PRESIDENTIAL_POWER_ELECTION" ||
      game.state === "PRESIDENTIAL_POWER_EXECUTION");

  const isPlayerSelectable = (playerName: string): boolean => {
    if (!needsPlayerSelection) return false;
    const p = game.players[playerName];
    if (!p || !p.alive || playerName === name) return false;
    if (game.state === "CHANCELLOR_NOMINATION") {
      if (playerName === game.lastChancellor) return false;
      if (livingCount > 5 && playerName === game.lastPresident) return false;
    }
    if (game.state === "PRESIDENTIAL_POWER_INVESTIGATE" && p.investigated) {
      return false;
    }
    return true;
  };

  const confirmPlayerSelection = () => {
    if (!selectedPlayer) return;
    switch (game.state) {
      case "CHANCELLOR_NOMINATION":
        onSend({ command: "nominate-chancellor", target: selectedPlayer });
        break;
      case "PRESIDENTIAL_POWER_INVESTIGATE":
        onSend({ command: "get-investigation", target: selectedPlayer });
        break;
      case "PRESIDENTIAL_POWER_ELECTION":
        onSend({ command: "register-special-election", target: selectedPlayer });
        break;
      case "PRESIDENTIAL_POWER_EXECUTION":
        onSend({ command: "register-execution", target: selectedPlayer });
        break;
    }
    setSelectedPlayer(null);
  };

  const roleBadgeClass = (role?: string) => {
    if (role === "HITLER") return "bg-red-700 text-white";
    if (role === "FASCIST") return "bg-sh-orange text-white";
    if (role === "LIBERAL") return "bg-sh-teal text-white";
    return "bg-stone-700 text-stone-300";
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4">
      {/* Secret Role Reveal Modal (shown once at game start) */}
      {showRoleModal && myPlayer?.id && !isVictory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-stone-600 bg-sh-panel p-6 text-center shadow-2xl">
            <h2 className="text-3xl text-white">YOUR SECRET ROLE</h2>
            <div
              className={`mx-auto my-4 inline-block rounded-lg px-6 py-3 font-display text-3xl tracking-wider ${roleBadgeClass(
                myPlayer.id
              )}`}
            >
              {myPlayer.id}
            </div>
            <p className="mb-4 text-sm text-stone-300">
              {myPlayer.id === "LIBERAL"
                ? "Enact 5 Liberal policies or execute Hitler to win."
                : myPlayer.id === "HITLER"
                  ? "Enact 6 Fascist policies or get elected Chancellor after 3 Fascist policies."
                  : "Help enact 6 Fascist policies or elect Hitler Chancellor after 3 Fascist policies."}
            </p>
            <button
              type="button"
              onClick={() => setShowRoleModal(false)}
              className="sh-btn px-8 py-2 text-xl"
            >
              GOT IT
            </button>
          </div>
        </div>
      )}

      {/* Investigation Result Modal */}
      {investigation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-xl border border-stone-600 bg-sh-panel p-6 text-center shadow-2xl">
            <h2 className="text-3xl text-white">INVESTIGATION RESULT</h2>
            <p className="mt-2 text-sm text-stone-300">
              Party membership of{" "}
              <span className="font-bold text-white">{investigation.target}</span>:
            </p>
            <div
              className={`mx-auto my-4 inline-block rounded-lg px-6 py-3 font-display text-3xl ${roleBadgeClass(
                investigation.party
              )}`}
            >
              {investigation.party}
            </div>
            <div>
              <button
                type="button"
                onClick={onClearInvestigation}
                className="sh-btn px-8 py-2 text-xl"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sh-panel px-4 py-2 text-xs font-semibold text-stone-300">
        <div className="flex items-center gap-3">
          <span>
            Lobby:{" "}
            <strong className="font-display text-base tracking-wider text-sh-orange">
              {game.code}
            </strong>
          </span>
          <span>Round {game.round}</span>
          {myPlayer?.id && !hideRoles && (
            <span
              className={`rounded px-2 py-0.5 font-bold uppercase ${roleBadgeClass(
                myPlayer.id
              )}`}
            >
              You: {myPlayer.id}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHideRoles((v) => !v)}
            className="rounded bg-stone-700 px-3 py-1 text-xs font-bold text-white hover:bg-stone-600 cursor-pointer"
          >
            {hideRoles ? "Show Role" : "Hide Role"}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="rounded bg-stone-800 px-3 py-1 text-xs font-bold text-stone-300 hover:bg-stone-700 cursor-pointer"
          >
            Leave
          </button>
        </div>
      </div>

      {/* Players Strip */}
      <section className="rounded-xl bg-sh-dark p-3 shadow-lg">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {game.playerOrder.map((playerName) => {
            const p = game.players[playerName];
            const iconKey = game.icons[playerName] ?? DEFAULT_ICON;
            const isPres = game.president === playerName;
            const isChanc = game.chancellor === playerName;
            const selectable = isPlayerSelectable(playerName);
            const isSelected = selectedPlayer === playerName;
            const vote = game.userVotes[playerName];
            const showRole = (!hideRoles || isVictory) && p?.id;

            return (
              <button
                key={playerName}
                type="button"
                disabled={!selectable}
                onClick={() => selectable && setSelectedPlayer(playerName)}
                className={`relative flex flex-col items-center rounded-lg border-2 p-2 text-center transition ${
                  !p?.alive
                    ? "border-stone-800 bg-black/40 opacity-45 grayscale"
                    : isSelected
                      ? "border-sh-orange bg-sh-orange/25 ring-2 ring-amber-400 cursor-pointer"
                      : selectable
                        ? "border-amber-400/60 bg-black/30 hover:border-amber-300 hover:bg-amber-400/10 cursor-pointer"
                        : playerName === name
                          ? "border-stone-500 bg-stone-800/70"
                          : "border-stone-700/80 bg-black/25"
                }`}
              >
                {/* Connection dot */}
                <span
                  title={p?.connected ? "Connected" : "Reconnecting..."}
                  className={`absolute right-2 top-2 h-2.5 w-2.5 rounded-full ${
                    p?.connected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                  }`}
                />

                {/* Office badge */}
                {(isPres || isChanc) && (
                  <span
                    className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      isPres ? "bg-amber-500 text-black" : "bg-sky-500 text-black"
                    }`}
                  >
                    {isPres ? "PRES" : "CHANC"}
                  </span>
                )}

                <img
                  src={portraits[iconKey] ?? portraits[DEFAULT_ICON]}
                  alt={playerName}
                  className="mt-3 h-14 w-14 object-contain"
                />

                <p className="mt-1 max-w-full truncate text-xs font-bold text-white">
                  {playerName}
                  {!p?.alive ? " (Dead)" : ""}
                </p>

                <div className="mt-1 flex flex-wrap justify-center gap-1">
                  {showRole && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${roleBadgeClass(
                        p.id
                      )}`}
                    >
                      {p.id}
                    </span>
                  )}
                  {p?.investigated && (
                    <span className="rounded bg-purple-700/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      INV
                    </span>
                  )}
                  {showVotes && vote !== undefined && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        vote ? "bg-emerald-600 text-white" : "bg-rose-700 text-white"
                      }`}
                    >
                      {vote ? "JA" : "NEIN"}
                    </span>
                  )}
                  {game.state === "CHANCELLOR_VOTING" && vote !== undefined && (
                    <span className="rounded bg-stone-600 px-1.5 py-0.5 text-[10px] font-bold text-stone-200">
                      VOTED
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Status Bar */}
      <div className="rounded-lg bg-[#141414] px-4 py-3 text-center font-semibold text-white shadow">
        {getStatusText(game, name)}
      </div>

      {/* Active Action Panel */}
      {isVictory && (
        <section className="flex flex-col items-center gap-4 rounded-xl border-2 border-sh-orange bg-sh-panel p-6 text-center shadow-xl">
          <img
            src={
              game.state.startsWith("LIBERAL")
                ? victoryLiberalHeader
                : victoryFascistHeader
            }
            alt="Victory"
            className="max-h-24 object-contain"
          />
          <p className="text-lg font-bold text-stone-200">
            {getStatusText(game, name)}
          </p>
          <button
            type="button"
            onClick={() => onSend({ command: "get-state" })}
            className="sh-btn px-6 py-2 text-xl"
          >
            RETURN TO LOBBY
          </button>
        </section>
      )}

      {/* Player Selection Confirmation */}
      {needsPlayerSelection && (
        <section className="flex flex-wrap items-center justify-center gap-4 rounded-xl border border-amber-400/50 bg-sh-panel p-4">
          <span className="text-sm font-semibold text-stone-200">
            {selectedPlayer
              ? `Selected: ${selectedPlayer}`
              : "Click a highlighted player above."}
          </span>
          <button
            type="button"
            disabled={!selectedPlayer}
            onClick={confirmPlayerSelection}
            className="sh-btn px-6 py-1.5 text-xl"
          >
            CONFIRM
          </button>
        </section>
      )}

      {/* Chancellor Voting */}
      {game.state === "CHANCELLOR_VOTING" && myPlayer?.alive && !myVoted && (
        <section className="flex flex-col items-center gap-4 rounded-xl border border-sh-orange/60 bg-sh-panel p-5">
          <p className="text-base font-bold text-white">
            Cast your ballot for President {game.president} & Chancellor{" "}
            {game.chancellor}:
          </p>
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => onSend({ command: "register-vote", vote: true })}
              className="flex flex-col items-center gap-2 rounded-xl border-2 border-transparent bg-stone-800 p-3 transition hover:border-emerald-400 cursor-pointer"
            >
              <img src={voteYes} alt="JA!" className="h-24 object-contain" />
              <span className="font-display text-xl text-emerald-400">JA!</span>
            </button>
            <button
              type="button"
              onClick={() => onSend({ command: "register-vote", vote: false })}
              className="flex flex-col items-center gap-2 rounded-xl border-2 border-transparent bg-stone-800 p-3 transition hover:border-rose-400 cursor-pointer"
            >
              <img src={voteNo} alt="NEIN!" className="h-24 object-contain" />
              <span className="font-display text-xl text-rose-400">NEIN!</span>
            </button>
          </div>
        </section>
      )}

      {/* President Legislative Session */}
      {game.state === "LEGISLATIVE_PRESIDENT" &&
        isPresident &&
        game.presidentChoices && (
          <PolicyPickerPanel
            title="LEGISLATIVE SESSION (PRESIDENT)"
            subtitle="Choose 1 policy to DISCARD. The remaining 2 go to the Chancellor."
            policies={game.presidentChoices}
            selectedIndex={selectedCard}
            onSelect={setSelectedCard}
            confirmLabel="DISCARD SELECTED"
            onConfirm={() => {
              if (selectedCard !== null) {
                onSend({
                  command: "register-president-choice",
                  choice: selectedCard,
                });
              }
            }}
          />
        )}

      {/* Chancellor Legislative Session */}
      {game.state === "LEGISLATIVE_CHANCELLOR" &&
        isChancellor &&
        game.chancellorChoices && (
          <PolicyPickerPanel
            title="LEGISLATIVE SESSION (CHANCELLOR)"
            subtitle="Choose 1 policy to ENACT. The other will be discarded."
            policies={game.chancellorChoices}
            selectedIndex={selectedCard}
            onSelect={setSelectedCard}
            confirmLabel="ENACT SELECTED"
            onConfirm={() => {
              if (selectedCard !== null) {
                onSend({
                  command: "register-chancellor-choice",
                  choice: selectedCard,
                });
              }
            }}
            extraAction={
              game.fascistPolicies === 5 && !game.vetoOccurred
                ? {
                    label: "PROPOSE VETO",
                    onClick: () => onSend({ command: "chancellor-veto" }),
                  }
                : undefined
            }
          />
        )}

      {/* President Veto Response */}
      {game.state === "LEGISLATIVE_PRESIDENT_VETO" && isPresident && (
        <section className="flex flex-col items-center gap-4 rounded-xl border border-sh-orange bg-sh-panel p-5">
          <h3 className="text-2xl text-white">VETO PROPOSED</h3>
          <p className="text-sm text-stone-300">
            Chancellor {game.chancellor} wants to veto this agenda and discard
            both policies (advancing the Election Tracker).
          </p>
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => onSend({ command: "president-veto", veto: true })}
              className="sh-btn sh-btn-teal px-6 py-2 text-xl"
            >
              ACCEPT VETO
            </button>
            <button
              type="button"
              onClick={() => onSend({ command: "president-veto", veto: false })}
              className="sh-btn px-6 py-2 text-xl"
            >
              DENY VETO
            </button>
          </div>
        </section>
      )}

      {/* Presidential Power: Peek */}
      {game.state === "PRESIDENTIAL_POWER_PEEK" && isPresident && game.peek && (
        <section className="flex flex-col items-center gap-4 rounded-xl border border-amber-400 bg-sh-panel p-5">
          <h3 className="text-2xl text-white">POLICY PEEK (TOP 3 CARDS)</h3>
          <div className="flex gap-4">
            {game.peek.map((p, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <img
                  src={p === "LIBERAL" ? policyLiberal : policyFascist}
                  alt={p}
                  className="h-32 object-contain"
                />
                <span className="text-xs font-bold text-stone-400">
                  #{idx + 1}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onSend({ command: "register-peek" })}
            className="sh-btn px-8 py-2 text-xl"
          >
            DONE
          </button>
        </section>
      )}

      {/* Post-Legislative End Term */}
      {game.state === "POST_LEGISLATIVE" && isPresident && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onSend({ command: "end-term" })}
            className="sh-btn px-8 py-2.5 text-2xl"
          >
            END TERM
          </button>
        </div>
      )}

      {/* Boards & Deck Counters */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Liberal Board */}
        <div className="flex flex-col items-center gap-2 rounded-xl bg-sh-dark p-4 shadow-lg">
          <div className="flex w-full items-center justify-between text-xs font-bold uppercase tracking-wider text-sh-teal">
            <span>Liberal Policies ({game.liberalPolicies}/5)</span>
            <span>Election Tracker: {game.electionTracker}/3</span>
          </div>
          <div className="relative w-full overflow-hidden rounded-lg">
            <img src={boardLiberal} alt="Liberal Board" className="w-full" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-[3.5%] px-[13%] pb-[10%]">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex w-[16%] items-center justify-center">
                  {i < game.liberalPolicies && (
                    <img
                      src={policyLiberal}
                      alt="Liberal Policy"
                      className="w-full drop-shadow-md"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-6 text-xs font-bold text-stone-300">
            <span>Draw Pile: {game.drawSize}</span>
            <span>Discard Pile: {game.discardSize}</span>
          </div>
        </div>

        {/* Fascist Board */}
        <div className="flex flex-col items-center gap-2 rounded-xl bg-sh-dark p-4 shadow-lg">
          <div className="flex w-full items-center justify-between text-xs font-bold uppercase tracking-wider text-sh-orange-light">
            <span>Fascist Policies ({game.fascistPolicies}/6)</span>
            <span>
              {game.fascistPolicies >= 3
                ? "Hitler Election Danger!"
                : `${game.playerOrder.length}-Player Board`}
            </span>
          </div>
          <div className="relative w-full overflow-hidden rounded-lg">
            <img
              src={getFascistBoardImage(game.playerOrder.length)}
              alt="Fascist Board"
              className="w-full"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-[2.5%] px-[8%]">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="flex w-[14.5%] items-center justify-center">
                  {i < game.fascistPolicies && (
                    <img
                      src={policyFascist}
                      alt="Fascist Policy"
                      className="w-full drop-shadow-md"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

interface PolicyPickerPanelProps {
  title: string;
  subtitle: string;
  policies: PolicyType[];
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  confirmLabel: string;
  onConfirm: () => void;
  extraAction?: { label: string; onClick: () => void };
}

function PolicyPickerPanel({
  title,
  subtitle,
  policies,
  selectedIndex,
  onSelect,
  confirmLabel,
  onConfirm,
  extraAction,
}: PolicyPickerPanelProps) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-xl border border-sh-orange bg-sh-panel p-5">
      <h3 className="text-2xl text-white">{title}</h3>
      <p className="text-sm text-stone-300">{subtitle}</p>
      <div className="flex flex-wrap justify-center gap-4">
        {policies.map((policy, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onSelect(idx)}
            className={`rounded-xl border-2 p-2 transition cursor-pointer ${
              selectedIndex === idx
                ? "border-amber-400 bg-amber-400/20 scale-105"
                : "border-transparent bg-stone-800 hover:border-stone-500"
            }`}
          >
            <img
              src={policy === "LIBERAL" ? policyLiberal : policyFascist}
              alt={policy}
              className="h-32 object-contain"
            />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          disabled={selectedIndex === null}
          onClick={onConfirm}
          className="sh-btn px-6 py-2 text-xl"
        >
          {confirmLabel}
        </button>
        {extraAction && (
          <button
            type="button"
            onClick={extraAction.onClick}
            className="sh-btn sh-btn-teal px-6 py-2 text-xl"
          >
            {extraAction.label}
          </button>
        )}
      </div>
    </section>
  );
}
