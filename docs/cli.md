# Command line

`farhooshan help` prints the short version of this page. Persian: [راهنمای خط فرمان](https://www.farhooshan.ir/guide/api/cli).

## Sign in

| Command | |
|---|---|
| `farhooshan login` | shows a code; approve it on [farhooshan.ir](https://www.farhooshan.ir/app/cli) |
| `farhooshan login --key -` | reads an API key from stdin and keeps it on this device |
| `farhooshan whoami` | account and credits |
| `farhooshan logout` | ends this device's access |

`FARHOOSHAN_API_KEY` wins over a saved login. The login is kept in `~/.config/farhooshan/credentials.json`, readable only by you.

## Make

Every paid command takes `--quote` (price only, nothing is charged), `--max-credits N`, `-o FILE`, `--wait` and `--timeout SEC`.

| Command | Options |
|---|---|
| `tts <file\|-\|text>` | `--voice --quality --style --direction --language auto\|text --speed --pause --music --title --format`; `-o` takes `.mp3 .wav .srt`. Styles `shout rage pain whisper` and `--direction` need a voice of quality `natural` |
| `reel <file\|-\|text>` | `--voice --style --image-style --caption --aspect --music --site --cta --handle --args JSON --no-render` |
| `caption <video>` | `--audio FILE` (otherwise ffmpeg extracts it) |
| `render <clipId>` | the MP4 of a clip you edited |
| `carousel <topic\|file>` | `--url --slides --tone --template --images --image-style --aspect --args JSON` |
| `transcribe <file>` | `--mode --raw`; `-o` takes `.txt .srt .vtt .docx` |
| `voices` | `--gender --category` |
| `tools` | tools and prices |
| `buy [package\|credits]` | packages, or a payment link |

## Every other operation

```bash
farhooshan ops [words] [--tool SLUG] [--kind query|mutation]
farhooshan describe <operation>
farhooshan call <operation> --args '{"...": 1}' [--fields "id status"] [--idempotency-key KEY] [-o FILE] [--pick path.to.url]
farhooshan wait <query> --args '{"id":"..."}' [--field status] [--until A,B] [--interval SEC] [-o FILE]
farhooshan upload <operation> <files...> --args '{...}'
farhooshan download <url> -o FILE
```

`--args` takes JSON, `@file.json` or `-` (stdin).

## Output and exit codes

JSON on stdout when it is not a terminal (or with `--json`); progress and errors on stderr.

| Code | Meaning |
|---|---|
| 0 | done |
| 1 | error |
| 2 | wrong usage or input |
| 3 | not signed in |
| 4 | not enough credits |
| 5 | price changed, or above `--max-credits` |
| 6 | the job failed |
| 7 | still running at `--timeout`; continue with `wait` |
| 8 | network |

## Update

`farhooshan update` (or `--check`).
