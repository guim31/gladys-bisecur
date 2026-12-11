// -----------------------------------------------------------------------------
// The BiSecur gateway protocol (TCP port 4000), pure functions.
//
// Documented by the community from the official app: pysecur3 (skelsec),
// bisdk (Thomas Letsch, Stefan Wärting), halacs/BiSecur (PROTOCOL.md). On the
// wire, every frame is the upper-case HEX TEXT of a binary frame, without
// separator; the MCP length field gives the frame boundary:
//
//   TMCP  [src MAC:6][dst MAC:6][MCP][checksum:1]
//         checksum = sum of the ASCII codes of the hex text before it, & 0xFF
//   MCP   [length:2][tag:1][token:4][command:1][payload][checksum:1]
//         length = 9 + payload; checksum = (length + sum of the bytes) & 0xFF
//
// A response carries `command | 0x80`; an error is command 1 (with or without
// the bit) and its code in the first payload byte.
// -----------------------------------------------------------------------------

export const COMMANDS = {
  PING: 0x00,
  ERROR: 0x01,
  GET_MAC: 0x02,
  JMCP: 0x06,
  LOGIN: 0x10,
  LOGOUT: 0x11,
  GET_NAME: 0x26,
  SET_STATE: 0x33,
  HM_GET_TRANSITION: 0x70,
};

export const RESPONSE = 0x80;

/** Gateway error codes (first byte of an ERROR frame). */
export const ERRORS = {
  0: 'COMMAND_NOT_FOUND',
  1: 'INVALID_PROTOCOL',
  2: 'LOGIN_FAILED',
  3: 'INVALID_TOKEN',
  4: 'USER_ALREADY_EXISTS',
  5: 'NO_EMPTY_USER_SLOT',
  6: 'INVALID_PASSWORD',
  7: 'INVALID_USERNAME',
  8: 'USER_NOT_FOUND',
  9: 'PORT_NOT_FOUND',
  10: 'PORT_ERROR',
  11: 'GATEWAY_BUSY',
  12: 'PERMISSION_DENIED',
  13: 'NO_EMPTY_GROUP_SLOT',
  14: 'GROUP_NOT_FOUND',
  15: 'INVALID_PAYLOAD',
  16: 'OUT_OF_RANGE',
  17: 'ADD_PORT_ERROR',
  18: 'NO_EMPTY_PORT_SLOT',
  19: 'ADAPTER_BUSY',
};

/** Port types of the gateway (`type` of a port in GET_GROUPS). */
export const PORT_TYPES = {
  NONE: 0,
  IMPULS: 1,
  AUTO_CLOSE: 2,
  ON_OFF: 3,
  UP: 4,
  DOWN: 5,
  HALF: 6,
  WALK: 7,
  LIGHT: 8,
  ON: 9,
  OFF: 10,
  LOCK: 11,
  UNLOCK: 12,
  OPEN_DOOR: 13,
  LIFT: 14,
  SINK: 15,
};

/** Sum of the ASCII codes of a hex text, & 0xFF. */
function textChecksum(hex) {
  let sum = 0;
  for (let i = 0; i < hex.length; i += 1) sum += hex.charCodeAt(i);
  return sum & 0xff;
}

/** Checksum of an MCP frame without its last byte. */
function mcpChecksum(bytes) {
  let sum = (bytes[0] << 8) | bytes[1];
  for (let i = 2; i < bytes.length; i += 1) sum += bytes[i];
  return sum & 0xff;
}

/** `'54:10:ec:00:00:01'`, `'5410-EC00-0001'`... -> `'5410EC000001'`, or undefined. */
export function normalizeMac(value) {
  const hex = String(value ?? '')
    .replace(/[\s:.-]/g, '')
    .toUpperCase();
  return /^[0-9A-F]{12}$/.test(hex) ? hex : undefined;
}

/**
 * Encodes one frame, ready for the socket (ASCII hex text).
 * @param {{ src: string, dst: string, tag?: number, token?: number,
 *   command: number, payload?: Uint8Array }} frame MACs as 12 hex characters
 */
export function encodeFrame({ src, dst, tag = 0, token = 0, command, payload = Buffer.alloc(0) }) {
  const mcp = Buffer.alloc(9 + payload.length);
  mcp.writeUInt16BE(mcp.length, 0);
  mcp.writeUInt8(tag & 0xff, 2);
  mcp.writeUInt32BE(token >>> 0, 3);
  mcp.writeUInt8(command & 0xff, 7);
  Buffer.from(payload).copy(mcp, 8);
  mcp.writeUInt8(mcpChecksum(mcp.subarray(0, mcp.length - 1)), mcp.length - 1);
  const hex = `${src}${dst}${mcp.toString('hex').toUpperCase()}`;
  return `${hex}${textChecksum(hex).toString(16).toUpperCase().padStart(2, '0')}`;
}

export class FrameError extends Error {}

/**
 * Decodes one complete frame (its hex text).
 * @returns {{ src: string, dst: string, tag: number, token: number,
 *   command: number, response: boolean, payload: Buffer }}
 */
export function decodeFrame(text) {
  if (!/^[0-9A-Fa-f]+$/.test(text) || text.length % 2 !== 0 || text.length < 44) {
    throw new FrameError('not a BiSecur frame');
  }
  const hex = text.toUpperCase();
  const body = hex.slice(0, -2);
  if (parseInt(hex.slice(-2), 16) !== textChecksum(body)) {
    throw new FrameError('frame checksum mismatch');
  }
  const mcp = Buffer.from(body.slice(24), 'hex');
  if (mcp.readUInt16BE(0) !== mcp.length) {
    throw new FrameError('frame length mismatch');
  }
  if (mcp[mcp.length - 1] !== mcpChecksum(mcp.subarray(0, mcp.length - 1))) {
    throw new FrameError('MCP checksum mismatch');
  }
  const raw = mcp[7];
  return {
    src: body.slice(0, 12),
    dst: body.slice(12, 24),
    tag: mcp[2],
    token: mcp.readUInt32BE(3),
    command: raw & ~RESPONSE & 0xff,
    response: (raw & RESPONSE) !== 0,
    payload: mcp.subarray(8, mcp.length - 1),
  };
}

/**
 * Splits the stream into frames. `push(chunk)` returns the complete frames
 * (hex texts) received so far; the rest waits for the next chunk.
 */
export function createFrameReader({ maxFrameChars = 2 * (13 + 0xffff) } = {}) {
  let buffer = '';
  return {
    push(chunk) {
      buffer += typeof chunk === 'string' ? chunk : chunk.toString('latin1');
      const frames = [];
      while (buffer.length >= 28) {
        const length = parseInt(buffer.slice(24, 28), 16);
        if (!/^[0-9A-Fa-f]{28}/.test(buffer) || length < 9) {
          buffer = '';
          throw new FrameError('the gateway sent data that is not a BiSecur frame');
        }
        const total = (13 + length) * 2;
        if (total > maxFrameChars) {
          buffer = '';
          throw new FrameError('frame too long');
        }
        if (buffer.length < total) break;
        frames.push(buffer.slice(0, total));
        buffer = buffer.slice(total);
      }
      return frames;
    },
    reset() {
      buffer = '';
    },
  };
}

// --- payloads ----------------------------------------------------------------

/** LOGIN: `[user length:1][user][password]`, both UTF-8. */
export function loginPayload(username, password) {
  const user = Buffer.from(username, 'utf8');
  return Buffer.concat([Buffer.from([user.length]), user, Buffer.from(password, 'utf8')]);
}

/** LOGIN response: `[user id:1][token:4]`. */
export function parseLogin(payload) {
  if (payload.length < 5) throw new FrameError('login response too short');
  return { userId: payload[0], token: payload.readUInt32BE(1) };
}

/** JMCP: a JSON text. */
export const jmcpPayload = (object) => Buffer.from(JSON.stringify(object), 'utf8');

/**
 * GET_GROUPS answer -> `[{ id, name, ports: [{ id, type }] }]`, malformed
 * entries dropped.
 */
export function parseGroups(payload) {
  let data;
  try {
    data = JSON.parse(Buffer.from(payload).toString('utf8'));
  } catch {
    throw new FrameError('the group list is not JSON');
  }
  if (!Array.isArray(data)) throw new FrameError('the group list is not a list');
  const byte = (value) => Number.isInteger(value) && value >= 0 && value <= 255;
  return data
    .filter((group) => group && byte(group.id))
    .map((group) => ({
      id: group.id,
      name: typeof group.name === 'string' ? group.name.trim() : '',
      ports: (Array.isArray(group.ports) ? group.ports : [])
        .filter((port) => port && byte(port.id) && byte(port.type))
        .map((port) => ({ id: port.id, type: port.type })),
    }));
}

/** SET_STATE: `[port:1][0xFF]`, an impulse (the only value the gateways accept). */
export const setStatePayload = (port) => Buffer.from([port, 0xff]);

/**
 * HM_GET_TRANSITION answer (16 bytes) -> the door state.
 *
 *   0  position, 0 (closed) to 200 (open)    4-5  gk
 *   1  target position                       6-7  HCP bits, little-endian
 *   2  bit 7 error, bit 6 auto-close         8-15 extended status
 *   3  drive time
 *
 * HCP bits: 0 at the open end, 1 at the closed end, 4 error, 5 driving to
 * close, 6 driving, 7 half opened.
 */
export function parseTransition(payload) {
  if (payload.length < 8) throw new FrameError('transition answer too short');
  const position = Math.min(100, Math.round(payload[0] / 2));
  const target = Math.min(100, Math.round(payload[1] / 2));
  const hcp = payload[6] | (payload[7] << 8);
  const bit = (n) => (hcp & (1 << n)) !== 0;
  const fault = (payload[2] & 0x80) !== 0 || bit(4);
  // As bisdk: moving when the HCP says so or a drive time runs (the end bits
  // may still say "closed" for a moment after the drive starts).
  let status;
  if (bit(6)) {
    status = bit(5) ? 'closing' : 'opening';
  } else if ((payload[3] & 0x3f) !== 0) {
    // Bits 6-7 of this byte may be flags (bisdk and halacs TODO): masked.
    if (target > position) status = 'opening';
    else if (target < position) status = 'closing';
    else if (position === 0) status = 'opening';
    else if (position === 100) status = 'closing';
    else status = 'stopped';
  } else if (bit(1)) {
    status = 'closed';
  } else if (bit(0)) {
    status = 'open';
  } else if (position === 0) {
    status = 'closed';
  } else if (position === 100) {
    status = 'open';
  } else {
    status = 'stopped';
  }
  return { status, position, target, fault, halfOpen: bit(7) };
}
