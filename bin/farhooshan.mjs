#!/usr/bin/env node
// Farhooshan CLI. One file, no dependencies, Node >= 18.17. Docs: https://farhooshan.ir/developers
import { spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { createReadStream, createWriteStream, existsSync, realpathSync } from "node:fs"
import { chmod, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { homedir, hostname, tmpdir } from "node:os"
import path from "node:path"
import { createInterface } from "node:readline"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

export const VERSION = "1.1.0"
const API = (process.env.FARHOOSHAN_API_URL || "https://api.farhooshan.ir").replace(/\/+$/, "")
const SITE = (process.env.FARHOOSHAN_SITE_URL || "https://www.farhooshan.ir").replace(/\/+$/, "")
const CONFIG = path.join(
  process.env.XDG_CONFIG_HOME || (process.platform === "win32" && process.env.APPDATA) || path.join(homedir(), ".config"),
  "farhooshan",
  "credentials.json"
)

/** Exit codes scripts and agents can branch on. */
export const EXIT = { ok: 0, error: 1, usage: 2, auth: 3, credits: 4, price: 5, failed: 6, timeout: 7, network: 8 }

export class CliError extends Error {
  constructor(message, { code = "ERROR", exit = EXIT.error, ...extra } = {}) {
    super(message)
    Object.assign(this, { code, exit, extra })
  }
}
const usage = (m) => new CliError(m, { code: "USAGE", exit: EXIT.usage })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const note = (s) => process.stderr.write(`${s}\n`)

// ───────────── arguments ─────────────

const SHORT = { o: "out", h: "help", v: "version" }
const BOOL = new Set(["help", "version", "json", "wait", "quote", "yes", "no-render", "no-browser", "raw", "project", "check"])

/** `--k v`, `--k=v`, `-o v`, `--flag`; `--` ends options; everything else is positional. */
export function parseArgs(argv) {
  const pos = []
  const opt = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--") {
      pos.push(...argv.slice(i + 1))
      break
    }
    if (a === "-" || !a.startsWith("-")) {
      pos.push(a)
      continue
    }
    let key, val
    if (a.startsWith("--")) {
      const eq = a.indexOf("=")
      key = eq > 0 ? a.slice(2, eq) : a.slice(2)
      val = eq > 0 ? a.slice(eq + 1) : undefined
    } else {
      key = SHORT[a.slice(1)]
      if (!key) throw usage(`Unknown option ${a}`)
    }
    if (BOOL.has(key)) opt[key] = val === undefined ? true : val !== "false"
    else {
      if (val === undefined) val = argv[++i]
      if (val === undefined) throw usage(`--${key} needs a value`)
      opt[key] = val
    }
  }
  return { pos, opt }
}

function num(opt, key, def) {
  if (opt[key] === undefined) return def
  const n = Number(opt[key])
  if (!Number.isFinite(n)) throw usage(`--${key} must be a number`)
  return n
}

async function readStdin() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  return Buffer.concat(chunks).toString("utf8")
}

/** A file path, `-` for stdin, or the text itself. */
async function textFrom(arg, opt) {
  if (opt.text !== undefined) return opt.text
  if (arg === "-" || (arg === undefined && !process.stdin.isTTY)) return readStdin()
  if (arg === undefined) throw usage("Give a text file, - for stdin, or --text \"...\"")
  if (existsSync(arg)) return readFile(arg, "utf8")
  if (/\.(txt|md|text)$/i.test(arg)) throw usage(`File not found: ${arg}`)
  return arg
}

async function jsonFrom(v) {
  if (v === undefined) return {}
  const raw = v === "-" ? await readStdin() : v.startsWith("@") ? await readFile(v.slice(1), "utf8") : v
  let out
  try {
    out = JSON.parse(raw.replace(/^﻿/, ""))
  } catch (e) {
    throw usage(`Invalid JSON in --args: ${e.message}`)
  }
  if (!out || typeof out !== "object" || Array.isArray(out)) throw usage("--args must be a JSON object")
  return out
}

// ───────────── credentials ─────────────

async function loadToken() {
  if (process.env.FARHOOSHAN_API_KEY) return process.env.FARHOOSHAN_API_KEY.trim()
  try {
    const c = JSON.parse(await readFile(CONFIG, "utf8"))
    // A token is only ever sent to the server it was made on.
    return c.api === API ? c.token : null
  } catch {
    return null
  }
}

async function saveToken(token, name) {
  await mkdir(path.dirname(CONFIG), { recursive: true, mode: 0o700 })
  const tmp = `${CONFIG}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify({ api: API, token, name }, null, 2), { mode: 0o600 })
  await rename(tmp, CONFIG)
  await chmod(CONFIG, 0o600).catch(() => {})
}

// ───────────── HTTP ─────────────

const EXIT_BY_CODE = { UNAUTHENTICATED: EXIT.auth, ACCOUNT_BLOCKED: EXIT.auth, INSUFFICIENT_CREDITS: EXIT.credits, PRICE_CHANGED: EXIT.price }
const HINT = {
  UNAUTHENTICATED: "Run `farhooshan login`, or set FARHOOSHAN_API_KEY.",
  INSUFFICIENT_CREDITS: `Buy credits: ${SITE}/pricing`,
  PRICE_CHANGED: "Get the price again (--quote) and retry.",
}

export function apiError(e, status) {
  const { code = `HTTP_${status}`, message = `HTTP ${status}`, ...extra } = e ?? {}
  return new CliError(message, { code, exit: EXIT_BY_CODE[code] ?? EXIT.error, ...extra, ...(HINT[code] ? { hint: HINT[code] } : {}) })
}

/** Retries what is safe to retry: lost connections, 429 and 5xx gateways; a mutation keeps its Idempotency-Key. */
async function request(method, url, { body, auth = true, key, timeoutMs = 300_000, retries = 5, retryNet = true } = {}) {
  const token = auth ? await loadToken() : null
  if (auth && !token) throw apiError({ code: "UNAUTHENTICATED", message: "Not signed in." }, 401)
  for (let attempt = 0; ; attempt++) {
    let res
    try {
      res = await fetch(`${API}${url}`, {
        method,
        headers: {
          accept: "application/json",
          "user-agent": `farhooshan-cli/${VERSION}`,
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(key ? { "idempotency-key": key } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      if (retryNet && attempt < retries) {
        await sleep(Math.min(15_000, 1000 * 2 ** attempt))
        continue
      }
      throw new CliError(`Cannot reach ${API}: ${e.cause?.code ?? e.message}`, { code: "NETWORK", exit: EXIT.network })
    }
    const text = await res.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      /* a gateway's HTML page */
    }
    if (res.ok && json) return json
    const err = json?.error
    const busy = err?.reason === "IDEMPOTENCY_IN_PROGRESS" || (res.status === 429 && (!err?.reason || err.reason === "IN_FLIGHT"))
    const gateway = !err && [502, 503, 504].includes(res.status) && retryNet
    if ((busy || gateway) && attempt < (busy ? 60 : retries)) {
      const wait = Number(err?.retryAfterSeconds ?? res.headers.get("retry-after")) || (err?.reason === "IN_FLIGHT" ? 15 : 2 ** attempt)
      if (wait <= 300) {
        if (busy) note(`Waiting ${Math.min(60, wait)}s (${err?.reason ?? "rate limit"})...`)
        await sleep(Math.min(60, wait) * 1000)
        continue
      }
    }
    throw apiError(err, res.status)
  }
}

const post = (url, body, o) => request("POST", url, { body, ...o })

async function call(name, args = {}, { fields, key } = {}) {
  const r = await post(`/v1/ops/${encodeURIComponent(name)}`, { args, ...(fields ? { fields } : {}) }, { key: key ?? randomUUID() })
  for (const w of r.warnings ?? []) note(`Warning: ${w.message}`)
  return r.data
}

const describe = (name) => request("GET", `/v1/operations/${encodeURIComponent(name)}`, { auth: false })

// ───────────── files ─────────────

const MIME = {
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", opus: "audio/ogg", aac: "audio/aac", flac: "audio/flac", webm: "video/webm",
  mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain",
}
export const mimeOf = (f) => MIME[path.extname(f).slice(1).toLowerCase()] ?? "application/octet-stream"

async function fileInfo(file) {
  const s = await stat(file).catch(() => null)
  if (!s?.isFile()) throw usage(`File not found: ${file}`)
  return { size: s.size, contentType: mimeOf(file), fileName: path.basename(file) }
}

/** Every upload ticket of an answer, wherever it is. */
export function ticketsIn(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => ticketsIn(x, out))
  else if (v && typeof v === "object") {
    if (typeof v.uploadUrl === "string") out.push(v)
    else Object.values(v).forEach((x) => ticketsIn(x, out))
  }
  return out
}

async function putFile(ticket, file) {
  const { size } = await fileInfo(file)
  for (let attempt = 0; ; attempt++) {
    let why
    try {
      const res = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { ...(ticket.headers ?? {}), "content-length": String(size) },
        body: Readable.toWeb(createReadStream(file)),
        duplex: "half",
        signal: AbortSignal.timeout(3_600_000),
      })
      if (res.ok) return
      why = `HTTP ${res.status}`
      if (res.status < 500) attempt = 99
    } catch (e) {
      why = e.cause?.code ?? e.message
    }
    if (attempt >= 3) throw new CliError(`Upload of ${file} failed: ${why}`, { code: "UPLOAD_FAILED", exit: EXIT.network })
    await sleep(2000 * 2 ** attempt)
  }
}

async function download(url, out) {
  await mkdir(path.dirname(path.resolve(out)), { recursive: true })
  const tmp = `${out}.part`
  for (let attempt = 0; ; attempt++) {
    let why
    try {
      const res = await fetch(new URL(url, SITE), { signal: AbortSignal.timeout(3_600_000) })
      if (res.ok && res.body) {
        await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp))
        await rename(tmp, out)
        return out
      }
      why = `HTTP ${res.status}`
      if (res.status < 500) attempt = 99
    } catch (e) {
      why = e.cause?.code ?? e.message
    }
    await rm(tmp, { force: true })
    if (attempt >= 3) throw new CliError(`Download failed: ${why}`, { code: "DOWNLOAD_FAILED", exit: EXIT.network })
    await sleep(2000 * 2 ** attempt)
  }
}

/** Only the last path part of a server-given name; never a directory. */
export const safeName = (n, fallback) => {
  const base = path.basename(String(n ?? "").replace(/\\/g, "/")).replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim()
  return base && base !== "." && base !== ".." ? base : fallback
}

const FILE_KEYS = ["zipUrl", "renderUrl", "videoUrl", "audioUrl", "pdfUrl", "downloadUrl", "fileUrl", "imageUrl", "url"]

/** The file of an answer: inline base64 (Word, Excel, PowerPoint) or a link; `pick` is a dotted path. */
export function fileIn(data, pick) {
  let v = data
  if (pick) {
    for (const k of pick.split(".")) v = v?.[k]
    if (typeof v === "string") return { url: v }
  }
  if (v && typeof v === "object") {
    if (typeof v.base64 === "string") return { base64: v.base64, name: v.fileName }
    for (const k of FILE_KEYS) if (typeof v[k] === "string" && v[k]) return { url: v[k], name: v.fileName }
  }
  return null
}

async function saveFile(data, out, pick) {
  const f = fileIn(data, pick)
  if (!f) throw new CliError("The answer has no file to save (use --pick path.to.url).", { code: "NO_FILE" })
  const target = out || safeName(f.name, f.url ? safeName(new URL(f.url, SITE).pathname, "output") : "output")
  if (f.base64 !== undefined) {
    await mkdir(path.dirname(path.resolve(target)), { recursive: true })
    await writeFile(target, Buffer.from(f.base64, "base64"))
    return target
  }
  return download(f.url, target)
}

// ───────────── waiting ─────────────

const DONE = new Set(["READY", "ACTIVE", "DONE", "COMPLETED", "PAID"])
const FAIL = new Set(["FAILED", "ERROR", "CANCELED", "CANCELLED", "REJECTED"])
const STOP = new Set(["AWAITING_CONFIRM", "NEEDS_ACTION"])

export function stateOf(v, field) {
  const s = String(field.split(".").reduce((o, k) => o?.[k], v) ?? "").toUpperCase()
  return DONE.has(s) ? "done" : FAIL.has(s) ? "failed" : STOP.has(s) ? "stop" : "busy"
}

async function waitFor(name, args, { field = "status", timeoutSec = 1800, intervalSec = 4, until } = {}) {
  const end = Date.now() + timeoutSec * 1000
  let shown
  for (;;) {
    const v = await call(name, args)
    const s = String(field.split(".").reduce((o, k) => o?.[k], v) ?? "")
    if (!s) throw new CliError(`${name} has no "${field}" to wait on (use --field).`, { code: "NO_STATUS", exit: EXIT.usage })
    const line = `${s}${v?.progress != null ? ` ${v.progress}%` : ""}`
    if (line !== shown) note(`${name}: ${(shown = line)}`)
    if (until ? until.includes(s) : stateOf(v, field) === "done") return v
    const st = stateOf(v, field)
    if (st === "failed") throw new CliError(v?.errorMessage || v?.renderError || `${name} failed (${s})`, { code: v?.errorCode || "JOB_FAILED", exit: EXIT.failed, id: v?.id })
    if (st === "stop") return v
    if (Date.now() > end) throw new CliError(`Still ${s} after ${timeoutSec}s.`, { code: "TIMEOUT", exit: EXIT.timeout, id: v?.id, hint: `Continue: farhooshan wait ${name} --args '${JSON.stringify(args)}'` })
    await sleep(intervalSec * 1000)
  }
}

const waitOpts = (opt) => ({ timeoutSec: num(opt, "timeout", 1800), intervalSec: Math.max(1, num(opt, "interval", 4)) })

function checkBudget(opt, credits) {
  const max = num(opt, "max-credits")
  if (max !== undefined && credits > max) throw new CliError(`Price is ${credits} credits, above --max-credits ${max}. Nothing was charged.`, { code: "OVER_MAX_CREDITS", exit: EXIT.price, credits })
}

// ───────────── output ─────────────

const print = (v) => process.stdout.write(`${typeof v === "string" ? v : JSON.stringify(v, null, 2)}\n`)
const wantsJson = (opt) => Boolean(opt.json) || !process.stdout.isTTY
function table(rows, cols) {
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length)))
  return [cols, ...rows.map((r) => cols.map((c) => String(r[c] ?? "")))].map((r) => r.map((x, i) => x.padEnd(w[i])).join("  ").trimEnd()).join("\n")
}
const list = (opt, rows, cols, whole = rows) => print(wantsJson(opt) ? whole : table(rows, cols))

// ───────────── commands ─────────────

function openBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]]
  try {
    const p = spawn(cmd, args, { stdio: "ignore", detached: true })
    p.on("error", () => {})
    p.unref()
  } catch {
    /* the link is printed anyway */
  }
}

async function login(_pos, opt) {
  if (opt.key !== undefined) {
    const token = (opt.key === "-" ? await readStdin() : opt.key).trim()
    if (!/^fh_[\w-]{43}$/.test(token)) throw usage("That is not a Farhooshan API key (fh_...).")
    process.env.FARHOOSHAN_API_KEY = token
    const me = await request("GET", "/v1/me")
    await saveToken(token, me.token.name)
    return print(wantsJson(opt) ? { signedIn: true, ...me } : `Signed in with key "${me.token.name}".`)
  }
  const d = await post("/v1/cli/login", { name: opt.name || hostname() }, { auth: false })
  note(`Open this page and approve the code ${d.userCode}:\n  ${d.verifyUrlComplete}`)
  if (!opt["no-browser"] && process.stderr.isTTY) openBrowser(d.verifyUrlComplete)
  const end = Date.now() + d.expiresIn * 1000
  while (Date.now() < end) {
    await sleep(d.interval * 1000)
    // Not retried blindly: an approved login is handed over once.
    const r = await post("/v1/cli/token", { deviceCode: d.deviceCode }, { auth: false })
    if (r.status === "pending") continue
    if (r.status === "denied") throw new CliError("The login was refused on the site.", { code: "DENIED", exit: EXIT.auth })
    if (r.status !== "approved") break
    await saveToken(r.token, r.name)
    return print(wantsJson(opt) ? { signedIn: true, name: r.name } : `Signed in as device "${r.name}".`)
  }
  throw new CliError("The code expired. Run `farhooshan login` again.", { code: "EXPIRED", exit: EXIT.auth })
}

async function logout(_pos, opt) {
  // FARHOOSHAN_API_KEY is the user's own key: logging out of this device must not end it.
  const env = process.env.FARHOOSHAN_API_KEY
  delete process.env.FARHOOSHAN_API_KEY
  if (await loadToken()) {
    const me = await request("GET", "/v1/me").catch((e) => (e.exit === EXIT.auth ? null : Promise.reject(e)))
    if (me?.token.kind === "CLI") await request("DELETE", "/v1/token")
  }
  await rm(CONFIG, { force: true })
  if (env) note("FARHOOSHAN_API_KEY is still set in this shell.")
  print(wantsJson(opt) ? { signedOut: true } : "Signed out.")
}

async function whoami(_pos, opt) {
  const me = await request("GET", "/v1/me")
  print(wantsJson(opt) ? me : `${[me.user.firstName, me.user.lastName].filter(Boolean).join(" ")}\ncredits: ${me.user.creditBalance}\ntoken: ${me.token.name} (${me.token.kind})`)
}

async function tools(_pos, opt) {
  const rows = (await call("tools")).filter((t) => t.enabled)
  if (wantsJson(opt)) return print(rows)
  print(rows.map((t) => `${t.slug}  ${t.name}\n${t.prices.map((p) => `    ${p.action}: ${p.credits}  ${p.label}`).join("\n")}`).join("\n"))
}

async function ops(pos, opt) {
  const q = new URLSearchParams()
  if (pos.length) q.set("search", pos.join(" "))
  if (opt.tool) q.set("tool", opt.tool)
  if (opt.kind) q.set("kind", opt.kind)
  const r = await request("GET", `/v1/operations?${q}`, { auth: false })
  list(opt, r.operations, ["name", "kind", "tool"], r)
}

async function describeCmd(pos) {
  if (!pos[0]) throw usage("farhooshan describe <operation>")
  print(await describe(pos[0]))
}

async function callCmd(pos, opt) {
  if (!pos[0]) throw usage("farhooshan call <operation> --args '{...}'")
  const data = await call(pos[0], await jsonFrom(opt.args), { fields: opt.fields, key: opt["idempotency-key"] })
  if (opt.out !== undefined || opt.pick !== undefined) return print({ saved: await saveFile(data, opt.out, opt.pick) })
  print(data ?? null)
}

async function waitCmd(pos, opt) {
  if (!pos[0]) throw usage("farhooshan wait <query> --args '{\"id\":\"...\"}'")
  const data = await waitFor(pos[0], await jsonFrom(opt.args), { ...waitOpts(opt), field: opt.field, until: opt.until?.split(",") })
  if (opt.out !== undefined || opt.pick !== undefined) return print({ saved: await saveFile(data, opt.out, opt.pick) })
  print(data)
}

/** upload <operation> <files…>: asks for tickets, PUTs the files in order. */
async function upload(pos, opt) {
  const [name, ...files] = pos
  if (!name || !files.length) throw usage("farhooshan upload <operation> <file...> --args '{...}'")
  const infos = await Promise.all(files.map(fileInfo))
  const args = await jsonFrom(opt.args)
  // One file: its size, type and name are filled in wherever the operation takes them.
  if (files.length === 1) {
    const props = (await describe(name)).args.properties
    const target = props.input ? (args.input ??= {}) : args
    const known = (props.input ?? { properties: props }).properties ?? {}
    for (const [k, v] of Object.entries(infos[0])) if (k in known && target[k] === undefined) target[k] = v
  }
  const data = await call(name, args)
  const tickets = ticketsIn(data)
  if (tickets.length !== files.length) throw new CliError(`${name} gave ${tickets.length} upload link(s) for ${files.length} file(s).`, { code: "UPLOAD_MISMATCH" })
  for (let i = 0; i < files.length; i++) await putFile(tickets[i], files[i])
  print(data)
}

async function downloadCmd(pos, opt) {
  if (!pos[0]) throw usage("farhooshan download <url> -o file")
  print({ saved: await download(pos[0], opt.out || safeName(new URL(pos[0], SITE).pathname, "output")) })
}

async function voices(_pos, opt) {
  const c = await call("khoshkhanConfig")
  let rows = c.voices
  if (opt.gender) rows = rows.filter((v) => v.gender.toLowerCase() === opt.gender.toLowerCase())
  if (opt.category) rows = rows.filter((v) => v.category.toLowerCase() === opt.category.toLowerCase())
  list(opt, rows, ["key", "gender", "category", "name"], { voices: rows, qualities: c.qualities, styles: c.styles, unitChars: c.unitChars, maxChars: c.maxChars })
}

function pickVoice(config, opt) {
  const usable = (v, q) => v.qualities.includes(q)
  if (opt.voice) {
    if (opt.voice.startsWith("clone-")) return { voiceKey: opt.voice, quality: opt.quality || "standard" }
    const v = config.voices.find((x) => x.key === opt.voice || x.name === opt.voice)
    if (!v) throw usage(`Unknown voice "${opt.voice}". See: farhooshan voices`)
    const quality = opt.quality || (usable(v, config.defaultQuality) ? config.defaultQuality : v.qualities[0])
    if (!usable(v, quality)) throw usage(`Voice "${v.key}" supports: ${v.qualities.join(", ")}`)
    return { voiceKey: v.key, quality }
  }
  const quality = opt.quality || config.defaultQuality
  const v = config.voices.find((x) => usable(x, quality) && !x.experimental) ?? config.voices.find((x) => usable(x, quality))
  if (!v) throw usage(`No voice supports quality "${quality}".`)
  return { voiceKey: v.key, quality }
}

const tts = async (pos, opt) => {
  const text = await textFrom(pos[0], opt)
  const config = await call("khoshkhanConfig")
  const { voiceKey, quality } = pickVoice(config, opt)
  const style = opt.style || "narration"
  const known = config.styles?.find((s) => s.key === style)
  if (config.styles && !known) throw usage(`Unknown style "${style}". Use: ${config.styles.map((s) => s.key).join(", ")}`)
  if (known && !known.qualities.includes(quality)) throw usage(`Style "${style}" works with quality ${known.qualities.join(", ")}; voice "${voiceKey}" is ${quality}. Pick a voice of that quality: farhooshan voices`)
  if (opt.direction && quality !== "natural") throw usage(`--direction works with quality natural; voice "${voiceKey}" is ${quality}.`)
  if (opt.language && !["auto", "text"].includes(opt.language)) throw usage("--language is auto or text (text = read it in the language it is written in)")
  const p = await call("khoshkhanPreview", { input: { text, ...(opt.language ? { language: opt.language } : {}) } })
  if (p.blockedReason) throw new CliError(p.blockedReason, { code: "BAD_USER_INPUT" })
  const q = p.quotes.find((x) => x.quality === quality)
  if (!q) throw usage(`Unknown quality "${quality}". Use: ${p.quotes.map((x) => x.quality).join(", ")}`)
  if (opt.quote) return print({ credits: q.credits, quality, voice: voiceKey, chars: p.chars, reads: p.text })
  checkBudget(opt, q.credits)
  const job = await call("createKhoshkhanJob", {
    input: {
      text, quality, voiceKey,
      style,
      ...(opt.direction ? { direction: opt.direction } : {}),
      ...(opt.language ? { language: opt.language } : {}),
      speed: num(opt, "speed", 1),
      pauseSec: num(opt, "pause", 0.6),
      ...(opt.title ? { title: opt.title } : {}),
      ...(opt.music ? { musicMood: opt.music, ...(opt["music-volume"] ? { musicVolume: num(opt, "music-volume") } : {}) } : {}),
      confirmCredits: q.credits,
    },
  })
  if (!opt.out && !opt.wait) return print(job)
  const done = await waitFor("khoshkhanJob", { id: job.id }, waitOpts(opt))
  if (done.preview) throw new CliError("Not enough credits: the site made a free sample, which cannot be downloaded.", { code: "INSUFFICIENT_CREDITS", exit: EXIT.credits, id: job.id, unlockCredits: done.unlockCredits, hint: `${HINT.INSUFFICIENT_CREDITS} then: farhooshan call unlockKhoshkhanJob --args '${JSON.stringify({ id: job.id, confirmCredits: done.unlockCredits })}'` })
  if (!opt.out) return print(done)
  const format = (opt.format || path.extname(opt.out).slice(1) || "mp3").toUpperCase()
  const link = await call("khoshkhanDownloadUrl", { input: { id: job.id, format } })
  await download(link.url, opt.out)
  print({ id: job.id, saved: opt.out, credits: done.credits, refundedCredits: done.refundedCredits, durationSec: done.durationSec, voice: voiceKey, quality })
}

const merge = (a, b) => {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b === undefined ? a : b
  const out = { ...(a && typeof a === "object" && !Array.isArray(a) ? a : {}) }
  for (const [k, v] of Object.entries(b)) out[k] = merge(out[k], v)
  return out
}

/** A finished clip has captions; the MP4 is a render of its current revision (asked for only when missing). */
async function renderAndSave(id, opt) {
  let clip = await call("clip", { id })
  if (!["QUEUED", "RENDERING"].includes(clip.renderStatus) && !(clip.renderStatus === "READY" && clip.renderUrl && clip.renderHash === clip.docHash)) {
    clip = await call("renderClip", { input: { id, revision: clip.revision, confirmCredits: num(opt, "render-credits", 0) } })
  }
  clip = await waitFor("clip", { id }, { ...waitOpts(opt), field: "renderStatus", until: ["READY"] })
  if (opt.out) await download(clip.renderUrl, opt.out)
  print({ id, ...(opt.out ? { saved: opt.out } : {}), renderUrl: clip.renderUrl, durationSec: clip.durationSec, credits: clip.creditsCharged })
}

const reel = async (pos, opt) => {
  const text = await textFrom(pos[0], opt)
  const [config, kh] = await Promise.all([call("clipScriptConfig"), call("khoshkhanConfig")])
  const d = config.defaults ?? {}
  const look = {
    aspect: "9:16", captionStyle: "karaoke", font: "vazirmatn", accent: "#facc15", titles: true, imageStyle: "cinematic-dark", gap: 0.2,
    ...(d.look ?? {}),
  }
  if (opt.aspect) look.aspect = opt.aspect
  if (opt["image-style"]) look.imageStyle = opt["image-style"]
  if (opt.caption) look.captionStyle = opt.caption
  if (opt.music) look.music = { volume: 0.4, ...(look.music ?? {}), mood: opt.music }
  look.endCard = { enabled: false, ...(look.endCard ?? {}) }
  if (opt.cta || opt.handle) look.endCard = { ...look.endCard, enabled: true, ...(opt.cta ? { cta: opt.cta } : {}), ...(opt.handle ? { handle: opt.handle } : {}) }
  let voice = { mode: "none" }
  if (opt.voice !== "none") {
    const usable = { ...kh, voices: config.voices?.length ? config.voices : kh.voices }
    voice = { mode: "tts", style: opt.style || d.voice?.style || "narration", speed: num(opt, "speed", d.voice?.speed ?? 1), ...pickVoice(usable, opt) }
  }
  const visuals = opt.site ? { mode: "site", site: { url: opt.site } } : { mode: "ai" }
  const script = merge({ text, voice, visuals, look }, opt.args ? await jsonFrom(opt.args) : undefined)
  const q = await call("clipScriptQuote", { input: { script } })
  if (q.blockedReason) throw new CliError(q.blockedReason, { code: q.blockedCode || "BAD_USER_INPUT" })
  if (opt.quote) return print({ ...q, script })
  checkBudget(opt, q.credits)
  const clip = await call("createScriptClip", { input: { script, confirmCredits: q.credits } })
  if (!opt.out && !opt.wait) return print(clip)
  await waitFor("clip", { id: clip.id }, waitOpts(opt))
  if (opt["no-render"]) return print(await call("clip", { id: clip.id }))
  await renderAndSave(clip.id, opt)
}

async function render(pos, opt) {
  if (!pos[0]) throw usage("farhooshan render <clipId> -o reel.mp4")
  await renderAndSave(pos[0], opt)
}

const carousel = async (pos, opt) => {
  const raw = opt.url ? null : await textFrom(pos[0], opt)
  const sourceType = opt.url ? "URL" : opt.source ? opt.source.toUpperCase() : raw.trim().length > 200 ? "TEXT" : "TOPIC"
  const images = opt.images?.toUpperCase()
  const prices = (await call("tools")).find((t) => t.slug === "postloop")?.prices ?? []
  const credits = prices.find((p) => p.action === (images === "ALL" ? "carouselAllImages" : "carousel"))?.credits
  if (opt.quote) return print({ credits })
  if (credits !== undefined) checkBudget(opt, credits)
  const input = {
    sourceType,
    ...(opt.url ? { url: opt.url } : { text: raw.trim() }),
    ...(opt.slides ? { slideCount: num(opt, "slides") } : {}),
    ...(opt.tone ? { tone: opt.tone.toUpperCase() } : {}),
    ...(opt.template ? { templateSlug: opt.template } : {}),
    ...(images ? { imageMode: images } : {}),
    ...(opt["image-style"] ? { imageStyle: opt["image-style"].toUpperCase().replace(/-/g, "_") } : {}),
    ...(opt.aspect ? { aspect: opt.aspect.toUpperCase() } : {}),
    // The server refuses (PRICE_CHANGED) instead of charging anything else than this.
    ...(credits !== undefined ? { expectedCredits: credits } : {}),
    clientRequestId: randomUUID(),
  }
  const full = merge(input, opt.args ? await jsonFrom(opt.args) : undefined)
  const c = await call("createCarousel", { input: full })
  if (!opt.out && !opt.wait) return print(c)
  const done = await waitFor("carousel", { id: c.id }, waitOpts(opt))
  if (done.locked) throw new CliError("Not enough credits: the site made a locked preview.", { code: "INSUFFICIENT_CREDITS", exit: EXIT.credits, id: c.id, hint: HINT.INSUFFICIENT_CREDITS })
  if (!opt.out) return print(done)
  const ex = await waitFor("exportCarousel", { input: { id: c.id } }, { ...waitOpts(opt), field: "state" })
  await download(ex.zipUrl, opt.out)
  print({ id: c.id, saved: opt.out, caption: ex.caption, hashtags: ex.hashtags, credits: done.creditsCharged })
}

const transcribe = async (pos, opt) => {
  if (!pos[0]) throw usage("farhooshan transcribe <audio|video> [-o out.txt|.srt|.vtt|.docx]")
  const info = await fileInfo(pos[0])
  const smartCleanup = opt.raw !== true
  const up = await call("createTranscriptionUpload", { input: { ...info, smartCleanup, ...(opt.mode ? { mode: opt.mode.toUpperCase() } : {}) } })
  await putFile(up.upload, pos[0])
  const id = up.transcript.id
  await call("finalizeTranscriptionUpload", { input: { id } })
  const ready = await waitFor("transcript", { id }, { ...waitOpts(opt), until: ["AWAITING_CONFIRM"] })
  if (opt.quote) return print({ id, credits: ready.quotedCredits, durationSec: ready.durationSec })
  checkBudget(opt, ready.quotedCredits)
  await call("startTranscription", { input: { id, confirmCredits: ready.quotedCredits, smartCleanup } })
  const done = await waitFor("transcript", { id }, waitOpts(opt))
  if (!opt.out) return print(done)
  const format = (opt.format || path.extname(opt.out).slice(1) || "txt").toUpperCase()
  const link = await call("exportTranscript", { input: { id, format } })
  await download(link.url, opt.out)
  print({ id, saved: opt.out, credits: done.creditsCharged, durationSec: done.durationSec })
}

/** Captions on a video the user already has. The speech is sent as its own small file, so ffmpeg must be installed. */
const caption = async (pos, opt) => {
  if (!pos[0]) throw usage("farhooshan caption <video> -o out.mp4")
  const video = await fileInfo(pos[0])
  const audioFile = opt.audio ?? path.join(tmpdir(), `farhooshan-${randomUUID()}.mp3`)
  try {
    if (!opt.audio) await run("ffmpeg", ["-v", "error", "-y", "-i", pos[0], "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audioFile])
    const audio = await fileInfo(audioFile)
    const pick = ({ contentType, size }) => ({ contentType, size })
    const up = await call("createClipUpload", { input: { mode: "CAPTION", fileName: video.fileName, video: pick(video), audio: pick(audio) } })
    for (const u of up.uploads) await putFile(u.upload, u.kind.toLowerCase() === "audio" ? audioFile : pos[0])
    const id = up.clip.id
    await call("finalizeClipUpload", { input: { id } })
    const ready = await waitFor("clip", { id }, { ...waitOpts(opt), until: ["AWAITING_CONFIRM"] })
    if (opt.quote) return print({ id, credits: ready.quotedCredits, durationSec: ready.durationSec })
    checkBudget(opt, ready.quotedCredits)
    await call("startClip", { input: { id, confirmCredits: ready.quotedCredits } })
    if (!opt.out && !opt.wait) return print(await call("clip", { id }))
    await waitFor("clip", { id }, waitOpts(opt))
    if (opt["no-render"]) return print(await call("clip", { id }))
    await renderAndSave(id, opt)
  } finally {
    if (!opt.audio) await rm(audioFile, { force: true })
  }
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "inherit"] })
    p.on("error", () => reject(new CliError(`${cmd} was not found. Install it, or pass the speech with --audio file.mp3`, { code: "NO_FFMPEG", exit: EXIT.usage })))
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new CliError(`${cmd} failed (${c}).`, { code: "FFMPEG_FAILED" }))))
  })
}

async function buy(pos, opt) {
  if (!pos[0]) return list(opt, await call("creditPackages"), ["slug", "totalCredits", "priceToman"])
  const input = /^\d+$/.test(pos[0]) ? { customCredits: Number(pos[0]) } : { packageSlug: pos[0] }
  const r = await call("createCheckout", { input: { ...input, ...(opt.discount ? { discountCode: opt.discount } : {}) } })
  note("Open this link in a browser to pay:")
  print(wantsJson(opt) ? r : r.paymentUrl)
}

async function skill(pos, opt) {
  const local = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skill", "SKILL.md")
  let text
  if (existsSync(local)) text = await readFile(local, "utf8")
  else {
    const res = await fetch(`${SITE}/cli/SKILL.md`).catch(() => null)
    if (!res?.ok) throw new CliError("Could not download the skill.", { code: "NETWORK", exit: EXIT.network })
    text = await res.text()
  }
  if (pos[0] !== "install") return print(text)
  const dir = opt.dir || path.join(opt.project ? process.cwd() : homedir(), ".claude", "skills")
  const file = path.join(dir, "farhooshan", "SKILL.md")
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, text)
  print({ installed: file })
}

export function newer(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split(".").map(Number))
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

async function update(_pos, opt) {
  const res = await fetch(`${SITE}/cli/version.json`, { signal: AbortSignal.timeout(30_000) }).catch(() => null)
  if (!res?.ok) throw new CliError("Could not check for updates.", { code: "NETWORK", exit: EXIT.network })
  const latest = await res.json()
  if (!newer(latest.version, VERSION)) return print(wantsJson(opt) ? { version: VERSION, upToDate: true } : `farhooshan ${VERSION} is the latest version.`)
  const self = realpathSync(fileURLToPath(import.meta.url))
  const npmCmd = "npm i -g farhooshan@latest"
  if (opt.check || self.includes(`${path.sep}node_modules${path.sep}`)) return print({ version: VERSION, latest: latest.version, upToDate: false, install: npmCmd })
  const file = await fetch(latest.files.mjs.url, { signal: AbortSignal.timeout(60_000) }).catch(() => null)
  if (!file?.ok) throw new CliError("Download failed.", { code: "NETWORK", exit: EXIT.network })
  const body = Buffer.from(await file.arrayBuffer())
  if (createHash("sha256").update(body).digest("hex") !== latest.files.mjs.sha256) throw new CliError("The downloaded file does not match its checksum; nothing was changed.", { code: "CHECKSUM" })
  const tmp = `${self}.${process.pid}.tmp`
  await writeFile(tmp, body, { mode: 0o755 })
  await rename(tmp, self)
  print({ updated: true, from: VERSION, version: latest.version })
}

// ───────────── MCP (stdio): the server's tools plus local files ─────────────

const LOCAL_TOOLS = [
  {
    name: "upload_files",
    description: "Run an upload operation (e.g. createTranscriptionUpload, createUploadUrl, createScriptClipUpload) and send local files to it. With one file its size, contentType and fileName are filled in. Then call the operation's finalize.",
    inputSchema: { type: "object", properties: { operation: { type: "string" }, files: { type: "array", items: { type: "string" } }, args: { type: "object" } }, required: ["operation", "files"] },
  },
  {
    name: "download_file",
    description: "Save a link from an answer to a local file.",
    inputSchema: { type: "object", properties: { url: { type: "string" }, path: { type: "string" } }, required: ["url", "path"] },
  },
  {
    name: "save_operation_file",
    description: "Call an operation whose answer is a file (…Docx, …Xlsx, …Pptx, …DownloadUrl, export…) and save it locally.",
    inputSchema: { type: "object", properties: { operation: { type: "string" }, args: { type: "object" }, path: { type: "string" }, pick: { type: "string", description: "dotted path to the link, if not found by itself" } }, required: ["operation", "path"] },
  },
  {
    name: "wait_for",
    description: "Poll a read query until its status is READY or FAILED (at most 50 seconds per call; call again while it is still running).",
    inputSchema: { type: "object", properties: { query: { type: "string" }, args: { type: "object" }, field: { type: "string", description: "default: status" } }, required: ["query", "args"] },
  },
]

async function localTool(name, a) {
  if (name === "download_file") return { saved: await download(a.url, a.path) }
  if (name === "save_operation_file") return { saved: await saveFile(await call(a.operation, a.args ?? {}), a.path, a.pick) }
  if (name === "upload_files") {
    const files = a.files ?? []
    const infos = await Promise.all(files.map(fileInfo))
    const args = structuredClone(a.args ?? {})
    if (files.length === 1) {
      const props = (await describe(a.operation)).args.properties
      const target = props.input ? (args.input ??= {}) : args
      const known = (props.input ?? { properties: props }).properties ?? {}
      for (const [k, v] of Object.entries(infos[0])) if (k in known && target[k] === undefined) target[k] = v
    }
    const data = await call(a.operation, args)
    const t = ticketsIn(data)
    if (t.length !== files.length) throw new CliError(`${t.length} upload link(s) for ${files.length} file(s)`, { code: "UPLOAD_MISMATCH" })
    for (let i = 0; i < files.length; i++) await putFile(t[i], files[i])
    return data
  }
  if (name === "wait_for") {
    const field = a.field || "status"
    const end = Date.now() + 50_000
    for (;;) {
      const v = await call(a.query, a.args)
      const state = stateOf(v, field)
      if (state !== "busy" || Date.now() > end) return { state, result: v }
      await sleep(4000)
    }
  }
  return undefined
}

async function mcp() {
  const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`)
  const handle = async (msg) => {
    const { id, method, params } = msg
    try {
      if (method === "tools/call" && LOCAL_TOOLS.some((t) => t.name === params?.name)) {
        let result
        try {
          result = { content: [{ type: "text", text: JSON.stringify(await localTool(params.name, params.arguments ?? {})) }], isError: false }
        } catch (e) {
          result = { content: [{ type: "text", text: JSON.stringify({ error: errorBody(e) }) }], isError: true }
        }
        return send({ jsonrpc: "2.0", id, result })
      }
      if (id === undefined || id === null) return
      const r = await post("/v1/mcp", msg)
      if (method === "tools/list") r.result.tools.push(...LOCAL_TOOLS)
      send(r)
    } catch (e) {
      if (id !== undefined && id !== null) send({ jsonrpc: "2.0", id, error: { code: -32000, message: `${e.message}${e.extra?.hint ? ` ${e.extra.hint}` : ""}` } })
    }
  }
  const running = new Set()
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })
      continue
    }
    const p = handle(msg).finally(() => running.delete(p))
    running.add(p)
  }
  await Promise.allSettled(running)
}

const HELP = `farhooshan ${VERSION} - Persian AI tools of farhooshan.ir from the terminal and from AI agents

Sign in
  farhooshan login                    approve in the browser (or: login --key - < keyfile)
  farhooshan logout | whoami
  FARHOOSHAN_API_KEY=fh_...           for servers and agents (make a key: ${SITE}/app/api)

Make things
  farhooshan tts <file|-|text>        text to speech     [--voice --quality --style --direction "..." --language auto|text --speed --music -o out.mp3]
  farhooshan reel <file|-|text>       text to a reel     [--voice --style --image-style --music --site --cta --handle -o out.mp4]
  farhooshan carousel <topic|file>    Instagram carousel [--slides --tone --template --images --url -o out.zip]
  farhooshan transcribe <file>        speech to text     [--mode --raw -o out.txt|srt|vtt|docx]
  farhooshan caption <video>          animated captions  [--audio -o out.mp4] (needs ffmpeg)
  farhooshan render <clipId>          MP4 of a clip      [-o out.mp4]
  farhooshan voices                   voices, qualities and styles
  farhooshan tools                    all tools and prices (credits)
  farhooshan buy [package|credits]    packages, or a payment link

Everything else on the site
  farhooshan ops [words] [--tool t]   find an operation
  farhooshan describe <op>            its exact arguments (JSON schema)
  farhooshan call <op> --args JSON    run it; JSON, @file or -  [--fields --pick --idempotency-key -o file]
  farhooshan wait <query> --args JSON poll until READY          [--field --until --timeout --interval -o file]
  farhooshan upload <op> <files...>   upload files through an operation
  farhooshan download <url> -o file

For agents
  farhooshan mcp                      MCP server on stdio (remote: ${API}/v1/mcp)
  farhooshan skill [install]          the agent guide (--project: in this folder)

  farhooshan update [--check]         newest version

Common: --quote (price only)  --max-credits N (stop above a price)  --wait  --timeout SEC  --json
Output is JSON when it is not a terminal; progress goes to stderr.
Exit: 0 ok, 1 error, 2 usage, 3 sign in, 4 no credits, 5 price, 6 job failed, 7 timeout, 8 network
Docs: ${SITE}/developers`

const COMMANDS = { login, logout, whoami, tools, ops, describe: describeCmd, call: callCmd, wait: waitCmd, upload, download: downloadCmd, voices, tts, reel, render, carousel, caption, transcribe, buy, skill, update, mcp }

const errorBody = (e) => ({ code: e.code ?? "ERROR", message: e.message, ...(e.extra ?? {}) })

export async function main(argv) {
  let opt = {}
  try {
    const p = parseArgs(argv)
    opt = p.opt
    const [cmd, ...pos] = p.pos
    if (opt.version) return print(VERSION)
    if (!cmd || cmd === "help" || opt.help) return print(HELP)
    const fn = Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd] : null
    if (!fn) throw usage(`Unknown command "${cmd}". Run: farhooshan help`)
    await fn(pos, opt)
  } catch (e) {
    if (wantsJson(opt)) process.stderr.write(`${JSON.stringify({ error: errorBody(e) })}\n`)
    else note(`Error: ${e.message}${e.extra?.hint ? `\n${e.extra.hint}` : ""}`)
    process.exitCode = e instanceof CliError ? e.exit : EXIT.error
  }
}

// npm installs a symlink: compare real paths.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await main(process.argv.slice(2))
