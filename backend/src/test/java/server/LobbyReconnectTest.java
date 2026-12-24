package server;

import io.javalin.websocket.WsConnectContext;
import io.javalin.websocket.WsContext;
import org.eclipse.jetty.websocket.api.Session;
import org.junit.Test;
import server.util.Lobby;
import sun.misc.Unsafe;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.UUID;

import static org.junit.Assert.*;

public class LobbyReconnectTest {

    /**
     * Allocates a lightweight distinct WsContext instance backed by a mock open Jetty Session.
     */
    private static WsContext createFakeContext() throws Exception {
        Field f = Unsafe.class.getDeclaredField("theUnsafe");
        f.setAccessible(true);
        Unsafe unsafe = (Unsafe) f.get(null);
        WsConnectContext ctx = (WsConnectContext) unsafe.allocateInstance(WsConnectContext.class);

        final String id = UUID.randomUUID().toString();
        Session fakeSession = (Session) Proxy.newProxyInstance(
                Session.class.getClassLoader(),
                new Class<?>[]{Session.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "isOpen":
                            return true;
                        case "hashCode":
                            return id.hashCode();
                        case "equals":
                            return proxy == args[0];
                        case "toString":
                            return "FakeSession(" + id + ")";
                        default:
                            return null;
                    }
                }
        );

        Field sessionIdField = WsContext.class.getDeclaredField("sessionId");
        sessionIdField.setAccessible(true);
        sessionIdField.set(ctx, id);

        Field sessionField = WsContext.class.getDeclaredField("session");
        sessionField.setAccessible(true);
        sessionField.set(ctx, fakeSession);

        return ctx;
    }

    @Test
    public void testImmediateReconnectDuringActiveGame() throws Exception {
        Lobby lobby = new Lobby();
        WsContext alice1 = createFakeContext();
        lobby.addUser(alice1, "Alice", "tok-alice");
        lobby.trySetUserIcon("p1", alice1);
        lobby.startNewGame();

        // Simulate abrupt disconnect: activeUsernames still holds "Alice" during the 3s grace period.
        lobby.removeUser(alice1);
        assertTrue("Player should still be in grace-period activeUsernames", lobby.isActiveUsername("Alice"));
        assertTrue("Player must be allowed to reconnect immediately during active game",
                lobby.canAddUserDuringGame("Alice", "tok-alice"));
        assertTrue("Player must also be allowed to reconnect without token once socket closed",
                lobby.canAddUserDuringGame("Alice"));

        WsContext alice2 = createFakeContext();
        lobby.addUser(alice2, "Alice", "tok-alice");
        assertTrue(lobby.hasUser(alice2, "Alice"));
        assertTrue("Reconnected player must remain in activeUsernames", lobby.isActiveUsername("Alice"));
    }

    @Test
    public void testReconnectInFullTenPlayerGame() throws Exception {
        Lobby lobby = new Lobby();
        WsContext[] contexts = new WsContext[10];
        for (int i = 0; i < 10; i++) {
            contexts[i] = createFakeContext();
            String name = "P" + i;
            lobby.addUser(contexts[i], name, "tok-" + i);
            lobby.trySetUserIcon("p" + (i + 1), contexts[i]);
        }
        assertTrue(lobby.isFull());
        lobby.startNewGame();

        // Disconnect P0 and immediately reconnect while lobby is still at 10 activeUsernames.
        lobby.removeUser(contexts[0]);
        assertTrue(lobby.isFull());
        assertTrue(lobby.canAddUserDuringGame("P0", "tok-0"));

        WsContext p0Reconnect = createFakeContext();
        lobby.addUser(p0Reconnect, "P0", "tok-0");
        assertTrue(lobby.hasUser(p0Reconnect, "P0"));
        assertEquals(10, lobby.getUserCount());
    }

    @Test
    public void testMatchingTokenReplacesStaleSocketInLobbyAndGame() throws Exception {
        Lobby lobby = new Lobby();
        WsContext bob1 = createFakeContext();
        lobby.addUser(bob1, "Bob", "tok-bob");
        lobby.trySetUserIcon("p2", bob1);

        // Another user without Bob's token cannot hijack Bob's active connection.
        assertFalse(lobby.canReplaceUserInLobby("Bob", "wrong-token"));
        assertFalse(lobby.canReplaceUserInLobby("Bob", null));

        // Bob himself (matching token) CAN seamlessly replace his stale connection in the lobby.
        assertTrue(lobby.canReplaceUserInLobby("Bob", "tok-bob"));
        WsContext bob2 = createFakeContext();
        lobby.addUser(bob2, "Bob", "tok-bob");
        assertFalse(lobby.hasUser(bob1));
        assertTrue(lobby.hasUser(bob2, "Bob"));

        // Start game and verify matching-token replacement also works mid-game.
        lobby.startNewGame();
        assertFalse(lobby.canAddUserDuringGame("Bob", "wrong-token"));
        assertTrue(lobby.canAddUserDuringGame("Bob", "tok-bob"));

        WsContext bob3 = createFakeContext();
        lobby.addUser(bob3, "Bob", "tok-bob");
        assertFalse(lobby.hasUser(bob2));
        assertTrue(lobby.hasUser(bob3, "Bob"));
        assertTrue(lobby.isActiveUsername("Bob"));
    }

    @Test
    public void testOutsiderCannotJoinActiveGame() throws Exception {
        Lobby lobby = new Lobby();
        WsContext alice = createFakeContext();
        lobby.addUser(alice, "Alice", "tok-alice");
        lobby.trySetUserIcon("p1", alice);
        lobby.startNewGame();

        assertFalse(lobby.canAddUserDuringGame("Outsider", "tok-outsider"));
        assertFalse(lobby.canAddUserDuringGame("Outsider"));
    }
}
