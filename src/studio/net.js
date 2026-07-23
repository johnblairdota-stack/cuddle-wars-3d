/**
 * Room transport. The invite URL is the front door: no ?room → you are the
 * host and a room id is minted; ?room=XYZ → you are the guest.
 *
 * Primary transport is the tiny relay in server/relay.js (ws://host:8787).
 * If the relay isn't reachable within ~1.2s we fall back to BroadcastChannel,
 * which still gives real two-tab multiplayer on the same machine.
 */

const RELAY_PORT = 8787;

export function makeRoomId() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += abc[Math.floor(Math.random() * abc.length)];
  return id;
}

export function roomFromUrl() {
  return new URLSearchParams(location.search).get('room');
}

export function inviteUrl(room) {
  const u = new URL(location.href);
  u.searchParams.set('room', room);
  return u.toString();
}

/**
 * @param room string
 * @param handlers { onMsg(obj), onOpen(transportName), onDrop() }
 * @returns {{ send(obj), close(), name: () => string }}
 */
export function connectRoom(room, handlers) {
  let active = null; // { send, close, name }
  let closed = false;

  const openBc = () => {
    if (closed || active) return;
    const bc = new BroadcastChannel(`snuggle-studio-${room}`);
    bc.onmessage = (e) => handlers.onMsg(e.data);
    active = {
      name: 'local tabs',
      send: (obj) => bc.postMessage(obj),
      close: () => bc.close(),
    };
    handlers.onOpen('local tabs');
  };

  let ws = null;
  try {
    ws = new WebSocket(`ws://${location.hostname}:${RELAY_PORT}/?room=${encodeURIComponent(room)}`);
  } catch {
    ws = null;
  }

  const fallbackTimer = setTimeout(openBc, 1200);

  if (ws) {
    ws.onopen = () => {
      if (closed) return ws.close();
      clearTimeout(fallbackTimer);
      if (active) return; // BC already won the race
      active = {
        name: 'relay',
        send: (obj) => {
          if (ws.readyState === 1) ws.send(JSON.stringify(obj));
        },
        close: () => ws.close(),
      };
      handlers.onOpen('relay');
    };
    ws.onmessage = (e) => {
      try {
        handlers.onMsg(JSON.parse(e.data));
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onerror = () => {
      if (!active) {
        clearTimeout(fallbackTimer);
        openBc();
      }
    };
    ws.onclose = () => {
      if (active?.name === 'relay' && !closed) handlers.onDrop();
    };
  }

  return {
    send: (obj) => active?.send(obj),
    name: () => active?.name ?? 'connecting',
    close: () => {
      closed = true;
      clearTimeout(fallbackTimer);
      active?.close();
      ws?.close();
    },
  };
}
