// -----------------------------------------------------------------------------
// Gateway groups -> Gladys devices and values (pure).
//
// A group is what the BiSecur app shows as a door: a name and the radio
// channels ("ports") of its drive. One Gladys device per group, its external
// ids built from the gateway MAC and the group id (both fixed for the life of
// the pairing): `gladys.externalIds('bisecur', '5410ec123456-0')`. Feature
// keys are frozen:
//
//   door        opening sensor (0 = open, 1 = closed: Gladys convention)
//   state       text: open, closed, opening, closing, stopped, fault...
//   open, close, stop, impulse   BUTTONS (push), refused unless "Allow commands"
//   light, partial, pedestrian   BUTTONS, only when the group has such a port
//
// The door is never a switch nor a commandable binary: a "turn everything
// off/on" (voice assistants, scenes on switches) must never reach a garage door.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
} from '@gladysassistant/integration-sdk';
import { NAMES, STATES } from './i18n.js';
import { PORT_TYPES as P } from './protocol.js';

export const EXTERNAL_ID_TYPE = 'bisecur';

/** Gladys `OPENING_SENSOR_STATE`: 0 is open, 1 is closed. */
export const OPENING_SENSOR_STATE = { OPEN: 0, CLOSE: 1 };

/** Port types that move a door or a gate (a group without one is not published). */
const DOOR_PORTS = [P.IMPULS, P.AUTO_CLOSE, P.UP, P.DOWN, P.HALF, P.WALK, P.OPEN_DOOR];
/** Port types of the main impulse, by preference: also the position feedback. */
const MAIN_PORTS = [P.IMPULS, P.AUTO_CLOSE, P.OPEN_DOOR];
/** Extra buttons: feature key -> port type. */
export const EXTRA_PORTS = { light: P.LIGHT, partial: P.HALF, pedestrian: P.WALK };

const sensor = (category, type, min, max) => ({
  category,
  type,
  min,
  max,
  read_only: true,
  has_feedback: false,
  keep_history: true,
});
const button = () => ({
  category: C.BUTTON,
  type: T.BUTTON.PUSH,
  min: 0,
  max: 1,
  read_only: false,
  has_feedback: false,
  keep_history: false,
});

export const isDoorGroup = (group) => group.ports.some((port) => DOOR_PORTS.includes(port.type));

const portOf = (group, type) => group.ports.find((port) => port.type === type)?.id;

/**
 * The ports a group uses: `main` (the impulse of the remote, undefined when
 * the group has none), `up` and `down` (dedicated directions), `feedback`
 * (the port read for the position) and the extra buttons. Up, down, partial
 * and pedestrian ports are never used as the impulse: Stop on an up/down
 * door would otherwise press "up".
 */
export function portsOf(group) {
  let main;
  for (const type of MAIN_PORTS) {
    main ??= portOf(group, type);
  }
  const up = portOf(group, P.UP);
  const down = portOf(group, P.DOWN);
  const feedback =
    main ?? up ?? down ?? group.ports.find((port) => DOOR_PORTS.includes(port.type))?.id;
  const extras = {};
  for (const [key, type] of Object.entries(EXTRA_PORTS)) {
    const id = portOf(group, type);
    if (id !== undefined && id !== main) extras[key] = id;
  }
  return { main, up, down, feedback, extras };
}

/** `[{ key, spec }]` of a group, in a stable order. */
export function featuresOf(group) {
  const { extras } = portsOf(group);
  return [
    { key: 'door', spec: sensor(C.OPENING_SENSOR, T.SENSOR.BINARY, 0, 1) },
    { key: 'state', spec: { ...sensor(C.TEXT, T.TEXT.TEXT, 0, 0), keep_history: false } },
    { key: 'open', spec: button() },
    { key: 'close', spec: button() },
    { key: 'stop', spec: button() },
    { key: 'impulse', spec: button() },
    ...Object.keys(EXTRA_PORTS)
      .filter((key) => extras[key] !== undefined)
      .map((key) => ({ key, spec: button() })),
  ];
}

export const platformIdOf = (mac, groupId) => `${mac.toLowerCase()}-${groupId}`;

/** The Gladys device of a group `{ id, name, ports }` of the gateway `mac`. */
export function buildDevice(gladys, mac, group, { language }) {
  const ids = gladys.externalIds(EXTERNAL_ID_TYPE, platformIdOf(mac, group.id));
  const names = NAMES[language] ?? NAMES.fr;
  return {
    name: String(group.name || `BiSecur ${group.id}`).slice(0, 100),
    external_id: ids.device,
    should_poll: false,
    features: featuresOf(group).map(({ key, spec }) => ({
      name: names[key],
      external_id: ids.feature(key),
      ...spec,
    })),
    params: [
      { name: 'BISECUR_GATEWAY_MAC', value: mac.toLowerCase() },
      { name: 'BISECUR_GROUP_ID', value: String(group.id) },
    ],
  };
}

/** `{ mac, groupId }` behind a device external id, or undefined. */
export function groupOf(gladys, externalId) {
  const prefix = gladys.externalIds(EXTERNAL_ID_TYPE, '').device;
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return undefined;
  }
  const match = externalId.slice(prefix.length).match(/^([0-9a-f]{12})-(\d{1,3})$/);
  return match ? { mac: match[1], groupId: Number(match[2]) } : undefined;
}

/** The text of the `state` feature of a tracked door. */
export function stateText(door, language) {
  const states = STATES[language] ?? STATES.fr;
  if (!door.online) return states.offline;
  if (door.feedback === false) return states.noFeedback;
  if (!door.status) return undefined;
  if (door.fault) return states.fault;
  if (door.status === 'stopped' && door.position !== undefined) {
    return `${states.stopped} (${door.position} %)`;
  }
  return states[door.status];
}

/**
 * featureKey -> state (`number` or `{ text }`) of a tracked door
 * `{ online, feedback, status, fault, position }`. A value not known is
 * skipped, never 0, never NaN.
 */
export function valuesOf(door, language) {
  const values = new Map();
  if (door.online && door.feedback !== false && door.status) {
    values.set(
      'door',
      door.status === 'closed' ? OPENING_SENSOR_STATE.CLOSE : OPENING_SENSOR_STATE.OPEN,
    );
  }
  const text = stateText(door, language);
  if (text) values.set('state', { text });
  return values;
}
