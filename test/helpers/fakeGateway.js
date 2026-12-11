// -----------------------------------------------------------------------------
// A fake BiSecur gateway: a real TCP server on 127.0.0.1 (random port) that
// speaks the frames of the protocol as the real gateways do (the codec is
// checked against frames captured on real gateways in test/protocol.test.js).
//
// Behaviours taken from the community documentation: LOGOUT frames for stale
// sessions before a login answer, PERMISSION_DENIED once a session expired,
// PORT_ERROR for a drive without position feedback, the answer to SET_STATE
// being the transition of the drive, and an impulse cycling the drive
// open -> stop -> close -> stop.
// -----------------------------------------------------------------------------

import net from 'node:net';
import {
  COMMANDS,
  RESPONSE,
  createFrameReader,
  decodeFrame,
  encodeFrame,
} from '../../src/protocol.js';

/** Invented MAC (Hörmann prefix, made-up end). */
export const MAC = '5410EC0A0B0C';
export const USER = { name: 'gladys', password: 'door-pass', id: 3 };

export const GROUPS = [
  {
    id: 0,
    name: 'Garage ',
    ports: [
      { id: 0, type: 1 },
      { id: 1, type: 8 },
    ],
  },
  {
    id: 1,
    name: 'Portail',
    ports: [
      { id: 2, type: 1 },
      { id: 3, type: 7 },
    ],
  },
  { id: 2, name: 'Lumière cour', ports: [{ id: 4, type: 8 }] },
];

/** HM_GET_TRANSITION payload of a drive. */
export function transitionBytes({ position, target = position, status, fault = false }) {
  let hcp = 1 << 9; // learned
  if (status === 'open') hcp |= 1;
  if (status === 'closed') hcp |= 2;
  if (status === 'opening') hcp |= 1 << 6;
  if (status === 'closing') hcp |= (1 << 6) | (1 << 5);
  if (fault) hcp |= 1 << 4;
  const bytes = Buffer.alloc(16);
  bytes[0] = Math.round(position * 2);
  bytes[1] = Math.round(target * 2);
  bytes[3] = status === 'opening' || status === 'closing' ? 20 : 0;
  bytes.writeUInt16BE(0x0108, 4);
  bytes.writeUInt16LE(hcp, 6);
  return bytes;
}

export function createFakeGateway({
  mac = MAC,
  users = [USER],
  groups = GROUPS,
  rights = { [USER.id]: [0, 1, 2] },
  noFeedbackPorts = [],
  staleSessions = 0,
} = {}) {
  const sockets = new Set();
  const drives = new Map(); // port -> { position, status, lastDirection, fault }
  const log = [];
  const state = {
    silent: false,
    tokens: new Map(), // token -> user id
    nextToken: 0x302b7d70,
    portErrors: new Map(), // port -> answers left as PORT_ERROR
    staleSessions,
    acceptAnyMac: true,
  };

  const drive = (port) => {
    if (!drives.has(port)) {
      drives.set(port, { position: 0, status: 'closed', lastDirection: 'closing', fault: false });
    }
    return drives.get(port);
  };

  const send = (socket, request, command, payload = Buffer.alloc(0), extra = {}) => {
    socket.write(
      encodeFrame({
        src: mac,
        dst: request.src,
        tag: extra.tag ?? request.tag,
        token: extra.token ?? request.token,
        command,
        payload,
      }),
    );
  };
  const error = (socket, request, code) =>
    send(socket, request, COMMANDS.ERROR, Buffer.from([code]));

  function impulse(port) {
    const d = drive(port);
    if (d.status === 'closed' || (d.status === 'stopped' && d.lastDirection === 'closing')) {
      d.status = 'opening';
      d.lastDirection = 'opening';
      d.position = Math.max(d.position, 10);
    } else if (d.status === 'open' || (d.status === 'stopped' && d.lastDirection === 'opening')) {
      d.status = 'closing';
      d.lastDirection = 'closing';
      d.position = Math.min(d.position, 90);
    } else {
      d.status = 'stopped';
    }
  }

  function handle(socket, request) {
    log.push(request);
    if (state.silent) return;
    if (!state.acceptAnyMac && request.dst !== mac) return;
    const userId = state.tokens.get(request.token);
    switch (request.command) {
      case COMMANDS.LOGIN: {
        const length = request.payload[0];
        const name = request.payload.subarray(1, 1 + length).toString('utf8');
        const password = request.payload.subarray(1 + length).toString('utf8');
        for (; state.staleSessions > 0; state.staleSessions -= 1) {
          send(socket, request, COMMANDS.LOGOUT, Buffer.alloc(0), { tag: 0xff, token: 0 });
        }
        const user = users.find((u) => u.name === name && u.password === password);
        if (!user) return error(socket, request, 2);
        const token = (state.nextToken += 1);
        state.tokens.set(token, user.id);
        const payload = Buffer.alloc(5);
        payload[0] = user.id;
        payload.writeUInt32BE(token, 1);
        return send(socket, request, COMMANDS.LOGIN | RESPONSE, payload);
      }
      case COMMANDS.GET_NAME:
        return send(socket, request, COMMANDS.GET_NAME | RESPONSE, Buffer.from('BiSecur Gateway'));
      case COMMANDS.LOGOUT:
        state.tokens.delete(request.token);
        return undefined;
      default:
    }
    if (userId === undefined) return error(socket, request, 12);
    switch (request.command) {
      case COMMANDS.JMCP: {
        const query = JSON.parse(request.payload.toString('utf8'));
        const forUser = query.FORUSER ?? query.forUser;
        const visible = groups.filter(
          (group) => forUser === undefined || (rights[forUser] ?? []).includes(group.id),
        );
        return send(
          socket,
          request,
          COMMANDS.JMCP | RESPONSE,
          Buffer.from(JSON.stringify(visible), 'utf8'),
        );
      }
      case COMMANDS.HM_GET_TRANSITION: {
        const port = request.payload[0];
        const left = state.portErrors.get(port) ?? 0;
        if (noFeedbackPorts.includes(port) || left > 0) {
          state.portErrors.set(port, Math.max(0, left - 1));
          return error(socket, request, 10);
        }
        return send(
          socket,
          request,
          COMMANDS.HM_GET_TRANSITION | RESPONSE,
          transitionBytes(drive(port)),
        );
      }
      case COMMANDS.SET_STATE: {
        const port = request.payload[0];
        impulse(port);
        if (state.logoutOnSetState) {
          // The impulse went out, then the gateway ends the session.
          state.tokens.delete(request.token);
          return send(socket, request, COMMANDS.LOGOUT, Buffer.alloc(0), { token: 0 });
        }
        if (state.strayTransition) {
          // A frame of another request first (another tag): never the answer.
          send(
            socket,
            request,
            COMMANDS.HM_GET_TRANSITION | RESPONSE,
            transitionBytes({ position: 50, status: 'stopped' }),
            { tag: (request.tag % 127) + 1 },
          );
        }
        if (noFeedbackPorts.includes(port)) return error(socket, request, 10);
        return send(
          socket,
          request,
          COMMANDS.HM_GET_TRANSITION | RESPONSE,
          transitionBytes(drive(port)),
        );
      }
      default:
        return error(socket, request, 0);
    }
  }

  const server = net.createServer((socket) => {
    sockets.add(socket);
    const reader = createFrameReader();
    socket.on('data', (chunk) => {
      let texts;
      try {
        texts = reader.push(chunk);
      } catch {
        socket.destroy();
        return;
      }
      for (const text of texts) handle(socket, decodeFrame(text));
    });
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
  });

  return {
    log,
    state,
    drive,
    /** Commands received, as names. */
    commands: () => log.map((frame) => frame.command),
    setStates: () => log.filter((f) => f.command === COMMANDS.SET_STATE).map((f) => f.payload[0]),
    /** Ends a movement: the drive reaches the end of its travel. */
    finish(port) {
      const d = drive(port);
      if (d.status === 'opening') Object.assign(d, { status: 'open', position: 100 });
      if (d.status === 'closing') Object.assign(d, { status: 'closed', position: 0 });
    },
    expireSessions() {
      state.tokens.clear();
    },
    dropConnections() {
      for (const socket of sockets) socket.destroy();
    },
    async listen() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      this.address = `127.0.0.1:${server.address().port}`;
      return this.address;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
