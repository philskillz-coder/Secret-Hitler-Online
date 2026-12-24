import { useState } from "react";
import { LOBBY_CODE_LENGTH, MAX_USERNAME_LENGTH } from "@sh/shared";
import { loadSavedName } from "../hooks/useGameConnection";

interface LoginViewProps {
  externalError: string;
  onJoin: (name: string, lobbyCode: string) => Promise<string | null>;
  onCreate: (name: string) => Promise<string | null>;
}

export function LoginView({ externalError, onJoin, onCreate }: LoginViewProps) {
  const urlLobby =
    new URLSearchParams(window.location.search)
      .get("lobby")
      ?.toUpperCase()
      .slice(0, LOBBY_CODE_LENGTH) ?? "";

  const savedName = loadSavedName();
  const [joinLobby, setJoinLobby] = useState(urlLobby);
  const [joinName, setJoinName] = useState(savedName);
  const [createName, setCreateName] = useState(savedName);
  const [joinError, setJoinError] = useState("");
  const [createError, setCreateError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setJoinError("Connecting...");
    const err = await onJoin(joinName, joinLobby);
    setJoinError(err ?? "");
    setBusy(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setCreateError("Creating lobby...");
    const err = await onCreate(createName);
    setCreateError(err ?? "");
    setBusy(false);
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col items-center gap-8 px-4 py-8">
      {externalError && (
        <div className="w-full max-w-xl rounded-lg border border-sh-orange bg-[#2b2220] px-4 py-3 text-center text-sm font-semibold text-amber-200">
          {externalError}
        </div>
      )}

      <div className="grid w-full gap-6 md:grid-cols-2">
        {/* Join Lobby */}
        <form
          onSubmit={handleJoin}
          className="flex flex-col gap-4 rounded-xl border border-stone-600/60 bg-sh-dark p-6 shadow-xl"
        >
          <h2 className="text-center text-3xl tracking-wide text-white">
            JOIN A GAME
          </h2>

          <label className="flex flex-col gap-1 text-left text-xs font-bold uppercase tracking-wider text-stone-300">
            Lobby Code
            <input
              type="text"
              value={joinLobby}
              maxLength={LOBBY_CODE_LENGTH}
              onChange={(e) => setJoinLobby(e.target.value.toUpperCase())}
              placeholder="ABCD"
              className="rounded-lg bg-white px-3 py-2 text-lg font-bold tracking-widest text-stone-800 uppercase outline-none focus:ring-2 focus:ring-sh-orange"
            />
          </label>

          <label className="flex flex-col gap-1 text-left text-xs font-bold uppercase tracking-wider text-stone-300">
            Your Name
            <input
              type="text"
              value={joinName}
              maxLength={MAX_USERNAME_LENGTH}
              onChange={(e) => setJoinName(e.target.value)}
              placeholder="Enter username"
              className="rounded-lg bg-white px-3 py-2 text-lg font-semibold text-stone-800 outline-none focus:ring-2 focus:ring-sh-orange"
            />
          </label>

          {joinError && (
            <p className="text-center text-sm font-bold text-sh-orange-light">
              {joinError}
            </p>
          )}

          <button
            type="submit"
            disabled={
              busy ||
              joinLobby.trim().length !== LOBBY_CODE_LENGTH ||
              joinName.trim().length === 0
            }
            className="sh-btn mt-auto py-2.5 text-2xl tracking-wide"
          >
            JOIN
          </button>
        </form>

        {/* Create Lobby */}
        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-4 rounded-xl border border-stone-600/60 bg-sh-dark p-6 shadow-xl"
        >
          <h2 className="text-center text-3xl tracking-wide text-white">
            CREATE A LOBBY
          </h2>

          <label className="flex flex-col gap-1 text-left text-xs font-bold uppercase tracking-wider text-stone-300">
            Your Name
            <input
              type="text"
              value={createName}
              maxLength={MAX_USERNAME_LENGTH}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="Enter username"
              className="rounded-lg bg-white px-3 py-2 text-lg font-semibold text-stone-800 outline-none focus:ring-2 focus:ring-sh-orange"
            />
          </label>

          <p className="text-sm text-stone-300">
            Play with 5–10 friends, or start with 1–4 players and let bots fill
            the remaining seats automatically.
          </p>

          {createError && (
            <p className="text-center text-sm font-bold text-sh-orange-light">
              {createError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || createName.trim().length === 0}
            className="sh-btn sh-btn-teal mt-auto py-2.5 text-2xl tracking-wide"
          >
            CREATE LOBBY
          </button>
        </form>
      </div>
    </main>
  );
}
