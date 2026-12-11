// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, the fake BiSecur gateway (real
// TCP on 127.0.0.1), a clock the test moves, and the integration wired on top
// (no timer: the tests run the cycles the timer would run).
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { createFakeGateway, MAC, USER } from './fakeGateway.js';

export const START = Date.parse('2026-12-01T10:00:00Z');

export function createLogger() {
  const lines = [];
  const at =
    (level) =>
    (...args) =>
      lines.push({ level, text: args.map(String).join(' ') });
  return {
    lines,
    debug: at('debug'),
    info: at('info'),
    warn: at('warn'),
    error: at('error'),
    child() {
      return this;
    },
  };
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw configuration, merged over a complete one
 * @param {boolean} [options.connect]
 * @param {object} [options.gateway] options of the fake gateway
 */
export async function createWorld({ config = {}, connect = true, gateway: options } = {}) {
  const gateway = createFakeGateway(options);
  const address = await gateway.listen();
  const clock = { t: START };
  const gladys = createFakeGladys({
    config: { host: address, username: USER.name, password: USER.password, ...config },
  });
  const logger = createLogger();
  const app = registerHandlers(gladys, {
    now: () => clock.t,
    timers: false,
    logger,
    client: { timeoutMs: 400, gapMs: 0, transitionGapMs: 0 },
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  const advance = (ms) => {
    clock.t += ms;
  };
  const close = async () => {
    await app.shutdown();
    await gateway.close();
  };
  return { gladys, gateway, clock, advance, logger, app, close, address };
}

/** Adds every discovered door to Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.gladys.fake.discoveredDevices) {
    await world.gladys.fake.deviceCreated(device);
  }
}

const platform = (groupId) => `${MAC.toLowerCase()}-${groupId}`;

/** The external id of a door feature. */
export const featureId = (gladys, groupId, key) =>
  gladys.externalIds('bisecur', platform(groupId)).feature(key);

export const deviceId = (gladys, groupId) =>
  gladys.externalIds('bisecur', platform(groupId)).device;
