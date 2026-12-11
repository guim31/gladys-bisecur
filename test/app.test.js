// -----------------------------------------------------------------------------
// The integration end to end: fake BiSecur gateway (TCP) -> app -> the SDK's
// fake Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_MILESTONES, TIMINGS } from '../src/app.js';
import { COMMANDS } from '../src/protocol.js';
import { MAC, USER } from './helpers/fakeGateway.js';
import { createAll, createWorld, deviceId, featureId } from './helpers/world.js';

const state = (world, id, key) => world.gladys.fake.lastState(featureId(world.gladys, id, key));
const doorDevice = (world, id) =>
  world.gladys.fake.devices.find((d) => d.external_id === deviceId(world.gladys, id));
const feature = (device, key) => device.features.find((f) => f.external_id.endsWith(`:${key}`));
const press = (world, id, key) => {
  const device = doorDevice(world, id);
  return world.gladys.fake.setValue(device, feature(device, key), 1);
};
const allowed = (world) => ({
  host: world.address,
  username: USER.name,
  password: USER.password,
  allow_commands: true,
});

test('discovers the door groups of the gateway user, with their extra buttons', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  const devices = world.gladys.fake.discoveredDevices;
  // The light-only group is not a door.
  assert.deepEqual(
    devices.map((d) => d.name),
    ['Garage', 'Portail'],
  );
  const keys = (d) => d.features.map((f) => f.external_id.split(':').pop());
  assert.deepEqual(keys(devices[0]), [
    'door',
    'state',
    'open',
    'close',
    'stop',
    'impulse',
    'light',
  ]);
  assert.deepEqual(keys(devices[1]), [
    'door',
    'state',
    'open',
    'close',
    'stop',
    'impulse',
    'pedestrian',
  ]);
  assert.equal(
    devices[0].external_id,
    world.gladys.externalIds('bisecur', `${MAC.toLowerCase()}-0`).device,
  );
  assert.equal(devices[0].features.find((f) => f.name === 'Porte').category, 'opening-sensor');
  assert.equal(world.gladys.fake.connectionStatus.connected, true);
});

test('only the doors added to Gladys are read, and everything is published on creation', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  assert.ok(!world.gateway.commands().includes(COMMANDS.HM_GET_TRANSITION));
  world.gateway.drive(2).status = 'open';
  world.gateway.drive(2).position = 100;
  await createAll(world);
  // Closed: 1, open: 0 (Gladys OPENING_SENSOR_STATE).
  assert.equal(state(world, 0, 'door'), 1);
  assert.equal(state(world, 0, 'state'), 'Fermée');
  assert.equal(state(world, 1, 'door'), 0);
  assert.equal(state(world, 1, 'state'), 'Ouverte');
  assert.ok(world.gladys.fake.widgetRefreshes.includes('garage_door'));
});

test('the container reads the doors on its own timer, faster while one moves', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  assert.equal(world.app.nextDelay(), 15_000);
  Object.assign(world.gateway.drive(0), { status: 'opening', position: 30 });
  world.advance(15_000);
  await world.app.runCycle();
  assert.equal(state(world, 0, 'door'), 0);
  assert.equal(state(world, 0, 'state'), 'En ouverture');
  assert.equal(world.app.nextDelay(), TIMINGS.fastPollMs);
  world.gateway.finish(0);
  await world.app.runCycle();
  assert.equal(state(world, 0, 'state'), 'Ouverte');
  assert.equal(world.app.nextDelay(), 15_000);
  assert.equal(
    world.gladys.fake.requests.filter((r) => r.path.includes('poll')).length,
    0,
    'no core poll involved',
  );
});

test('a door stopped part way says where', async (t) => {
  const world = await createWorld({ config: { language: 'en' } });
  t.after(() => world.close());
  Object.assign(world.gateway.drive(0), { status: 'stopped', position: 40 });
  await createAll(world);
  assert.equal(state(world, 0, 'state'), 'Stopped part way (40 %)');
  assert.equal(state(world, 0, 'door'), 0);
});

test('commands are refused while "Allow commands" is off, and nothing is sent', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  const ack = await press(world, 0, 'open');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Autoriser les commandes/);
  assert.deepEqual(world.gateway.setStates(), []);
});

test('open on a closed door sends one impulse; open again sends nothing', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  await createAll(world);
  let ack = await press(world, 0, 'open');
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [0]);
  assert.equal(state(world, 0, 'state'), 'En ouverture');
  // Opening already: "open" again would stop it. Nothing is sent.
  ack = await press(world, 0, 'open');
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [0]);
  // "close" while it opens: refused (the impulse would stop it, not close it).
  ack = await press(world, 0, 'close');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /en mouvement/);
  // "stop" while it moves: the impulse.
  ack = await press(world, 0, 'stop');
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [0, 0]);
  assert.equal(world.gateway.drive(0).status, 'stopped');
  // Stopped part way: open and close are refused, the direction is unknown.
  world.advance(TIMINGS.settleMs);
  ack = await press(world, 0, 'close');
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /stopped part way/);
  // Impulse is the remote button: always sent.
  ack = await press(world, 0, 'impulse');
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [0, 0, 0]);
});

test('two commands at the same time send one impulse', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  Object.assign(world.gateway.drive(0), { status: 'open', position: 100 });
  await createAll(world);
  const acks = await Promise.all([press(world, 0, 'close'), press(world, 0, 'close')]);
  assert.deepEqual(world.gateway.setStates(), [0]);
  assert.ok(acks.every((ack) => ack.success));
  assert.equal(world.gateway.drive(0).status, 'closing');
});

test('just after an impulse, a drive still at its end is not pressed again', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  await createAll(world);
  assert.equal((await press(world, 0, 'open')).success, true);
  // The drive has not reported its movement yet.
  Object.assign(world.gateway.drive(0), { status: 'closed', position: 0 });
  const ack = await press(world, 0, 'open');
  assert.equal(ack.success, false);
  assert.deepEqual(world.gateway.setStates(), [0]);
  world.advance(TIMINGS.settleMs);
  assert.equal((await press(world, 0, 'open')).success, true);
  assert.deepEqual(world.gateway.setStates(), [0, 0]);
});

test('a door with up and down channels: open and close use them, stop is refused', async (t) => {
  const groups = [
    {
      id: 4,
      name: 'Rolltor',
      ports: [
        { id: 5, type: 4 },
        { id: 6, type: 5 },
      ],
    },
  ];
  const world = await createWorld({
    connect: false,
    gateway: { groups, rights: { [USER.id]: [4] } },
  });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  await createAll(world);
  assert.equal((await press(world, 4, 'open')).success, true);
  assert.equal((await press(world, 4, 'close')).success, true);
  assert.deepEqual(world.gateway.setStates(), [5, 6]);
  for (const key of ['stop', 'impulse']) {
    const ack = await press(world, 4, key);
    assert.equal(ack.success, false, key);
  }
  assert.deepEqual(world.gateway.setStates(), [5, 6], 'never "up" for stop');
});

test('close reads the door right before sending: a stale reading never decides', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  world.gateway.drive(0).status = 'open';
  world.gateway.drive(0).position = 100;
  await createAll(world);
  // Someone closed it with the remote since the last reading.
  Object.assign(world.gateway.drive(0), { status: 'closed', position: 0 });
  const ack = await world.gladys.fake.sceneAction('door_command', {
    device: deviceId(world.gladys, 0),
    command: 'close',
  });
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [], 'already closed: nothing sent');
  assert.equal(state(world, 0, 'state'), 'Fermée');
});

test('a drive without position feedback: state says so, only Impulse is sent', async (t) => {
  const world = await createWorld({ connect: false, gateway: { noFeedbackPorts: [2] } });
  t.after(() => world.close());
  world.gladys.fake.config = allowed(world);
  await world.gladys.connect();
  await world.app.ready;
  await createAll(world);
  for (let i = 0; i < TIMINGS.portErrorsBeforeNoFeedback; i += 1) {
    world.advance(15_000);
    await world.app.runCycle();
  }
  assert.equal(state(world, 1, 'state'), "Pas de retour d'état");
  assert.equal(state(world, 1, 'door'), undefined);
  let ack = await press(world, 1, 'open');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /position de la porte est inconnue/);
  ack = await press(world, 1, 'impulse');
  assert.equal(ack.success, true, 'PORT_ERROR on SET_STATE: the door still moves');
  assert.deepEqual(world.gateway.setStates(), [2]);
  ack = await press(world, 1, 'pedestrian');
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [2, 3]);
});

test('a few PORT_ERROR answers are tolerated', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  world.gateway.state.portErrors.set(0, 2);
  for (let i = 0; i < 3; i += 1) {
    world.advance(15_000);
    await world.app.runCycle();
  }
  assert.equal(state(world, 0, 'state'), 'Fermée');
});

test('an unreachable gateway: status, doors offline, one log line, then recovery', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  world.gateway.state.silent = true;
  for (let i = 0; i < 3; i += 1) {
    world.advance(15_000);
    await world.app.runCycle();
  }
  assert.equal(world.gladys.fake.connectionStatus.connected, false);
  assert.match(world.gladys.fake.connectionStatus.message.fr, /ne répond pas/);
  assert.equal(state(world, 0, 'state'), 'Passerelle injoignable');
  assert.equal(world.logger.lines.filter((l) => l.level === 'warn').length, 1);
  world.gateway.state.silent = false;
  world.advance(15_000);
  await world.app.runCycle();
  assert.equal(world.gladys.fake.connectionStatus.connected, true);
  assert.equal(state(world, 0, 'state'), 'Fermée');
});

test('a refused password: status, and no retry before the configuration changes', async (t) => {
  const world = await createWorld({ config: { password: 'wrong' } });
  t.after(() => world.close());
  assert.equal(world.gladys.fake.connectionStatus.connected, false);
  assert.match(world.gladys.fake.connectionStatus.message.en, /refused the user name/);
  for (let i = 0; i < 3; i += 1) {
    world.advance(60_000);
    await world.app.runCycle();
  }
  assert.equal(world.gateway.commands().filter((c) => c === COMMANDS.LOGIN).length, 1);
  // The status message is the four-language object, never a string.
  assert.deepEqual(Object.keys(world.gladys.fake.connectionStatus.message), [
    'en',
    'fr',
    'de',
    'es',
  ]);
});

test('incomplete configuration: a clear status, no connection', async (t) => {
  const world = await createWorld({ config: { host: '' } });
  t.after(() => world.close());
  assert.match(world.gladys.fake.connectionStatus.message.fr, /adresse de la passerelle/);
  await world.gladys.fake.configUpdated({ host: world.address, mac: '12:34', username: 'a' });
  assert.match(world.gladys.fake.connectionStatus.message.fr, /MAC n’est pas valide/);
  assert.equal(world.gateway.log.length, 0);
});

test('a configured MAC is used from the first frame', async (t) => {
  const world = await createWorld({ config: { mac: '54:10:ec:0a:0b:0c' } });
  t.after(() => world.close());
  assert.ok(world.gateway.log.every((frame) => frame.dst === MAC));
  assert.equal(world.gladys.fake.discoveredDevices.length, 2);
});

test('"Test the connection" lists the doors, or says what is wrong', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  const ack = await world.gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.fr, /Passerelle jointe, 2 porte\(s\) : \(MAC 54:10:EC:0A:0B:0C\)/);
  assert.match(ack.data.message.fr, /Garage : Fermée/);

  const bad = await createWorld({ config: { password: 'wrong' } });
  t.after(() => bad.close());
  const failed = await bad.gladys.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /refuse le nom/);

  const empty = await createWorld({ gateway: { rights: { [USER.id]: [2] } } });
  t.after(() => empty.close());
  const none = await empty.gladys.fake.action('test_connection', {});
  assert.equal(none.success, false);
  assert.match(none.error.en, /no door/);
});

test('the "open too long" trigger fires once per milestone, from the first reading', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  Object.assign(world.gateway.drive(0), { status: 'open', position: 100 });
  await createAll(world);
  for (let i = 0; i < 4 * 11; i += 1) {
    world.advance(15_000);
    await world.app.runCycle();
  }
  const events = world.gladys.fake.sceneEvents.filter((e) => e.key === 'door_open_too_long');
  assert.deepEqual(
    events.map((e) => e.data.minutes),
    OPEN_MILESTONES.filter((m) => m <= 11),
  );
  Object.assign(world.gateway.drive(0), { status: 'closed', position: 0 });
  world.advance(15_000);
  await world.app.runCycle();
  assert.equal(world.app.doors.get(0).fired.size, 0);
});

test('with a long refresh interval every milestone still fires; after an outage, only the longest', async (t) => {
  const world = await createWorld({ config: { poll_interval: 600 } });
  t.after(() => world.close());
  Object.assign(world.gateway.drive(0), { status: 'open', position: 100 });
  await createAll(world);
  world.advance(600_000);
  await world.app.runCycle();
  const minutes = () =>
    world.gladys.fake.sceneEvents
      .filter((e) => e.key === 'door_open_too_long')
      .map((e) => e.data.minutes);
  assert.deepEqual(minutes(), [5, 10]);
  world.gateway.state.silent = true;
  world.advance(600_000);
  await world.app.runCycle();
  world.gateway.state.silent = false;
  world.advance(3 * 3600_000);
  await world.app.runCycle();
  assert.deepEqual(minutes(), [5, 10, 120]);
});

test('a normal cycle writes nothing at info level', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  const before = world.logger.lines.length;
  for (let i = 0; i < 5; i += 1) {
    world.advance(15_000);
    await world.app.runCycle();
  }
  assert.deepEqual(
    world.logger.lines.slice(before).filter((l) => l.level !== 'debug'),
    [],
  );
  // Never a password in the logs.
  assert.ok(world.logger.lines.every((l) => !l.text.includes(USER.password)));
});

test('shutdown logs out of the gateway', async () => {
  const world = await createWorld();
  await world.app.shutdown();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(world.gateway.commands().at(-1), COMMANDS.LOGOUT);
  await world.gateway.close();
});
