// -----------------------------------------------------------------------------
// Configuration: DEFAULT_CONFIG mirrors the manifest defaults
// (test/manifest.test.js keeps them in sync), normalizeConfig never throws.
// -----------------------------------------------------------------------------

import { parseAddress } from './gateway.js';
import { normalizeMac } from './protocol.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/** Seconds between two readings of a door (the gateway wants 2 s at least). */
export const POLL_INTERVAL = { min: 5, max: 3600 };

export const DEFAULT_CONFIG = {
  host: '',
  mac: '',
  username: '',
  password: '',
  poll_interval: 15,
  allow_commands: false,
  language: 'fr',
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @returns {{ address: { host: string, port: number } | undefined, mac: string | undefined,
 *   macInvalid: boolean, username: string, password: string, pollIntervalMs: number,
 *   allowCommands: boolean, language: string }}
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG, ...(raw ?? {}) };
  let seconds = Number(config.poll_interval);
  if (!Number.isFinite(seconds)) {
    seconds = DEFAULT_CONFIG.poll_interval;
  }
  seconds = Math.min(POLL_INTERVAL.max, Math.max(POLL_INTERVAL.min, Math.round(seconds)));
  const macText = text(config.mac);
  const mac = normalizeMac(macText);
  return {
    address: parseAddress(text(config.host)),
    mac,
    macInvalid: Boolean(macText) && !mac,
    username: text(config.username),
    // A password may begin or end with a space: kept as typed.
    password: typeof config.password === 'string' ? config.password : '',
    pollIntervalMs: seconds * 1000,
    allowCommands: config.allow_commands === true || config.allow_commands === 'true',
    language: LANGUAGES.includes(config.language) ? config.language : DEFAULT_CONFIG.language,
  };
}

/** The first missing setting: 'host', 'mac', 'credentials', or undefined when complete. */
export function missingSetting(config) {
  if (!config.address) return 'host';
  if (config.macInvalid) return 'mac';
  if (!config.username || !config.password) return 'credentials';
  return undefined;
}
