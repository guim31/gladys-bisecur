// -----------------------------------------------------------------------------
// The dashboard widget and the scene action, through the SDK's fake Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { USER } from './helpers/fakeGateway.js';
import { createAll, createWorld, deviceId } from './helpers/world.js';

async function allowedWorld(t) {
  const world = await createWorld({ connect: false });
  t.after(() => world.close());
  world.gladys.fake.config = {
    host: world.address,
    username: USER.name,
    password: USER.password,
    allow_commands: true,
  };
  await world.gladys.connect();
  await world.app.ready;
  await createAll(world);
  return world;
}

const get = (world, settings, language = 'fr') =>
  world.gladys.fake.widgetGet('garage_door', { settings, language });

test('the widget shows the Gladys name, the state and the buttons', async (t) => {
  const world = await allowedWorld(t);
  const device = deviceId(world.gladys, 0);
  await world.gladys.fake.deviceUpdated({
    ...world.gladys.fake.devices.find((d) => d.external_id === device),
    name: 'Garage maison',
  });
  const ack = await get(world, { device });
  assert.equal(ack.success, true);
  const content = ack.data.content ?? ack.data;
  validateWidgetContent(content);
  assert.equal(content.components[0].text, 'Garage maison');
  const items = content.components[1].items;
  assert.deepEqual(items[0], { label: 'État', value: 'Fermée', color: 'success' });
  assert.equal(items.find((i) => i.label === 'Position').value, '0 %');
  assert.deepEqual(
    content.components.filter((c) => c.type === 'button').map((c) => c.action.key),
    ['open', 'stop', 'close'],
  );
  assert.ok(content.components.every((c) => c.type !== 'button' || c.action.confirm));

  const hidden = await get(world, { device, show_buttons: false, show_position: false }, 'en');
  const bare = hidden.data.content ?? hidden.data;
  assert.equal(bare.components.length, 2);
  assert.ok(!bare.components[1].items.some((i) => i.label === 'Position'));

  const none = await get(world, {});
  assert.match(JSON.stringify(none.data), /Choisissez une porte/);
});

test('no buttons while commands are not allowed', async (t) => {
  const world = await createWorld();
  t.after(() => world.close());
  await createAll(world);
  const ack = await get(world, { device: deviceId(world.gladys, 0) });
  const content = ack.data.content ?? ack.data;
  assert.ok(!content.components.some((c) => c.type === 'button'));
});

test('the widget buttons command the door, with guards', async (t) => {
  const world = await allowedWorld(t);
  const settings = { device: deviceId(world.gladys, 0) };
  let ack = await world.gladys.fake.widgetAction('garage_door', 'close', {}, { settings });
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [], 'already closed');
  ack = await world.gladys.fake.widgetAction('garage_door', 'open', {}, { settings });
  assert.equal(ack.success, true);
  assert.deepEqual(world.gateway.setStates(), [0]);
  ack = await world.gladys.fake.widgetAction('garage_door', 'light', {}, { settings });
  assert.equal(ack.success, false, 'only open, stop and close from the widget');
});

test('the scene action: success, refusal, unknown door', async (t) => {
  const world = await allowedWorld(t);
  const device = deviceId(world.gladys, 1);
  let ack = await world.gladys.fake.sceneAction('door_command', { device, command: 'open' });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data, { outputs: { sent: true } });
  assert.deepEqual(world.gateway.setStates(), [2]);
  ack = await world.gladys.fake.sceneAction('door_command', { device, command: 'open' });
  assert.deepEqual(ack.data, { outputs: { sent: false } }, 'opening already: nothing sent');
  ack = await world.gladys.fake.sceneAction('door_command', { device, command: 'close' });
  assert.equal(ack.success, false);
  assert.ok(ack.error.fr);
  ack = await world.gladys.fake.sceneAction('door_command', {
    device: 'bisecur:nope',
    command: 'open',
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Porte inconnue/);
});
