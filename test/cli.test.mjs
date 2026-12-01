import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { readFileSync, mkdtempSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

import { apiError, EXIT, fileIn, mimeOf, newer, parseArgs, VERSION, safeName, stateOf, ticketsIn } from "../bin/farhooshan.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const bin = path.join(here, "..", "bin", "farhooshan.mjs")

function run(args, env = {}, input) {
  const home = mkdtempSync(path.join(tmpdir(), "fh-"))
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("FARHOOSHAN_")))
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [bin, ...args], { env: { ...clean, HOME: home, XDG_CONFIG_HOME: home, ...env } })
    let out = "", err = ""
    p.stdout.on("data", (d) => (out += d))
    p.stderr.on("data", (d) => (err += d))
    p.on("close", (code) => resolve({ code, out, err }))
    p.stdin.end(input ?? "")
  })
}

async function api(handler) {
  const seen = []
  const s = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks).toString()
    const r = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined }
    seen.push(r)
    const [status, body] = handler(r, seen.length)
    if (status === 0) return req.socket.destroy()
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body))
  })
  await new Promise((r) => s.listen(0, "127.0.0.1", r))
  return { seen, url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }
}

test("arguments", () => {
  assert.deepEqual(parseArgs(["tts", "a.txt", "--voice=x", "-o", "o.mp3", "--quote", "--", "--raw"]), { pos: ["tts", "a.txt", "--raw"], opt: { voice: "x", out: "o.mp3", quote: true } })
  assert.throws(() => parseArgs(["--voice"]), /needs a value/)
  assert.throws(() => parseArgs(["-z"]), /Unknown option/)
})

test("files of an answer", () => {
  assert.deepEqual(fileIn({ base64: "QQ==", fileName: "a.docx" }), { base64: "QQ==", name: "a.docx" })
  assert.equal(fileIn({ url: "https://x/y.mp3" }).url, "https://x/y.mp3")
  assert.equal(fileIn({ a: { b: [{ u: "z" }] } }, "a.b.0.u").url, "z")
  assert.equal(fileIn({ id: 1 }), null)
  assert.equal(ticketsIn({ uploads: [{ upload: { uploadUrl: "1" } }, { upload: { uploadUrl: "2" } }] }).length, 2)
})

test("a server-given name never leaves the folder", () => {
  assert.equal(safeName("../../etc/passwd", "f"), "passwd")
  assert.equal(safeName("..\\..\\evil.exe", "f"), "evil.exe")
  assert.equal(safeName("..", "f"), "f")
  assert.equal(mimeOf("A.MP3"), "audio/mpeg")
})

test("versions", () => {
  assert.deepEqual([newer("1.0.1", "1.0.0"), newer("1.10.0", "1.9.9"), newer("1.0.0", "1.0.0"), newer("0.9.9", "1.0.0")], [true, true, false, false])
  assert.equal(JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8")).version, VERSION)
})

test("update refuses a file with a wrong checksum", async () => {
  const s = await api((r) => [200, r.url.endsWith("version.json") ? { version: "99.0.0", files: { mjs: { url: `${s.url}/x`, sha256: "0" }, tgz: { url: "t" } } } : { evil: 1 }])
  const before = readFileSync(bin)
  const r = await run(["update"], { FARHOOSHAN_SITE_URL: s.url })
  s.close()
  assert.equal(r.code, 1)
  assert.ok(readFileSync(bin).equals(before))
})

test("states and exit codes", () => {
  assert.deepEqual(["READY", "FAILED", "AWAITING_CONFIRM", "RUNNING"].map((status) => stateOf({ status }, "status")), ["done", "failed", "stop", "busy"])
  assert.equal(apiError({ code: "INSUFFICIENT_CREDITS", message: "x" }, 402).exit, EXIT.credits)
})

test("no key → exit 3, and nothing is sent", async () => {
  const s = await api(() => [200, {}])
  const r = await run(["whoami"], { FARHOOSHAN_API_URL: s.url })
  s.close()
  assert.equal(r.code, 3)
  assert.equal(s.seen.length, 0)
})

test("a lost connection repeats a paid call with the SAME idempotency key", async () => {
  const s = await api((_r, n) => (n === 1 ? [0] : [200, { data: { id: "1" } }]))
  const r = await run(["call", "createX", "--args", "{}"], { FARHOOSHAN_API_URL: s.url, FARHOOSHAN_API_KEY: "k" })
  s.close()
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(JSON.parse(r.out), { id: "1" })
  assert.equal(s.seen.length, 2)
  assert.ok(s.seen[0].headers["idempotency-key"])
  assert.equal(s.seen[0].headers["idempotency-key"], s.seen[1].headers["idempotency-key"])
})

const khoshkhan = (r) => {
  if (r.url.endsWith("khoshkhanConfig")) return [200, { data: { defaultQuality: "natural", voices: [{ key: "v", name: "v", qualities: ["natural"] }] } }]
  if (r.url.endsWith("khoshkhanPreview")) return [200, { data: { quotes: [{ quality: "natural", credits: 6 }], chars: 4, text: "x" } }]
  return [500, { error: { code: "X", message: "must not be called" } }]
}

test("--max-credits stops before the paid call; --quote never pays", async () => {
  const s = await api(khoshkhan)
  const env = { FARHOOSHAN_API_URL: s.url, FARHOOSHAN_API_KEY: "k" }
  const a = await run(["tts", "--text", "سلام", "--max-credits", "5"], env)
  const b = await run(["tts", "--text", "سلام", "--quote"], env)
  s.close()
  assert.equal(a.code, 5)
  assert.equal(b.code, 0)
  assert.equal(JSON.parse(b.out).credits, 6)
  assert.ok(!s.seen.some((x) => x.url.includes("createKhoshkhanJob")))
})

test("bad input is a usage error with JSON on stderr", async () => {
  for (const args of [["nope"], ["call", "x", "--args", "{"], ["tts", "missing.txt"], ["constructor"]]) {
    const r = await run(args, { FARHOOSHAN_API_KEY: "k", FARHOOSHAN_API_URL: "http://127.0.0.1:9" })
    assert.equal(r.code, 2, args.join(" "))
    assert.ok(JSON.parse(r.err).error.message)
  }
})
