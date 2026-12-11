// -----------------------------------------------------------------------------
// The integration: BiSecur gateway -> groups (doors) -> Gladys.
//
// The container reads the doors itself, on its own timer (`should_poll: false`,
// see CLAUDE.md, "Polling"), and only the doors the user added to Gladys.
// `onPoll` stays as a fallback. One HM_GET_TRANSITION per door and per cycle,
// faster (every few seconds) while a door moves; the group list is read at
// start, on a scan, on "Test the connection", and every ten minutes.
//
// Nothing is ever sent to a door without an explicit command of the user
// (device button, widget, scene action), and only when "Allow commands" is on.
// -----------------------------------------------------------------------------

import { logger as defaultLogger } from '@gladysassistant/integration-sdk';
import { missingSetting, normalizeConfig } from './config.js';
import {
  EXTERNAL_ID_TYPE,
  EXTRA_PORTS,
  buildDevice,
  groupOf,
  isDoorGroup,
  platformIdOf,
  portsOf,
  stateText,
  valuesOf,
} from './devices.js';
import { GatewayClient, GatewayError } from './gateway.js';
import { ActionFailure, MESSAGES, REPORT, STATUS } from './i18n.js';
import { createSceneActions } from './scenes.js';
import { createWidgets } from './widgets.js';

export const TIMINGS = {
  groupsRefreshMs: 10 * 60 * 1000,
  /** Cadence while a door moves, or just after a command. */
  fastPollMs: 3000,
  fastWindowMs: 2 * 60 * 1000,
  /** A door whose drive gives no position is tried again after this. */
  feedbackRetryMs: 10 * 60 * 1000,
  /** After an impulse, Open and Close wait this long for the drive to report its movement. */
  settleMs: 5000,
  /** Consecutive PORT_ERROR answers before a door counts as without feedback. */
  portErrorsBeforeNoFeedback: 3,
  heartbeatMs: 6 * 60 * 60 * 1000,
};

/** Minutes after which the `door_open_too_long` trigger fires, once per opening. */
export const OPEN_MILESTONES = [5, 10, 15, 30, 60, 120, 240];

export const SCENE_TRIGGER_KEYS = ['door_open_too_long'];

export const COMMAND_KEYS = ['open', 'close', 'stop', 'impulse', ...Object.keys(EXTRA_PORTS)];

const MOVING = ['opening', 'closing'];

const SERVICE_ERRORS = ['auth', 'network', 'timeout', 'protocol', 'session'];

export class BisecurApp {
  /**
   * @param {object} gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} [options]
   * @param {() => number} [options.now]
   * @param {object|false} [options.timers] false: no timer (tests drive `runCycle`)
   * @param {object} [options.logger]
   * @param {object} [options.client] options passed to every GatewayClient (tests)
   */
  constructor(gladys, { now = Date.now, timers = globalThis, logger, client = {} } = {}) {
    this.gladys = gladys;
    this.now = now;
    this.timers = timers;
    this.logger = logger ?? defaultLogger;
    this.clientOptions = client;
    this.config = normalizeConfig();
    this.client = undefined;
    /** Door groups of the gateway user: `[{ id, name, ports }]`. */
    this.groups = [];
    this.groupsReadAt = undefined;
    /** Group id -> tracked state of a door. */
    this.doors = new Map();
    this.pausedUntil = 0;
    this.problem = undefined;
    this.statusKey = undefined;
    this.timer = undefined;
    this.cycle = undefined;
    /** Commands, one at a time. */
    this.commandChain = Promise.resolve();
    this.gatewayKey = undefined;
    /** Bumped by every start and stop: an answer of an older generation changes nothing. */
    this.generation = 0;
  }

  // --- lifecycle -------------------------------------------------------------

  async start(rawConfig) {
    this.stop();
    const generation = this.generation;
    // A cycle of the previous configuration finishes first.
    await this.cycle?.catch(() => {});
    await this.client?.close();
    this.config = normalizeConfig(rawConfig ?? (await this.gladys.getConfig()));
    // Another gateway (or user): nothing of the previous one is kept, so a
    // command never reaches a port id of another gateway.
    const gatewayKey = JSON.stringify([this.config.address, this.config.mac, this.config.username]);
    if (gatewayKey !== this.gatewayKey) {
      this.gatewayKey = gatewayKey;
      this.groups = [];
      this.doors = new Map();
    }
    this.client = missingSetting(this.config)
      ? undefined
      : new GatewayClient({
          ...this.config.address,
          mac: this.config.mac,
          username: this.config.username,
          password: this.config.password,
          now: this.now,
          logger: this.logger,
          ...this.clientOptions,
        });
    this.pausedUntil = 0;
    this.problem = undefined;
    this.groupsReadAt = undefined;
    if (await this.refreshGroups()) {
      this.logger.info(`Connected to the BiSecur gateway, ${this.groups.length} door(s)`);
      await this.publishDiscovered();
    } else {
      await this.markOffline();
    }
    await this.runCycle();
    if (generation === this.generation) this.schedule();
  }

  stop() {
    // A start still running when Gladys disconnects must not arm its timer.
    this.generation += 1;
    if (this.timer) {
      this.timers.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  async shutdown() {
    this.stop();
    await this.client?.close();
  }

  /** Arms the next cycle: fast while a door moves, the configured period otherwise. */
  schedule(delay = this.nextDelay()) {
    if (!this.timers) return;
    if (this.timer) this.timers.clearTimeout(this.timer);
    const generation = this.generation;
    this.timer = this.timers.setTimeout(() => {
      this.timer = undefined;
      this.runCycle()
        .catch((err) => this.logger.warn(`Reading the doors failed: ${err.message}`))
        .finally(() => {
          if (generation === this.generation && !this.timer) this.schedule();
        });
    }, delay);
  }

  nextDelay() {
    const now = this.now();
    for (const door of this.doors.values()) {
      if (MOVING.includes(door.status) || now < (door.fastUntil ?? 0)) {
        return Math.min(TIMINGS.fastPollMs, this.config.pollIntervalMs);
      }
    }
    return this.config.pollIntervalMs;
  }

  /** The MAC of the gateway: configured, or learnt from its answers. */
  get mac() {
    return (this.config.mac ?? this.client?.mac)?.toLowerCase();
  }

  // --- problems and status ---------------------------------------------------

  noteProblem(key, detail) {
    if (this.problem !== key) {
      this.logger.warn(`BiSecur gateway: ${detail}`);
    }
    this.problem = key;
  }

  noteRecovered() {
    if (this.problem) {
      this.logger.info('BiSecur gateway reachable again');
    }
    this.problem = undefined;
  }

  /**
   * Handles an error that stops the whole cycle; true when it did. An error
   * of an older generation (configuration changed meanwhile) changes nothing.
   */
  handleServiceError(err, generation = this.generation) {
    if (!(err instanceof GatewayError)) {
      throw err;
    }
    if (generation !== this.generation) {
      return true;
    }
    if (err.kind === 'auth') {
      // Never retried before the configuration changes (or "Test the
      // connection"): a password refused in a loop helps nobody.
      this.pausedUntil = Infinity;
      this.noteProblem('auth', err.message);
      return true;
    }
    if (SERVICE_ERRORS.includes(err.kind)) {
      this.noteProblem('unreachable', err.message);
      return true;
    }
    return false;
  }

  async publishStatus() {
    const missing = missingSetting(this.config);
    let connected;
    let message;
    if (missing) {
      [connected, message] = [false, STATUS[missing]];
    } else if (this.problem) {
      [connected, message] = [false, STATUS[this.problem]];
    } else if (this.groupsReadAt !== undefined && this.groups.length === 0) {
      [connected, message] = [true, STATUS.noDoor];
    } else {
      [connected, message] = [true, undefined];
    }
    const key = JSON.stringify([connected, message?.en ?? null]);
    if (key === this.statusKey) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message);
      this.statusKey = key;
    } catch (err) {
      this.logger.warn(`Publishing the connection status failed: ${err.message}`);
    }
  }

  usable() {
    return Boolean(this.client) && this.now() >= this.pausedUntil;
  }

  // --- groups and discovery --------------------------------------------------

  /** Reads the groups of the gateway user; keeps the previous list on failure. */
  async refreshGroups() {
    if (!this.usable()) {
      await this.publishStatus();
      return false;
    }
    const generation = this.generation;
    try {
      const groups = await this.client.getGroups();
      if (generation !== this.generation) {
        return false;
      }
      this.groups = groups.filter(isDoorGroup);
      this.groupsReadAt = this.now();
      this.noteRecovered();
      for (const group of this.groups) {
        const door = this.doors.get(group.id);
        if (door) door.name = group.name;
      }
      return true;
    } catch (err) {
      if (!this.handleServiceError(err, generation)) {
        this.logger.warn(`Reading the doors of the gateway failed: ${err.message}`);
      }
      return false;
    } finally {
      await this.publishStatus();
    }
  }

  async publishDiscovered() {
    const mac = this.mac;
    if (!mac) return;
    const devices = this.groups.map((group) =>
      buildDevice(this.gladys, mac, group, { language: this.config.language }),
    );
    await this.gladys.publishDiscoveredDevices(devices);
  }

  /** The group id behind a device external id, when it belongs to this gateway. */
  groupIdOf(externalId) {
    const ref = groupOf(this.gladys, externalId);
    if (!ref || !this.mac || ref.mac !== this.mac) return undefined;
    return ref.groupId;
  }

  /** Group ids of the doors added to Gladys, still listed by the gateway. */
  createdGroupIds() {
    const listed = new Set(this.groups.map((group) => group.id));
    return (this.gladys.devices ?? [])
      .map((device) => this.groupIdOf(device.external_id))
      .filter((id) => id !== undefined && listed.has(id));
  }

  // --- reading the doors -----------------------------------------------------

  /** One cycle: every created door, one after the other. Never two at once. */
  runCycle() {
    if (!this.cycle) {
      this.cycle = this.doCycle().finally(() => {
        this.cycle = undefined;
      });
    }
    return this.cycle;
  }

  async doCycle() {
    if (!this.usable()) {
      await this.publishStatus();
      return;
    }
    if (
      this.groupsReadAt === undefined ||
      this.now() - this.groupsReadAt >= TIMINGS.groupsRefreshMs
    ) {
      const known = this.groupsReadAt !== undefined;
      if (!(await this.refreshGroups())) {
        await this.markOffline();
        return;
      }
      if (!known) await this.publishDiscovered();
    }
    for (const id of this.createdGroupIds()) {
      if (!(await this.readDoor(id))) {
        await this.markOffline();
        break;
      }
    }
    await this.publishStatus();
  }

  /** The gateway is unreachable: every created door says so. */
  async markOffline() {
    if (!this.problem) return;
    for (const id of this.createdGroupIds()) {
      const door = this.doorOf(id);
      if (door.online) {
        door.online = false;
        await this.publishDoor(door);
        this.refreshWidget();
      }
    }
  }

  doorOf(id) {
    let door = this.doors.get(id);
    if (!door) {
      const group = this.groups.find((g) => g.id === id);
      door = {
        id,
        name: group?.name || `BiSecur ${id}`,
        online: true,
        feedback: undefined,
        portErrors: 0,
        status: undefined,
        position: undefined,
        fault: false,
        changedAt: undefined,
        openSince: undefined,
        fired: new Set(),
        readAt: undefined,
        fastUntil: 0,
      };
      this.doors.set(id, door);
    }
    return door;
  }

  /** Reads one door and publishes what changed; false stops the cycle. */
  async readDoor(id) {
    const group = this.groups.find((g) => g.id === id);
    if (!group) return true;
    const door = this.doorOf(id);
    const now = this.now();
    const before = stateText(door, 'en');
    const { feedback } = portsOf(group);
    if (
      feedback === undefined ||
      (door.feedback === false && now - door.readAt < TIMINGS.feedbackRetryMs)
    ) {
      door.online = true;
      if (feedback === undefined) door.feedback = false;
      await this.publishDoor(door);
      return true;
    }
    door.readAt = now;
    const generation = this.generation;
    try {
      const reading = await this.client.getTransition(feedback);
      if (generation !== this.generation) return false;
      this.noteRecovered();
      if (door.feedback === false) {
        this.logger.info(`${door.name}: position feedback is back`);
      }
      door.online = true;
      door.feedback = true;
      door.portErrors = 0;
      this.track(door, reading, now);
    } catch (err) {
      if (this.handleServiceError(err, generation)) {
        return false;
      }
      door.online = true;
      if (err.kind === 'port') {
        door.portErrors += 1;
        // A few PORT_ERROR answers are normal (about one in five): only a
        // series means the drive gives no position (remote learnt by copy).
        if (door.portErrors >= TIMINGS.portErrorsBeforeNoFeedback && door.feedback !== false) {
          this.logger.info(`${door.name}: the drive gives no position feedback`);
          door.feedback = false;
          door.status = undefined;
        }
      } else {
        this.logger.debug(`${door.name}: ${err.message}`);
      }
    }
    await this.publishDoor(door);
    if (stateText(door, 'en') !== before) {
      this.refreshWidget();
    }
    return true;
  }

  /** Updates the tracked state from a reading; fires the scene triggers. */
  track(door, reading, now) {
    const trackedAt = door.trackedAt;
    door.trackedAt = now;
    door.position = reading.position;
    door.fault = reading.fault;
    if (reading.status !== door.status) {
      if (door.status !== undefined) {
        this.logger.debug(`${door.name}: ${door.status} -> ${reading.status}`);
      }
      door.status = reading.status;
      door.changedAt = now;
    }
    if (door.status === 'closed') {
      door.openSince = undefined;
      door.fired.clear();
      return;
    }
    if (door.openSince === undefined) {
      // Counted from the first reading not closed: a door already open at
      // start fires after the chosen time of observation, never in a burst.
      door.openSince = now;
    }
    const passed = OPEN_MILESTONES.filter((minutes) => now - door.openSince >= minutes * 60_000);
    const fresh = passed.filter((minutes) => !door.fired.has(minutes));
    for (const minutes of passed) door.fired.add(minutes);
    // After a long gap without reading (outage), only the longest milestone
    // fires: no burst. In normal polling, every milestone fires.
    const gap = now - (trackedAt ?? now);
    const collapse = gap > 2 * this.config.pollIntervalMs + 60_000;
    for (const minutes of collapse ? fresh.slice(-1) : fresh) this.fireOpenTooLong(door, minutes);
  }

  fireOpenTooLong(door, minutes) {
    const device = this.gladys.externalIds(
      EXTERNAL_ID_TYPE,
      platformIdOf(this.mac, door.id),
    ).device;
    this.logger.info(`${door.name} open for ${minutes} minutes`);
    this.gladys
      .publishSceneEvent('door_open_too_long', {
        device,
        minutes,
        name: this.gladysName(door.id) ?? door.name,
      })
      .catch((err) => this.logger.warn(`Firing the scene trigger failed: ${err.message}`));
  }

  /** The name the user gave the door in Gladys. */
  gladysName(id) {
    if (!this.mac) return undefined;
    const externalId = this.gladys.externalIds(EXTERNAL_ID_TYPE, platformIdOf(this.mac, id)).device;
    return (this.gladys.devices ?? []).find((device) => device.external_id === externalId)?.name;
  }

  async publishDoor(door) {
    if (!this.mac) return;
    const ids = this.gladys.externalIds(EXTERNAL_ID_TYPE, platformIdOf(this.mac, door.id));
    const states = [...valuesOf(door, this.config.language)].map(([key, value]) => ({
      device_feature_external_id: ids.feature(key),
      ...(typeof value === 'number' ? { state: value } : value),
    }));
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: TIMINGS.heartbeatMs });
    } catch (err) {
      this.logger.warn(`Publishing the states of ${door.name} failed: ${err.message}`);
    }
  }

  refreshWidget() {
    try {
      this.gladys.requestWidgetRefresh('garage_door');
    } catch {
      // Fire-and-forget nudge: nothing to do when it is dropped.
    }
  }

  // --- handlers --------------------------------------------------------------

  /** A door just added in Gladys: read it now and publish everything. */
  async onDeviceCreated(device) {
    const id = this.groupIdOf(device.external_id);
    if (id === undefined) {
      return;
    }
    this.gladys.forgetPublishedStates(device.external_id);
    if (this.usable() && this.groups.some((g) => g.id === id)) {
      await this.readDoor(id);
    } else if (this.doors.has(id)) {
      await this.publishDoor(this.doors.get(id));
    }
    this.refreshWidget();
  }

  /** Fallback of the core scheduler: reads a door not read for half a period. */
  async onPoll(device) {
    const id = this.groupIdOf(device.external_id);
    if (id === undefined || !this.usable()) {
      return;
    }
    const door = this.doors.get(id);
    if (door?.readAt !== undefined && this.now() - door.readAt < this.config.pollIntervalMs / 2) {
      return;
    }
    await this.readDoor(id);
  }

  /**
   * Reads the door right before a guarded command: the decision never rests
   * on a reading several seconds old. Undefined when the drive gives none.
   */
  async freshReading(door, port) {
    try {
      const reading = await this.client.getTransition(port);
      door.online = true;
      door.feedback = true;
      door.portErrors = 0;
      door.readAt = this.now();
      this.track(door, reading, this.now());
      return reading;
    } catch (err) {
      if (err instanceof GatewayError && (err.kind === 'port' || err.kind === 'busy')) {
        return undefined;
      }
      throw err;
    }
  }

  /**
   * Which port to press for `command`, or a message when nothing must be sent
   * (`{ done }`: a success without sending; `throw`: a refusal).
   */
  async plan(command, door, ports) {
    if (command in EXTRA_PORTS) {
      if (ports.extras[command] === undefined) throw new ActionFailure(MESSAGES.unknownCommand);
      return { port: ports.extras[command] };
    }
    if (command === 'open' && ports.up !== undefined) return { port: ports.up };
    if (command === 'close' && ports.down !== undefined) return { port: ports.down };
    // Impulse and the guarded commands need the impulse port of the remote:
    // never an up, down, partial or pedestrian port.
    if (ports.main === undefined) {
      throw new ActionFailure(
        command === 'impulse' ? MESSAGES.unknownCommand : MESSAGES.stateUnknown,
      );
    }
    if (command === 'impulse') return { port: ports.main };

    // A single impulse port: the drive goes open -> stop -> close -> stop.
    // The command is only sent when the position says what it will do.
    const reading = await this.freshReading(door, ports.main);
    if (!reading) throw new ActionFailure(MESSAGES.stateUnknown);
    if (reading.fault && command !== 'stop') throw new ActionFailure(MESSAGES.fault);
    const { status } = reading;
    // Just after an impulse the drive may still report its end position:
    // a second impulse then would stop or reverse it.
    if (
      command !== 'stop' &&
      !MOVING.includes(status) &&
      this.now() - (door.impulseAt ?? -Infinity) < TIMINGS.settleMs
    ) {
      throw new ActionFailure(MESSAGES.moving);
    }
    if (command === 'stop') {
      return MOVING.includes(status) ? { port: ports.main } : { done: MESSAGES.notMoving };
    }
    if (command === 'open') {
      if (status === 'closed') return { port: ports.main };
      if (status === 'open' || status === 'opening') return { done: MESSAGES.alreadyOpen };
    } else {
      if (status === 'open') return { port: ports.main };
      if (status === 'closed' || status === 'closing') return { done: MESSAGES.alreadyClosed };
    }
    throw new ActionFailure(status === 'stopped' ? MESSAGES.stopped : MESSAGES.moving);
  }

  /** Sends `command` to a door; resolves with the message, throws an ActionFailure otherwise. */
  async command(externalId, command, origin) {
    return (await this.sendCommand(externalId, command, origin)).message;
  }

  /**
   * Commands run one at a time: two presses arriving together never read the
   * same state and both send an impulse. Resolves `{ message, sent }`.
   */
  sendCommand(externalId, command, origin) {
    const run = this.commandChain.then(() => this.doCommand(externalId, command, origin));
    this.commandChain = run.catch(() => {});
    return run;
  }

  async doCommand(externalId, command, origin) {
    if (!this.config.allowCommands) {
      this.logger.info(`Command ${command} refused (${origin}): commands are disabled`);
      throw new ActionFailure(MESSAGES.commandsDisabled);
    }
    if (!COMMAND_KEYS.includes(command)) {
      throw new ActionFailure(MESSAGES.unknownCommand);
    }
    const id = this.groupIdOf(externalId);
    if (id === undefined) {
      throw new ActionFailure(MESSAGES.unknownDoor);
    }
    const missing = missingSetting(this.config);
    if (missing) {
      throw new ActionFailure(STATUS[missing]);
    }
    if (!this.usable()) {
      // Credentials refused: no request before the configuration changes.
      throw new ActionFailure(STATUS[this.problem] ?? STATUS.unreachable);
    }
    const group = this.groups.find((g) => g.id === id);
    if (!group) {
      throw new ActionFailure(this.problem ? STATUS[this.problem] : MESSAGES.unknownDoor);
    }
    const door = this.doorOf(id);
    const generation = this.generation;
    const client = this.client;
    try {
      const plan = await this.plan(command, door, portsOf(group));
      if (plan.done) {
        await this.publishDoor(door);
        return { message: plan.done, sent: false };
      }
      // The configuration may have changed during the reading.
      if (generation !== this.generation || client !== this.client) {
        throw new ActionFailure(MESSAGES.failed);
      }
      if (!this.config.allowCommands) {
        throw new ActionFailure(MESSAGES.commandsDisabled);
      }
      this.logger.info(`Command ${command} for ${door.name} (${origin})`);
      const isMain = plan.port === portsOf(group).main;
      // Unknown outcome on a timeout: count it as an impulse.
      door.pendingImpulse = isMain ? this.now() : undefined;
      const reading = await client.setState(plan.port);
      // The settle window only follows an impulse of the door itself (not
      // the light).
      if (isMain) door.impulseAt = this.now();
      if (reading && plan.port === portsOf(group).feedback) this.track(door, reading, this.now());
    } catch (err) {
      if (err instanceof ActionFailure) throw err;
      if (err instanceof GatewayError && err.kind === 'timeout' && door.pendingImpulse) {
        door.impulseAt = door.pendingImpulse;
      }
      this.logger.warn(`Command ${command} for ${door.name} failed: ${err.message}`);
      if (err instanceof GatewayError && this.handleServiceError(err, generation)) {
        await this.publishStatus();
        throw new ActionFailure(STATUS[this.problem] ?? STATUS.unreachable);
      }
      throw new ActionFailure(MESSAGES.failed);
    }
    // Follow the movement closely for a while.
    door.fastUntil = this.now() + TIMINGS.fastWindowMs;
    await this.publishDoor(door);
    this.refreshWidget();
    this.schedule(TIMINGS.fastPollMs);
    return { message: MESSAGES[command], sent: true };
  }

  async onSetValue(device, feature) {
    const key = String(feature.external_id).split(':').pop();
    if (!COMMAND_KEYS.includes(key)) {
      throw new ActionFailure(MESSAGES.unknownCommand);
    }
    await this.command(device.external_id, key, 'device button');
  }

  /** "Test the connection": the doors of the gateway user, with their state. */
  async testConnection() {
    const missing = missingSetting(this.config);
    if (missing) {
      throw new ActionFailure(STATUS[missing]);
    }
    // The user asks for a new try: a refused login is tried once more.
    this.pausedUntil = 0;
    this.problem = undefined;
    const ok = await this.refreshGroups();
    if (!ok) {
      throw new ActionFailure(STATUS[this.problem] ?? STATUS.unreachable);
    }
    if (this.groups.length === 0) {
      throw new ActionFailure(STATUS.noDoor);
    }
    await this.publishDiscovered();
    const mac = this.mac?.toUpperCase().match(/.{2}/g).join(':');
    const out = {};
    for (const [language, report] of Object.entries(REPORT)) {
      const lines = this.groups.map((group) => {
        const door = this.doors.get(group.id);
        const state = door ? stateText(door, language) : undefined;
        return `${group.name || `BiSecur ${group.id}`}${state ? `${report.colon}${state}` : ''}`;
      });
      out[language] = [`${report.found(this.groups.length)} (MAC ${mac})`, ...lines]
        .join('\n')
        .slice(0, 1000);
    }
    return out;
  }
}

/**
 * Wires the SDK to the app. Returns the app, `ready` resolving once the first
 * start after a connection is over.
 */
export function registerHandlers(gladys, options = {}) {
  const app = new BisecurApp(gladys, options);
  const log = app.logger;

  // Starts run one after the other: a reconnection and a configuration
  // update arriving together never leave two timers.
  let chain = Promise.resolve();
  const restart = (rawConfig) => {
    chain = chain
      .then(() => app.start(rawConfig))
      .catch((err) => log.error(`Start failed: ${err.message}`));
    return chain;
  };

  gladys.on('connected', async () => {
    app.ready = restart();
    await app.ready;
  });
  gladys.on('disconnected', () => app.stop());

  gladys.onConfigUpdated(async (config) => {
    log.info('Configuration updated');
    app.statusKey = undefined;
    await restart(config);
  });
  gladys.onScanRequest(async () => {
    await app.refreshGroups();
    await app.publishDiscovered();
  });
  gladys.onDeviceCreated((device) => app.onDeviceCreated(device));
  gladys.onDeviceUpdated(async () => app.refreshWidget());
  gladys.onDeviceDeleted(async (device) => {
    const id = app.groupIdOf(device.external_id);
    if (id !== undefined) app.doors.delete(id);
    app.refreshWidget();
  });
  gladys.onPoll((device) => app.onPoll(device));
  gladys.onSetValue((device, feature) => app.onSetValue(device, feature));
  gladys.onAction('test_connection', () => app.testConnection());
  for (const [key, handler] of Object.entries(createSceneActions(app))) {
    gladys.onSceneAction(key, handler);
  }
  for (const [key, widget] of Object.entries(createWidgets(app))) {
    gladys.onWidgetGet(key, widget.get);
    gladys.onWidgetAction(key, widget.action);
  }
  return app;
}
