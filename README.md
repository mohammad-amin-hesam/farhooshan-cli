# Farhooshan CLI

[![npm](https://img.shields.io/npm/v/farhooshan)](https://www.npmjs.com/package/farhooshan) [![Release](https://img.shields.io/github/v/release/mohammad-amin-hesam/farhooshan-cli)](https://github.com/mohammad-amin-hesam/farhooshan-cli/releases) [راهنمای فارسی](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/README.fa.md)

Persian content from your terminal and from your AI agents: text to speech, reels, animated captions, Instagram carousels, transcription, logos, documents and every other tool of **[Farhooshan (farhooshan.ir)](https://www.farhooshan.ir)**.

- **One file, no dependencies.** Node.js 18.17 or newer.
- **Made for agents.** JSON output, exact exit codes, a ready [skill](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/skill/SKILL.md) and an [MCP server](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/agents.md).
- **Price before payment.** `--quote` shows the credits, `--max-credits` never lets a call cost more.
- **Safe to retry.** Paid calls carry an idempotency key, so a lost connection never charges twice.

## Install

```bash
npm i -g farhooshan
farhooshan login
```

Without installing: `npx farhooshan help`. macOS and Linux without npm: `curl -fsSL https://www.farhooshan.ir/cli/install.sh | sh`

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

## What you can make

| | |
|---|---|
| Persian text to speech | [Khoshkhan](https://www.farhooshan.ir/khoshkhan) |
| Reels, captions and video | [Clipyar](https://www.farhooshan.ir/clipyar) |
| Instagram carousels | [PostLoop](https://www.farhooshan.ir/postloop) |
| Speech to text | [Sedanevis](https://www.farhooshan.ir/sedanevis) |
| Product photos | [Vitrin](https://www.farhooshan.ir/vitrin) |
| Logos | [Logoyar](https://www.farhooshan.ir/logoyar) |

All tools: [docs/tools.md](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/tools.md).

## For AI agents

```bash
farhooshan skill install      # the agent guide, for Claude Code
farhooshan mcp                # MCP server on stdio
```

MCP clients, nothing to install:

```json
{ "mcpServers": { "farhooshan": { "command": "npx", "args": ["-y", "farhooshan", "mcp"] } } }
```

Then just ask: "make a 40 second Persian reel about phone photography".

## Documentation

| | |
|---|---|
| [Command line](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/cli.md) | every command, option and exit code |
| [HTTP API](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/api.md) | keys, calls, errors, uploads, idempotency |
| [AI agents and MCP](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/agents.md) | Claude Code, MCP clients, n8n |
| [Tools](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/docs/tools.md) | what you can make |
| [Persian documentation](https://www.farhooshan.ir/developers) | on farhooshan.ir, with a step-by-step [guide](https://www.farhooshan.ir/guide/api) |

## Versions

[Semantic versioning](https://semver.org). 1.x keeps commands, options, exit codes and the `/v1` API compatible. Every version stays at `https://www.farhooshan.ir/cli/<version>/` with SHA-256 checksums in [version.json](https://www.farhooshan.ir/cli/version.json). Changes: [CHANGELOG](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/CHANGELOG.md).

## Help

[Support](https://www.farhooshan.ir/contact) · [Security](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/SECURITY.md) · [License](https://github.com/mohammad-amin-hesam/farhooshan-cli/blob/main/LICENSE)
