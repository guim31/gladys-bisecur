// -----------------------------------------------------------------------------
// The TCP client against the fake gateway (real sockets on 127.0.0.1).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { GatewayClient, parseAddress } from '../src/gateway.js';
import { COMMANDS } from '../src/protocol.js';
import { createFakeGateway, MAC, USER } from './helpers/fakeGateway.js';

async function setup(options = {}, clientOptions = {}) {
  const gateway = createFakeGateway(options);
  const address = await gateway.listen();
  const client = new GatewayClient({
    ...parseAddress(address),
    username: USER.name,
    password: USER.password,
    timeoutMs: 300,
    gapMs: 0,
    transitionGapMs: 0,
    ...clientOptions,
  });
  return {
    gateway,
    client,
    async close() {
      await client.close();
      await gateway.close();
    },
  };
}

test('signs in, lists the groups of the user, reads a door, learns the gateway MAC', async (t) => {
  const world = await setup({ rights: { [USER.id]: [0, 1] } });
  t.after(() => world.close());
  const groups = await world.client.getGroups();
  assert.deepEqual(
    groups.map((g) => g.name),
    ['Garage', 'Portail'],
  );
  assert.equal(world.client.userId, USER.id);
  assert.equal(world.client.mac, MAC);
  const reading = await world.client.getTransition(0);
  assert.equal(reading.status, 'closed');
  // Requests after the first one go to the learnt MAC.
  assert.equal(world.gateway.log.at(-1).dst, MAC);
  assert.equal(world.gateway.log[0].dst, '000000000000');
});

test('the LOGOUT frames of stale sessions before the login answer are skipped', async (t) => {
  const world = await setup({ staleSessions: 3 });
  t.after(() => world.close());
  assert.equal((await world.client.getGroups()).length, 3);
});

test('an expired session signs in again once, transparently', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  await world.client.getGroups();
  world.gateway.expireSessions();
  assert.equal((await world.client.getTransition(0)).status, 'closed');
  const logins = world.gateway.commands().filter((c) => c === COMMANDS.LOGIN);
  assert.equal(logins.length, 2);
});

test('a refused password is an auth error, never retried', async (t) => {
  const world = await setup({}, { password: 'wrong' });
  t.after(() => world.close());
  await assert.rejects(world.client.getGroups(), { kind: 'auth' });
  assert.equal(world.gateway.commands().filter((c) => c === COMMANDS.LOGIN).length, 1);
});

test('a drive without feedback is a port error', async (t) => {
  const world = await setup({ noFeedbackPorts: [2] });
  t.after(() => world.close());
  await assert.rejects(world.client.getTransition(2), { kind: 'port' });
  // The connection stays usable.
  assert.equal((await world.client.getTransition(0)).status, 'closed');
});

test('an impulse answers with the transition of the drive', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  const reading = await world.client.setState(0);
  assert.equal(reading.status, 'opening');
  assert.deepEqual(world.gateway.setStates(), [0]);
});

test('an impulse is never sent twice when the session ends during it', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  await world.client.getGroups();
  world.gateway.state.logoutOnSetState = true;
  await assert.rejects(world.client.setState(0), { kind: 'network' });
  assert.deepEqual(world.gateway.setStates(), [0]);
  world.gateway.state.logoutOnSetState = false;
  // The next request signs in again.
  assert.equal((await world.client.getTransition(0)).status, 'opening');
});

test('a frame with another tag is never taken as the answer', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  world.gateway.state.strayTransition = true;
  const reading = await world.client.setState(0);
  assert.equal(reading.status, 'opening');
});

test('a silent gateway times out, then a new connection works', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  await world.client.getGroups();
  world.gateway.state.silent = true;
  await assert.rejects(world.client.getTransition(0), { kind: 'timeout' });
  world.gateway.state.silent = false;
  assert.equal((await world.client.getTransition(0)).status, 'closed');
});

test('a dropped connection is reopened on the next request', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  await world.client.getGroups();
  world.gateway.dropConnections();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal((await world.client.getTransition(0)).status, 'closed');
});

test('an unreachable gateway and a non-BiSecur service are clean errors', async () => {
  const closed = net.createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const port = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));
  const nobody = new GatewayClient({
    host: '127.0.0.1',
    port,
    username: 'a',
    password: 'b',
    timeoutMs: 300,
  });
  await assert.rejects(nobody.getGroups(), { kind: 'network' });

  const sockets = [];
  const web = net.createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
  });
  await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
  const other = new GatewayClient({
    host: '127.0.0.1',
    port: web.address().port,
    username: 'a',
    password: 'b',
    timeoutMs: 300,
  });
  await assert.rejects(other.getGroups(), (err) => ['protocol', 'network'].includes(err.kind));
  await other.close();
  for (const socket of sockets) socket.destroy();
  await new Promise((resolve) => web.close(resolve));
});

test('close() ends the session with a LOGOUT', async () => {
  const world = await setup();
  await world.client.getGroups();
  await world.client.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(world.gateway.commands().at(-1), COMMANDS.LOGOUT);
  assert.equal(world.gateway.state.tokens.size, 0);
  await world.gateway.close();
});

test('requests are never interleaved', async (t) => {
  const world = await setup();
  t.after(() => world.close());
  const results = await Promise.all([0, 2, 0, 2].map((port) => world.client.getTransition(port)));
  assert.equal(results.length, 4);
  assert.equal(world.gateway.commands().filter((c) => c === COMMANDS.LOGIN).length, 1);
});

test('a drive is never read twice within two seconds', async (t) => {
  const world = await setup({}, { transitionGapMs: 200 });
  t.after(() => world.close());
  const started = Date.now();
  await world.client.getTransition(0);
  await world.client.getTransition(0);
  assert.ok(Date.now() - started >= 190);
});

test('addresses: host, host:port, [IPv6]:port', () => {
  assert.deepEqual(parseAddress('192.0.2.10'), { host: '192.0.2.10', port: 4000 });
  assert.deepEqual(parseAddress('gw.lan:4001'), { host: 'gw.lan', port: 4001 });
  assert.deepEqual(parseAddress('[2001:db8::1]:4000'), { host: '2001:db8::1', port: 4000 });
  assert.deepEqual(parseAddress('2001:db8::1'), { host: '2001:db8::1', port: 4000 });
  assert.equal(parseAddress(' '), undefined);
});
