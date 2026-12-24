import { MAX_AUTO_RECONNECT_ATTEMPTS } from "@sh/shared";
import type { ConnectionStatus } from "../hooks/useGameConnection";

interface ConnectionBannerProps {
  status: ConnectionStatus;
  attempt: number;
  onReconnectNow: () => void;
  onLeave: () => void;
}

export function ConnectionBanner({
  status,
  attempt,
  onReconnectNow,
  onLeave,
}: ConnectionBannerProps) {
  if (status === "connected" || status === "idle") {
    return null;
  }

  const isDisconnected = status === "disconnected";

  return (
    <div
      role={isDisconnected ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-center gap-3 border-b-2 border-sh-orange px-4 py-2 text-sm font-semibold text-white ${
        isDisconnected ? "bg-[#4a1c17]" : "bg-[#2b2220]"
      }`}
    >
      <span>
        {isDisconnected
          ? "Disconnected from server."
          : `Connection lost — reconnecting (attempt ${attempt}/${MAX_AUTO_RECONNECT_ATTEMPTS})...`}
      </span>
      <button
        type="button"
        onClick={onReconnectNow}
        className="sh-btn px-3 py-1 text-sm tracking-wide"
      >
        {isDisconnected ? "RECONNECT" : "RECONNECT NOW"}
      </button>
      {isDisconnected && (
        <button
          type="button"
          onClick={onLeave}
          className="rounded-lg bg-stone-600 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white hover:bg-stone-500 cursor-pointer"
        >
          Back to Login
        </button>
      )}
    </div>
  );
}
