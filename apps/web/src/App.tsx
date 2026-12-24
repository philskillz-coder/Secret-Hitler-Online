import { ConnectionBanner } from "./components/ConnectionBanner";
import { GameView } from "./components/GameView";
import { LobbyView } from "./components/LobbyView";
import { LoginView } from "./components/LoginView";
import { useGameConnection } from "./hooks/useGameConnection";

export function App() {
  const {
    page,
    name,
    lobbyState,
    gameState,
    investigation,
    clearInvestigation,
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
  } = useGameConnection();

  return (
    <div className="flex min-h-screen flex-col bg-sh-bg text-white">
      <header className="bg-sh-orange py-3 text-center shadow-md">
        <h1 className="font-display text-3xl tracking-wider text-white sm:text-4xl">
          SECRET HITLER ONLINE
        </h1>
      </header>

      {page !== "login" && (
        <ConnectionBanner
          status={connectionStatus}
          attempt={reconnectAttempt}
          onReconnectNow={reconnectNow}
          onLeave={leaveLobby}
        />
      )}

      <div className="flex-1">
        {page === "login" && (
          <LoginView
            externalError={loginError}
            onJoin={joinLobby}
            onCreate={createLobby}
          />
        )}

        {page === "lobby" && lobbyState && (
          <LobbyView
            name={name}
            lobby={lobbyState}
            onSend={sendCommand}
            onLeave={leaveLobby}
            onToast={showToast}
          />
        )}

        {page === "game" && gameState && (
          <GameView
            name={name}
            game={gameState}
            investigation={investigation}
            onClearInvestigation={clearInvestigation}
            onSend={sendCommand}
            onLeave={leaveLobby}
          />
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-stone-600 bg-[#141414] px-5 py-2.5 text-sm font-semibold text-white shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
