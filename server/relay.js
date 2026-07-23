/**
 * Snuggle Studio room relay — the "front desk" for invite links.
 *
 * Zero dependencies: a minimal RFC6455 WebSocket server on top of node:http.
 * Rooms are keyed by ?room=xyz; every text frame is forwarded verbatim to the
 * other sockets in the same room. All game authority lives in the host's
 * browser — this process only carries mail.
 *
 * Run:  node server/relay.js   (listens on ws://0.0.0.0:8787)
 */

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = process.env.PORT || 8787;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_ROOM = 4; // v1 is a 2-person studio; small headroom for reconnects

/** @type {Map<string, Set<import('node:net').Socket>>} */
const rooms = new Map();

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('snuggle-studio relay: send a WebSocket, not a letter\n');
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.destroy();
    return;
  }
  const room = new URL(req.url, 'http://x').searchParams.get('room');
  if (!room || room.length > 32) {
    socket.destroy();
    return;
  }

  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);

  let peers = rooms.get(room);
  if (!peers) {
    peers = new Set();
    rooms.set(room, peers);
  }
  if (peers.size >= MAX_ROOM) {
    socket.end(encodeFrame(JSON.stringify({ t: 'full' })));
    return;
  }
  peers.add(socket);
  log(`join room=${room} (${peers.size} inside)`);

  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    let frame;
    while ((frame = decodeFrame(buf))) {
      buf = buf.subarray(frame.consumed);
      if (frame.opcode === 8) {
        socket.end();
        return;
      }
      if (frame.opcode === 9) {
        socket.write(encodeFrame(frame.payload, 10)); // ping → pong
        continue;
      }
      if (frame.opcode === 1 || frame.opcode === 2) {
        const out = encodeFrame(frame.payload, frame.opcode);
        for (const p of peers) if (p !== socket && p.writable) p.write(out);
      }
    }
  });

  const bye = () => {
    peers.delete(socket);
    log(`leave room=${room} (${peers.size} inside)`);
    if (peers.size === 0) rooms.delete(room);
  };
  socket.on('close', bye);
  socket.on('error', bye);
});

function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let off = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    off = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    len = Number(buf.readBigUInt64BE(2));
    off = 10;
  }
  const maskOff = off;
  if (masked) off += 4;
  if (buf.length < off + len) return null;
  let payload = buf.subarray(off, off + len);
  if (masked) {
    const mask = buf.subarray(maskOff, maskOff + 4);
    payload = Buffer.from(payload);
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
  }
  return { opcode, payload, consumed: off + len };
}

function encodeFrame(payload, opcode = 1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let header;
  if (data.length < 126) {
    header = Buffer.from([0x80 | opcode, data.length]);
  } else if (data.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }
  return Buffer.concat([header, data]);
}

function log(msg) {
  console.log(`[relay ${new Date().toISOString()}] ${msg}`);
}

server.listen(PORT, () => log(`open on ws://0.0.0.0:${PORT} — send friends your studio link`));
