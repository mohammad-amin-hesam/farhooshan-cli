# Changelog

## 1.1.0 - 2026-12-30

- `tts --style shout|rage|pain|whisper`: acting styles for games and drama (quality `natural`)
- `tts --direction "drunk and laughing"`: your own note for the delivery (quality `natural`, max 200 characters)
- English and other languages are read as written, not translated; `--language text` forces it for any script (Arabic, Urdu, ...)
- an unknown or unsupported style is refused before anything is charged

## 1.0.1 - 2026-12-01

- on npm: `npm i -g farhooshan`, or `npx farhooshan` without installing
- `update` installs from npm

## 1.0.0 - 2026-12-01

First stable version.

- `tts`, `reel`, `caption`, `carousel`, `transcribe`, `render`, `voices`, `tools`, `buy`
- every operation of [farhooshan.ir](https://www.farhooshan.ir): `ops`, `describe`, `call`, `wait`, `upload`, `download`
- sign in with the browser or an API key
- agent skill and MCP server (stdio and remote)
- `update` with checksum verification
