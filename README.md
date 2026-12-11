# Hörmann BiSecur for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration for
Hörmann garage doors and gates, through the **BiSecur gateway**, over the
local network (TCP port 4000), without the Hörmann cloud.

> Developed without the hardware: feedback welcome. The integration follows
> the gateway protocol documented by the community, and is tested against a
> simulated gateway and against frames captured on real gateways.

## What it does

- One Gladys device per door (a "group" of the BiSecur app): door opening
  sensor and door state (open, closed, opening, closing, stopped part way with
  its position, drive fault, no position feedback, gateway unreachable).
- **Open**, **Close**, **Stop** and **Impulse** buttons, plus **Light**,
  **Partial opening** and **Pedestrian opening** when the door has these
  channels. All refused until you turn on **Allow commands** (off by default:
  a garage door can hurt someone or let someone in).
- The gateway only sends an impulse (open, stop, close, stop): Open, Close and
  Stop read the door right before sending and only send when the impulse does
  what was asked. Impulse always acts like the remote.
- Faster reading (every 3 s) while a door moves.
- Scene trigger **Garage door open too long** (5 minutes to 4 hours, once per
  opening) and scene action **Open, close or stop a garage door**.
- Dashboard widget **Garage door**: state and since when, position, Open,
  Stop and Close buttons with a confirmation.
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1 or later.
- A Hörmann BiSecur gateway on the same network as Gladys, its IP address, and
  a gateway user with its password (created in the BiSecur app). The gateway
  MAC address is optional: the integration reads it from the gateway's
  answers.

## Installation

In Gladys: **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-bisecur`. Fill in the configuration, then add
your doors from the **Discovery** tab. The full guide is in
[docs/en.md](docs/en.md) (also in [French](docs/fr.md), [German](docs/de.md)
and [Spanish](docs/es.md)).

## Limits

- No automatic search: the gateway answers a UDP broadcast that the isolated
  container does not see. Enter its address.
- Doors paired by copying a remote often give no position feedback: only
  Impulse is sent to them (the drive answers PORT_ERROR, the door still moves).
- The gateway resets fast clients: requests are queued and spaced, one
  connection, session kept and renewed, LOGOUT on shutdown.
- Never expose the gateway to the Internet: its security is weak (see the
  SEC Consult study linked by halacs/BiSecur).

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake BiSecur gateway
(`test/helpers/fakeGateway.js`, a real TCP server on 127.0.0.1). The codec is
checked against frames captured on real gateways
(`test/fixtures/real-frames.json`, MAC anonymized). Project rules:
[CLAUDE.md](CLAUDE.md). Versions are published by the Release workflow.

## Credits

The protocol was reverse-engineered and documented by others; no code is
copied:

- [halacs/BiSecur](https://github.com/halacs/BiSecur) (MIT), Gábor Nyíri: its
  `docs/PROTOCOL.md` (frames, error codes, session behaviour, transition
  format) and Home Assistant bridge.
- [bisdk/sdk](https://github.com/bisdk/sdk) (MIT), Thomas Letsch and Stefan
  Wärting: the frames captured on real gateways used as test fixtures.
- [skelsec/pysecur3](https://github.com/skelsec/pysecur3), the first
  description of the MCP protocol, and
  [smar000/bisecur2mqtt](https://github.com/smar000/bisecur2mqtt).
- Cover: the Hörmann logo, public domain on
  [Wikimedia Commons](<https://commons.wikimedia.org/wiki/File:H%C3%B6rmann_(T%C3%BCrenhersteller)_logo.svg>).
- Built from the official
  [Gladys integration template](https://github.com/GladysAssistant/integration-template-js).

Not affiliated with Hörmann. Hörmann and BiSecur are trademarks of their owner.

## License

[Apache-2.0](LICENSE)
