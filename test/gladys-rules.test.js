// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every door discovered from the fake
// BiSecur gateway (groups with impulse, light, pedestrian and partial ports),
// in every feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OPENING_SENSOR_STATE } from '../src/devices.js';
import { USER } from './helpers/fakeGateway.js';
import { createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

const GROUPS = [
  {
    id: 0,
    name: 'Garage',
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
      { id: 4, type: 6 },
    ],
  },
  {
    id: 5,
    name: 'Porte',
    ports: [
      { id: 6, type: 4 },
      { id: 7, type: 5 },
    ],
  },
  { id: 6, name: 'Lumière', ports: [{ id: 8, type: 8 }] },
];

const scenarios = ['en', 'fr', 'de', 'es'].map((language) => ({
  label: `${language} names`,
  config: { language },
}));

for (const scenario of scenarios) {
  test(`every discovered device follows the Gladys rules (${scenario.label})`, async () => {
    const { gladys, close } = await createWorld({
      config: scenario.config,
      gateway: { groups: GROUPS, rights: { [USER.id]: [0, 1, 5, 6] } },
    });
    try {
      const devices = gladys.fake.discoveredDevices;
      assert.equal(devices.length, 3, 'expected the three door groups');

      for (const device of devices) {
        const where = device.name;

        // should_poll: true if and only if poll_frequency is provided, in ms.
        if (device.poll_frequency === undefined) {
          assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
        } else {
          assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
          assert.ok(
            table.poll_frequencies_ms.includes(device.poll_frequency),
            `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
          );
        }

        assert.ok(device.features.length > 0, `${where}: no feature`);
        const externalIds = new Set();
        const names = new Set();
        for (const feature of device.features) {
          const at = `${where} / ${feature.name}`;
          const pair = table.pairs[`${feature.category}/${feature.type}`];
          assert.ok(
            pair,
            `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`,
          );
          assert.ok(
            pair.label_en && pair.label_fr && pair.icon,
            `${at}: couple without label or icon`,
          );

          assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
          assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
          assert.ok(
            Number.isFinite(feature.min) && Number.isFinite(feature.max),
            `${at}: finite min/max`,
          );
          assert.ok(feature.min <= feature.max, `${at}: min > max`);
          assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
          assert.equal(
            typeof feature.has_feedback,
            'boolean',
            `${at}: has_feedback must be a boolean`,
          );
          if (feature.unit !== undefined) {
            assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
          }

          assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
          externalIds.add(feature.external_id);
          assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
          names.add(feature.name);
        }
      }
    } finally {
      await close();
    }
  });
}

test('opening sensor: 0 is open, 1 is closed (Gladys OPENING_SENSOR_STATE)', () => {
  assert.deepEqual(OPENING_SENSOR_STATE, { OPEN: 0, CLOSE: 1 });
});

test('the door is never a switch nor a commandable binary', async (t) => {
  const { gladys, close } = await createWorld();
  t.after(close);
  for (const device of gladys.fake.discoveredDevices) {
    for (const feature of device.features) {
      assert.notEqual(feature.category, 'switch');
      if (!feature.read_only) {
        assert.equal(`${feature.category}/${feature.type}`, 'button/push', feature.name);
      }
    }
    assert.equal(device.should_poll, false);
  }
});
