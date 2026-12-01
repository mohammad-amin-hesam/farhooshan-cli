# Farhooshan CLI

[![Release](https://img.shields.io/github/v/release/mohammad-amin-hesam/farhooshan-cli)](https://github.com/mohammad-amin-hesam/farhooshan-cli/releases) [راهنمای فارسی](README.fa.md)

Persian content from your terminal and from your AI agents: text to speech, reels, animated captions, Instagram carousels, transcription, logos, documents and every other tool of **[Farhooshan (farhooshan.ir)](https://www.farhooshan.ir)**.

- **One file, no dependencies.** Node.js 18.17 or newer.
- **Made for agents.** JSON output, exact exit codes, a ready [skill](skill/SKILL.md) and an [MCP server](docs/agents.md).
- **Price before payment.** `--quote` shows the credits, `--max-credits` never lets a call cost more.
- **Safe to retry.** Paid calls carry an idempotency key, so a lost connection never charges twice.

## Install

```bash
npm i -g https://www.farhooshan.ir/cli/farhooshan.tgz
farhooshan login
```

macOS and Linux without npm: `curl -fsSL https://www.farhooshan.ir/cli/install.sh | sh`

You need a [Farhooshan account](https://www.farhooshan.ir/login) with credits ([pricing](https://www.farhooshan.ir/pricing)). For servers and agents, make an API key in [API keys](https://www.farhooshan.ir/app/api) and set `FARHOOSHAN_API_KEY`.

## Use

```bash
# Persian text to speech
farhooshan voices --gender female
farhooshan tts script.txt --voice shirin --quote
farhooshan tts script.txt --voice shirin -o voice.mp3

# A reel from a script: voice, images, captions, music
farhooshan reel script.txt --music auto -o reel.mp4

# Animated captions on your own video (needs ffmpeg)
farhooshan caption video.mp4 -o captioned.mp4

# Instagram carousel, transcription
farhooshan carousel "پنج اشتباه در قهوه دم‌کردن" -o slides.zip
farhooshan transcribe meeting.mp3 -o meeting.docx

# Everything else: 700+ operations
farhooshan ops logo
farhooshan describe createLogoProject
farhooshan call createLogoProject --args @input.json
```

## For AI agents

```bash
farhooshan skill install      # the agent guide, for Claude Code
farhooshan mcp                # MCP server on stdio
```

Then just ask: "make a 40 second Persian reel about phone photography".

## Documentation

| | |
|---|---|
| [Command line](docs/cli.md) | every command, option and exit code |
| [HTTP API](docs/api.md) | keys, calls, errors, uploads, idempotency |
| [AI agents and MCP](docs/agents.md) | Claude Code, MCP clients, n8n |
| [Tools](docs/tools.md) | what you can make |
| [Persian documentation](https://www.farhooshan.ir/developers) | on farhooshan.ir, with a step-by-step [guide](https://www.farhooshan.ir/guide/api) |

## Versions

[Semantic versioning](https://semver.org). 1.x keeps commands, options, exit codes and the `/v1` API compatible. Every version stays at `https://www.farhooshan.ir/cli/<version>/` with SHA-256 checksums in [version.json](https://www.farhooshan.ir/cli/version.json). Changes: [CHANGELOG](CHANGELOG.md).

## Help

[Support](https://www.farhooshan.ir/contact) · [Security](SECURITY.md) · [License](LICENSE)
