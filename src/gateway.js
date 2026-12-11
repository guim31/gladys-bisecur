// -----------------------------------------------------------------------------
// TCP client of a BiSecur gateway: one connection, one request at a time.
//
// The gateway is a small device: it resets the connection when requests come
// too fast (about 100 ms between commands), keeps a session ~30 minutes, and
// has few session slots. So: requests are queued and spaced, the session token
// is kept across connections, a refused token (INVALID_TOKEN,
// PERMISSION_DENIED, unsolicited LOGOUT) signs in again once, and `close()`
// sends LOGOUT before closing.
// -----------------------------------------------------------------------------

import net from 'node:net';
import {
  COMMANDS,
  ERRORS,
  FrameError,
  createFrameReader,
  decodeFrame,
  encodeFrame,
  jmcpPayload,
  loginPayload,
  parseGroups,
  parseLogin,
  parseTransition,
  setStatePayload,
} from './protocol.js';

export const DEFAULT_PORT = 4000;

/** The address the official app sends from; any value works. */
const SOURCE_MAC = '000000000006';
/** Used until the gateway MAC is known: the gateway answers with its own. */
const UNKNOWN_MAC = '000000000000';

/**
 * kind: 'network' (unreachable, closed), 'timeout', 'auth' (user or password
 * refused), 'session' (token refused), 'denied' (refused after a fresh login),
 * 'port' (no answer of the drive),
 * 'busy', 'protocol' (unreadable answer), 'gateway' (another error code).
 */
export class GatewayError extends Error {
  constructor(kind, message, code) {
    super(message);
    this.kind = kind;
    this.code = code;
  }
}

function errorOf(code) {
  const name = ERRORS[code] ?? `error ${code}`;
  switch (name) {
    case 'LOGIN_FAILED':
    case 'INVALID_PASSWORD':
    case 'INVALID_USERNAME':
    case 'USER_NOT_FOUND':
      return new GatewayError('auth', `the gateway refused the login (${name})`, code);
    case 'INVALID_TOKEN':
    case 'PERMISSION_DENIED':
      return new GatewayError('session', `the gateway refused the session (${name})`, code);
    case 'PORT_ERROR':
    case 'PORT_NOT_FOUND':
      return new GatewayError('port', `the drive did not answer (${name})`, code);
    case 'GATEWAY_BUSY':
    case 'ADAPTER_BUSY':
      return new GatewayError('busy', `the gateway is busy (${name})`, code);
    default:
      return new GatewayError('gateway', `the gateway answered ${name}`, code);
  }
}

/** `'192.0.2.10'`, `'gw.lan:4000'`, `'[2001:db8::1]:4000'` -> `{ host, port }`. */
export function parseAddress(value) {
  const text = String(value ?? '').trim();
  if (!text) return undefined;
  const bracket = text.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (bracket) return { host: bracket[1], port: Number(bracket[2] ?? DEFAULT_PORT) };
  const parts = text.split(':');
  if (parts.length === 2 && /^\d+$/.test(parts[1])) {
    return { host: parts[0], port: Number(parts[1]) };
  }
  return { host: text, port: DEFAULT_PORT };
}

export class GatewayClient {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} [options.port]
   * @param {string} [options.mac] 12 hex characters; learnt from the first answer when absent
   * @param {string} options.username
   * @param {string} options.password
   * @param {number} [options.timeoutMs]
   * @param {number} [options.gapMs] pause between two requests
   * @param {number} [options.transitionGapMs] pause between two readings of a drive
   * @param {() => number} [options.now]
   * @param {object} [options.logger]
   */
  constructor({
    host,
    port = DEFAULT_PORT,
    mac,
    username,
    password,
    timeoutMs = 5000,
    gapMs = 150,
    transitionGapMs = 2000,
    now = Date.now,
    logger,
  }) {
    Object.assign(this, { host, port, username, password, timeoutMs, gapMs, now, logger });
    this.transitionGapMs = transitionGapMs;
    /** Port -> time of its last HM_GET_TRANSITION. */
    this.readAt = new Map();
    this.mac = mac;
    this.socket = undefined;
    this.connecting = undefined;
    this.reader = createFrameReader();
    this.waiter = undefined;
    this.queue = Promise.resolve();
    this.lastSentAt = 0;
    this.token = 0;
    this.tag = 0;
    this.userId = undefined;
    this.closed = false;
  }

  // --- connection ------------------------------------------------------------

  connect() {
    if (this.socket) return Promise.resolve(this.socket);
    this.connecting ??= new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.host, port: this.port });
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new GatewayError('timeout', `no answer from ${this.host}:${this.port}`));
      }, this.timeoutMs);
      socket.once('connect', () => {
        clearTimeout(timer);
        if (this.closed) {
          socket.destroy();
          reject(new GatewayError('network', 'client closed'));
          return;
        }
        socket.setNoDelay(true);
        this.reader.reset();
        this.socket = socket;
        resolve(socket);
      });
      socket.on('data', (chunk) => this.onData(socket, chunk));
      socket.on('error', (err) => {
        clearTimeout(timer);
        reject(new GatewayError('network', err.code ?? err.message));
        this.drop(socket, new GatewayError('network', err.code ?? err.message));
      });
      socket.on('close', () => {
        clearTimeout(timer);
        reject(new GatewayError('network', 'connection closed'));
        this.drop(socket, new GatewayError('network', 'the gateway closed the connection'));
      });
    }).finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }

  /** Forgets a socket (closed, broken, out of sync) and fails the waiting request. */
  drop(socket, error) {
    if (socket && this.socket !== socket) return;
    this.socket = undefined;
    socket?.destroy();
    this.reader.reset();
    const waiter = this.waiter;
    this.waiter = undefined;
    waiter?.reject(error);
  }

  onData(socket, chunk) {
    if (this.socket !== socket) return;
    let texts;
    try {
      texts = this.reader.push(chunk);
    } catch (err) {
      this.drop(socket, new GatewayError('protocol', err.message));
      return;
    }
    for (const text of texts) {
      let frame;
      try {
        frame = decodeFrame(text);
      } catch (err) {
        this.drop(socket, new GatewayError('protocol', err.message));
        return;
      }
      if (!this.mac && /^[0-9A-F]{12}$/.test(frame.src) && frame.src !== UNKNOWN_MAC) {
        this.mac = frame.src;
      }
      if (this.waiter) {
        this.waiter.onFrame(frame);
      } else {
        this.logger?.debug?.(`Unsolicited frame from the gateway: command ${frame.command}`);
        if (frame.command === COMMANDS.LOGOUT && frame.tag !== 0xff && frame.token === this.token) {
          this.token = 0;
        }
      }
    }
  }

  // --- requests --------------------------------------------------------------

  /** Queues `task`: one exchange at a time on the connection. */
  enqueue(task) {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * Sends one command and resolves with the answer frame. `accept(frame)`
   * says whether a frame is the answer; ERROR frames reject.
   */
  async exchange(command, payload, { accept, timeoutMs = this.timeoutMs, login = false } = {}) {
    if (this.closed) throw new GatewayError('network', 'client closed');
    const socket = await this.connect();
    const wait = this.lastSentAt + this.gapMs - this.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (this.socket !== socket || socket.destroyed || this.closed) {
      throw new GatewayError('network', 'the gateway closed the connection');
    }
    // A tag per request, echoed by the gateway: a late or pushed frame of
    // another request (a transition does not name its port) is never taken.
    this.tag = (this.tag % 127) + 1;
    const tag = this.tag;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // A late answer would be taken for the next one: new connection.
        const error = new GatewayError('timeout', `no answer to command ${command}`);
        waiter.reject(error);
        this.drop(socket, error);
      }, timeoutMs);
      const done = (fn, value) => {
        clearTimeout(timer);
        if (this.waiter === waiter) this.waiter = undefined;
        fn(value);
      };
      const waiter = {
        reject: (err) => done(reject, err),
        onFrame: (frame) => {
          if (frame.command === COMMANDS.LOGOUT && !frame.response) {
            // Tag 0xFF: the gateway ends a stale session (before a login
            // answer). Any other: ours is over.
            if (!login && frame.tag !== 0xff && (!frame.token || frame.token === this.token)) {
              this.token = 0;
              const error = new GatewayError('session', 'the gateway ended the session');
              error.logout = true;
              done(reject, error);
            }
          } else if (frame.tag !== tag) {
            this.logger?.debug?.(`Ignored frame of another request: command ${frame.command}`);
          } else if (frame.command === COMMANDS.ERROR) {
            done(reject, errorOf(frame.payload[0]));
          } else if (accept(frame)) {
            done(resolve, frame);
          } else {
            this.logger?.debug?.(`Ignored frame from the gateway: command ${frame.command}`);
          }
        },
      };
      this.waiter = waiter;
      this.lastSentAt = this.now();
      socket.write(
        encodeFrame({
          src: SOURCE_MAC,
          dst: this.mac ?? UNKNOWN_MAC,
          tag,
          token: this.token,
          command,
          payload,
        }),
      );
    });
  }

  answerOf(command) {
    return (frame) => frame.response && frame.command === command;
  }

  /** Signs in; keeps the token for the next requests. */
  async login() {
    const frame = await this.exchange(COMMANDS.LOGIN, loginPayload(this.username, this.password), {
      accept: this.answerOf(COMMANDS.LOGIN),
      login: true,
    });
    let session;
    try {
      session = parseLogin(frame.payload);
    } catch (err) {
      throw new GatewayError('protocol', err.message);
    }
    this.token = session.token;
    this.userId = session.userId;
    return session;
  }

  /** LOGOUT of the current token, without waiting (frees its session slot). */
  sendLogout() {
    if (!this.socket || !this.token) return;
    try {
      this.tag = (this.tag % 127) + 1;
      // Counts for the spacing: the gateway resets a connection whose
      // commands come less than ~100 ms apart.
      this.lastSentAt = this.now();
      this.socket.write(
        encodeFrame({
          src: SOURCE_MAC,
          dst: this.mac ?? UNKNOWN_MAC,
          tag: this.tag,
          token: this.token,
          command: COMMANDS.LOGOUT,
        }),
      );
    } catch {
      // The session expires by itself.
    }
  }

  /**
   * Runs `call()` with a session; signs in again once when the gateway
   * refused the token. `retryAfterLogout: false` (impulses): an unsolicited
   * LOGOUT may come after the gateway already acted, so no second try.
   */
  withSession(call, { retryAfterLogout = true } = {}) {
    return this.enqueue(async () => {
      if (!this.token) await this.login();
      try {
        return await call();
      } catch (err) {
        if (!(err instanceof GatewayError) || err.kind !== 'session') throw err;
        if (err.logout && !retryAfterLogout) {
          throw new GatewayError('network', 'the gateway ended the session during the command');
        }
        // After a LOGOUT of the gateway, the session is already over.
        if (!err.logout) this.sendLogout();
        this.token = 0;
        await this.login();
        try {
          return await call();
        } catch (again) {
          // Refused right after a fresh login: the user lacks access, not a
          // session problem.
          if (again instanceof GatewayError && again.kind === 'session' && !again.logout) {
            throw new GatewayError('denied', again.message, again.code);
          }
          throw again;
        }
      }
    });
  }

  /** Name of the gateway (no session needed). */
  getName() {
    return this.enqueue(async () => {
      const frame = await this.exchange(COMMANDS.GET_NAME, Buffer.alloc(0), {
        accept: this.answerOf(COMMANDS.GET_NAME),
      });
      return frame.payload.toString('utf8').replace(/\0/g, '').trim();
    });
  }

  /** The groups (doors) the user may use: `[{ id, name, ports }]`. */
  getGroups() {
    return this.withSession(async () => {
      const request =
        this.userId === undefined
          ? { CMD: 'GET_GROUPS' }
          : { CMD: 'GET_GROUPS', FORUSER: this.userId };
      const frame = await this.exchange(COMMANDS.JMCP, jmcpPayload(request), {
        accept: this.answerOf(COMMANDS.JMCP),
      });
      try {
        return parseGroups(frame.payload);
      } catch (err) {
        throw new GatewayError('protocol', err.message);
      }
    });
  }

  /** Position and movement of the drive behind `port`. */
  getTransition(port) {
    return this.withSession(async () => {
      // The gateway resets the connection when a drive is read faster than
      // every 2 seconds.
      const wait = (this.readAt.get(port) ?? -Infinity) + this.transitionGapMs - this.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.readAt.set(port, this.now());
      const frame = await this.exchange(COMMANDS.HM_GET_TRANSITION, Buffer.from([port]), {
        accept: this.answerOf(COMMANDS.HM_GET_TRANSITION),
      });
      try {
        return parseTransition(frame.payload);
      } catch (err) {
        throw new GatewayError('protocol', err.message);
      }
    });
  }

  /**
   * One impulse on `port`, as a remote button press. The gateway answers with
   * a SET_STATE echo or with the transition of the drive (returned then).
   */
  setState(port) {
    return this.withSession(
      async () => {
        let frame;
        try {
          frame = await this.exchange(COMMANDS.SET_STATE, setStatePayload(port), {
            accept: (f) =>
              f.response &&
              (f.command === COMMANDS.SET_STATE || f.command === COMMANDS.HM_GET_TRANSITION),
          });
        } catch (err) {
          // PORT_ERROR: a drive learnt by copying a remote does not acknowledge,
          // but the radio impulse went out and the door moves (halacs/BiSecur).
          if (err instanceof GatewayError && err.code === 10) return undefined;
          throw err;
        }
        if (frame.command === COMMANDS.HM_GET_TRANSITION) {
          try {
            return parseTransition(frame.payload);
          } catch {
            return undefined;
          }
        }
        return undefined;
      },
      { retryAfterLogout: false },
    );
  }

  /** LOGOUT (frees the session slot), then closes the connection. */
  async close() {
    if (this.closed) return;
    const socket = this.socket;
    this.sendLogout();
    this.closed = true;
    this.token = 0;
    if (socket) {
      socket.end();
      setTimeout(() => socket.destroy(), 500).unref?.();
    }
    this.drop(socket, new GatewayError('network', 'client closed'));
  }
}

export { FrameError };
