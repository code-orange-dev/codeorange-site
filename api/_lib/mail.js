// Emails for the Decoding Bitcoin cohort, and syncing sign-ups to MailerLite.
//
// Both switch on by themselves once their keys are in Vercel's environment variables:
//   RESEND_API_KEY      sends the welcome email and "email me my link" (resend.com)
//   MB_EMAIL_FROM       optional sender, default "Code Orange Dev School <cohort@codeorange.dev>"
//                       (the domain must be verified in Resend)
//   MAILERLITE_API_KEY  adds every sign-up to a MailerLite group, for reminders before each Monday
//   MAILERLITE_GROUP    optional group name, default "Decoding Bitcoin cohort" (created if missing)
// Without the keys nothing is sent and sign-ups work as before.

const SITE = "https://codeorange.dev";
const DISCORD = "https://discord.gg/ZtvA79paWa";
// Keep in step with assets/mastering-bitcoin/cohort.js.
const FIRST_SESSION = new Date("2026-11-16T11:00:00Z"); // Monday 7pm UTC+8
const SESSION_MINUTES = 90;
const WEEKS = 10;

const emailOn = () => !!process.env.RESEND_API_KEY;
const mailerliteOn = () => !!process.env.MAILERLITE_API_KEY;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const personalLink = (token) => `${SITE}/decoding-bitcoin/me?me=${encodeURIComponent(token)}`;

function calendarLink({ week, start } = { week: 1, start: FIRST_SESSION }) {
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(start.getTime() + SESSION_MINUTES * 6e4);
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({
    action: "TEMPLATE",
    text: "Decoding Bitcoin study cohort",
    dates: `${stamp(start)}/${stamp(end)}`,
    recur: `RRULE:FREQ=WEEKLY;COUNT=${WEEKS - week + 1}`,
    details: `Weekly session on Discord: ${DISCORD}\nThis week's lessons and questions: ${SITE}/decoding-bitcoin`,
    location: "Discord",
  });
}

async function send(to, subject, lines, replyTo, opts = {}) {
  const html = `<div style="font:16px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;max-width:560px">${lines
    .map((l) => (l.startsWith("<") ? l : `<p>${l}</p>`))
    .join("")}<p style="color:#777;font-size:13px">Code Orange Dev School · <a href="${SITE}" style="color:#d97706">codeorange.dev</a></p></div>`;
  const text = html.replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, "$2 ($1)").replace(/<li>/g, "- ").replace(/<br>|<\/(p|li|ul)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.MB_EMAIL_FROM || "Code Orange Dev School <cohort@codeorange.dev>",
      reply_to: replyTo || "hello@codeorange.dev",
      to: [to],
      ...(opts.bcc ? { bcc: [opts.bcc] } : {}),
      subject,
      html,
      text,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const button = (href, label) =>
  `<p><a href="${href}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#F7931A;color:#000;font-weight:700;text-decoration:none">${label}</a></p>`;

const POSTER = `${SITE}/assets/og/decoding-bitcoin.jpg`;
const link = (href, label) => `<a href="${href}" style="color:#d97706">${label}</a>`;

// The welcome email always talks about the next call, so someone who signs up in week 7 isn't told
// that the cohort "starts" on a date in the past. After the last call it points at the recordings.
function nextSession(now = Date.now()) {
  for (let w = 0; w < WEEKS; w++) {
    const start = FIRST_SESSION.getTime() + w * 7 * 864e5;
    if (start + SESSION_MINUTES * 6e4 > now) return { week: w + 1, start: new Date(start) };
  }
  return null;
}

const RECAPS = `${SITE}/session-notes/decoding-bitcoin`;

function sendWelcome({ email, name, token }, now = Date.now()) {
  const mine = personalLink(token);
  const next = nextSession(now);
  const day = next && next.start.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Makassar" }).replace(",", "");
  const poster = `<p><a href="${SITE}/decoding-bitcoin"><img src="${POSTER}" width="560" alt="Decoding Bitcoin: learn it together. Free study cohort on Discord." style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:12px"></a></p>`;
  const dash = `Keep this email. Your personal link signs you in on any device.`;

  if (!next) {
    return send(email, "You're in! Decoding Bitcoin, at your own pace", [
      poster,
      `Hey ${esc(name)}, you're in! 🧡`,
      "The Monday calls for this group are finished, and every week is recorded. You can go through all 10 weeks at your own pace.",
      `<p><strong>1.</strong> Watch week 1.</p>${button(RECAPS, "Open the recordings")}`,
      `<p><strong>2.</strong> Stuck? Ask on ${link(DISCORD, "Discord")}. Someone will help.</p>`,
      `<p><strong>3.</strong> ${dash}</p>${button(mine, "Open my dashboard")}`,
      "The Code Orange crew",
    ]);
  }

  const late = next.week > 1;
  return send(email, late ? `You're in! Your first Decoding Bitcoin call: ${day}` : `You're in! Decoding Bitcoin starts ${day}`, [
    poster,
    `Hey ${esc(name)}, you're in! 🧡`,
    late
      ? `We're on week ${next.week} of ${WEEKS}, and you can start now. Here's the easy way in:`
      : `We meet on Discord <strong>every Monday, 7 to 8:30pm (UTC+8)</strong>, for ${WEEKS} weeks. Here's how to get ready:`,
    ...(late ? [`<p><strong>1.</strong> Watch or skim one past week. It takes the mystery out of the call.</p>${button(RECAPS, "See past weeks")}`] : []),
    `<p><strong>${late ? 2 : 1}.</strong> Join the Discord and say hi. That's where we meet.</p>${button(DISCORD, "Join the Discord")}`,
    `<p><strong>${late ? 3 : 2}.</strong> Come to the ${late ? "next" : "first"} call: <strong>${day}, 7 to 8:30pm (UTC+8)</strong>. Just listening is fine.</p>`,
    `<p><strong>${late ? 4 : 3}.</strong> ${dash}</p>${button(mine, "Open my dashboard")}`,
    `<p style="font-size:14px;color:#555">Want a reminder? Add the Mondays to ${link(calendarLink(next), "Google Calendar")} or ${link(`${SITE}/assets/mastering-bitcoin/sessions.ics`, "Apple / Outlook")}.</p>`,
    "See you Monday!<br>The Code Orange crew",
  ]);
}

function sendLink({ email, name, token }) {
  return send(email, "Your Decoding Bitcoin link", [
    `Hi ${esc(name)},`,
    "Here's your personal link for the Decoding Bitcoin study cohort. Open it on any device to see your dashboard and tick things off.",
    button(personalLink(token), "Open my dashboard"),
    "Didn't ask for this? You can ignore this email.",
  ]);
}

const dashboardLink = (token, extra = "") => `${SITE}/decoding-bitcoin/me?me=${encodeURIComponent(token)}${extra}`;

// Alumni follow-up, 3, 6 and 12 months after the last session (sent from api/cohort-me.js).
function sendFollowup({ email, name, token, months }) {
  const when = months === 12 ? "a year" : `${months} months`;
  return send(email, `It's been ${when}! How's your Bitcoin journey going?`, [
    `Hi ${esc(name)},`,
    `It's been ${when} since we finished Decoding Bitcoin together. We'd love to hear what you've been up to: building, contributing, studying, or taking a break. All of it counts.`,
    "It takes two minutes, and it helps us make the next cohort better.",
    button(dashboardLink(token, `&followup=${months}`), "Tell us how it's going"),
    "If you'd like a hand with a next step (a first open-source PR, a fellowship application, a project idea), say so in the form and we'll reach out.",
    "Thanks for being part of it!<br>The Code Orange crew",
  ]);
}

// Discussion question(s) for the next session (sent from api/cohort-me.js, organiser's button).
function sendAssignment({ email, name, token, when, items }) {
  const first = String(name || "").split(" ")[0] || "there";
  const many = items.length > 1;
  return send(email, many ? `Your Decoding Bitcoin questions for ${when}` : `Your Decoding Bitcoin question for ${when}: ${items[0].key.split("-")[1].toUpperCase()}`, [
    `Hi ${esc(first)},`,
    `Your question${many ? "s" : ""} for ${esc(when)}:`,
    ...items.map((i) => `<div style="margin:14px 0;padding:14px 16px;border-left:4px solid #F7931A;background:#FFF7EC;border-radius:6px"><b>${esc(i.key.split("-")[1].toUpperCase())}.</b> ${esc(i.question)}${i.partners.length ? `<br><span style="color:#666;font-size:14px">Shared with ${esc(i.partners.join(" and "))}: prepare it together on Discord.</span>` : ""}</div>`),
    `<ul><li>Explain it in your own words in about 3 minutes, then we discuss it together.</li><li>Post your answer in #decoding-bitcoin on <a href="${DISCORD}">Discord</a> before the session. Can't make it live? Posting counts as attending.</li><li>Tick it off on your dashboard when you're ready.</li></ul>`,
    button(personalLink(token), "Open my dashboard"),
  ]);
}

// Friday nudge: question owners who haven't ticked their question yet.
function sendNudge({ email, name, token, when, items }) {
  const first = String(name || "").split(" ")[0] || "there";
  const many = items.length > 1;
  return send(email, `Quick reminder: your question for ${when}`, [
    `Hi ${esc(first)},`,
    `A friendly nudge before ${esc(when)}. You're explaining ${many ? "these questions" : "this question"} to the group:`,
    ...items.map((i) => `<div style="margin:14px 0;padding:14px 16px;border-left:4px solid #F7931A;background:#FFF7EC;border-radius:6px"><b>${esc(i.key.split("-")[1].toUpperCase())}.</b> ${esc(i.question)}${i.partners.length ? `<br><span style="color:#666;font-size:14px">Shared with ${esc(i.partners.join(" and "))}.</span>` : ""}</div>`),
    "About 3 minutes in your own words is plenty. When you're ready, post your answer on Discord and tick it off on your dashboard.",
    button(personalLink(token), "Open my dashboard"),
    `Stuck? Ask in the #decoding-bitcoin channel on <a href="${DISCORD}">Discord</a>. Someone will help.`,
  ]);
}

// ── MailerLite ──
const ML = "https://connect.mailerlite.com/api";
const mlFetch = async (path, init = {}) => {
  const res = await fetch(`${ML}${path}`, {
    ...init,
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${process.env.MAILERLITE_API_KEY}`, "Content-Type": "application/json", Accept: "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`MailerLite ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
  return data;
};

let groupId;
async function mlGroup() {
  if (groupId) return groupId;
  const name = process.env.MAILERLITE_GROUP || "Decoding Bitcoin cohort";
  const found = await mlFetch(`/groups?filter[name]=${encodeURIComponent(name)}&limit=50`);
  const match = (found.data || []).find((g) => g.name === name);
  groupId = match ? match.id : (await mlFetch("/groups", { method: "POST", body: JSON.stringify({ name }) })).data.id;
  return groupId;
}

// dashboard_link lets the weekly reminder emails link each student straight into their dashboard.
const subscriber = (s, group) => ({ email: s.email, fields: { name: s.name, ...(s.token ? { dashboard_link: personalLink(s.token) } : {}) }, groups: [group] });

async function addToMailerLite(student) {
  const group = await mlGroup();
  await mlFetch("/subscribers", { method: "POST", body: JSON.stringify(subscriber(student, group)) });
}

// Adds everyone in one go (MailerLite's batch endpoint takes 50 requests at a time).
async function syncMailerLite(students) {
  const group = await mlGroup();
  let added = 0;
  for (let i = 0; i < students.length; i += 50) {
    const chunk = students.slice(i, i + 50);
    const out = await mlFetch("/batch", {
      method: "POST",
      body: JSON.stringify({ requests: chunk.map((s) => ({ method: "POST", path: "api/subscribers", body: subscriber(s, group) })) }),
    });
    added += (out.responses || []).filter((r) => r.code >= 200 && r.code < 300).length;
  }
  return added;
}

module.exports = { esc, sendTo: send, sendFollowup, sendAssignment, sendNudge, dashboardLink, emailOn, mailerliteOn, sendWelcome, sendLink, nextSession, addToMailerLite, syncMailerLite };
