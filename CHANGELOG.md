# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-11

### Added

- Hörmann garage doors and gates through the BiSecur gateway, over the local
  network: one device per door with an opening sensor and the door state
  (open, closed, opening, closing, stopped part way, drive fault, no position
  feedback).
- Open, Close, Stop and Impulse buttons (plus Light, Partial and Pedestrian
  opening when the door has them), off until "Allow commands" is turned on;
  Open, Close and Stop read the door first and only send a safe impulse.
- Faster reading while a door moves.
- Scene trigger "Garage door open too long", scene action "Open, close or stop
  a garage door", dashboard widget "Garage door".
- "Test the connection" action: gateway MAC and doors of the user.
- English, French, German and Spanish texts and documentation.

[Unreleased]: https://github.com/guim31/gladys-bisecur/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-bisecur/releases/tag/v1.0.0
