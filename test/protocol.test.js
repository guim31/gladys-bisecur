// -----------------------------------------------------------------------------
// The codec against frames captured on real gateways (test/fixtures/real-frames.json).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  COMMANDS,
  createFrameReader,
  decodeFrame,
  encodeFrame,
  loginPayload,
  normalizeMac,
  parseGroups,
  parseLogin,
  parseTransition,
  setStatePayload,
} from '../src/protocol.js';

const { frames } = JSON.parse(
  await readFile(new URL('./fixtures/real-frames.json', import.meta.url), 'utf8'),
);

const reencode = (frame) =>
  encodeFrame({
    ...frame,
    command: frame.command | (frame.response ? 0x80 : 0),
  });

test('every captured frame decodes, and encodes back to the same text', () => {
  for (const [name, text] of Object.entries(frames)) {
    assert.equal(reencode(decodeFrame(text)), text, name);
  }
});

test('requests are encoded as the official app sends them', () => {
  const src = '000000000000';
  const dst = '5410EC0A0B0C';
  assert.equal(encodeFrame({ src, dst, command: COMMANDS.GET_NAME }), frames.get_name_request);
  assert.equal(
    encodeFrame({
      src,
      dst,
      command: COMMANDS.LOGIN,
      payload: loginPayload('thomas', 'aaabbbccc'),
    }),
    frames.login_request,
  );
  assert.equal(
    encodeFrame({
      src: '000000000006',
      dst,
      token: 0x302b7d75,
      command: COMMANDS.SET_STATE,
      payload: setStatePayload(0),
    }),
    frames.set_state_request,
  );
});

test('answers: login, name, error, groups', () => {
  const login = decodeFrame(frames.login_response);
  assert.equal(login.command, COMMANDS.LOGIN);
  assert.equal(login.response, true);
  assert.deepEqual(parseLogin(login.payload), { userId: 1, token: 0x302b7d75 });

  assert.equal(decodeFrame(frames.get_name_response).payload.toString(), 'BiSecur Gateway');

  const error = decodeFrame(frames.error_permission_denied);
  assert.equal(error.command, COMMANDS.ERROR);
  assert.equal(error.payload[0], 12);

  const groups = decodeFrame(frames.get_groups_response);
  assert.deepEqual(parseGroups(groups.payload), [
    { id: 0, name: 'Garage', ports: [{ id: 0, type: 1 }] },
  ]);
});

test('the transition says where the door is and where it goes', () => {
  const read = (name) => parseTransition(decodeFrame(frames[name]).payload);
  assert.deepEqual(read('transition_closed'), {
    status: 'closed',
    position: 0,
    target: 0,
    fault: false,
    halfOpen: false,
  });
  assert.equal(read('transition_open').status, 'open');
  assert.equal(read('transition_open').position, 100);
  assert.deepEqual(
    [read('transition_opening').status, read('transition_opening').position],
    ['opening', 11],
  );
  assert.deepEqual(
    [read('transition_closing').status, read('transition_closing').position],
    ['closing', 92],
  );
  // Without HCP bits: the position decides.
  const bare = (position, target, drive = 0) =>
    parseTransition(Buffer.from([position, target, 0, drive, 1, 8, 0, 0])).status;
  assert.equal(bare(0, 0), 'closed');
  assert.equal(bare(200, 200), 'open');
  assert.equal(bare(80, 80), 'stopped');
  assert.equal(bare(80, 200, 10), 'opening');
  assert.equal(bare(80, 0, 10), 'closing');
  // A drive time runs while the end bit still says closed: moving.
  assert.equal(parseTransition(Buffer.from([0, 0, 0, 6, 1, 8, 0x02, 0x02])).status, 'opening');
  // Error flag.
  assert.equal(parseTransition(Buffer.from([0, 0, 0x80, 0, 1, 8, 2, 2])).fault, true);
});

test('corrupted frames are refused', () => {
  const text = frames.login_response;
  assert.throws(() => decodeFrame(`${text.slice(0, -2)}00`), /checksum/);
  const mcpBroken = `${text.slice(0, 30)}${text[30] === '0' ? '1' : '0'}${text.slice(31)}`;
  assert.throws(() => decodeFrame(mcpBroken));
  assert.throws(() => decodeFrame('hello'), /not a BiSecur frame/);
  assert.throws(() => parseGroups(Buffer.from('{oops')), /not JSON/);
  assert.throws(() => parseTransition(Buffer.from([1, 2])), /too short/);
});

test('the stream reader cuts frames at their length, across chunks', () => {
  const reader = createFrameReader();
  const both = frames.login_response + frames.transition_open;
  assert.deepEqual(reader.push(both.slice(0, 20)), []);
  assert.deepEqual(reader.push(both.slice(20, 60)), [frames.login_response]);
  assert.deepEqual(reader.push(both.slice(60)), [frames.transition_open]);
  assert.throws(() => reader.push('<html>not a gateway at all</html>'));
});

test('MAC addresses are accepted with or without separators', () => {
  assert.equal(normalizeMac('54:10:ec:0a:0b:0c'), '5410EC0A0B0C');
  assert.equal(normalizeMac('5410-EC0A-0B0C'), '5410EC0A0B0C');
  assert.equal(normalizeMac(' 5410ec0a0b0c '), '5410EC0A0B0C');
  assert.equal(normalizeMac('54:10:ec'), undefined);
  assert.equal(normalizeMac(''), undefined);
});
