// Core team board (/team). The board is encrypted in the browser with the team key,
// which never reaches this server. We only store ciphertext, one row per save
// (full history). Reading returns only that ciphertext, which is noise without the key.
// Writers prove they hold the key with a token derived from it;
// only the SHA-256 of that token is kept here.
const crypto = require("crypto");

const AUTH_TOKEN_SHA256 = "69809f2e8d3ea4643d9a9cafaf39007e71894e43f6c5b24da15be77ffb32bc7b";
const MAX_CT = 400000;
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

async function neon(body) {
  const url = new URL(connectionString);
  const endpoint = `https://${url.hostname.replace(/^[^.]+\./, "api.")}/sql`;
  const res = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": connectionString,
      "Neon-Raw-Text-Output": "true",
      "Neon-Array-Mode": "false",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Database error (${res.status})`);
  return data;
}
const sql = async (query, params = []) => (await neon({ query, params })).rows;

let ready;
const init = () =>
  (ready ||= sql(`CREATE TABLE IF NOT EXISTS team_board (
    rev SERIAL PRIMARY KEY,
    iv TEXT NOT NULL,
    ct TEXT NOT NULL,
    saved_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`).catch((e) => { ready = null; throw e; }));

const initLogins = () =>
  (readyLogins ||= sql(`CREATE TABLE IF NOT EXISTS team_logins (
    h TEXT PRIMARY KEY,
    spk TEXT NOT NULL,
    c44 TEXT NOT NULL,
    c04 TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`).catch((e) => { readyLogins = null; throw e; }));
let readyLogins;
const initRequests = () =>
  (readyRequests ||= sql(`CREATE TABLE IF NOT EXISTS team_requests (
    pk TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`).catch((e) => { readyRequests = null; throw e; }));
let readyRequests;
const MAX_REQUESTS = 30;

// Nostr logins. Each row holds the team key locked to one member's Nostr key
// (NIP-44 and NIP-04), so only that member's signer can open it. Rows are looked up
// by a hash of the public key; this server never sees the team key or who is who.
const HEX64 = /^[0-9a-f]{64}$/;
const MAX_LOGINS = 40;
async function logins(req, res) {
  await initLogins();
  const q = new URL(req.url, "http://x").searchParams;
  const h = String(q.get("h") || "");
  // Ask to join: anyone may leave their public key and a name. A member approves it later.
  if (req.method === "POST") {
    await initRequests();
    const b = body(req);
    const pk = String(b.pk || ""), name = String(b.name || "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 40);
    if (!HEX64.test(pk) || !name) return res.status(400).json({ error: "Bad request." });
    const n = await sql("SELECT COUNT(*) AS n FROM team_requests WHERE pk <> $1", [pk]);
    if (Number(n[0].n) >= MAX_REQUESTS) return res.status(429).json({ error: "Too many open requests." });
    await sql(
      `INSERT INTO team_requests (pk, name) VALUES ($1, $2)
       ON CONFLICT (pk) DO UPDATE SET name = $2, created_at = now()`,
      [pk, name]
    );
    return res.status(200).json({ ok: true });
  }
  if (q.get("requests") === "1" || q.get("req")) {
    if (!authed(req)) return res.status(401).json({ error: "Team link needed." });
    await initRequests();
    if (req.method === "GET") {
      const rows = await sql("SELECT pk, name, created_at FROM team_requests ORDER BY created_at LIMIT 30");
      return res.status(200).json({ requests: rows });
    }
    const pk = String(q.get("req") || "");
    if (req.method !== "DELETE" || !HEX64.test(pk)) return res.status(400).json({ error: "Bad request." });
    await sql("DELETE FROM team_requests WHERE pk = $1", [pk]);
    return res.status(200).json({ ok: true });
  }
  if (req.method === "GET") {
    if (!HEX64.test(h)) return res.status(400).json({ error: "Bad request." });
    const rows = await sql("SELECT spk, c44, c04 FROM team_logins WHERE h = $1", [h]);
    if (!rows.length) return res.status(200).json({ found: false });
    return res.status(200).json({ found: true, spk: rows[0].spk, c44: rows[0].c44, c04: rows[0].c04 });
  }
  if (!authed(req)) return res.status(401).json({ error: "Team link needed." });
  if (req.method === "PUT") {
    const b = body(req);
    const bh = String(b.h || ""), spk = String(b.spk || ""), c44 = String(b.c44 || ""), c04 = String(b.c04 || "");
    if (!HEX64.test(bh) || !HEX64.test(spk) || !B64.test(c44) || c44.length > 600 || !/^[A-Za-z0-9+/=?]+$/.test(c04) || c04.length > 600)
      return res.status(400).json({ error: "Bad request." });
    const n = await sql("SELECT COUNT(*) AS n FROM team_logins WHERE h <> $1", [bh]);
    if (Number(n[0].n) >= MAX_LOGINS) return res.status(400).json({ error: "Too many logins." });
    await sql(
      `INSERT INTO team_logins (h, spk, c44, c04) VALUES ($1, $2, $3, $4)
       ON CONFLICT (h) DO UPDATE SET spk = $2, c44 = $3, c04 = $4, created_at = now()`,
      [bh, spk, c44, c04]
    );
    return res.status(200).json({ ok: true });
  }
  if (req.method === "DELETE") {
    if (!HEX64.test(h)) return res.status(400).json({ error: "Bad request." });
    await sql("DELETE FROM team_logins WHERE h = $1", [h]);
    return res.status(200).json({ ok: true });
  }
  res.setHeader("Allow", "GET, POST, PUT, DELETE");
  return res.status(405).json({ error: "Method not allowed." });
}

const hash = (v) => crypto.createHash("sha256").update(v).digest();
function authed(req) {
  const given = String(req.headers["x-team-auth"] || "");
  if (!/^[0-9a-f]{64}$/.test(given)) return false;
  return crypto.timingSafeEqual(hash(given), Buffer.from(AUTH_TOKEN_SHA256, "hex"));
}
function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch { return {}; }
}
const B64 = /^[A-Za-z0-9+/]+=*$/;

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (!connectionString) return res.status(503).json({ error: "Storage is not set up." });
  try {
    if (/[?&]logins=1/.test(String(req.url || ""))) return await logins(req, res);
    await init();
    if (req.method === "GET") {
      const rows = await sql("SELECT rev, iv, ct, saved_by, created_at FROM team_board ORDER BY rev DESC LIMIT 1");
      if (!rows.length) return res.status(200).json({ rev: 0 });
      const r = rows[0];
      return res.status(200).json({ rev: Number(r.rev), iv: r.iv, ct: r.ct, savedBy: r.saved_by, savedAt: r.created_at });
    }
    if (req.method === "PUT") {
      if (!authed(req)) return res.status(401).json({ error: "Team link needed." });
      const b = body(req);
      const iv = String(b.iv || ""), ct = String(b.ct || "");
      const by = String(b.by || "").replace(/[^\w .-]/g, "").slice(0, 40);
      const base = Number(b.baseRev);
      if (!B64.test(iv) || iv.length > 32 || !B64.test(ct) || ct.length > MAX_CT || !Number.isInteger(base) || base < 0)
        return res.status(400).json({ error: "Bad request." });
      // Insert only if nobody saved since the page loaded this revision.
      const rows = await sql(
        `INSERT INTO team_board (iv, ct, saved_by)
         SELECT $1, $2, $3 WHERE COALESCE((SELECT MAX(rev) FROM team_board), 0) = $4
         RETURNING rev`,
        [iv, ct, by, base]
      );
      if (!rows.length) return res.status(409).json({ error: "Someone else just saved. Reloading the latest." });
      return res.status(200).json({ rev: Number(rows[0].rev) });
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (e) {
    return res.status(500).json({ error: "Could not reach storage. Try again." });
  }
};
