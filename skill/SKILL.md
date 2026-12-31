---
name: farhooshan
description: Make Persian content with the user's Farhooshan account (farhooshan.ir) - text to speech, reels and videos, animated captions, Instagram carousels, transcription, logos, banners, product photos, documents (Word, PowerPoint) and more. Use when the user wants Persian voice-over, a Persian reel or clip, a carousel, subtitles, or any Farhooshan tool.
---

# Farhooshan

Everything on farhooshan.ir is available through the `farhooshan` command, paid with the user's credit wallet.

## Setup

- Installed? `farhooshan --version`. If not: `npm i -g farhooshan` (Node 18.17+).
- Signed in? `farhooshan whoami`. If not (exit 3): ask the user to run `farhooshan login`, or to set `FARHOOSHAN_API_KEY` in the environment. Never ask for a key in the chat and never print one.

## Rules

1. **Price first.** Credits are the user's money. Run with `--quote`, tell the user the price, then run with `--max-credits <that price>`. If the user already gave a budget, stay inside it without asking again.
2. Output is JSON on stdout; progress and errors are on stderr. Branch on the exit code: 2 usage, 3 sign in, 4 not enough credits (`farhooshan buy` gives a payment link for the user), 5 price, 6 the job failed (failed work is refunded by the site), 7 still running (use the `wait` command of the hint; do not start again), 8 network.
3. Never re-run a paid command because it was slow. Look at the id in the error and `wait`.
4. Write Persian text the way it should be read: half-spaces (می‌شود), full sentences, Persian punctuation. Show the user the script before a paid run when they did not write it themselves.
5. A saved link expires in about an hour: download with `-o` right away.

## The common jobs

```bash
farhooshan voices --gender female            # keys, hints, qualities, styles
farhooshan tts script.txt --voice <key> --quote
farhooshan tts script.txt --voice <key> --max-credits 6 -o voice.mp3     # .wav and .srt work too
farhooshan tts line.txt --voice farhad --style shout -o shout.wav         # shout|rage|pain|whisper, or --direction "drunk and laughing"

farhooshan reel script.txt --quote
farhooshan reel script.txt --voice <key> --image-style cinematic-dark --music auto --max-credits 12 -o reel.mp4

farhooshan caption video.mp4 --quote
farhooshan caption video.mp4 --max-credits 5 -o captioned.mp4            # needs ffmpeg

farhooshan carousel "موضوع" --slides 8 --max-credits 2 -o slides.zip
farhooshan transcribe meeting.mp3 --max-credits 10 -o meeting.docx       # .txt .srt .vtt .docx
```

`reel` takes any field of its script with `--args '{"look":{"captionStyle":"word","accent":"#22c55e"}}'`; see `farhooshan describe createScriptClip`.

### A good Persian reel

- 60 to 120 words for 30 to 50 seconds. One idea.
- First sentence is the hook: a result, a mistake, or a question, under 10 words. No greeting, no introduction.
- Short spoken sentences, one per scene. Last sentence asks for exactly one action (save, send, comment one word); put the same thing in `--cta`.
- Choose the voice for the audience (listen to `sample` in `voices`): energetic for ads, calm for teaching.

## Everything else

There are 700+ operations; find and run any of them:

```bash
farhooshan tools                              # tools and prices
farhooshan ops logo                           # search by words; --tool <slug>, --kind mutation
farhooshan describe createLogoProject         # exact JSON schema of the arguments
farhooshan call createLogoProject --args @in.json
farhooshan wait logoProject --args '{"id":"..."}'
farhooshan call tarhPlanDocx --args '{"id":"..."}' -o plan.docx
```

How tools are shaped:

- `<tool>Config` = options and prices. `...Quote` / `...Preview` = the price of this input.
- `create...` / `start...` = the paid step. Pass the price you were shown in `confirmCredits` or `expectedCredits`: if it changed you get `PRICE_CHANGED` and nothing is charged.
- The read query with the same noun = status (`READY` / `FAILED`) and results.
- `...Docx`, `...Xlsx`, `...Pptx`, `...DownloadUrl`, `export...` = files; save with `-o`.
- An answer with `preview` or `locked` true is a free sample made because credits were short: `unlock...` pays for the full one.
- Files going in: `farhooshan upload <operation> file.jpg --args '{"input":{"kind":"VITRIN_PHOTO"}}'`, then the operation's `finalize...` (or pass the returned `key`).

Always `describe` before the first `call` of an operation; do not guess field names.

## MCP

`farhooshan mcp` is the same thing as an MCP server on stdio: search_operations, describe_operation, call_operation, wait_for, upload_files, download_file, save_operation_file. Remote (no local files): `https://api.farhooshan.ir/v1/mcp` with `Authorization: Bearer <key>`.
