// Developer fellowship: applications, the fellow dashboard (/fellowships/me), public
// proof-of-work pages (/fellowships/f/<github>) and the organiser page (/fellowships/admin).
// Same Neon database as the cohort; tables start with fw_.
//
// What is public and what isn't:
//   public   a fellow's project, milestones, monthly report highlights and GitHub work
//   private  applications, standups, blockers, help requests, payouts, addresses, emails
//
//   POST /api/fellowship {action:"apply", ...}                 application form
//   POST /api/fellowship {action:"link", email}                email a fellow their dashboard link
//   GET  /api/fellowship                                       my dashboard (X-FW-Token: token)
//   POST /api/fellowship {action:"standup"|"report"|"plan"|"check"|"curate", token, ...}
//   GET  /api/fellowship?fellows=1                             public list of fellows
//   GET  /api/fellowship?fellow=<github>                       one fellow's public proof of work
//   GET  /api/fellowship?mentor=<key>                          a mentor's view of their fellow (private link)
//   POST /api/fellowship {action:"mentor-confirm", key, note}  mentor confirms they'll mentor the fellow
//   GET  /api/fellowship?admin=1                               everything (X-MB-Admin: key)
//   GET  /api/fellowship?admin=1&rate=1                        Coinbase BTC/USD spot price now
//   GET  /api/fellowship?report=<key>                          everything minus emails and addresses
//   POST /api/fellowship {action:"admin-..."}                  organiser actions (X-MB-Admin: key)

const crypto = require("node:crypto");
const mail = require("./_lib/mail.js");

// Same keys as the Decoding Bitcoin cohort (MB_ADMIN_KEY / MB_REPORT_KEY override them).
const ADMIN_KEY_SHA256 = "72309790bc2a39b6f7cf37ca3d2dd89bfa87ed8fd6061a4fad74e331969bc48d";
const REPORT_KEY_SHA256 = "78bc5926a6f1adbd8ba91bdfd32734e40e290058d248fbe5f054794ccbcc0f34";
const ALERT_TO = process.env.FW_ALERT_EMAIL || process.env.MB_ALERT_EMAIL || "codeorangedevs@gmail.com";
const SITE = "https://codeorange.dev";
const STIPEND_USD = 512;
const MONTHS = 6;
const TOKEN_RE = /^[A-Za-z0-9_-]{24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GITHUB_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const MONTH_RE = /^20\d\d-(0[1-9]|1[0-2])$/;
const APP_STATUSES = ["new", "shortlisted", "interview", "waitlist", "accepted", "declined"];
const FELLOW_STATUSES = ["green", "yellow", "red", "paused", "graduated", "ended"];
// When the monthly report is due and when it's paid. Set per fellow by the organisers.
//   next  report by the 5th of the following month, paid by the 10th (the guidelines' default)
//   end   report by the 21st of the same month, paid by the end of that month
const SCHEDULES = ["next", "end"];
// The monthly to-dos on a fellow's dashboard (private; organisers and the mentor see them).
// Each one ticks itself when we can see it happened (GitHub reviews, check-in ticks, the
// monthly report); the fellow can tick the rest by hand.
const CHECKS = ["reviews", "mentor", "crc", "privacy", "post"];
const REVIEW_GOAL = 2; // the guidelines: at least 2 real reviews a month
// Quick ticks on the Monday check-in (what happened last week).
const WEEK_TICKS = {
  pr: "Opened or updated a PR",
  merged: "Got a PR merged",
  review: "Reviewed someone else's PR",
  mentor: "Talked with my mentor",
  crc: "Joined Code Review Club",
  privacy: "Joined a Privacy Track session",
  post: "Shared my work publicly",
  learn: "Studied the codebase or a spec",
  blocked: "I'm blocked on something",
};
// Check-ins before Dec 2026 had one chip for both sessions.
const OLD_TICKS = { session: "Joined a Code Review Club or Privacy Track session" };
const TICK_LABELS = { ...WEEK_TICKS, ...OLD_TICKS };
const DEFAULT_PLAN = [
  "Set up: build and tests pass, introduce yourself to the project, first small PR, refine this plan with your mentor",
  "Find your groove: 2+ PRs, one with real functionality; review others' PRs every week",
  "Keep shipping; month-3 review with your mentor",
  "Go deep: take on a feature, refactor or hard bug",
  "Finish the big piece; start your alumni handoff",
  "Land it: wrap up open PRs, document your work, demo it, line up your next step",
];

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
  if (!res.ok) {
    const err = new Error(data.message || `Database error (${res.status})`);
    err.code = data.code;
    err.constraint = data.constraint;
    throw err;
  }
  return data;
}

const sql = async (query, params = []) => (await neon({ query, params })).rows;
const q = (query, params = []) => ({ query, params });

let ready;
function ensureTables() {
  ready ||= neon({
    queries: [
      q(`CREATE TABLE IF NOT EXISTS fw_applications (
        id serial PRIMARY KEY,
        track text NOT NULL DEFAULT 'developer',
        name text NOT NULL,
        email text NOT NULL,
        discord text,
        github text NOT NULL,
        nostr text,
        region text,
        hours text,
        project text NOT NULL,
        project_url text,
        proof text,
        plan text NOT NULL,
        why text,
        mentor text,
        ready jsonb,
        status text NOT NULL DEFAULT 'new',
        notes text,
        ip_hash text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`),
      q("CREATE UNIQUE INDEX IF NOT EXISTS fw_applications_email ON fw_applications (track, lower(email))"),
      q(`CREATE TABLE IF NOT EXISTS fw_fellows (
        id serial PRIMARY KEY,
        application_id integer REFERENCES fw_applications(id) ON DELETE SET NULL,
        github text NOT NULL UNIQUE,
        name text NOT NULL,
        email text NOT NULL,
        discord text,
        token text NOT NULL UNIQUE,
        project text NOT NULL,
        project_url text,
        mentor text,
        start_month text NOT NULL,
        months integer NOT NULL DEFAULT ${MONTHS},
        status text NOT NULL DEFAULT 'green',
        public boolean NOT NULL DEFAULT true,
        bio text,
        links text,
        plan jsonb,
        notes text,
        created_at timestamptz NOT NULL DEFAULT now()
      )`),
      q(`CREATE TABLE IF NOT EXISTS fw_standups (
        fellow_id integer NOT NULL REFERENCES fw_fellows(id) ON DELETE CASCADE,
        week text NOT NULL,
        did text,
        next text,
        blockers text,
        links text,
        help boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (fellow_id, week)
      )`),
      q(`CREATE TABLE IF NOT EXISTS fw_reports (
        fellow_id integer NOT NULL REFERENCES fw_fellows(id) ON DELETE CASCADE,
        month integer NOT NULL,
        summary text,
        prs text,
        reviews text,
        other text,
        blockers text,
        next text,
        rail text,
        address text,
        help boolean NOT NULL DEFAULT false,
        approved boolean NOT NULL DEFAULT false,
        submitted_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (fellow_id, month)
      )`),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS schedule text NOT NULL DEFAULT 'next'"),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS focus text"),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS checks jsonb"),
      q("ALTER TABLE fw_reports ADD COLUMN IF NOT EXISTS mentor_note text"),
      q("ALTER TABLE fw_standups ADD COLUMN IF NOT EXISTS ticks jsonb"),
      q("ALTER TABLE fw_standups ADD COLUMN IF NOT EXISTS hours numeric"),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS nick text"),
      // Mentor confirm link: a private key per fellow, and when the mentor clicked confirm.
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS mentor_key text"),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS mentor_ok timestamptz"),
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS mentor_note text"),
      // What the fellow pinned or hid on their public page: {pin:[...], hide:[...], hideRepos:[...]}.
      q("ALTER TABLE fw_fellows ADD COLUMN IF NOT EXISTS pow jsonb"),
      q("UPDATE fw_fellows SET mentor_key = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') WHERE mentor_key IS NULL"),
      // Last good GitHub answer per fellow, so the proof-of-work page still shows work when GitHub rate-limits us.
      q(`CREATE TABLE IF NOT EXISTS fw_gh_cache (
        github text PRIMARY KEY,
        data jsonb NOT NULL,
        fetched_at timestamptz NOT NULL DEFAULT now()
      )`),
      // One-off fix (Oct 2026): stonepillar was accepted with the default 6 months and 5th-of-month
      // schedule; his agreed deal is 3 months from Nov 2026, report by the 21st. No-op once applied.
      q(
        `UPDATE fw_fellows SET months = 3, schedule = 'end',
           plan = COALESCE(plan, $1::jsonb), focus = COALESCE(focus, '#1105 #1249 #926')
         WHERE lower(github) = 'micah-shallom' AND months = 6 AND schedule = 'next'`,
        [JSON.stringify([
          { goal: "Fix #1015 and add the decoderawtransaction RPC", done: false },
          { goal: "Fix #1103, add the waitfornewblock and waitforblockheight RPCs; present at Code Review Club", done: false },
          { goal: "Add the verifytxoutproof and decodescript RPCs; writeup and demo", done: false },
        ])],
      ),
      q(`CREATE TABLE IF NOT EXISTS fw_payouts (
        id serial PRIMARY KEY,
        fellow_id integer NOT NULL REFERENCES fw_fellows(id) ON DELETE CASCADE,
        month integer NOT NULL,
        usd numeric NOT NULL,
        rate numeric,
        sats bigint,
        rail text,
        ref text,
        paid_at timestamptz NOT NULL DEFAULT now()
      )`),
    ],
  }).catch((err) => {
    ready = undefined;
    throw err;
  });
  return ready;
}

const clean = (value, max) =>
  (typeof value === "string" ? value : "")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿<>]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try {
    return JSON.parse(req.body || "{}");
  } catch {
    return {};
  }
}

const iso = (v) => (v ? new Date(String(v).replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString() : null);
const bool = (v) => v === true || v === "t" || v === "true";
const num = (v) => (v == null || v === "" ? null : Number(v));
const parseJson = (v) => {
  if (v == null) return null;
  if (typeof v === "object") return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};
const urlish = (v, max = 300) => {
  const s = clean(v, max);
  return /^https?:\/\/\S+$/i.test(s) ? s : "";
};

// ---------- Fellowship calendar ----------
// A fellowship runs in calendar months from start_month ("2027-01"). When month k's report
// is due depends on the fellow's schedule (see SCHEDULES).
const monthNo = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const ymOf = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
function fellowMonth(startYm, t = Date.now()) {
  const d = new Date(t);
  return d.getUTCFullYear() * 12 + d.getUTCMonth() - monthNo(startYm) + 1;
}
const lastDay = (ym) => String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0");
const scheduleOf = (f) => (SCHEDULES.includes(f.schedule) ? f.schedule : "next");
function reportDue(f, k) {
  if (scheduleOf(f) === "end") return `${ymOf(monthNo(f.start_month) + k - 1)}-21`;
  return `${ymOf(monthNo(f.start_month) + k)}-05`;
}
function payBy(f, k) {
  if (scheduleOf(f) === "end") {
    const ym = ymOf(monthNo(f.start_month) + k - 1);
    return `${ym}-${lastDay(ym)}`;
  }
  return `${ymOf(monthNo(f.start_month) + k)}-10`;
}
// The day the dashboard starts asking for month k's report: a week before an "end" due
// date, or the first day of the next month for "next".
function reportOpens(f, k) {
  if (scheduleOf(f) === "end") return `${ymOf(monthNo(f.start_month) + k - 1)}-14`;
  return `${ymOf(monthNo(f.start_month) + k)}-01`;
}
const calendarOf = (f) =>
  Array.from({ length: Number(f.months) || MONTHS }, (_, i) => ({ month: i + 1, due: reportDue(f, i + 1), payBy: payBy(f, i + 1), opens: reportOpens(f, i + 1) }));
function checksOf(f) {
  const c = parseJson(f.checks) || {};
  const out = {};
  for (const [m, v] of Object.entries(c)) if (v && typeof v === "object") out[m] = Object.fromEntries(CHECKS.map((k) => [k, !!v[k]]));
  return out;
}
// Weeks are keyed by their Monday (UTC).
function mondayOf(t = Date.now()) {
  const d = new Date(t);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// One goal per month. When the plan changes, `was` keeps the original goal and `why` says what
// changed, so the public page shows the history honestly instead of silently rewriting it.
function planOf(row) {
  const plan = parseJson(row.plan);
  const n = Number(row.months) || MONTHS;
  return Array.from({ length: n }, (_, i) => {
    const p = (plan && plan[i]) || {};
    const goal = (p.goal || DEFAULT_PLAN[i] || "").replace(/^\s*[•*·-]\s*/, "");
    const was = typeof p.was === "string" ? p.was.trim() : "";
    return { goal, done: !!p.done, was: was && was !== goal ? was : "", why: was && was !== goal && typeof p.why === "string" ? p.why.trim() : "" };
  });
}

// ---------- Keys ----------
const hash = (v) => crypto.createHash("sha256").update(v).digest();
function keyMatches(given, envKey, fallbackHex) {
  if (!given) return false;
  const expected = envKey ? hash(envKey) : Buffer.from(fallbackHex, "hex");
  return crypto.timingSafeEqual(hash(given), expected);
}
const isAdmin = (req) => keyMatches(String(req.headers["x-mb-admin"] || ""), process.env.MB_ADMIN_KEY, ADMIN_KEY_SHA256);
const isReport = (req) => keyMatches(String(req.query?.report || ""), process.env.MB_REPORT_KEY, REPORT_KEY_SHA256);

function ipHash(req) {
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return crypto.createHash("sha256").update(`fw:${ip}`).digest("base64url").slice(0, 22);
}

async function alert(subject, lines, replyTo) {
  if (!mail.emailOn()) return;
  try {
    await mail.sendTo(ALERT_TO, subject, lines, replyTo);
  } catch (err) {
    console.error("fellowship: alert failed", err.message);
  }
}

const dashLink = (token) => `${SITE}/fellowships/me?me=${encodeURIComponent(token)}`;
const box = (label, value) => (value ? `<p><strong>${mail.esc(label)}</strong><br>${mail.esc(value).replace(/\n/g, "<br>")}</p>` : "");

// ---------- Applicant's copy ----------
const READY_LABELS = {
  learned: "Finished a Bitcoin dev course or serious self-study",
  pr: "Opened a PR (or written a review) on the project",
  builds: "Can build the project and run its tests",
  time: "Can give 10–15 hours a week for 6 months",
  plan: "Has a goal for each of the 6 months",
  public: "OK with a public proof-of-work page",
  clubs: "Will join Code Review Club and the Privacy Track",
  reviews: "Has reviewed someone else's PR",
  vouch: "A maintainer or contributor knows their work",
  privacy: "Project is on the Privacy Track list",
  community: "Shows up at sessions and on Discord",
};
const EDU_READY_LABELS = {
  discord: "In the Discord and talks there",
  attended: "Has joined workshops or study cohort sessions",
  known: "The founders or a fellow know them",
  taught: "Has taught Bitcoin before",
  time: "Can give 10–15 hours a week for 6 months",
  plan: "Knows what they want to run",
  course: "Finished or taking Decoding Bitcoin or similar",
  hands: "Can teach hands-on (node, wallet, transaction)",
  group: "Has a group to teach",
  open: "Happy to share slides and recaps openly",
};

// The confirmation every applicant gets, with a full copy of what they sent.
function sendCopy(a, opts = {}) {
  const edu = a.track === "educator";
  const ready = Object.entries(a.ready || {}).filter(([, v]) => v).map(([k]) => (edu ? EDU_READY_LABELS[k] : READY_LABELS[k]) || k);
  return mail.sendTo(
    a.email,
    `Your Code Orange ${edu ? "educator " : ""}fellowship application`,
    [
      `Hey ${mail.esc(a.name)}, thanks for applying for the Code Orange ${edu ? "educator" : "developer"} fellowship. 🧡`,
      "We'll get in touch with you directly within 2 weeks.",
      edu
        ? "While you wait, keep showing up: join the next workshop or cohort session, help others in Discord, and share what you teach. Fellowship spots open when there is budget, and we pick from the people we know from the community."
        : "While you wait, keep building: open or review a PR on your project, and share what you're doing in #fellowships on Discord. That's the best thing you can add to your application.",
      edu
        ? `<p>The educator path: <a href="${SITE}/fellowships/educator" style="color:#d97706">codeorange.dev/fellowships/educator</a> · This week's sessions: <a href="${SITE}/calendar" style="color:#d97706">codeorange.dev/calendar</a></p>`
        : `<p>Guidelines: <a href="${SITE}/fellowships/guidelines" style="color:#d97706">codeorange.dev/fellowships/guidelines</a></p>`,
      `<div style="margin-top:22px;padding:16px 18px;border:1px solid #eee;border-radius:12px;background:#fafafa"><p style="margin:0 0 10px;font-weight:700">Your application</p>${[
        box("Name", a.name),
        box("GitHub", a.github ? `github.com/${a.github}` : ""),
        box("Discord", a.discord),
        box("Nostr", a.nostr),
        box("Region", a.region),
        box(edu ? "Wants to run" : "Project", [a.project, a.project_url].filter(Boolean).join(" · ")),
        box("Hours you can give", a.hours),
        box("Proof of work", a.proof),
        box("6-month plan", a.plan),
        box(edu ? "Why you teach" : "Why this project", a.why),
        box("Mentor / vouch", a.mentor),
        box("Ready check (what you ticked)", ready.length ? ready.map((r) => `✓ ${r}`).join("\n") : "Nothing ticked"),
      ].join("")}</div>`,
    ],
    undefined,
    opts,
  );
}

// Organiser: email an applicant their copy again (optionally BCC the organiser inbox).
async function adminCopy(body) {
  if (!mail.emailOn()) return { status: 400, error: "Email isn't switched on." };
  const [a] = await sql("SELECT * FROM fw_applications WHERE id = $1", [Number(body.id)]);
  if (!a) return { status: 404, error: "Unknown application." };
  await sendCopy({ ...a, ready: parseJson(a.ready) || {} }, body.bcc ? { bcc: ALERT_TO } : {});
  return { status: 200, data: { ok: true, to: a.email } };
}

// ---------- Applications ----------
async function apply(body, req) {
  if (body.website) return { status: 400, error: "Application failed." }; // honeypot
  const track = body.track === "educator" ? "educator" : "developer";
  const edu = track === "educator";
  const a = {
    track,
    name: clean(body.name, 80),
    email: clean(body.email, 120).toLowerCase(),
    discord: clean(body.discord, 40).replace(/^@/, ""),
    github: clean(body.github, 60).replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "").replace(/\/.*$/, ""),
    nostr: clean(body.nostr, 100),
    region: clean(body.region, 80),
    hours: clean(body.hours, 40),
    project: clean(body.project, 120),
    project_url: urlish(body.project_url),
    proof: clean(body.proof, 3000),
    plan: clean(body.plan, 6000),
    why: clean(body.why, 3000),
    mentor: clean(body.mentor, 300),
  };
  if (a.name.length < 2) return { status: 400, error: "Please add your name (a nym is fine)." };
  if (!EMAIL_RE.test(a.email)) return { status: 400, error: "That email doesn't look right." };
  if (edu) {
    if (a.github && !GITHUB_RE.test(a.github)) return { status: 400, error: "That GitHub username doesn't look right (or leave it empty)." };
    if (a.discord.length < 2) return { status: 400, error: "Please add your Discord username, so we can find you in the community." };
  } else if (!GITHUB_RE.test(a.github)) return { status: 400, error: "Please add your GitHub username." };
  if (a.project.length < 2) return { status: 400, error: edu ? "What do you want to run?" : "Which project do you want to work on?" };
  if (a.plan.length < 200) return { status: 400, error: "Your 6-month plan is a bit short. Give each month a goal (200 characters at least)." };
  if (!body.agree) return { status: 400, error: edu ? "Please tick the box at the end." : "Please tick that you've read the guidelines." };
  const readyIn = body.ready && typeof body.ready === "object" ? body.ready : {};
  const readyOut = {};
  for (const k of Object.keys(readyIn).slice(0, 12)) readyOut[clean(k, 30)] = !!readyIn[k];
  const ip = ipHash(req);
  const limits = `SELECT count(*) FILTER (WHERE ip_hash = $1 AND created_at > now() - interval '1 hour') AS mine,
                         count(*) FILTER (WHERE created_at > now() - interval '10 minutes') AS recent,
                         count(*) AS total FROM fw_applications`;
  let results;
  try {
    ({ results } = await neon({
      queries: [
        q("SELECT pg_advisory_xact_lock(hashtext('fw_apply'))::text AS locked"),
        q(
          `INSERT INTO fw_applications (name, email, discord, github, nostr, region, hours, project, project_url, proof, plan, why, mentor, ready, ip_hash, track)
           SELECT $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$1,$16 FROM (${limits}) c
            WHERE c.mine < 3 AND c.recent < 20 AND c.total < 2000
           RETURNING id`,
          [ip, a.name, a.email, a.discord || null, a.github, a.nostr || null, a.region || null, a.hours || null, a.project, a.project_url || null, a.proof || null, a.plan, a.why || null, a.mentor || null, JSON.stringify(readyOut), track],
        ),
      ],
    }));
  } catch (err) {
    if (err.code === "23505") return { status: 409, error: "You've already applied with this email. We'll be in touch; ask in Discord if anything changed." };
    throw err;
  }
  if (!results[1].rows.length) return { status: 429, error: "Too many applications right now. Please try again in an hour." };
  const id = Number(results[1].rows[0].id);
  const readyCount = Object.values(readyOut).filter(Boolean).length;
  await alert(`New ${edu ? "educator " : ""}fellowship application: ${a.name} (${a.project})`, [
    `<p><strong>${mail.esc(a.name)}</strong> applied for the ${track} fellowship. Ready check: ${readyCount}/${Object.keys(readyOut).length}.</p>`,
    box("Applicant's email (just hit Reply)", a.email),
    box("Discord", a.discord),
    box("GitHub", a.github ? `https://github.com/${a.github}` : ""),
    box(edu ? "Wants to run" : "Project", `${a.project} ${a.project_url}`),
    box("Proof of work", a.proof),
    box("6-month plan", a.plan),
    box("Why", a.why),
    box("Mentor", a.mentor),
    box("Hours / region", `${a.hours} · ${a.region}`),
    `<p><a href="${SITE}/fellowships/admin" style="color:#d97706">Open the organiser page</a> (application #${id})</p>`,
  ], a.email);
  if (mail.emailOn()) {
    try {
      await sendCopy({ ...a, ready: readyOut });
    } catch (err) {
      console.error("fellowship: confirmation failed", err.message);
    }
  }
  return { status: 200, data: { ok: true, id } };
}

// ---------- Fellow dashboard ----------
async function fellowByToken(token) {
  if (!TOKEN_RE.test(token)) return null;
  const [f] = await sql("SELECT * FROM fw_fellows WHERE token = $1", [token]);
  return f || null;
}

const ticksOf = (v) => { const t = parseJson(v) || {}; return Object.keys(TICK_LABELS).filter((k) => t[k]); };
const shapeStandup = (s) => ({ week: s.week, did: s.did || "", next: s.next || "", blockers: s.blockers || "", links: s.links || "", help: bool(s.help), ticks: ticksOf(s.ticks), hours: num(s.hours), updatedAt: iso(s.updated_at) });
const shapeReport = (r, priv) => ({
  month: Number(r.month),
  summary: r.summary || "",
  prs: r.prs || "",
  reviews: r.reviews || "",
  other: r.other || "",
  next: r.next || "",
  submittedAt: iso(r.submitted_at),
  ...(priv ? { mentorNote: r.mentor_note || "", blockers: r.blockers || "", rail: r.rail || "", address: r.address || "", help: bool(r.help), approved: bool(r.approved) } : {}),
});
const shapePayout = (p) => ({ id: Number(p.id), month: Number(p.month), usd: num(p.usd), rate: num(p.rate), sats: num(p.sats), rail: p.rail || "", ref: p.ref || "", paidAt: iso(p.paid_at) });

// Payouts, one line per month. The same amount recorded twice for the same month is the same
// payment entered twice (a double click, or a retry), so it counts once; the organiser page
// flags it so the extra record can be deleted. Sats come from the record, or from the USD
// amount and the BTC price when only the price was saved; otherwise they're unknown (null),
// never 0.
const payoutScore = (p) => (p.sats ? 4 : 0) + (p.rate ? 2 : 0) + (p.ref ? 1 : 0);
function payoutMonths(payouts) {
  const byMonth = new Map();
  for (const p of payouts) {
    if (!byMonth.has(p.month)) byMonth.set(p.month, []);
    byMonth.get(p.month).push(p);
  }
  return [...byMonth.entries()].sort((a, b) => a[0] - b[0]).map(([month, list]) => {
    const kept = new Map();
    for (const p of list) {
      const k = Math.round(Number(p.usd || 0) * 100);
      const prev = kept.get(k);
      if (!prev || payoutScore(p) > payoutScore(prev)) kept.set(k, p);
    }
    const rows = [...kept.values()];
    const satsOf = (p) => (p.sats ? Math.round(p.sats) : p.rate ? Math.round((p.usd / p.rate) * 1e8) : null);
    const known = rows.every((p) => satsOf(p) != null);
    const last = rows.reduce((a, p) => (!a || String(p.paidAt) > String(a.paidAt) ? p : a), null);
    return {
      month,
      usd: rows.reduce((n, p) => n + Number(p.usd || 0), 0),
      sats: known ? rows.reduce((n, p) => n + satsOf(p), 0) : null,
      satsApprox: known && rows.some((p) => !p.sats),
      rate: rows.length === 1 ? rows[0].rate : null,
      rail: [...new Set(rows.map((p) => p.rail).filter(Boolean))].join(" + "),
      paidAt: last ? last.paidAt : null,
      payments: rows.length,
      duplicates: list.length - rows.length,
      duplicateIds: list.filter((p) => !rows.includes(p)).map((p) => p.id),
    };
  });
}

function fellowCore(f) {
  const month = fellowMonth(f.start_month);
  return {
    github: f.github,
    name: f.name,
    nick: f.nick || "",
    project: f.project,
    projectUrl: f.project_url || "",
    mentor: f.mentor || "",
    mentorConfirmed: !!f.mentor_ok,
    startMonth: f.start_month,
    months: Number(f.months),
    month,
    bio: f.bio || "",
    links: f.links || "",
    plan: planOf(f),
    focus: f.focus || "",
  };
}

async function dashboard(token) {
  const f = await fellowByToken(token);
  if (!f) return { status: 401, error: "That link didn't work. Use \"Email me my link\" or ask in Discord." };
  const { results } = await neon({
    queries: [
      q("SELECT * FROM fw_standups WHERE fellow_id = $1 ORDER BY week DESC", [f.id]),
      q("SELECT * FROM fw_reports WHERE fellow_id = $1 ORDER BY month", [f.id]),
      q("SELECT * FROM fw_payouts WHERE fellow_id = $1 ORDER BY month, paid_at", [f.id]),
    ],
  });
  const [standupRows, reportRows, payoutRows] = results.map((r) => r.rows);
  const core = fellowCore(f);
  const standups = standupRows.map(shapeStandup);
  const reports = reportRows.map((r) => shapeReport(r, true));
  // GitHub work (cached for 30 minutes) drives the auto-ticked to-dos, "PRs to keep moving",
  // the report helper and the pin/hide list. If GitHub is down we still answer, without it.
  const b = budget(7500);
  const work = await githubWork(f, b).catch(() => null);
  const checks = checksOf(f);
  const cur = curationOf(f);
  const derived = work ? deriveWork(work, f, cur, false) : null;
  const titles = work ? await linkTitles([...focusRefs(f), ...reportRefs(reports)], work, b).catch(() => ({})) : {};
  return {
    status: 200,
    data: {
      me: { ...core, email: f.email, discord: f.discord || "", status: f.status, public: bool(f.public) },
      thisWeek: mondayOf(),
      lastWeek: mondayOf(Date.now() - 7 * 864e5),
      stipendUsd: STIPEND_USD,
      schedule: scheduleOf(f),
      calendar: calendarOf(f),
      dueDates: calendarOf(f).map((c) => c.due),
      checks,
      months: monthsOf(f, standups, reports, work, checks),
      reviewGoal: REVIEW_GOAL,
      weekTicks: WEEK_TICKS,
      tickLabels: TICK_LABELS,
      standups,
      reports,
      // One line per month: the same payment recorded twice shows once (see payoutMonths).
      payouts: payoutMonths(payoutRows.map(shapePayout)).map(({ duplicates, duplicateIds, ...p }) => p),
      work: derived,
      curation: cur,
      focusRefs: focusRefs(f),
      titles,
    },
  };
}

async function standup(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const now = mondayOf();
  const prev = mondayOf(Date.now() - 7 * 864e5);
  const week = [now, prev].includes(body.week) ? body.week : now;
  const s = { did: clean(body.did, 2000), next: clean(body.next, 1500), blockers: clean(body.blockers, 1500), links: clean(body.links, 2000), help: !!body.help };
  const tIn = Array.isArray(body.ticks) ? body.ticks : [];
  const ticks = Object.fromEntries(Object.keys(WEEK_TICKS).filter((k) => tIn.includes(k)).map((k) => [k, true]));
  const h = Number(body.hours);
  const hours = Number.isFinite(h) && h >= 0 && h <= 80 ? Math.round(h * 2) / 2 : null;
  if (!s.did && !s.next && !Object.keys(ticks).length) return { status: 400, error: "Tick at least one box, or write a line about your week." };
  const [old] = await sql("SELECT help FROM fw_standups WHERE fellow_id = $1 AND week = $2", [f.id, week]);
  await sql(
    `INSERT INTO fw_standups (fellow_id, week, did, next, blockers, links, help, ticks, hours) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
     ON CONFLICT (fellow_id, week) DO UPDATE SET did = $3, next = $4, blockers = $5, links = $6, help = $7, ticks = $8::jsonb, hours = $9, updated_at = now()`,
    [f.id, week, s.did, s.next, s.blockers, s.links, s.help, JSON.stringify(ticks), hours],
  );
  // The organisers get each new check-in by email, so they see every week without logging in.
  if (!old && !s.help) {
    await alert(`Check-in: ${f.nick || f.name}, week of ${week}`, [
      `<p><strong>${mail.esc(f.nick || f.name)}</strong> (${mail.esc(f.project)}) posted their Monday check-in.</p>`,
      box("Ticked", Object.keys(ticks).map((k) => `✓ ${WEEK_TICKS[k]}`).join("\n")),
      box("Hours", hours != null ? String(hours) : ""),
      box("Did", s.did),
      box("Next", s.next),
      box("Blocked on", s.blockers),
      box("Links", s.links),
      `<p><a href="${SITE}/fellowships/admin" style="color:#d97706">Open the organiser page</a></p>`,
    ]);
  }
  if (s.help && !(old && bool(old.help))) {
    await alert(`Fellow needs help: ${f.nick || f.name}`, [
      `<p><strong>${mail.esc(f.name)}</strong> (${mail.esc(f.project)}) asked for help in their standup for the week of ${week}.</p>`,
      box("Blocked on", s.blockers),
      box("Did", s.did),
      box("Next", s.next),
      f.discord ? box("Discord", f.discord) : "",
      box("Email", f.email),
    ]);
  }
  return { status: 200, data: { ok: true, week } };
}

async function report(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const month = Math.round(Number(body.month));
  const current = fellowMonth(f.start_month);
  if (!(month >= 1 && month <= Number(f.months) && month <= current)) return { status: 400, error: "You can report on this month once it has started." };
  const r = {
    summary: clean(body.summary, 4000),
    prs: clean(body.prs, 3000),
    reviews: clean(body.reviews, 3000),
    other: clean(body.other, 2000),
    blockers: clean(body.blockers, 2000),
    next: clean(body.next, 2000),
    rail: ["lightning", "onchain", "ecash"].includes(body.rail) ? body.rail : "",
    address: clean(body.address, 600),
    mentor_note: clean(body.mentorNote, 2000),
    help: !!body.help,
  };
  if (r.summary.length < 40) return { status: 400, error: "Add a short summary of the month (a few sentences)." };
  const [old] = await sql("SELECT month FROM fw_reports WHERE fellow_id = $1 AND month = $2", [f.id, month]);
  await sql(
    `INSERT INTO fw_reports (fellow_id, month, summary, prs, reviews, other, blockers, next, rail, address, help, mentor_note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     ON CONFLICT (fellow_id, month) DO UPDATE SET summary = $3, prs = $4, reviews = $5, other = $6, blockers = $7,
       next = $8, rail = $9, address = $10, help = $11, mentor_note = $12, submitted_at = now()`,
    [f.id, month, r.summary, r.prs, r.reviews, r.other, r.blockers, r.next, r.rail, r.address, r.help, r.mentor_note],
  );
  await alert(`${old ? "Updated" : "New"} monthly report: ${f.name}, month ${month}`, [
    `<p><strong>${mail.esc(f.name)}</strong> ${old ? "updated" : "sent"} the report for month ${month} of ${f.months} (${mail.esc(f.project)}).${r.help ? " <strong>They asked for help.</strong>" : ""}</p>`,
    box("Summary", r.summary),
    box("PRs", r.prs),
    box("Reviews", r.reviews),
    box("Note from the mentor", r.mentor_note),
    box("Blocked on", r.blockers),
    box("Paid by", `${r.rail} ${r.address}`),
    `<p><a href="${SITE}/fellowships/admin" style="color:#d97706">Approve it on the organiser page</a></p>`,
  ]);
  return { status: 200, data: { ok: true } };
}

async function plan(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const given = Array.isArray(body.plan) ? body.plan : [];
  const out = planOf(f).map((p, i) => {
    const g = given[i] && typeof given[i] === "object" ? given[i] : null;
    const keep = p.was ? { was: p.was, why: p.why } : {};
    if (!g) return { goal: p.goal, done: p.done, ...keep };
    const goal = typeof g.goal === "string" ? clean(g.goal, 400) || p.goal : p.goal;
    // "This goal changed": keep the goal it replaced (the first one, if it changes again) and
    // why, so the public page shows the change instead of quietly rewriting the plan.
    if (!g.changed) return { goal, done: !!g.done };
    const was = p.was || (goal !== p.goal ? p.goal : "");
    return { goal, done: !!g.done, ...(was && was !== goal ? { was, why: clean(g.why, 300) } : {}) };
  });
  await sql("UPDATE fw_fellows SET plan = $2::jsonb, bio = $3, links = $4, project_url = COALESCE(NULLIF($5, ''), project_url), focus = COALESCE($6, focus) WHERE id = $1", [
    f.id,
    JSON.stringify(out),
    clean(body.bio, 600),
    clean(body.links, 600),
    urlish(body.projectUrl),
    typeof body.focus === "string" ? clean(body.focus, 1500) : null,
  ]);
  return { status: 200, data: { ok: true } };
}

// Tick or untick one of this month's to-dos.
async function check(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const month = Math.round(Number(body.month));
  if (!(month >= 1 && month <= Number(f.months)) || !CHECKS.includes(body.key)) return { status: 400, error: "Unknown to-do." };
  const all = checksOf(f);
  all[month] = { ...Object.fromEntries(CHECKS.map((k) => [k, false])), ...(all[month] || {}), [body.key]: !!body.on };
  await sql("UPDATE fw_fellows SET checks = $2::jsonb WHERE id = $1", [f.id, JSON.stringify(all)]);
  return { status: 200, data: { ok: true, checks: all } };
}

// Pin up to 6 items to the top of the public page, hide items, or hide a whole repository
// (an old university or bootcamp repo). Keys look like "owner/repo#123" and "owner/repo".
async function curate(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const cur = curationOf({ pow: { pin: body.pin, hide: body.hide, hideRepos: body.hideRepos } });
  cur.pin = cur.pin.filter((k) => !cur.hide.includes(k) && !cur.hideRepos.includes(k.split("#")[0]));
  await sql("UPDATE fw_fellows SET pow = $2::jsonb WHERE id = $1", [f.id, JSON.stringify(cur)]);
  return { status: 200, data: { ok: true, curation: cur } };
}

async function emailLink(body) {
  const email = clean(body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) return { status: 400, error: "That email doesn't look right." };
  if (!mail.emailOn()) return { status: 503, error: "Email isn't switched on yet. Ask in Discord." };
  const [f] = await sql("SELECT name, nick, email, token FROM fw_fellows WHERE lower(email) = $1", [email]);
  if (f) {
    await mail.sendTo(f.email, "Your Code Orange fellowship dashboard", [
      `Hey ${mail.esc(f.nick || f.name)}, here's your personal link. Keep it private: it signs you in. If you didn't ask for it, you can ignore this email.`,
      `<p><a href="${dashLink(f.token)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#F7931A;color:#000;font-weight:700;text-decoration:none">Open my fellow dashboard</a></p>`,
    ]);
  }
  // Same answer either way, so the form doesn't reveal who is a fellow.
  return { status: 200, data: { ok: true } };
}

// The fellow swaps their sign-in link for a new one (the old link stops working everywhere)
// and gets the new one by email.
async function rotate(body) {
  const f = await fellowByToken(clean(body.token, 64));
  if (!f) return { status: 401, error: "Please sign in again." };
  const token = crypto.randomBytes(18).toString("base64url");
  await sql("UPDATE fw_fellows SET token = $2 WHERE id = $1", [f.id, token]);
  if (mail.emailOn()) {
    try {
      await mail.sendTo(f.email, "Your new Code Orange dashboard link", [
        `Hey ${mail.esc(f.nick || f.name)}, you asked for a new sign-in link, so your old one no longer works on any device.`,
        `<p><a href="${dashLink(token)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#F7931A;color:#000;font-weight:700;text-decoration:none">Open my fellow dashboard</a></p>`,
      ]);
    } catch (err) {
      console.error("fellowship: new link email failed", err.message);
    }
  }
  return { status: 200, data: { ok: true, token } };
}

// ---------- Mentors ----------
// Each fellow has a private mentor link (/fellowships/mentor?k=<key>) the organisers paste to the
// mentor in Discord or email, so confirming never depends on an email landing in the inbox.
const MENTOR_KEY_RE = /^[a-f0-9]{64}$/;
const mentorLink = (key) => `${SITE}/fellowships/mentor?k=${key}`;
async function fellowByMentorKey(key) {
  if (!MENTOR_KEY_RE.test(key || "")) return null;
  const [f] = await sql("SELECT * FROM fw_fellows WHERE mentor_key = $1", [key]);
  return f || null;
}

async function mentorView(key) {
  const f = await fellowByMentorKey(key);
  if (!f) return { status: 404, error: "This mentor link doesn't work. Ask the Code Orange team for a new one." };
  const { results } = await neon({
    queries: [
      q("SELECT * FROM fw_standups WHERE fellow_id = $1 ORDER BY week DESC", [f.id]),
      q("SELECT * FROM fw_reports WHERE fellow_id = $1 ORDER BY month", [f.id]),
    ],
  });
  const standups = results[0].rows.map(shapeStandup);
  const reports = results[1].rows.map((r) => shapeReport(r, true));
  const work = (await cachedWork([f])).get(Number(f.id)) || null;
  const core = fellowCore(f);
  const months = monthsOf(f, standups, reports, work, checksOf(f));
  return {
    status: 200,
    data: {
      fellow: { ...core, discord: f.discord || "", schedule: scheduleOf(f), calendar: calendarOf(f), checks: checksOf(f) },
      mentorOk: iso(f.mentor_ok),
      mentorNote: f.mentor_note || "",
      weekTicks: WEEK_TICKS,
      tickLabels: TICK_LABELS,
      reviewGoal: REVIEW_GOAL,
      months: months.map(({ todos, done, total, month, ym }) => ({ month, ym, done, total, todos: todos.map(({ key, done: d, auto }) => ({ key, done: d, auto })) })),
      checkins: standups.slice(0, 4).map((x) => { const { links, ...rest } = x; return rest; }),
    },
  };
}

async function mentorConfirm(body) {
  const f = await fellowByMentorKey(clean(body.key, 80));
  if (!f) return { status: 404, error: "This mentor link doesn't work. Ask the Code Orange team for a new one." };
  const note = clean(body.note, 1000);
  const name = clean(body.name, 120);
  const first = !f.mentor_ok;
  await sql("UPDATE fw_fellows SET mentor_ok = COALESCE(mentor_ok, now()), mentor_note = COALESCE(NULLIF($2, ''), mentor_note), mentor = COALESCE(NULLIF($3, ''), mentor) WHERE id = $1", [f.id, note, name]);
  if (first) {
    await alert(`Mentor confirmed: ${name || f.mentor || "mentor"} for ${f.nick || f.name}`, [
      `<p><strong>${mail.esc(name || f.mentor || "The mentor")}</strong> confirmed they'll mentor <strong>${mail.esc(f.nick || f.name)}</strong> (${mail.esc(f.project)}).</p>`,
      note ? `<p>Their note: ${mail.esc(note)}</p>` : "",
    ]);
  }
  return { status: 200, data: { ok: true } };
}

// ---------- GitHub work: proof of work, PRs to keep moving, auto to-dos ----------
// One cached snapshot per fellow (fw_gh_cache, 30 minutes): their PRs on other people's
// repositories, the PRs they reviewed or ACKed since starting, the issues they opened since
// starting, and the date and verdict of each review. On a GitHub error we serve the last good
// snapshot. GitHub allows few unauthenticated calls from shared server IPs, so each PR's reviews
// are cached on their own and only fetched again when that PR changes; a PR we couldn't load yet
// comes back as "pending" and the browser fills it in (assets/fellowship/fellow.js).
const GH_API = "https://api.github.com";
const GH_V = 2; // bump when the snapshot's shape changes
const GH_FRESH_S = 1800;
const ghHeaders = () => {
  const h = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
};
// A time budget for one request, so a slow GitHub never runs the function out of time.
const budget = (ms) => ({ until: Date.now() + ms });
const left = (b) => (b ? b.until - Date.now() : 5000);
async function ghGet(path, b, timeout = 4500) {
  const ms = Math.min(timeout, left(b));
  if (ms < 400) throw new Error("GitHub: out of time");
  const r = await fetch(`${GH_API}${path}`, { headers: ghHeaders(), signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}
// "owner/repo#123", lower case: one key per PR or issue, whatever the link looked like.
const ghKey = (repo, n) => `${String(repo).toLowerCase()}#${Number(n)}`;
function shapeGhItem(it) {
  const pr = it.pull_request || null;
  const repo = (it.repository_url || "").split("/repos/")[1] || "";
  return {
    key: ghKey(repo, it.number),
    title: String(it.title || ""),
    url: it.html_url,
    repo,
    number: Number(it.number),
    state: pr && pr.merged_at ? "merged" : it.state === "open" && it.draft ? "draft" : it.state,
    createdAt: it.created_at,
    updatedAt: it.updated_at,
    closedAt: it.closed_at || null,
    mergedAt: (pr && pr.merged_at) || null,
  };
}
async function ghSearch(query, perPage, b) {
  const d = await ghGet(`/search/issues?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=${perPage}`, b, 5500);
  const items = (d.items || []).map(shapeGhItem);
  return { items, total: Number(d.total_count) || items.length };
}

// The searches behind a fellow's GitHub work ("-user:" leaves out their own repositories).
// The pages link to them ("see them on GitHub") and the browser runs them itself if our
// server has nothing to show.
const ghQueries = (github, startYm) => ({
  authored: `is:pr author:${github} -user:${github}`,
  merged: `is:pr is:merged author:${github} -user:${github} merged:>=${startYm}-01`,
  opened: `is:pr author:${github} -user:${github} created:>=${startYm}-01`,
  reviewed: `is:pr reviewed-by:${github} -author:${github} -user:${github} updated:>=${startYm}-01`,
  commented: `is:pr commenter:${github} -author:${github} -user:${github} updated:>=${startYm}-01`,
  issues: `is:issue author:${github} -user:${github} created:>=${startYm}-01`,
  before: `is:pr is:merged author:${github} -user:${github} merged:<${startYm}-01`,
  // The names older copies of the page script use.
  prs: `is:pr author:${github} -user:${github} created:>=${startYm}-01`,
  reviews: `is:pr reviewed-by:${github} -author:${github} -user:${github} updated:>=${startYm}-01`,
});

// A review's verdict. Bitcoin projects write it at the start of a line ("ACK 3f2a1b",
// "utACK", "Concept ACK", "NACK"); otherwise we use GitHub's review state. Quoted lines are
// someone else's words, so they're skipped. Lower case ("ack 3f2a1b") counts only when a
// commit hash or the end of the line follows, so "track", "ackee" or "crack on" never do.
const ACK_RE = /^[ \t*_~]*((?:Concept|Approach)[ \t]+N?ACK|Code[ \t-]?[Rr]eview[ \t]+ACK|Tested[ \t]+ACK|[Rr]e-?ACK|utACK|tACK|crACK|NACK|ACK)\b/m;
const ACK_LOOSE_RE = /^[ \t*_~]*(concept[ \t]+n?ack|approach[ \t]+n?ack|re-?ack|utack|tack|crack|nack|ack)(?=[ \t]+[0-9a-f]{7,40}\b|[ \t.!]*$)/im;
const ACK_NAMES = {
  "concept ack": "Concept ACK", "concept nack": "Concept NACK", "approach ack": "Approach ACK", "approach nack": "Approach NACK",
  "code review ack": "crACK", "codereview ack": "crACK", "code-review ack": "crACK", "tested ack": "tACK",
  "reack": "re-ACK", "re-ack": "re-ACK", "utack": "utACK", "tack": "tACK", "crack": "crACK", "nack": "NACK", "ack": "ACK",
};
function ackOf(body) {
  const text = String(body || "").split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");
  const m = text.match(ACK_RE) || text.match(ACK_LOOSE_RE);
  return m ? ACK_NAMES[m[1].toLowerCase().replace(/[ \t]+/g, " ")] || m[1] : null;
}
const STATE_VERDICT = { APPROVED: "Approved", CHANGES_REQUESTED: "Changes requested", COMMENTED: "Commented", DISMISSED: "Dismissed" };
const verdictOf = (body, state) => ackOf(body) || STATE_VERDICT[state] || null;
// When we show one review per PR, a decision beats a plain comment.
const DECISIONS = new Set([...Object.values(ACK_NAMES), "Approved", "Changes requested"]);

// Last good answers live in fw_gh_cache: the fellow's snapshot under their lower-case login,
// one PR's reviews under "rv:<login>:<key>", a link's title under "t:<key>". (GitHub logins
// can't contain ":", so the keys never clash.)
async function cacheGet(keys) {
  if (!keys.length) return new Map();
  const rows = await sql(
    "SELECT github, data, extract(epoch FROM now() - fetched_at) AS age FROM fw_gh_cache WHERE github IN (SELECT jsonb_array_elements_text($1::jsonb))",
    [JSON.stringify(keys)],
  ).catch(() => []);
  return new Map(rows.map((r) => [r.github, { data: parseJson(r.data), age: Number(r.age) }]));
}
async function cachePut(entries) {
  if (!entries.length) return;
  await neon({
    queries: entries.map(([k, d]) =>
      q("INSERT INTO fw_gh_cache (github, data, fetched_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (github) DO UPDATE SET data = EXCLUDED.data, fetched_at = now()", [k, JSON.stringify(d)]),
    ),
  }).catch(() => {});
}

// Every review or ACK one person left on one PR since the fellowship started: formal GitHub
// reviews (one call per 100), plus conversation comments that carry an ACK.
async function fetchReviews(p, login, b) {
  const out = [];
  for (let page = 1; page <= 2; page++) {
    const list = await ghGet(`/repos/${p.repo}/pulls/${p.number}/reviews?per_page=100&page=${page}`, b);
    if (!Array.isArray(list)) break;
    for (const r of list) {
      if (r.user && String(r.user.login).toLowerCase() === login && r.submitted_at && r.state !== "PENDING") {
        out.push({ at: r.submitted_at, verdict: verdictOf(r.body, r.state), url: r.html_url });
      }
    }
    if (list.length < 100) break;
  }
  return out;
}
async function fetchAcks(p, login, sinceIso, b) {
  const list = await ghGet(`/repos/${p.repo}/issues/${p.number}/comments?since=${encodeURIComponent(sinceIso)}&per_page=100`, b);
  return (Array.isArray(list) ? list : [])
    .filter((c) => c.user && String(c.user.login).toLowerCase() === login && c.created_at >= sinceIso)
    .map((c) => ({ at: c.created_at, verdict: ackOf(c.body), url: c.html_url }))
    .filter((c) => c.verdict);
}
const MAX_GH_CALLS = 24; // per refresh; the rest come from the cache, the next refresh or the browser
async function reviewLists(github, sinceIso, reviewed, commented, b) {
  const login = github.toLowerCase();
  const formal = new Set(reviewed.map((p) => p.key));
  const items = [...reviewed, ...commented.filter((p) => !formal.has(p.key))];
  const ck = (p) => `rv:${login}:${p.key}`;
  const cached = await cacheGet(items.map(ck));
  const fresh = (p) => { const c = cached.get(ck(p)); return c && c.data && c.data.u === p.updatedAt && Array.isArray(c.data.list) ? c.data.list : null; };
  const todo = [];
  let calls = 0;
  for (const p of items) {
    if (fresh(p)) continue;
    const cost = formal.has(p.key) ? 2 : 1;
    if (calls + cost > MAX_GH_CALLS) break;
    calls += cost;
    todo.push(p);
  }
  const got = await Promise.allSettled(
    todo.map(async (p) => {
      if (!formal.has(p.key)) return fetchAcks(p, login, sinceIso, b);
      const [reviews, acks] = await Promise.all([fetchReviews(p, login, b), fetchAcks(p, login, sinceIso, b)]);
      return [...reviews, ...acks];
    }),
  );
  const lists = new Map();
  const puts = [];
  todo.forEach((p, i) => {
    if (got[i].status !== "fulfilled") return;
    lists.set(p.key, got[i].value);
    puts.push([ck(p), { u: p.updatedAt, list: got[i].value }]);
  });
  await cachePut(puts);
  return items.map((p) => {
    const c = cached.get(ck(p));
    const old = c && c.data && Array.isArray(c.data.list) ? c.data.list : null;
    // null: we know they reviewed it but couldn't load when yet (GitHub busy).
    const list = lists.get(p.key) || fresh(p) || old;
    return { ...p, formal: formal.has(p.key), list: list || (formal.has(p.key) ? null : []) };
  });
}

async function fetchGithubWork(github, startYm, qs, b) {
  const startIso = `${startYm}-01T00:00:00Z`;
  const [authored, reviewed, commented, issues] = await Promise.all([
    ghSearch(qs.authored, 100, b),
    ghSearch(qs.reviewed, 100, b),
    ghSearch(qs.commented, 100, b),
    ghSearch(qs.issues, 100, b),
  ]);
  // Over 100 PRs: the list above may miss older merged ones, so ask for those on their own.
  let before = authored.items.filter((p) => p.mergedAt && p.mergedAt < startIso);
  let beforeTotal = before.length;
  let beforeComplete = authored.total <= authored.items.length;
  if (!beforeComplete) {
    const more = await ghSearch(qs.before, 100, b).catch(() => null);
    if (more) {
      before = more.items;
      beforeTotal = more.total;
      beforeComplete = more.total <= more.items.length;
    }
  }
  return {
    v: GH_V,
    start: startYm,
    at: new Date().toISOString(),
    // Still open, or merged or closed since the fellowship started.
    prs: authored.items.filter((p) => p.state === "open" || p.state === "draft" || (p.mergedAt || p.closedAt || "") >= startIso),
    reviews: await reviewLists(github, startIso, reviewed.items, commented.items, b),
    issues: issues.items,
    before: before.sort((x, y) => String(y.mergedAt).localeCompare(String(x.mergedAt))).slice(0, 100),
    beforeTotal,
    beforeComplete,
  };
}

const emptyWork = (startYm) => ({ v: GH_V, start: startYm, prs: [], reviews: [], issues: [], before: [], beforeTotal: 0, beforeComplete: true });

async function githubWork(f, b) {
  const startYm = f.start_month;
  const qs = ghQueries(f.github, startYm);
  const key = f.github.toLowerCase();
  const hit = (await cacheGet([key])).get(key);
  const good = hit && hit.data && hit.data.v === GH_V && hit.data.start === startYm ? hit.data : null;
  if (good && hit.age < GH_FRESH_S) return { ...good, ok: true, queries: qs };
  try {
    const data = await fetchGithubWork(f.github, startYm, qs, b || budget(7000));
    await cachePut([[key, data]]);
    return { ...data, ok: true, queries: qs };
  } catch (err) {
    console.error("fellowship: github", err.message);
    if (good) return { ...good, ok: true, stale: true, queries: qs };
    return { ...emptyWork(startYm), ok: false, queries: qs };
  }
}
// The saved snapshots for several fellows, without asking GitHub (organiser page, mentor page,
// fellows list).
async function cachedWork(fellows) {
  const got = await cacheGet(fellows.map((f) => f.github.toLowerCase()));
  const out = new Map();
  for (const f of fellows) {
    const hit = got.get(f.github.toLowerCase());
    if (hit && hit.data && hit.data.v === GH_V && hit.data.start === f.start_month) out.set(Number(f.id), { ...hit.data, ok: true, queries: ghQueries(f.github, f.start_month) });
  }
  return out;
}

// ---------- Which past work belongs on a Bitcoin proof-of-work page ----------
// Work from before the fellowship is grouped by repository. Bitcoin and Nostr projects come
// first; anything else (a university repo, a bootcamp) folds away under "other repositories".
// The fellow can also pin or hide items from their dashboard.
const BITCOIN_OWNERS = new Set([
  "bitcoin", "bitcoin-core", "rust-bitcoin", "bitcoindevkit", "lightningdevkit", "lightningnetwork", "lightninglabs",
  "elementsproject", "acinq", "getfloresta", "vinteumorg", "utreexo", "payjoin", "nostr-protocol", "rust-nostr",
  "nostr-dev-kit", "nbd-wtf", "cashubtc", "fedimint", "fedibtc", "mempool", "blockstream", "blockstreamresearch",
  "btcpayserver", "sparrowwallet", "spesmilo", "bitcoinjs", "bitcoinj", "btcsuite", "lnbits", "getalby", "breez",
  "mutinywallet", "joinmarket-org", "joinmarket-webui", "wasabiwallet", "zksnacks", "chaincodelabs", "bitcoin-dev-project",
  "bitcoinops", "bitcointranscripts", "2140-dev", "kernel-node", "sedited", "peer-observer", "mostrop2p", "opentollgate",
  "seedsigner", "kdmukai", "bitcoinppl", "saving-satoshi", "libreriadesatoshi", "aaron-recompile", "danielabrozzoni",
  "btrustteam", "jharveyb", "yancyribbens", "bitcoin-s", "alexbosworth", "coinos", "ark-network", "arkade-os", "sbddesign",
  "privacycodeorange", "code-orange-dev", "bitshala-incubator", "summerofbitcoin", "silent-payments", "bitcoin-dev-tools",
  "satsie", "bitcoindevs", "white-noise", "marmot-protocol", "parres-hq", "damus-io", "hzrd149", "nostrability",
]);
const BITCOIN_NAME_RE = /bitcoin|btc|lightning|nostr|cashu|ecash|fedimint|payjoin|utreexo|floresta|miniscript|taproot|silent.?payment|\bbdk\b|\bldk\b|\blnd\b|psbt|satoshi|\bsats?\b/i;
const repoOf = (url) => (String(url || "").match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]|$)/i) || [])[1] || "";
function relevanceOf(work, f) {
  const startIso = `${f.start_month}-01T00:00:00Z`;
  const owners = new Set(BITCOIN_OWNERS);
  const project = repoOf(f.project_url);
  if (project) owners.add(project.split("/")[0].toLowerCase());
  // Organisations they're working with during the fellowship.
  const now = [
    ...work.prs.filter((p) => p.createdAt >= startIso || (p.mergedAt || "") >= startIso),
    ...work.issues,
    ...work.reviews.filter((r) => (r.list || []).length),
  ];
  for (const it of now) owners.add(String(it.repo).split("/")[0].toLowerCase());
  return (repo) => {
    const [owner = "", name = ""] = String(repo).toLowerCase().split("/");
    return owners.has(owner) || BITCOIN_NAME_RE.test(name) || BITCOIN_NAME_RE.test(owner);
  };
}

// What the fellow chose to pin or hide on their public page.
const ITEM_KEY_RE = /^[\w.-]+\/[\w.-]+#\d{1,7}$/;
const REPO_KEY_RE = /^[\w.-]+\/[\w.-]+$/;
const MAX_PINS = 6;
function curationOf(f) {
  const c = parseJson(f.pow) || {};
  const list = (v, re, max) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).toLowerCase().trim()).filter((x) => re.test(x)))].slice(0, max) : []);
  return { pin: list(c.pin, ITEM_KEY_RE, MAX_PINS), hide: list(c.hide, ITEM_KEY_RE, 300), hideRepos: list(c.hideRepos, REPO_KEY_RE, 60) };
}

// The one review we show per PR (a decision beats a plain comment; the latest wins), plus how
// many times they reviewed it since the fellowship started.
function headlineReview(list, sinceIso) {
  const mine = (list || []).filter((e) => e && e.at >= sinceIso).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  if (!mine.length) return null;
  const top = mine.find((e) => DECISIONS.has(e.verdict)) || mine[0];
  return { verdict: top.verdict || "Commented", at: top.at, url: top.url, count: mine.length };
}

// Turn a snapshot into what a page shows. The public view drops what the fellow hid (and never
// says what was hidden); the dashboard keeps everything, with hidden/pinned flags.
function deriveWork(w, f, cur, publicView) {
  const startIso = `${f.start_month}-01T00:00:00Z`;
  const hide = new Set(cur.hide);
  const hideRepos = new Set(cur.hideRepos);
  const pin = new Set(cur.pin);
  const isHidden = (it) => hide.has(it.key) || hideRepos.has(String(it.repo).toLowerCase());
  const keep = (list) =>
    list.filter((it) => !(publicView && isHidden(it))).map((it) => ({ ...it, pinned: pin.has(it.key), ...(publicView ? {} : { hidden: isHidden(it) }) }));
  const relevant = relevanceOf(w, f);
  const now = Date.now();
  // merged since the start (by merge date), opened since the start, or an older PR still moving.
  const kindOf = (p) =>
    p.mergedAt && p.mergedAt >= startIso ? "merged"
    : p.createdAt >= startIso ? "opened"
    : (p.state === "open" || p.state === "draft") && p.updatedAt >= startIso ? "active"
    : null;
  const allPrs = keep(w.prs.map((p) => ({ ...p, kind: kindOf(p) })));
  const prs = allPrs.filter((p) => p.kind && (p.kind !== "active" || relevant(p.repo)));
  const reviews = [];
  const pending = [];
  for (const r of keep(w.reviews)) {
    if (r.list === null) {
      if (r.formal) pending.push({ key: r.key, title: r.title, url: r.url, repo: r.repo, number: r.number, prState: r.state, pinned: r.pinned, ...(publicView ? {} : { hidden: r.hidden }) });
      continue;
    }
    const h = headlineReview(r.list, startIso);
    if (!h) continue;
    // state/createdAt are the PR's, kept for older copies of the page script.
    reviews.push({
      key: r.key, title: r.title, url: r.url, repo: r.repo, number: r.number, state: r.state, createdAt: r.createdAt,
      prState: r.state, verdict: h.verdict, reviewedAt: h.at, reviewUrl: h.url, times: h.count, pinned: r.pinned,
      ...(publicView ? {} : { hidden: r.hidden }),
    });
  }
  reviews.sort((x, y) => String(y.reviewedAt).localeCompare(String(x.reviewedAt)));
  const issues = keep(w.issues).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  const before = keep(w.before);
  const groups = new Map();
  for (const p of before) {
    if (!groups.has(p.repo)) groups.set(p.repo, { repo: p.repo, relevant: relevant(p.repo), items: [] });
    groups.get(p.repo).items.push(p);
  }
  const project = repoOf(f.project_url).toLowerCase();
  const isProject = (g) => (g.repo.toLowerCase() === project ? 1 : 0);
  const beforeGroups = [...groups.values()]
    .map((g) => ({ ...g, count: g.items.length, ...(publicView ? {} : { hiddenRepo: hideRepos.has(g.repo.toLowerCase()) }) }))
    .sort((x, y) => isProject(y) - isProject(x) || y.relevant - x.relevant || y.count - x.count || x.repo.localeCompare(y.repo));
  const beforeRelevant = before.filter((p) => relevant(p.repo) && !(isHidden(p) && !publicView)).length;
  const hiddenCount = publicView ? 0 : before.filter(isHidden).length;
  const out = {
    ok: w.ok !== false,
    stale: !!w.stale,
    at: w.at || null,
    start: w.start,
    stats: {
      merged: prs.filter((p) => p.kind === "merged").length,
      opened: prs.filter((p) => p.createdAt >= startIso).length,
      active: prs.filter((p) => p.kind === "active").length,
      reviews: reviews.length,
      issues: issues.length,
      beforeRelevant,
      beforeOther: before.length - hiddenCount - beforeRelevant,
    },
    prs,
    reviews,
    pendingReviews: pending,
    issues,
    // Pinned items, in the order the fellow pinned them.
    pinned: [
      ...prs.map((x) => ({ ...x, type: "pr" })),
      ...reviews.map((x) => ({ ...x, type: "review" })),
      ...issues.map((x) => ({ ...x, type: "issue" })),
      ...before.map((x) => ({ ...x, type: "past" })),
    ]
      .filter((it, i, a) => it.pinned && a.findIndex((x) => x.key === it.key) === i)
      .sort((x, y) => cur.pin.indexOf(x.key) - cur.pin.indexOf(y.key)),
    beforeGroups,
    beforeTotal: w.beforeComplete ? before.length : Math.max(Number(w.beforeTotal) || 0, before.length),
    beforeComplete: !!w.beforeComplete,
    // Older copies of the page script read this one.
    before: beforeGroups.filter((g) => g.relevant).flatMap((g) => g.items).slice(0, 15),
    queries: w.queries,
  };
  // GitHub didn't answer and nothing is saved yet: the browser asks GitHub itself
  // (assets/fellowship/fellow.js), so it needs the Bitcoin owners list and the fellow's pins and
  // hides to show the same page.
  if (w.ok === false) {
    out.owners = [...BITCOIN_OWNERS];
    out.curation = cur;
  }
  if (!publicView) {
    // PRs to keep moving: their open PRs (quiet or non-Bitcoin ones fold away), and what was
    // merged or closed lately.
    out.open = allPrs
      .filter((p) => p.state === "open" || p.state === "draft")
      .map((p) => ({ ...p, quiet: now - Date.parse(p.updatedAt) > 60 * 864e5, relevant: relevant(p.repo) }));
    out.landed = allPrs
      .filter((p) => (p.mergedAt || (p.state === "closed" && p.closedAt)) && now - Date.parse(p.mergedAt || p.closedAt) < 45 * 864e5)
      .sort((x, y) => String(y.mergedAt || y.closedAt).localeCompare(String(x.mergedAt || x.closedAt)));
    // Every review entry since the start, for the month-by-month counts and check-in hints.
    out.reviewLog = w.reviews
      .filter((r) => r.list)
      .flatMap((r) => r.list.filter((e) => e.at >= startIso).map((e) => ({ ...e, key: r.key, title: r.title, prUrl: r.url, repo: r.repo, number: r.number })))
      .sort((x, y) => String(y.at).localeCompare(String(x.at)));
    out.hiddenCount = [...w.prs, ...w.reviews, ...w.issues, ...w.before].filter(isHidden).length;
  }
  return out;
}

// Titles for the GitHub links in reports and watch lists, so pages can show
// "Floresta #1105 · feat(rpc): implement JSON-RPC authentication · merged" instead of a bare URL.
const GH_LINK_RE = /https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:pull|issues)\/(\d+)/g;
function linkRefs(text) {
  return [...String(text || "").matchAll(GH_LINK_RE)].map((m) => ({ key: ghKey(`${m[1]}/${m[2]}`, m[3]), repo: `${m[1]}/${m[2]}`, number: Number(m[3]) }));
}
// "#1105" means a PR or issue on the fellow's project repository.
function focusRefs(f) {
  const project = repoOf(f.project_url);
  const out = linkRefs(f.focus);
  if (project) for (const m of String(f.focus || "").matchAll(/(?:^|[\s,(])#(\d+)\b/g)) out.push({ key: ghKey(project, m[1]), repo: project, number: Number(m[1]) });
  return out.filter((r, i) => out.findIndex((x) => x.key === r.key) === i).slice(0, 20);
}
const MAX_TITLE_FETCHES = 12;
async function linkTitles(refs, work, b) {
  const known = new Map();
  for (const it of [...work.before, ...work.issues, ...work.reviews, ...work.prs]) known.set(it.key, { title: it.title, state: it.state, url: it.url });
  const out = {};
  const missing = [];
  for (const r of refs) {
    if (out[r.key] || missing.some((x) => x.key === r.key)) continue;
    const k = known.get(r.key);
    if (k) out[r.key] = k;
    else missing.push(r);
  }
  if (!missing.length) return out;
  const cached = await cacheGet(missing.map((r) => `t:${r.key}`));
  const todo = [];
  for (const r of missing) {
    const c = cached.get(`t:${r.key}`);
    if (c && c.data) out[r.key] = c.data;
    if (!c || !c.data || c.age > 3600) todo.push(r);
  }
  const batch = todo.slice(0, MAX_TITLE_FETCHES);
  const got = await Promise.allSettled(batch.map((r) => ghGet(`/repos/${r.repo}/issues/${r.number}`, b, 3500)));
  const puts = [];
  batch.forEach((r, i) => {
    if (got[i].status !== "fulfilled") return;
    const it = shapeGhItem(got[i].value);
    const d = { title: it.title, state: it.state, url: it.url };
    out[r.key] = d;
    puts.push([`t:${r.key}`, d]);
  });
  await cachePut(puts);
  return out;
}
const reportRefs = (reports) => reports.flatMap((r) => linkRefs([r.summary, r.prs, r.reviews, r.other, r.next].join("\n")));

// ---------- Each month's to-dos, ticked from what we can see ----------
const SOCIAL_RE = /https?:\/\/(?:[\w-]+\.)*(?:x\.com|twitter\.com|njump\.me|primal\.net|snort\.social|iris\.to|habla\.news|yakihonne\.com|nostr\.band|coracle\.social|substack\.com|medium\.com|dev\.to|hashnode\.dev|stacker\.news|youtube\.com|youtu\.be|linkedin\.com|mirror\.xyz)\/\S+|nostr:(?:note|nevent|naddr)1\w+/i;
const CRC_RE = /code review club|\bCRC\b/i;
const PRIVACY_RE = /privacy track/i;
const MN3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dShort = (d) => { const t = new Date(String(d).length === 10 ? `${d}T00:00:00Z` : d); return `${t.getUTCDate()} ${MN3[t.getUTCMonth()]}`; };
// A Monday check-in is about the week before it ("Last week I…"), so it counts for the
// month(s) that week falls in.
function weekMonths(week) {
  const t = Date.parse(`${week}T00:00:00Z`);
  return new Set([new Date(t - 7 * 864e5).toISOString().slice(0, 7), new Date(t - 864e5).toISOString().slice(0, 7)]);
}
function ghMonth(w, ym) {
  const inYm = (d) => !!d && String(d).slice(0, 7) === ym;
  return {
    merged: w.prs.filter((p) => inYm(p.mergedAt)).length,
    opened: w.prs.filter((p) => inYm(p.createdAt)).length,
    reviews: w.reviews.filter((r) => (r.list || []).some((e) => inYm(e.at))).length,
    issues: w.issues.filter((i) => inYm(i.createdAt)).length,
  };
}
// standups and reports are shaped (shapeStandup / shapeReport with private fields); work is a
// snapshot (or null); checks are the fellow's own ticks.
function monthStatus(f, k, standups, reports, work, checks) {
  const ym = ymOf(monthNo(f.start_month) + k - 1);
  const weeks = standups.filter((s) => weekMonths(s.week).has(ym)).sort((x, y) => x.week.localeCompare(y.week));
  const withTick = (t) => weeks.filter((s) => (s.ticks || []).includes(t));
  const fromCheckin = (t) => { const w = withTick(t); return w.length ? `ticked in your ${dShort(w[0].week)} check-in` : null; };
  const rep = reports.find((r) => Number(r.month) === k);
  const repText = rep ? [rep.summary, rep.prs, rep.reviews, rep.other, rep.next].join("\n") : "";
  const repReviews = rep ? new Set(linkRefs(rep.reviews).map((r) => r.key)).size : 0;
  const gh = work && work.ok !== false ? ghMonth(work, ym) : null;
  const manual = (checks && checks[k]) || {};
  const legacy = withTick("session");
  const mentorFirst = String(f.mentor || "").trim().split(/\s+/)[0] || "";
  const mentorRe = mentorFirst.length >= 3 ? new RegExp(`\\b${mentorFirst.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : null;
  const postWeek = weeks.find((s) => SOCIAL_RE.test([s.did, s.next, s.links].join("\n")));
  const reviewTicks = withTick("review").length;
  const auto = {
    reviews:
      gh && gh.reviews >= REVIEW_GOAL ? `${gh.reviews} PRs reviewed on GitHub`
      : repReviews >= REVIEW_GOAL ? `${repReviews} reviews listed in your report`
      : reviewTicks >= REVIEW_GOAL ? `ticked in ${reviewTicks} check-ins`
      : null,
    mentor:
      fromCheckin("mentor") ||
      (rep && rep.mentorNote ? "your mentor's note is in your report" : null) ||
      (mentorRe && mentorRe.test(repText) ? `your report mentions ${mentorFirst}` : null),
    crc: fromCheckin("crc") || (CRC_RE.test(repText) ? "in your monthly report" : null),
    privacy: fromCheckin("privacy") || (PRIVACY_RE.test(repText) ? "in your monthly report" : null),
    post: fromCheckin("post") || (postWeek ? `post link in your ${dShort(postWeek.week)} check-in` : SOCIAL_RE.test(repText) ? "post link in your monthly report" : null),
  };
  const legacyHint = legacy.length ? `Your ${dShort(legacy[0].week)} check-in says you joined a session: tick it if it was this one.` : null;
  const hints = {
    reviews: gh ? `${gh.reviews} of ${REVIEW_GOAL} on GitHub so far` : null,
    crc: legacyHint,
    privacy: legacyHint,
  };
  const todos = CHECKS.map((key) => ({
    key,
    done: !!(auto[key] || manual[key]),
    auto: !!auto[key],
    manual: !!manual[key],
    evidence: auto[key] || null,
    hint: auto[key] || manual[key] ? null : hints[key] || null,
  }));
  return {
    month: k,
    ym,
    todos,
    done: todos.filter((t) => t.done).length,
    total: todos.length,
    checkins: standups.filter((s) => s.week.slice(0, 7) === ym).length,
    report: !!rep,
    gh,
  };
}
function monthsOf(f, standups, reports, work, checks) {
  const n = Math.min(fellowMonth(f.start_month), Number(f.months) || MONTHS);
  return Array.from({ length: Math.max(0, n) }, (_, i) => monthStatus(f, i + 1, standups, reports, work, checks));
}

// ---------- Public proof of work ----------
async function publicList() {
  const rows = await sql("SELECT * FROM fw_fellows WHERE public AND status <> 'ended' ORDER BY start_month, id");
  const works = await cachedWork(rows);
  return {
    fellows: rows.map((f) => {
      const c = fellowCore(f);
      const w = works.get(Number(f.id));
      const d = w ? deriveWork(w, f, curationOf(f), true) : null;
      return {
        github: c.github, name: c.name, project: c.project, month: c.month, months: c.months, startMonth: c.startMonth,
        graduated: f.status === "graduated", milestonesDone: c.plan.filter((p) => p.done).length,
        ...(d ? { merged: d.stats.merged, reviews: d.stats.reviews } : {}),
      };
    }),
  };
}

async function publicFellow(github) {
  if (!GITHUB_RE.test(github)) return { status: 404, error: "No fellow with that name." };
  const [f] = await sql("SELECT * FROM fw_fellows WHERE lower(github) = lower($1) AND public", [github]);
  if (!f) return { status: 404, error: "No fellow with that name." };
  const b = budget(8000);
  const [{ results }, work] = await Promise.all([
    neon({
      queries: [
        q("SELECT * FROM fw_reports WHERE fellow_id = $1 ORDER BY month DESC", [f.id]),
        q("SELECT count(*) AS n, max(week) AS last FROM fw_standups WHERE fellow_id = $1", [f.id]),
      ],
    }),
    githubWork(f, b),
  ]);
  const [reports, [st]] = results.map((r) => r.rows);
  const shaped = reports.map((r) => shapeReport(r, false));
  const gh = deriveWork(work, f, curationOf(f), true);
  gh.titles = await linkTitles(reportRefs(shaped), work, b).catch(() => ({}));
  return {
    status: 200,
    data: {
      fellow: { ...fellowCore(f), graduated: f.status === "graduated" },
      reports: shaped,
      standupWeeks: Number(st.n),
      lastStandup: st.last || null,
      github: gh,
    },
  };
}


// ---------- Organisers ----------
async function overview(withPrivate) {
  const { results } = await neon({
    queries: [
      q("SELECT * FROM fw_applications ORDER BY created_at DESC"),
      q("SELECT * FROM fw_fellows ORDER BY start_month, id"),
      q("SELECT * FROM fw_standups ORDER BY week DESC"),
      q("SELECT * FROM fw_reports ORDER BY month"),
      q("SELECT * FROM fw_payouts ORDER BY paid_at"),
    ],
  });
  const [apps, fellows, standups, reports, payouts] = results.map((r) => r.rows);
  const works = await cachedWork(fellows);
  const thisWeek = mondayOf();
  const lastWeek = mondayOf(Date.now() - 7 * 864e5);
  const today = new Date().toISOString().slice(0, 10);
  return {
    thisWeek,
    weekTicks: WEEK_TICKS,
    tickLabels: TICK_LABELS,
    applications: apps.map((a) => ({
      id: Number(a.id),
      track: a.track || "developer",
      name: a.name,
      ...(withPrivate ? { email: a.email } : {}),
      discord: a.discord || "",
      github: a.github,
      nostr: a.nostr || "",
      region: a.region || "",
      hours: a.hours || "",
      project: a.project,
      projectUrl: a.project_url || "",
      proof: a.proof || "",
      plan: a.plan,
      why: a.why || "",
      mentor: a.mentor || "",
      ready: parseJson(a.ready) || {},
      status: a.status,
      notes: a.notes || "",
      createdAt: iso(a.created_at),
    })),
    fellows: fellows.map((f) => {
      const id = f.id;
      const mine = standups.filter((s) => s.fellow_id === id);
      const reps = reports.filter((r) => r.fellow_id === id);
      const pays = payouts.filter((p) => p.fellow_id === id).map(shapePayout);
      const payMonths = payoutMonths(pays);
      const core = fellowCore(f);
      const flags = [];
      const active = ["green", "yellow", "red"].includes(f.status) && core.month >= 1 && core.month <= core.months + 1;
      if (active) {
        if (!mine.some((s) => s.week === thisWeek || s.week === lastWeek) && core.month >= 1) flags.push("No check-in for 2 weeks");
        for (let k = 1; k <= Math.min(core.month, core.months); k++) {
          if (!reps.some((r) => Number(r.month) === k) && today > reportDue(f, k)) flags.push(`Month ${k} report overdue`);
          else if (reps.some((r) => Number(r.month) === k && bool(r.approved)) && !pays.some((p) => p.month === k)) flags.push(`Month ${k} approved, pay by ${payBy(f, k)}`);
        }
      }
      for (const m of payMonths) {
        if (m.duplicates) flags.push(`Month ${m.month} payout recorded ${m.duplicates + 1} times: delete the extra record`);
        if (m.sats == null) flags.push(`Month ${m.month} payout has no sats: add them`);
      }
      if (mine.some((s) => bool(s.help) && s.week >= lastWeek) || reps.some((r) => bool(r.help) && Number(r.month) >= core.month - 1)) flags.push("Asked for help");
      const shapedStandups = mine.map(shapeStandup);
      const shapedReports = reps.map((r) => shapeReport(r, true));
      const work = works.get(Number(id)) || null;
      return {
        id: Number(id),
        ...core,
        ...(withPrivate ? { email: f.email, token: f.token, mentorLink: f.mentor_key ? mentorLink(f.mentor_key) : "" } : {}),
        mentorOk: iso(f.mentor_ok),
        mentorNote: f.mentor_note || "",
        discord: f.discord || "",
        status: f.status,
        public: bool(f.public),
        notes: f.notes || "",
        flags,
        schedule: scheduleOf(f),
        calendar: calendarOf(f),
        dueDates: calendarOf(f).map((c) => c.due),
        checks: checksOf(f),
        // Named apart from `months` (how long the fellowship runs, from fellowCore).
        monthTodos: monthsOf(f, shapedStandups, shapedReports, work, checksOf(f)),
        // Named apart from `github` (the login, from fellowCore) so it can't replace it.
        ghStats: work ? deriveWork(work, f, curationOf(f), true).stats : null,
        standups: shapedStandups,
        reports: shapedReports.map((out) => {
          if (!withPrivate) delete out.address;
          return out;
        }),
        payouts: pays,
        payMonths: payMonths.map(({ duplicateIds, ...m }) => ({ ...m, duplicateIds: withPrivate ? duplicateIds : [] })),
        paidUsd: payMonths.reduce((n, m) => n + m.usd, 0),
      };
    }),
  };
}

async function coinbaseRate() {
  const r = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot", { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!r || !r.ok) return { status: 502, error: "Coinbase didn't answer. Try again or type the price in." };
  const data = await r.json();
  const rate = Number(data && data.data && data.data.amount);
  if (!(rate > 0)) return { status: 502, error: "Coinbase sent an odd price." };
  return { status: 200, data: { rate, sats: Math.round((STIPEND_USD / rate) * 1e8), at: new Date().toISOString(), source: "Coinbase BTC-USD spot" } };
}

async function adminApp(body) {
  const id = Number(body.id);
  if (!Number.isInteger(id)) return { status: 400, error: "Unknown application." };
  const status = APP_STATUSES.includes(body.status) ? body.status : null;
  await sql("UPDATE fw_applications SET status = COALESCE($2, status), notes = COALESCE($3, notes), updated_at = now() WHERE id = $1", [
    id,
    status,
    typeof body.notes === "string" ? clean(body.notes, 3000) : null,
  ]);
  return { status: 200, data: { ok: true } };
}

async function adminAccept(body) {
  const id = Number(body.id);
  const [a] = await sql("SELECT * FROM fw_applications WHERE id = $1", [id]);
  if (!a) return { status: 404, error: "Unknown application." };
  const start = MONTH_RE.test(body.start) ? body.start : null;
  if (!start) return { status: 400, error: "Pick the first month (like 2027-01)." };
  const months = Number.isInteger(body.months) && body.months >= 1 && body.months <= 12 ? body.months : MONTHS;
  const schedule = SCHEDULES.includes(body.schedule) ? body.schedule : "next";
  const mentor = clean(body.mentor, 120);
  // Milestones typed by the organiser, one line per month (optional; the fellow can edit them).
  const lines = clean(body.plan, 3000).split("\n").map((l) => l.replace(/^\s*[•*·-]\s*/, "").replace(/^\s*(?:month\s*\d+|[A-Za-z]{3,9}|\d+)\s*[:.)]\s*/i, "").trim()).filter(Boolean);
  const plan = lines.length ? JSON.stringify(Array.from({ length: months }, (_, i) => ({ goal: clean(lines[i] || "", 400), done: false }))) : null;
  const focus = clean(body.focus, 1500) || null;
  const nick = clean(body.nick, 40) || null;
  const token = crypto.randomBytes(18).toString("base64url");
  const mentorKey = crypto.randomBytes(32).toString("hex");
  let fellow;
  try {
    [fellow] = await sql(
      `INSERT INTO fw_fellows (application_id, github, name, email, discord, token, project, project_url, mentor, start_month, months, schedule, plan, focus, nick, mentor_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16) RETURNING id`,
      [a.id, a.github, a.name, a.email, a.discord, token, clean(body.project, 120) || a.project, a.project_url, mentor || null, start, months, schedule, plan, focus, nick, mentorKey],
    );
  } catch (err) {
    if (err.code === "23505") return { status: 409, error: "This GitHub user is already a fellow." };
    throw err;
  }
  await sql("UPDATE fw_applications SET status = 'accepted', updated_at = now() WHERE id = $1", [a.id]);
  let emailed = false;
  if (mail.emailOn() && body.email !== false) {
    const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const startLabel = `1 ${MN[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`;
    const rhythm = schedule === "end" ? "send your monthly report by the 21st, and you're paid before the end of that month" : "send your monthly report by the 5th of the next month, and you're paid by the 10th";
    try {
      await mail.sendTo(a.email, "Your Code Orange fellow dashboard 🧡", [
        `Hey ${mail.esc(nick || a.name)}, welcome to the Code Orange developer fellowship! It starts on ${startLabel} and runs for ${months} months${mentor ? `, with ${mail.esc(mentor)} as your mentor` : ""}.`,
        "Everything lives on your fellow dashboard: your Monday check-in, your monthly report (it doubles as your invoice), your milestones, this month's to-dos and your payouts.",
        "How signing in works: there's no password. The button below is your personal key and signs you in on this device. Keep it private and don't forward this email. Lost it, or on a new device? Go to codeorange.dev/fellowships/me, type this email address and we'll email you the link again. You can also swap it for a new link from the dashboard at any time, which signs out every other device.",
        `<p><a href="${dashLink(token)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#F7931A;color:#000;font-weight:700;text-decoration:none">Open my fellow dashboard</a></p>`,
        `The rhythm: a short check-in every Monday; ${rhythm}.`,
        "First steps: check your milestones on the dashboard and post your first check-in on the first Monday (tick a few boxes, add a line if you like). Your PRs, reviews and issues show up on their own from GitHub, and so does your public proof-of-work page.",
        `<p>Guidelines: <a href="${SITE}/fellowships/guidelines" style="color:#d97706">codeorange.dev/fellowships/guidelines</a></p>`,
      ]);
      emailed = true;
    } catch (err) {
      console.error("fellowship: welcome failed", err.message);
    }
  }
  return { status: 200, data: { ok: true, id: Number(fellow.id), link: dashLink(token), mentorLink: mentorLink(mentorKey), emailed } };
}

async function adminFellow(body) {
  const id = Number(body.id);
  if (!Number.isInteger(id)) return { status: 400, error: "Unknown fellow." };
  const status = FELLOW_STATUSES.includes(body.status) ? body.status : null;
  const months = Number.isInteger(body.months) && body.months >= 1 && body.months <= 12 ? body.months : null;
  await sql(
    `UPDATE fw_fellows SET
       mentor_ok = CASE WHEN $3::text IS NOT NULL AND $3::text IS DISTINCT FROM mentor THEN NULL WHEN $12::boolean THEN COALESCE(mentor_ok, now()) ELSE mentor_ok END,
       mentor_key = CASE WHEN $3::text IS NOT NULL AND $3::text IS DISTINCT FROM mentor THEN $11 ELSE mentor_key END,
       status = COALESCE($2, status), mentor = COALESCE($3, mentor), public = COALESCE($4, public),
       months = COALESCE($5, months), start_month = COALESCE($6, start_month), project = COALESCE($7, project), notes = COALESCE($8, notes),
       schedule = COALESCE($9, schedule), nick = COALESCE($10, nick)
     WHERE id = $1`,
    [
      id,
      status,
      typeof body.mentor === "string" ? clean(body.mentor, 120) : null,
      typeof body.public === "boolean" ? body.public : null,
      months,
      MONTH_RE.test(body.start) ? body.start : null,
      typeof body.project === "string" && body.project.trim() ? clean(body.project, 120) : null,
      typeof body.notes === "string" ? clean(body.notes, 3000) : null,
      SCHEDULES.includes(body.schedule) ? body.schedule : null,
      typeof body.nick === "string" ? clean(body.nick, 40) : null,
      crypto.randomBytes(32).toString("hex"),
      // The mentor confirmed some other way (email, a call): the organiser ticks it here.
      body.mentorOk === true,
    ],
  );
  return { status: 200, data: { ok: true } };
}

async function adminApprove(body) {
  const id = Number(body.id);
  const month = Number(body.month);
  await sql("UPDATE fw_reports SET approved = $3 WHERE fellow_id = $1 AND month = $2", [id, month, body.approved !== false]);
  return { status: 200, data: { ok: true } };
}

async function adminPayout(body) {
  const id = Number(body.id);
  const month = Number(body.month);
  const usd = Number(body.usd || STIPEND_USD);
  const rate = Number(body.rate) || null;
  if (!Number.isInteger(id) || !(month >= 1 && month <= 12) || !(usd > 0 && usd < 100000)) return { status: 400, error: "Check the month and amount." };
  const sats = Number(body.sats) > 0 ? Math.round(Number(body.sats)) : rate ? Math.round((usd / rate) * 1e8) : null;
  const paid = /^\d{4}-\d\d-\d\d$/.test(body.paidAt) ? body.paidAt : null;
  // One payout per month unless the organiser says this is an extra payment, so a double click
  // or a retry can't record the same month twice.
  if (body.extra !== true) {
    const [dup] = await sql("SELECT id FROM fw_payouts WHERE fellow_id = $1 AND month = $2 LIMIT 1", [id, month]);
    if (dup) return { status: 409, error: `Month ${month} already has a payout recorded. If this is an extra payment, confirm it and save again.` };
  }
  await sql("INSERT INTO fw_payouts (fellow_id, month, usd, rate, sats, rail, ref, paid_at) VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8::timestamptz, now()))", [
    id,
    month,
    usd,
    rate,
    sats,
    clean(body.rail, 30),
    clean(body.ref, 300),
    paid,
  ]);
  return { status: 200, data: { ok: true, sats } };
}

async function adminPayoutDelete(body) {
  await sql("DELETE FROM fw_payouts WHERE id = $1", [Number(body.payout)]);
  return { status: 200, data: { ok: true } };
}

// Fill in what a payout record is missing (usually the sats or the BTC price).
async function adminPayoutEdit(body) {
  const id = Number(body.payout);
  if (!Number.isInteger(id)) return { status: 400, error: "Unknown payout." };
  const [p] = await sql("SELECT * FROM fw_payouts WHERE id = $1", [id]);
  if (!p) return { status: 404, error: "Unknown payout." };
  const rate = Number(body.rate) > 0 ? Number(body.rate) : num(p.rate);
  const sats = Number(body.sats) > 0 ? Math.round(Number(body.sats)) : num(p.sats) || (rate ? Math.round((Number(p.usd) / rate) * 1e8) : null);
  await sql("UPDATE fw_payouts SET rate = $2, sats = $3, ref = COALESCE(NULLIF($4, ''), ref) WHERE id = $1", [id, rate, sats, clean(body.ref, 300)]);
  return { status: 200, data: { ok: true, sats } };
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!connectionString) return res.status(503).json({ error: "Applications open soon." });
  try {
    await ensureTables();
    const send = (r) => res.status(r.status).json(r.error ? { error: r.error } : r.data);
    if (req.method === "GET") {
      const query = req.query || {};
      if (query.report !== undefined) {
        if (!isReport(req)) return res.status(401).json({ error: "Wrong report key." });
        return res.status(200).json(await overview(false));
      }
      if (query.admin !== undefined) {
        if (!isAdmin(req)) return res.status(401).json({ error: "Wrong admin key." });
        if (query.rate !== undefined) return send(await coinbaseRate());
        return res.status(200).json(await overview(true));
      }
      if (query.mentor !== undefined) return send(await mentorView(clean(String(query.mentor), 80)));
      if (query.fellows !== undefined) {
        res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
        return res.status(200).json(await publicList());
      }
      if (query.fellow !== undefined) {
        const r = await publicFellow(clean(String(query.fellow), 60));
        if (!r.error) res.setHeader("Cache-Control", r.data.github.ok ? "public, s-maxage=600, stale-while-revalidate=3600" : "public, s-maxage=60");
        return send(r);
      }
      return send(await dashboard(clean(req.headers["x-fw-token"], 64)));
    }
    if (req.method === "POST") {
      if (!sameOrigin(req)) return res.status(403).json({ error: "Please use codeorange.dev." });
      const body = readBody(req);
      const admin = (fn) => (isAdmin(req) ? fn(body) : { status: 401, error: "Wrong admin key." });
      const actions = {
        apply: () => apply(body, req),
        link: () => emailLink(body),
        standup: () => standup(body),
        report: () => report(body),
        plan: () => plan(body),
        check: () => check(body),
        curate: () => curate(body),
        rotate: () => rotate(body),
        "mentor-confirm": () => mentorConfirm(body),
        "admin-app": () => admin(adminApp),
        "admin-copy": () => admin(adminCopy),
        "admin-accept": () => admin(adminAccept),
        "admin-fellow": () => admin(adminFellow),
        "admin-approve": () => admin(adminApprove),
        "admin-payout": () => admin(adminPayout),
        "admin-payout-delete": () => admin(adminPayoutDelete),
        "admin-payout-edit": () => admin(adminPayoutEdit),
      };
      return send(Object.hasOwn(actions, body.action) ? await actions[body.action]() : { status: 400, error: "Unknown action." });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (err) {
    console.error("fellowship api:", err);
    return res.status(500).json({ error: "Something went wrong. Please try again in a minute." });
  }
};
