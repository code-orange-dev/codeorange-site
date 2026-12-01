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
