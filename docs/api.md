# HTTP API

Base URL `https://api.farhooshan.ir/v1`. Everything a user can do on [farhooshan.ir](https://www.farhooshan.ir), with one key. Persian: [API فرهوشان](https://www.farhooshan.ir/developers#api).

## Key

Make one in [API keys](https://www.farhooshan.ir/app/api) and send it with every call:

    Authorization: Bearer fh_...

A key spends the credits of its owner, so keep it like a password. It cannot sign in to the account, make other keys or delete the account. Remove it on the same page; it stops at once.

## Endpoints

| | |
|---|---|
| `GET /me` | owner and credits |
| `GET /operations?search=&tool=&kind=` | find an operation (no key needed) |
| `GET /operations/{name}` | its exact arguments as JSON Schema (no key needed) |
| `GET /openapi.json` | OpenAPI 3.1 of everything (no key needed) |
| `POST /ops/{name}` | run it: `{ "args": {...}, "fields": "id status" }` |
| `POST /mcp` | [MCP](agents.md) |
| `DELETE /token` | end this key |

`fields` is optional (a GraphQL selection); without it every field comes back.

## Example: text to speech

```bash
call() {
  curl -s -X POST "https://api.farhooshan.ir/v1/ops/$1" \
    -H "Authorization: Bearer $FARHOOSHAN_API_KEY" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: $(uuidgen)" -d "$2"
}

# 1. price
call khoshkhanPreview '{"args":{"input":{"text":"سلام دنیا"}},"fields":"quotes { quality credits }"}'
# 2. make, with the price you saw (it is refused, not charged, if the price changed)
call createKhoshkhanJob '{"args":{"input":{"text":"سلام دنیا","voiceKey":"shirin","quality":"natural","style":"narration","confirmCredits":6}},"fields":"id"}'
# 3. poll every few seconds until READY or FAILED
call khoshkhanJob '{"args":{"id":"JOB_ID"},"fields":"status progress errorMessage"}'
# 4. download
call khoshkhanDownloadUrl '{"args":{"input":{"id":"JOB_ID","format":"MP3"}}}'
```

Every tool has the same shape: `...Config` and `...Quote` / `...Preview`, `create...` / `start...`, a status query, and `...Docx` / `...DownloadUrl` / `export...` for files.

## Uploads

Call the tool's upload operation, `PUT` the bytes to `uploadUrl` with exactly the returned `headers`, then call its `finalize...`.

## Idempotency

Send `Idempotency-Key` with mutations. Repeating the same call with the same key within 24 hours returns the first answer (`Idempotent-Replayed: true`) instead of doing the work again.

## Errors

    { "error": { "code": "INSUFFICIENT_CREDITS", "message": "..." } }

| HTTP | Code |
|---|---|
| 400 | `BAD_USER_INPUT` and tool errors |
| 401 | `UNAUTHENTICATED` |
| 402 | `INSUFFICIENT_CREDITS` |
| 403 | `FORBIDDEN`, `ACCOUNT_BLOCKED` |
| 404 | `NOT_FOUND` |
| 409 | `PRICE_CHANGED`, `CONFLICT` |
| 429 | `RATE_LIMITED` (see `Retry-After`) |
| 503 | `AI_UNAVAILABLE`, `GENERATION_PAUSED` |

A failed job gives its credits back by the same [rules as the site](https://www.farhooshan.ir/guide/wallet/refund).
