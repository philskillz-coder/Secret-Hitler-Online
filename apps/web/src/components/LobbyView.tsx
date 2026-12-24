import { useEffect, useState } from "react";
import {
  type ClientCommand,
  type LobbyPacket,
  DEFAULT_ICON,
  MAX_PLAYERS,
} from "@sh/shared";
import portraits from "../assets";
import { PortraitModal } from "./PortraitModal";

interface LobbyViewProps {
  name: string;
  lobby: LobbyPacket;
  onSend: (cmd: ClientCommand) => void;
  onLeave: () => void;
  onToast: (msg: string) => void;
}

export function LobbyView({
  name,
  lobby,
  onSend,
  onLeave,
  onToast,
}: LobbyViewProps) {
  const [showPortraitPicker, setShowPortraitPicker] = useState(false);

  const myIcon = lobby.icons[name] ?? DEFAULT_ICON;
  const isHost = lobby.usernames[0] === name;
  const allReady =
    lobby.usernames.length > 0 &&
    lobby.usernames.every((u) => (lobby.icons[u] ?? DEFAULT_ICON) !== DEFAULT_ICON);

  // Automatically prompt new players to pick a portrait
  useEffect(() => {
    if (myIcon === DEFAULT_ICON) {
      setShowPortraitPicker(true);
    }
  }, [myIcon]);

  const inviteUrl = `${window.location.origin}/?lobby=${lobby.code}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onToast("Invite link copied!");
    } catch {
      onToast(inviteUrl);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6">
      {showPortraitPicker && (
        <PortraitModal
          currentUser={name}
          icons={lobby.icons}
          onSelect={(icon) => onSend({ command: "select-icon", icon })}
          onClose={() => setShowPortraitPicker(false)}
        />
      )}

      {/* Lobby Code & Invite Link */}
      <section className="flex flex-col gap-3 rounded-xl border border-stone-600/60 bg-sh-dark p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl text-stone-300">
              LOBBY CODE:
            </span>
            <span className="font-display text-4xl tracking-widest text-sh-orange">
              {lobby.code}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="sh-btn sh-btn-teal px-4 py-1.5 text-lg"
            >
              COPY INVITE LINK
            </button>
            <button
              type="button"
              onClick={() => setShowPortraitPicker(true)}
              className="sh-btn px-4 py-1.5 text-lg"
            >
              CHANGE PORTRAIT
            </button>
          </div>
        </div>
        <p className="truncate rounded-md bg-black/30 px-3 py-1.5 text-xs text-stone-300">
          {inviteUrl}
        </p>
      </section>

      {/* Player Roster */}
      <section className="rounded-xl border border-stone-600/60 bg-sh-dark p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl text-white">
            PLAYERS ({lobby.usernames.length}/{MAX_PLAYERS})
          </h2>
          {lobby.usernames.length < 5 && (
            <span className="rounded-full bg-sh-teal/20 px-3 py-1 text-xs font-semibold text-sh-teal">
              +{5 - lobby.usernames.length} bot(s) will join automatically
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {lobby.usernames.map((playerName, idx) => {
            const iconKey = lobby.icons[playerName] ?? DEFAULT_ICON;
            const isConnected = lobby.connectedUsers.includes(playerName);
            const isMe = playerName === name;
            return (
              <div
                key={playerName}
                className={`flex flex-col items-center gap-2 rounded-lg border p-3 ${
                  isMe
                    ? "border-sh-orange bg-sh-orange/15"
                    : "border-stone-700 bg-black/25"
                }`}
              >
                <div className="relative">
                  <img
                    src={portraits[iconKey] ?? portraits[DEFAULT_ICON]}
                    alt={playerName}
                    className="h-16 w-16 object-contain"
                  />
                  <span
                    title={isConnected ? "Connected" : "Reconnecting..."}
                    className={`absolute -right-1 -top-1 h-3 w-3 rounded-full border border-stone-900 ${
                      isConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                    }`}
                  />
                </div>
                <div className="text-center">
                  <p className="max-w-[110px] truncate text-sm font-bold text-white">
                    {playerName}
                  </p>
                  <p className="text-[11px] font-semibold text-stone-400">
                    {idx === 0 ? "Host" : iconKey === DEFAULT_ICON ? "Picking..." : "Ready"}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onLeave}
          className="rounded-lg bg-stone-700 px-5 py-2.5 font-display text-xl text-stone-200 hover:bg-stone-600 cursor-pointer"
        >
          LEAVE LOBBY
        </button>

        <div className="flex flex-col items-end gap-1">
          {!isHost && (
            <p className="text-xs font-semibold text-stone-300">
              Waiting for {lobby.usernames[0]} (Host) to start the game...
            </p>
          )}
          <button
            type="button"
            disabled={!isHost || !allReady}
            onClick={() => onSend({ command: "start-game" })}
            className="sh-btn px-8 py-2.5 text-2xl tracking-wide"
          >
            START GAME
          </button>
        </div>
      </div>
    </main>
  );
}
