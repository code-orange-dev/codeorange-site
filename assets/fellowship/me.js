// Fellow dashboard (/fellowships/me): the next step, this month's to-dos (they tick themselves
// from GitHub, check-ins and the report), the Monday check-in, PRs to keep moving (from GitHub),
// the monthly report (the invoice), milestones, what's on the public page (pin and hide), and
// private payouts. Data: /api/fellowship.
(() => {
  const API = "/api/fellowship";
  const TOKEN_KEY = "fw-token";
  const MAX_PINS = 6;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = {
    get() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } },
    set(v) { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch {} },
  };
  const params = new URLSearchParams(location.search);
  if (params.get("me")) {
    store.set(params.get("me"));
    params.delete("me");
    history.replaceState(null, "", location.pathname + (params.toString() ? `?${params}` : "") + location.hash);
  }
  const app = $("#me-app");

  // ── Dates ──
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthNo = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const ymAt = (ym, k = 0) => { const n = monthNo(ym) + k; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; };
  const ymLabel = (ym, k = 0) => { const n = monthNo(ym) + k; return `${MONTHS[n % 12]} ${Math.floor(n / 12)}`; };
  const ymLong = (ym, k = 0) => { const n = monthNo(ym) + k; return `${MONTHS_LONG[n % 12]} ${Math.floor(n / 12)}`; };
  const dayLabel = (d) => { const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
  const dayShort = (d) => { const [, m, dd] = String(d).slice(0, 10).split("-").map(Number); return `${dd} ${MONTHS[m - 1]}`; };
  const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  function ago(iso) {
    const days = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    if (!(days >= 0)) return "";
    if (days === 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.round(days / 7)} weeks ago`;
    return `${Math.round(days / 30)} months ago`;
  }
  const minsAgo = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 6e4);
    return !(m >= 0) ? "" : m < 2 ? "just now" : m < 90 ? `${m} minutes ago` : ago(iso);
  };
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const listWords = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

  // ── GitHub bits ──
  const safeUrl = (u) => (/^https:\/\/github\.com\//.test(String(u || "")) ? String(u) : "#");
  const repoName = (repo) => String(repo || "").split("/")[1] || String(repo || "");
  const refLabel = (repo, n) => `${repoName(repo)} #${n}`;
  const keyOfUrl = (u) => { const m = String(u).match(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d+)/i); return m ? `${m[1].toLowerCase()}#${Number(m[2])}` : ""; };
  const keysIn = (text) => [...String(text || "").matchAll(/https?:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:pull|issues)\/\d+/gi)].map((m) => keyOfUrl(m[0]));
  const uniqByKey = (list) => list.filter((x, i, a) => x && a.findIndex((y) => y && y.key === x.key) === i);
  const stateBadge = (st) => (st ? `<span class="fw-state ${esc(st)}">${esc(st)}</span>` : "");
  const linkify = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70)}</a>`);

  function toast(msg) {
    const t = $("#me-toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), 3600);
  }
  async function post(body) {
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, token: store.get() }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "That didn't save. Please try again.");
    return data;
  }
  // Disable a form's button while it saves, so a double click can't send twice.
  async function saving(btn, fn) {
    if (!btn || btn.disabled) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Saving…";
    try { await fn(); } finally { btn.disabled = false; btn.textContent = label; }
  }

  function signIn(msg) {
    $("#me-hello").textContent = "Your fellow dashboard";
    $("#me-sub").textContent = "Fellows sign in with the personal link from their welcome email.";
    app.innerHTML = `<section class="me-card me-wide me-signin">
      <p class="me-label">Sign in</p>
      <h2>Lost your link?</h2>
      <p>${msg ? esc(msg) + " " : ""}Enter the email you applied with and we'll send your personal link again.</p>
      <form id="fw-link" class="me-row"><input type="email" name="email" placeholder="you@example.com" required autocomplete="email"><button class="button" type="submit">Email me my link</button></form>
      <p class="me-note" id="fw-link-note"></p>
      <p class="me-small">Not a fellow yet? <a href="/fellowships/guidelines">Read the guidelines</a> and <a href="/fellowships/apply">apply</a>.</p>
    </section>`;
    $("#fw-link").addEventListener("submit", async (e) => {
      e.preventDefault();
      const note = $("#fw-link-note");
      note.textContent = "Sending…";
      try {
        const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "link", email: e.target.email.value }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || "That didn't work.");
        note.textContent = "If that email belongs to a fellow, the link is on its way. Check your spam folder too.";
      } catch (err) {
        note.textContent = err.message;
      }
    });
  }

  let D;
  async function load() {
    const token = store.get();
    if (!token) return signIn();
    try {
      const res = await fetch(API, { headers: { "X-FW-Token": token } });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        store.set("");
        return signIn(data.error);
      }
      if (!res.ok) throw new Error(data.error || "The dashboard didn't load.");
      D = data;
      render();
    } catch (err) {
      app.innerHTML = `<div class="me-card me-wide">${esc(err.message)} <button class="ghost small" id="fw-retry">Try again</button></div>`;
      $("#fw-retry").onclick = load;
    }
  }

  // ── Shared state ──
  const cal = () => D.calendar || D.dueDates.map((due, i) => ({ month: i + 1, due, payBy: `${due.slice(0, 8)}10`, opens: `${due.slice(0, 8)}01` }));
  const calOf = (k) => cal()[k - 1] || {};
  const isEnd = () => D.schedule === "end";
  const payLine = (k) => `paid by ${dayLabel(calOf(k).payBy)}`;
  const gw = () => (D.work && D.work.ok ? D.work : null);
  const goal = () => D.reviewGoal || 2;
  function state() {
    const me = D.me;
    const month = me.month;
    const reports = Object.fromEntries(D.reports.map((r) => [r.month, r]));
    // One line per month (the API counts a payment entered twice only once).
    const paid = Object.fromEntries((D.payouts || []).map((p) => [p.month, p]));
    const today = new Date().toISOString().slice(0, 10);
    const thisStandup = D.standups.find((s) => s.week === D.thisWeek);
    const lastStandup = D.standups.find((s) => s.week === D.lastWeek);
    // The report owed right now: the first month without a report whose report window has opened.
    let owed = null;
    for (const c of cal()) if (!reports[c.month] && today >= c.opens) { owed = c.month; break; }
    const mStat = (k) => (D.months || []).find((m) => m.month === k) || null;
    return { me, month, reports, paid, today, thisStandup, lastStandup, owed, mStat, active: month >= 1 && month <= me.months };
  }
  // Every PR of the fellow's that we know of (open, merged lately, or counted for the fellowship).
  const ownPrs = () => { const w = gw(); return w ? uniqByKey([...(w.prs || []), ...(w.open || []), ...(w.landed || [])]) : []; };

  function render() {
    const S = state();
    const { me, month } = S;
    const first = me.nick || me.name.split(" ")[0];
    $("#me-hello").textContent = `Hi ${first}`;
    $("#me-sub").innerHTML =
      month < 1 ? `Your fellowship on <strong>${esc(me.project)}</strong> starts on 1 ${ymLabel(me.startMonth)}. Set your milestones now.` :
      month > me.months ? `You finished your ${me.months}-month fellowship on <strong>${esc(me.project)}</strong>. Thank you for building.` :
      `Month <strong>${month} of ${me.months}</strong> on <strong>${esc(me.project)}</strong>${me.mentor ? ` · mentor: ${esc(me.mentor)}` : ""}`;
    app.innerHTML = [nextStep(S), glance(S), monthCard(S), standupCard(S), workCard(S), reportCard(S), planCard(S), grantCard(S), proofCard(S), payoutsCard(S), rhythmCard(S)].join("");
    wire(S);
  }

  // ── Next step: one clear thing to do, from what's actually done ──
  const todoShort = (k) => ({ reviews: `${goal()} reviews`, mentor: "a mentor call", crc: "Code Review Club", privacy: "a Privacy Track session", post: "a public post" })[k] || k;
  function nextStep(S) {
    const { me, month, thisStandup, owed } = S;
    let title, text, href, label, monthAttr = "";
    if (month < 1) {
      title = `Check your ${me.months} milestones`;
      text = `Your fellowship starts on 1 ${ymLabel(me.startMonth)}. Agree the milestones with your mentor and post your first check-in on the first Monday. Your PRs and reviews show up here by themselves.`;
      href = "#fw-plan"; label = "See my milestones";
    } else if (owed) {
      const due = calOf(owed).due;
      title = `Send your month ${owed} report`;
      text = `${S.today > due ? "It was due on" : "It's due on"} ${dayLabel(due)}. It's also your invoice: once it's approved you're ${payLine(owed)}. "Fill from GitHub" adds your PR, review and issue links for you.`;
      href = "#fw-report"; label = "Write my report"; monthAttr = ` data-report-month="${owed}"`;
    } else if (S.active && !thisStandup) {
      const pre = prefillFor(D.thisWeek);
      title = "Post this week's check-in";
      text = `One minute: tick what happened last week.${pre ? " We've pre-ticked what we saw on GitHub." : ""} Your ticks also tick this month's to-dos.`;
      href = "#fw-standup"; label = "Post my check-in";
    } else if (S.active) {
      const m = S.mStat(month);
      const left = m ? m.todos.filter((t) => !t.done) : [];
      const last = month === me.months;
      if (!m || left.length) {
        const mName = MONTHS_LONG[monthNo(ymAt(me.startMonth, month - 1)) % 12];
        title = last ? "Last month: land it and show it" : !m || left.length === m.total ? `Your ${mName} to-dos` : `${plural(left.length, "to-do")} left for ${mName}`;
        const rev = left.find((t) => t.key === "reviews") && m && m.gh ? ` Reviews tick themselves from GitHub: ${m.gh.reviews} of ${goal()} so far.` : "";
        text = `${last ? "Wrap up open PRs, document your work and plan your demo. " : "This week's check-in is in and no report is due right now. "}${left.length ? `Still to do: ${listWords(left.map((t) => todoShort(t.key)))}.` : ""}${rev}`;
        href = "#fw-month"; label = "See my to-dos";
      } else {
        title = "You're all caught up ✓";
        text = `This week's check-in is in, no report is due, and all ${m.total} to-dos for ${ymLong(me.startMonth, month - 1)} are done. Keep building, and keep reviewing.`;
        href = "#fw-proof"; label = "See my proof of work";
      }
    } else {
      title = "Fellowship complete";
      text = `You finished your ${me.months}-month fellowship on ${me.project}. Your proof-of-work page stays up: share it with maintainers and anyone hiring.`;
      href = "#fw-proof"; label = "See my proof of work";
    }
    return `<section class="me-card me-wide me-nextstep"><div><p class="me-label">Next step</p><h2>${esc(title)}</h2><p style="margin:0">${esc(text)}</p></div><a class="button" href="${href}"${monthAttr}>${esc(label)}</a></section>`;
  }

  // ── The fellowship at a glance ──
  function glance(S) {
    const { me, month, reports, paid } = S;
    const items = Array.from({ length: me.months }, (_, i) => {
      const k = i + 1;
      const r = reports[k];
      const c = calOf(k);
      const m = S.mStat(k);
      const late = !r && c.due && S.today > c.due;
      const st = paid[k] ? "Paid ✓" : r && r.approved ? "Approved" : r ? "Report sent" : late ? "Report late" : k === month ? "Now" : k < month ? "Report due" : c.due ? `Report ${dayShort(c.due)}` : "";
      const cls = paid[k] ? "is-done" : k === month ? "is-now" : late ? "is-late" : k > month ? "is-later" : "";
      return `<li class="${cls}"><b>${k}</b>${ymLabel(me.startMonth, i)}<br>${esc(st)}${m ? `<small>${m.done}/${m.total} to-dos</small>` : ""}</li>`;
    }).join("");
    const w = gw();
    const stats = [
      [`${Math.max(0, Math.min(month, me.months))}/${me.months}`, "months in"],
      ...(w ? [[w.stats.merged, "PRs merged"], [w.stats.reviews, "PRs reviewed"], [w.stats.issues, "issues opened"]] : []),
      [D.standups.length, "check-ins"],
      [`${me.plan.filter((p) => p.done).length}/${me.months}`, "milestones done"],
    ];
    return `<section class="me-card me-wide"><p class="me-label">Your fellowship</p><h2>${me.months} months, one step at a time</h2>
      <ol class="fw-months" style="grid-template-columns:repeat(${Math.min(me.months, 6)},1fr)">${items}</ol>
      <div class="me-stats fw-stats">${stats.map(([n, l]) => `<span><strong>${esc(n)}</strong>${esc(l)}</span>`).join("")}</div>
      <p class="me-small" style="margin:0">${w ? `GitHub counts start on 1 ${ymLabel(me.startMonth)}: a PR counts in the month it merged, a review on the day you wrote it. Updated ${esc(minsAgo(w.at))}${w.stale ? " (GitHub is busy, so this is the last good copy)" : ""}.` : "GitHub didn't answer just now, so its numbers are missing. They'll be back on your next visit."}</p></section>`;
  }

  // ── This month's to-dos ──
  function todoInfo(key, k) {
    return {
      reviews: { title: `Review ${goal()}+ PRs by others`, hint: "real reviews: run the code, ask questions, leave an ACK or ask for changes" },
      mentor: { title: "A call with your mentor", hint: `once a month, 30–60 min${D.me.mentor ? ` with ${D.me.mentor}` : ""}${k === 3 ? ", plus your month-3 review call (45 min)" : k === 6 ? ", plus your month-6 review call (1 hour)" : ""} · ticks itself from your check-in` },
      crc: { title: "Code Review Club", hint: `join every session${[2, 4, 6].includes(k) ? "; this month, present what you're building" : ""} · ticks itself from your check-in` },
      privacy: { title: "Privacy Track sessions", hint: "1st & 3rd Tuesday, 07:00 UTC · 15:00 UTC+8 · ticks itself from your check-in" },
      post: { title: "Share one thing publicly", hint: "a thread, a Nostr note or a session · put the link in a check-in and this ticks itself" },
    }[key] || { title: key, hint: "" };
  }
  const reviewsSearch = (k) => {
    const gh = D.me.github;
    const ym = ymAt(D.me.startMonth, k - 1);
    return `https://github.com/pulls?q=${encodeURIComponent(`is:pr reviewed-by:${gh} -author:${gh} updated:>=${ym}-01`)}`;
  };
  function todoRows(k, m) {
    return m.todos.map((t) => {
      const info = todoInfo(t.key, k);
      const sub = t.auto ? `✓ ${esc(t.evidence)}` : t.manual ? "ticked by you" : esc(t.hint || info.hint);
      const more = t.key === "reviews" ? ` · <a href="${reviewsSearch(k)}" target="_blank" rel="noopener">my reviews on GitHub</a>` : "";
      const box = t.auto
        ? `<span class="mb-tick fw-tick is-done is-auto" title="Ticked automatically"><span class="mb-box">✓</span></span>`
        : `<button type="button" class="mb-tick fw-tick ${t.done ? "is-done" : ""}" data-check="${esc(t.key)}" data-month="${k}" aria-pressed="${t.done ? "true" : "false"}" aria-label="${esc(info.title)}"><span class="mb-box">${t.done ? "✓" : ""}</span></button>`;
      return `<li class="${t.done ? "is-done" : ""}">${box}<div><strong>${esc(info.title)}${t.auto ? ' <span class="fw-auto-tag">auto</span>' : ""}</strong><span>${sub}${more}</span></div></li>`;
    }).join("");
  }
  function monthCard(S) {
    const { me, month } = S;
    if (month < 1) return "";
    const k = Math.min(month, me.months);
    const m = S.mStat(k);
    if (!m) return "";
    const r = S.reports[k];
    const repLine = S.paid[k] ? "paid ✓" : r && r.approved ? "approved ✓, payment on its way" : r ? "sent ✓, waiting for approval" : `due ${dayLabel(calOf(k).due)}, ${payLine(k)}`;
    const prev = k > 1 ? S.mStat(k - 1) : null;
    const g = m.gh;
    return `<section class="me-card me-wide" id="fw-month"><p class="me-label">${month > me.months ? "Your last month" : "This month"} · ${ymLong(me.startMonth, k - 1)}</p>
      <h2>Month ${k} to-dos <span class="fw-badge ${m.done === m.total ? "ok" : ""}">${m.done}/${m.total}</span></h2>
      <p class="me-small">These tick themselves: reviews from GitHub, the rest from your Monday check-ins and your report. Tick anything we missed. Private: only you and the organisers see this.</p>
      <ul class="fw-todo">${todoRows(k, m)}
        <li class="fw-auto"><span class="fw-autobox">${m.checkins}</span><div><strong>Monday check-ins this month</strong><span>counted automatically</span></div></li>
        <li class="fw-auto"><span class="fw-autobox">${r ? "✓" : "…"}</span><div><strong>Monthly report</strong><span>${esc(repLine)}</span></div></li>
      </ul>
      ${g ? `<p class="me-small fw-ghline">On GitHub in ${MONTHS_LONG[monthNo(m.ym) % 12]}: <strong>${g.merged}</strong> merged · <strong>${g.opened}</strong> opened · <strong>${g.reviews}</strong> reviewed · <strong>${g.issues}</strong> ${g.issues === 1 ? "issue" : "issues"}</p>` : ""}
      ${prev ? `<details class="fw-fold fw-prev"><summary>Month ${k - 1} · ${ymLong(me.startMonth, k - 2)}: ${prev.done}/${prev.total} done</summary><p class="me-small">Did something we couldn't see? Tick it here.</p><ul class="fw-todo">${todoRows(k - 1, prev)}</ul></details>` : ""}
    </section>`;
  }

  // ── Monday check-in ──
  // What GitHub saw in the week a check-in covers (the Monday-to-Sunday before it).
  function prefillFor(week) {
    if (!gw()) return null;
    const from = addDays(week, -7);
    const inWeek = (iso) => !!iso && String(iso).slice(0, 10) >= from && String(iso).slice(0, 10) < week;
    const own = ownPrs();
    const opened = own.filter((p) => inWeek(p.createdAt) || ((p.state === "open" || p.state === "draft") && inWeek(p.updatedAt)));
    const merged = own.filter((p) => inWeek(p.mergedAt));
    const reviewed = new Set((gw().reviewLog || []).filter((e) => inWeek(e.at)).map((e) => e.key));
    const ticks = [];
    const parts = [];
    if (opened.length) { ticks.push("pr"); parts.push(`${plural(opened.length, "PR")} opened or updated`); }
    if (merged.length) { ticks.push("merged"); parts.push(`${merged.length} merged`); }
    if (reviewed.size) { ticks.push("review"); parts.push(`${plural(reviewed.size, "PR")} reviewed`); }
    return ticks.length ? { ticks, text: parts.join(", ") } : null;
  }
  const weekRange = (week) => `${dayShort(addDays(week, -7))} to ${dayShort(addDays(week, -1))}`;
  const tickLabel = (k) => (D.tickLabels || D.weekTicks || {})[k] || k;
  function standupCard(S) {
    const { month, me, thisStandup, lastStandup } = S;
    if (!S.active) {
      return `<section class="me-card" id="fw-standup"><p class="me-label">Monday check-in</p><h2>Every Monday</h2><p>${month < 1 ? "Your first check-in is due on the first Monday of your fellowship: tick a few boxes about your week and add a line if you like." : "Your fellowship has ended, so no more check-ins."}</p>${pastStandups()}</section>`;
    }
    const s = thisStandup || {};
    const pre = thisStandup ? null : prefillFor(D.thisWeek);
    const mine = new Set(thisStandup ? s.ticks || [] : pre ? pre.ticks : []);
    const hasText = !!(s.did || s.next || s.blockers || s.links);
    // Missed last Monday? Let them post it, as long as the fellowship had started by then.
    const canBackfill = !thisStandup && !lastStandup && D.lastWeek >= `${me.startMonth}-01`;
    return `<section class="me-card" id="fw-standup"><p class="me-label">Monday check-in · week of ${dayLabel(D.thisWeek)}</p>
      <h2>${thisStandup ? "This week's check-in ✓" : "Post this week's check-in"}</h2>
      <p class="me-small">One minute: tick what happened, add a line if you like. Your ticks also tick this month's to-dos. Private: only you and the organisers see it.</p>
      <form id="fw-standup-form">
        ${canBackfill ? `<label class="me-field">Which week? <select name="week"><option value="${D.thisWeek}">This Monday's check-in (${weekRange(D.thisWeek)})</option><option value="${D.lastWeek}">Last Monday's, which I missed (${weekRange(D.lastWeek)})</option></select></label>` : `<input type="hidden" name="week" value="${D.thisWeek}">`}
        <fieldset class="fw-ticks"><legend>From <strong id="fw-week-range">${weekRange(D.thisWeek)}</strong>, I…</legend>
          ${Object.entries(D.weekTicks || {}).map(([k, l]) => `<label class="${k === "blocked" ? "is-warn" : ""}"><input type="checkbox" name="tick" value="${esc(k)}" ${mine.has(k) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}
        </fieldset>
        <p class="me-small fw-prefill" id="fw-prefill"${pre ? "" : " hidden"}>${pre ? `Pre-ticked from GitHub: ${esc(pre.text)}. Untick anything that's wrong.` : ""}</p>
        <label class="me-field fw-hours">Rough hours that week<input type="number" name="hours" min="0" max="80" step="0.5" inputmode="decimal" value="${s.hours ?? ""}" placeholder="e.g. 12"></label>
        <details class="fw-more" ${hasText ? "open" : ""}><summary>Add a short update <span class="fw-hint">(optional)</span></summary>
          <label class="me-field">What did you do?<textarea name="did" rows="3" maxlength="2000" placeholder="Opened PR #… on …, reviewed …, read …">${esc(s.did)}</textarea></label>
          <label class="me-field">What's next this week?<textarea name="next" rows="2" maxlength="1500">${esc(s.next)}</textarea></label>
          <label class="me-field">Anything blocking you?<textarea name="blockers" rows="2" maxlength="1500" placeholder="Waiting on review, build fails on …, not sure how …">${esc(s.blockers)}</textarea></label>
          <label class="me-field">Links <span class="fw-hint">(PRs, reviews, posts; one per line. A link to your post on X or Nostr ticks "Share one thing publicly".)</span><textarea name="links" rows="2" maxlength="2000">${esc(s.links)}</textarea></label>
        </details>
        <label class="me-help"><input type="checkbox" name="help" ${s.help ? "checked" : ""}> <span>I'd like help this week. An organiser will reach out.</span></label>
        <button class="button" type="submit">${thisStandup ? "Update check-in" : "Post check-in"}</button>
      </form>${pastStandups()}</section>`;
  }
  function pastStandups() {
    const old = D.standups.filter((s) => s.week !== D.thisWeek).slice(0, 6);
    if (!old.length) return "";
    return `<p class="me-label fw-gap">Earlier check-ins</p><div class="fw-log">${old.map((s) => `<details><summary>Week of ${dayLabel(s.week)}${s.help ? '<span class="fw-badge due">asked for help</span>' : ""}</summary>${s.ticks && s.ticks.length ? `<p>${s.ticks.map((k) => `${k === "blocked" ? "!" : "✓"} ${esc(tickLabel(k))}`).join("<br>")}</p>` : ""}${s.hours != null ? `<p><strong>Hours:</strong> ${esc(s.hours)}</p>` : ""}${s.did ? `<p><strong>Did:</strong> ${linkify(s.did)}</p>` : ""}${s.next ? `<p><strong>Next:</strong> ${linkify(s.next)}</p>` : ""}${s.blockers ? `<p><strong>Blocked:</strong> ${linkify(s.blockers)}</p>` : ""}${s.links ? `<p>${linkify(s.links)}</p>` : ""}</details>`).join("")}</div>`;
  }

  // ── PRs to keep moving: from GitHub, so merged PRs leave and new ones arrive by themselves ──
  const prRow = (p, meta, extra = "") => `<li${extra}>${stateBadge(p.state)}<div class="fw-item-main"><a class="fw-item-title" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.title || refLabel(p.repo, p.number))}</a><small>${esc(refLabel(p.repo, p.number))}${meta ? ` · ${esc(meta)}` : ""}</small></div></li>`;
  const byDate = (f) => (x, y) => String(y[f] || "").localeCompare(String(x[f] || ""));
  // What the fellow listed under "Also watching" that isn't one of their own PRs.
  function watchList() {
    const own = new Set(ownPrs().map((p) => p.key));
    const titles = D.titles || {};
    return (D.focusRefs || []).filter((r) => !own.has(r.key)).map((r) => ({ ...r, ...(titles[r.key] || {}) }));
  }
  function workCard(S) {
    const w = gw();
    if (!w) return legacyWorkCard(S);
    const open = w.open || [];
    const live = open.filter((p) => p.relevant && !p.quiet).sort(byDate("updatedAt"));
    const quiet = open.filter((p) => p.relevant && p.quiet).sort(byDate("updatedAt"));
    const other = open.filter((p) => !p.relevant).sort(byDate("updatedAt"));
    const landed = w.landed || [];
    const watch = watchList();
    const extra = extraWatched();
    const openRow = (p) => prRow(p, `${p.state === "draft" ? "draft, " : ""}updated ${ago(p.updatedAt)}`);
    const fold = (title, list) => (list.length ? `<details class="fw-fold"><summary>${esc(title)} (${list.length})</summary><ul class="fw-items">${list.map(openRow).join("")}</ul></details>` : "");
    return `<section class="me-card" id="fw-focus"><p class="me-label">PRs to keep moving</p><h2>Open work</h2>
      ${live.length ? `<ul class="fw-items">${live.map(openRow).join("")}</ul>` : `<p>${open.length ? "Nothing moving right now: your other open PRs are folded below." : "No open PRs right now. Your next one shows up here by itself."}</p>`}
      ${fold("Quiet for 2+ months", quiet)}${fold("Other repositories", other)}
      ${landed.length ? `<p class="me-label fw-gap">Landed lately</p><ul class="fw-items">${landed.map((p) => prRow(p, p.state === "merged" ? `merged ${dayShort(p.mergedAt)}` : `closed ${dayShort(p.closedAt)}`)).join("")}</ul>` : ""}
      ${watch.length ? `<p class="me-label fw-gap">Also watching</p><ul class="fw-items">${watch.map((r) => prRow({ ...r, url: r.url || `https://github.com/${r.repo}/pull/${r.number}` }, r.state ? "" : "loading…", r.title ? "" : ` data-pr="${esc(`${r.repo}/${r.number}`)}"`)).join("")}</ul>` : ""}
      <p class="me-small" style="margin-top:12px">Your own PRs come straight from GitHub (refreshed every 30 minutes): merged ones move to "Landed lately", new ones appear by themselves. To follow PRs you review, add them under <a href="#fw-plan">Also watching</a>.</p>
      ${extra.length ? `<p class="me-small fw-tidy">Your "Also watching" list still has ${listWords(extra.map((r) => refLabel(r.repo, r.number)))}: ${extra.every((r) => r.own) ? (extra.length === 1 ? "it's your own PR, so it shows up by itself" : "they're your own PRs, so they show up by themselves") : extra.every((r) => !r.own) ? (extra.length === 1 ? "it's merged or closed" : "they're merged or closed") : "your own PRs show up by themselves, and merged or closed ones are done"}. <button type="button" class="ghost small" id="fw-unwatch">Tidy the list</button></p>` : ""}</section>`;
  }
  // Entries under "Also watching" that no longer need to be there: the fellow's own PRs (listed
  // above by themselves) and watched PRs that are merged or closed.
  function extraWatched() {
    const own = new Set(ownPrs().map((p) => p.key));
    const titles = D.titles || {};
    return (D.focusRefs || []).map((r) => ({ ...r, ...(titles[r.key] || {}), own: own.has(r.key) })).filter((r) => r.own || r.state === "merged" || r.state === "closed");
  }
  // GitHub didn't answer: show the PRs the fellow listed, with their live state from the browser.
  function legacyWorkCard(S) {
    const refs = (D.focusRefs || []).map((r) => ({ ...r, ...((D.titles || {})[r.key] || {}) }));
    return `<section class="me-card" id="fw-focus"><p class="me-label">PRs to keep moving</p><h2>Open work</h2>
      <p class="me-small">GitHub didn't answer our server just now, so here are the PRs you listed. Your full list comes back on your next visit.</p>
      ${refs.length ? `<ul class="fw-items">${refs.map((r) => prRow({ ...r, url: r.url || `https://github.com/${r.repo}/pull/${r.number}` }, r.state ? "" : "loading…", r.title ? "" : ` data-pr="${esc(`${r.repo}/${r.number}`)}"`)).join("")}</ul>` : `<p>Add PRs you want to follow under <a href="#fw-plan">Also watching</a>.</p>`}</section>`;
  }
  // Titles and states the server didn't have, straight from GitHub in the browser.
  async function loadPrStates() {
    for (const li of app.querySelectorAll("[data-pr]")) {
      const parts = li.dataset.pr.split("/");
      const n = parts.pop();
      try {
        const r = await fetch(`https://api.github.com/repos/${parts.join("/")}/issues/${n}`, { headers: { Accept: "application/vnd.github+json" } });
        if (!r.ok) continue;
        const d = await r.json();
        const st = d.pull_request && d.pull_request.merged_at ? "merged" : d.state === "closed" ? "closed" : d.draft ? "draft" : "open";
        const a = li.querySelector(".fw-item-title");
        a.textContent = d.title;
        li.querySelector("small").textContent = refLabel(parts.join("/"), n);
        li.insertAdjacentHTML("afterbegin", stateBadge(st));
      } catch {}
    }
  }

  // ── Monthly report (the invoice) ──
  function reportCard(S) {
    const { me, month, reports } = S;
    const open = Math.min(Math.max(month, 0), me.months);
    if (open < 1) return `<section class="me-card" id="fw-report"><p class="me-label">Monthly report · your invoice</p><h2>${isEnd() ? "Due on the 21st" : "Due on the 5th"}</h2><p>Your first report covers ${ymLabel(me.startMonth)} and is due on ${dayLabel(calOf(1).due)}. Once it's approved you're ${payLine(1)}.</p><p class="me-small">It covers: milestone progress, PRs and reviews (links), a short note from your mentor, and next month's plan. A button fills the links in from GitHub.</p></section>`;
    const pick = S.owed || open;
    const options = Array.from({ length: open }, (_, i) => i + 1).map((k) => `<option value="${k}" ${k === pick ? "selected" : ""}>Month ${k} · ${ymLabel(me.startMonth, k - 1)}${reports[k] ? " ✓" : ""}</option>`).join("");
    return `<section class="me-card" id="fw-report"><p class="me-label">Monthly report · your invoice</p>
      <h2>Report on a month</h2>
      <form id="fw-report-form">
        <label class="me-field">Which month?<select name="month">${options}</select></label>
        <p class="me-small" id="fw-report-status"></p>
        <div class="fw-fill"><button class="ghost small" type="button" id="fw-fill"${gw() ? "" : " disabled"}>Fill from GitHub</button><span class="me-small" id="fw-fill-note">${gw() ? "Adds that month's PR, review and issue links. You write the summary." : "GitHub didn't answer just now. Try again in a few minutes."}</span></div>
        <label class="me-field">Summary <span class="fw-hint">(public) What happened this month, in a few sentences.</span><textarea name="summary" rows="4" maxlength="4000"></textarea></label>
        <label class="me-field">PRs opened and merged <span class="fw-hint">(public) Links, one per line.</span><textarea name="prs" rows="3" maxlength="3000"></textarea></label>
        <label class="me-field">Reviews you wrote <span class="fw-hint">(public)</span><textarea name="reviews" rows="3" maxlength="3000"></textarea></label>
        <label class="me-field">Other work <span class="fw-hint">(public) Code Review Club talks, Privacy Track sessions, issues, tests, docs, write-ups.</span><textarea name="other" rows="2" maxlength="2000"></textarea></label>
        <label class="me-field">Next month's focus <span class="fw-hint">(public)</span><textarea name="next" rows="2" maxlength="2000"></textarea></label>
        <label class="me-field">Note from your mentor <span class="fw-hint">(private) A line or two from ${esc(me.mentor || "your mentor")} on how the month went. Paste it from chat or email.</span><textarea name="mentorNote" rows="2" maxlength="2000"></textarea></label>
        <label class="me-field">What got in the way? <span class="fw-hint">(private)</span><textarea name="blockers" rows="2" maxlength="2000"></textarea></label>
        <fieldset class="me-pills"><legend>Pay me by <span class="fw-hint">(private)</span></legend>
          ${[["lightning", "Lightning"], ["onchain", "On-chain"], ["ecash", "eCash"]].map(([v, l]) => `<label><input type="radio" name="rail" value="${v}"><span>${l}</span></label>`).join("")}
        </fieldset>
        <label class="me-field">Address, Lightning address or invoice note <span class="fw-hint">(private) A changed address is confirmed with you on a second channel before we pay.</span><input type="text" name="address" maxlength="600" autocapitalize="off" spellcheck="false"></label>
        <label class="me-help"><input type="checkbox" name="help"> <span>I'd like to talk about how the fellowship is going.</span></label>
        <button class="button" type="submit">Send report</button>
      </form></section>`;
  }
  function fillReport(k) {
    const f = $("#fw-report-form");
    if (!f) return;
    const S = state();
    const r = S.reports[k] || {};
    for (const n of ["summary", "prs", "reviews", "other", "next", "mentorNote", "blockers"]) f[n].value = r[n] || "";
    // Carry the last payout choice forward to a new report.
    const lastRep = D.reports.length ? D.reports[D.reports.length - 1] : {};
    f.address.value = r.address || lastRep.address || "";
    const rail = r.rail || lastRep.rail || "";
    f.querySelectorAll("input[name=rail]").forEach((x) => (x.checked = x.value === rail));
    f.help.checked = !!r.help;
    const p = S.paid[k];
    const due = calOf(k).due;
    $("#fw-report-status").innerHTML = p
      ? `<span class="fw-badge ok">Paid</span> ${p.paidAt ? `on ${dayLabel(p.paidAt)}` : ""}${p.sats != null ? ` · ${p.satsApprox ? "≈ " : ""}${fmt(p.sats)} sats` : ""}`
      : r.approved ? `<span class="fw-badge ok">Approved</span> Payment is on its way, ${payLine(k)}.`
      : r.submittedAt ? `<span class="fw-badge">Sent</span> Waiting for approval. You can still edit it.`
      : `<span class="fw-badge ${S.today > due ? "late" : "due"}">Due ${dayLabel(due)}</span> Once approved, you're ${payLine(k)}.`;
    f.querySelector("button[type=submit]").textContent = r.submittedAt ? "Update report" : "Send report";
    $("#fw-fill-note").textContent = gw() ? "Adds that month's PR, review and issue links. You write the summary." : "GitHub didn't answer just now. Try again in a few minutes.";
  }
  // The month's links from GitHub, added below whatever is already typed (never twice).
  function fillFromGithub() {
    const f = $("#fw-report-form");
    const w = gw();
    if (!f || !w) return;
    const k = Number(f.month.value);
    const ym = ymAt(D.me.startMonth, k - 1);
    const inYm = (iso) => !!iso && String(iso).slice(0, 7) === ym;
    const prs = ownPrs().filter((p) => inYm(p.mergedAt) || inYm(p.createdAt)).sort((x, y) => String(x.mergedAt || x.createdAt).localeCompare(String(y.mergedAt || y.createdAt))).map((p) => p.url);
    const seen = new Set();
    const reviews = [];
    for (const e of [...(w.reviewLog || [])].filter((e) => inYm(e.at)).sort((x, y) => String(x.at).localeCompare(String(y.at)))) {
      if (seen.has(e.key)) continue;
      seen.add(e.key);
      reviews.push(e.url || e.prUrl);
    }
    const issues = (w.issues || []).filter((i) => inYm(i.createdAt)).map((i) => i.url);
    const add = (field, urls) => {
      const have = new Set(keysIn(f[field].value));
      const fresh = urls.filter((u) => /^https:\/\/github\.com\//.test(u) && !have.has(keyOfUrl(u)));
      fresh.forEach((u) => have.add(keyOfUrl(u)));
      if (fresh.length) f[field].value = `${f[field].value.trim() ? `${f[field].value.trim()}\n` : ""}${fresh.join("\n")}`;
      return fresh.length;
    };
    const got = [[add("prs", prs), "PR"], [add("reviews", reviews), "review"], [add("other", issues), "issue"]].filter(([n]) => n).map(([n, w1]) => plural(n, `${w1} link`));
    $("#fw-fill-note").textContent = got.length ? `Added ${listWords(got)}. Check them, then write your summary.` : `Nothing new from GitHub for ${ymLabel(D.me.startMonth, k - 1)}: your links are already in.`;
  }

  // ── Milestones ──
  function msStatus(i, p) {
    const k = i + 1;
    const month = D.me.month;
    if (p.done) return ["done", "Done ✓"];
    if (month < 1) return k === 1 ? ["next", "Up first"] : ["later", "Later"];
    if (k === month) return ["now", "In progress"];
    if (k === month + 1) return ["next", "Up next"];
    if (k > month) return ["later", "Later"];
    return ["missed", "Not done yet"];
  }
  function planCard(S) {
    const { me } = S;
    return `<section class="me-card" id="fw-plan"><p class="me-label">Milestones · public</p><h2>Your ${me.months}-month plan</h2>
      <p class="me-small">One goal per month, agreed with your mentor. Tick each one when it's done. If a goal changes, say so: your page shows the original goal and why, so the plan stays honest.</p>
      <form id="fw-plan-form"><ol class="fw-ms-list">${me.plan.map((p, i) => {
        const [cls, label] = msStatus(i, p);
        return `<li class="fw-ms ${p.done ? "is-done" : ""}" data-i="${i}">
          <div class="fw-ms-head"><span class="fw-m">${i + 1}</span><span class="fw-ms-when">${ymLabel(me.startMonth, i)}</span><span class="fw-ms-pill ${cls}">${esc(label)}</span>
            <label class="fw-ms-done"><input type="checkbox" name="done${i}" ${p.done ? "checked" : ""}> Done</label></div>
          <textarea name="goal${i}" rows="2" maxlength="400" aria-label="Month ${i + 1} goal" data-orig="${esc(p.goal)}">${esc(p.goal)}</textarea>
          <label class="fw-ms-changed"><input type="checkbox" name="changed${i}" ${p.was ? "checked" : ""}><span>This goal changed <span class="fw-hint">(your page shows the original too)</span></span></label>
          <div class="fw-ms-why"${p.was ? "" : " hidden"}>
            <p class="me-small">Original goal: <s>${esc(p.was || p.goal)}</s></p>
            <label class="me-field">Why it changed <input type="text" name="why${i}" maxlength="300" value="${esc(p.why)}" placeholder="e.g. agreed with my mentor to finish the headers work first"></label>
          </div></li>`;
      }).join("")}</ol>
      <label class="me-field">Also watching <span class="fw-hint">(optional) Your own PRs show up by themselves. Add PRs you review or follow: #1234 on your project, or a full GitHub link.</span><textarea name="focus" rows="2" maxlength="1500" placeholder="#1234, or a full GitHub link">${esc(me.focus)}</textarea></label>
      <label class="me-field">About you <span class="fw-hint">(public, one or two lines)</span><textarea name="bio" rows="2" maxlength="600">${esc(me.bio)}</textarea></label>
      <label class="me-field">Your links <span class="fw-hint">(public: Nostr, X, blog; one per line)</span><textarea name="links" rows="2" maxlength="600">${esc(me.links)}</textarea></label>
      <label class="me-field">Project repository<input type="url" name="projectUrl" maxlength="300" value="${esc(me.projectUrl)}" placeholder="https://github.com/…"></label>
      <button class="button" type="submit">Save plan</button></form></section>`;
  }
  // The plan as the API wants it. Goals marked as changed keep their history.
  function planPayload(f) {
    return D.me.plan.map((p, i) => {
      if (!f) return { goal: p.goal, done: p.done, changed: !!p.was, why: p.why };
      return { goal: f[`goal${i}`].value, done: f[`done${i}`].checked, changed: f[`changed${i}`].checked, why: f[`why${i}`].value };
    });
  }

  // ── Public page: link, share, pin and hide ──
  const kindOf = (p) => (p.kind === "merged" ? `merged ${dayShort(p.mergedAt)}` : p.kind === "opened" ? `opened ${dayShort(p.createdAt)}` : "still in progress");
  function manageBody() {
    const w = gw();
    const cur = D.curation || { pin: [], hide: [], hideRepos: [] };
    const during = [
      ...(w.prs || []).map((p) => ({ ...p, meta: `your PR · ${kindOf(p)}` })),
      ...(w.reviews || []).map((r) => ({ ...r, meta: `review · ${r.verdict}` })),
      ...(w.pendingReviews || []).map((r) => ({ ...r, meta: "review" })),
      ...(w.issues || []).map((i) => ({ ...i, meta: `issue · opened ${dayShort(i.createdAt)}` })),
    ];
    const item = (it, repo) => `<li data-item="${esc(it.key)}"${repo ? ` data-repo="${esc(repo)}"` : ""}><div class="fw-item-main"><a class="fw-item-title" href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener">${esc(it.title)}</a><small>${esc(refLabel(it.repo, it.number))} · ${esc(it.meta)}</small></div>
      <div class="fw-cur"><button type="button" class="fw-cur-btn" data-cur="pin" data-key="${esc(it.key)}">Pin</button><button type="button" class="fw-cur-btn" data-cur="hide" data-key="${esc(it.key)}">Hide</button></div></li>`;
    const groups = (w.beforeGroups || []).map((g) => {
      const repo = g.repo.toLowerCase();
      return `<div class="fw-cur-group" data-group="${esc(repo)}"><div class="fw-cur-head"><div><strong>${esc(g.repo)}</strong><span class="me-small"> · ${plural(g.count, "merged PR")}${g.relevant ? "" : " · folded on your page (not a Bitcoin or Nostr repo)"}</span></div><button type="button" class="fw-cur-btn" data-cur="repo" data-key="${esc(repo)}">Hide repo</button></div>
        <details><summary class="me-small">Show the ${plural(g.count, "PR")}</summary><ul class="fw-items">${g.items.map((p) => item({ ...p, meta: `merged ${dayLabel(p.mergedAt)}` }, repo)).join("")}</ul></details></div>`;
    }).join("");
    return `<p class="me-small">Pin up to ${MAX_PINS} highlights to the top of your page, and hide anything that doesn't belong there, like an old university repo. It saves straight away; your page updates within about 10 minutes.</p>
      <p class="me-small" id="fw-cur-count"></p>
      ${during.length ? `<p class="me-label" style="margin-top:12px">During the fellowship</p><ul class="fw-items">${during.map((it) => item(it, "")).join("")}</ul>` : ""}
      ${groups ? `<p class="me-label" style="margin-top:16px">Before the fellowship</p>${groups}` : ""}`;
  }
  // Show the saved pins and hides on every button, without re-rendering (keeps open sections open).
  function syncCuration() {
    const body = $("#fw-manage-body");
    if (!body) return;
    const cur = D.curation || { pin: [], hide: [], hideRepos: [] };
    const pin = new Set(cur.pin), hide = new Set(cur.hide), repos = new Set(cur.hideRepos);
    body.querySelectorAll("[data-item]").forEach((li) => {
      const key = li.dataset.item;
      const repoHidden = repos.has(li.dataset.repo || key.split("#")[0]);
      const hidden = hide.has(key) || repoHidden;
      li.classList.toggle("is-hidden", hidden);
      const p = li.querySelector('[data-cur="pin"]');
      const h = li.querySelector('[data-cur="hide"]');
      p.classList.toggle("on", pin.has(key));
      p.textContent = pin.has(key) ? "Pinned" : "Pin";
      p.setAttribute("aria-pressed", String(pin.has(key)));
      p.disabled = hidden;
      h.classList.toggle("on", hide.has(key) || repoHidden);
      h.textContent = hidden ? "Hidden" : "Hide";
      h.setAttribute("aria-pressed", String(hide.has(key)));
      h.disabled = repoHidden;
    });
    body.querySelectorAll("[data-group]").forEach((g) => {
      const on = repos.has(g.dataset.group);
      g.classList.toggle("is-hidden", on);
      const b = g.querySelector('[data-cur="repo"]');
      b.classList.toggle("on", on);
      b.textContent = on ? "Repo hidden · show it" : "Hide repo";
      b.setAttribute("aria-pressed", String(on));
    });
    const hiddenN = cur.hide.length + cur.hideRepos.length;
    $("#fw-cur-count").innerHTML = `<strong>${cur.pin.length}/${MAX_PINS} pinned</strong>${hiddenN ? ` · ${plural(cur.hide.length, "item")} and ${plural(cur.hideRepos.length, "repo")} hidden` : ""}`;
  }
  async function curate(btn) {
    const cur = D.curation || { pin: [], hide: [], hideRepos: [] };
    const next = { pin: [...cur.pin], hide: [...cur.hide], hideRepos: [...cur.hideRepos] };
    const key = btn.dataset.key;
    const flip = (a) => (a.includes(key) ? a.filter((x) => x !== key) : [...a, key]);
    if (btn.dataset.cur === "pin") {
      if (!next.pin.includes(key) && next.pin.length >= MAX_PINS) return toast(`You can pin up to ${MAX_PINS}. Unpin one first.`);
      next.pin = flip(next.pin);
    } else if (btn.dataset.cur === "hide") {
      next.hide = flip(next.hide);
      next.pin = next.pin.filter((k) => !next.hide.includes(k));
    } else next.hideRepos = flip(next.hideRepos);
    btn.disabled = true;
    try {
      const r = await post({ action: "curate", ...next });
      D.curation = r.curation;
      toast("Saved. Your public page updates within about 10 minutes.");
    } catch (err) {
      toast(err.message);
    }
    btn.disabled = false;
    syncCuration();
  }
  function proofCard() {
    const me = D.me;
    const url = `${location.origin}/fellowships/f/${encodeURIComponent(me.github)}`;
    if (!me.public) return `<section class="me-card" id="fw-proof"><p class="me-label">Proof of work</p><h2>Your public page</h2><p>Your page is private, as agreed. Ask an organiser if you'd like it public.</p></section>`;
    const w = gw();
    const s = w ? w.stats : null;
    const text = encodeURIComponent(`I'm a Code Orange developer fellow, building ${me.project} in public. My proof of work:`);
    const chips = s ? [[s.merged, "merged"], [s.opened, "opened"], [s.reviews, s.reviews === 1 ? "review" : "reviews"], [s.issues, s.issues === 1 ? "issue" : "issues"], [s.beforeRelevant, "merged before"]].filter(([n]) => n).map(([n, l]) => `<span><strong>${n}</strong> ${l}</span>`).join("") : "";
    return `<section class="me-card" id="fw-proof"><p class="me-label">Proof of work · public</p><h2>Your public page</h2>
      <p>Your PRs, reviews, issues, milestones and monthly highlights, updated from GitHub as you work. Share it with maintainers and anyone hiring.</p>
      ${chips ? `<p class="fw-chips">${chips}</p>` : ""}
      <div class="me-row" style="justify-content:flex-start"><a class="button small" href="${url}">Open my page</a><a class="ghost small" href="https://x.com/intent/post?text=${text}&url=${encodeURIComponent(url)}" target="_blank" rel="noopener">Share on X</a><button class="ghost small" type="button" id="fw-copy">Copy link</button></div>
      ${w ? `<details class="fw-fold fw-manage" id="fw-manage"><summary>Choose what's on your page</summary><div id="fw-manage-body">${manageBody()}</div></details>` : `<p class="me-small" style="margin-top:12px">Pinning and hiding come back once GitHub answers (usually on your next visit).</p>`}
    </section>`;
  }

  // ── Payouts (private) ──
  const RAILS = { lightning: "Lightning", onchain: "On-chain", ecash: "eCash" };
  function payoutsCard() {
    const pays = D.payouts || [];
    if (!pays.length) {
      return `<section class="me-card" id="fw-pay"><p class="me-label">Payouts · private</p><h2>Your payments</h2>
        <p class="fw-private">Only you and the organisers see this. Never shown publicly.</p>
        <p>No payments yet. Each month: send your report by the ${isEnd() ? "21st" : "5th"}, it gets approved, and you're paid <strong>$${fmt(D.stipendUsd)} in bitcoin</strong> ${isEnd() ? "before the month ends" : "by the 10th"}, at the Coinbase BTC-USD price when we send it.</p></section>`;
    }
    const usd = pays.reduce((n, p) => n + (p.usd || 0), 0);
    const missing = pays.filter((p) => p.sats == null);
    const satsTotal = pays.reduce((n, p) => n + (p.sats || 0), 0);
    const rows = pays.map((p) => `<tr><td data-l="For">Month ${p.month}<br><span class="me-small">${ymLabel(D.me.startMonth, p.month - 1)}</span></td><td data-l="Paid">${p.paidAt ? dayLabel(p.paidAt) : "–"}</td><td data-l="USD">$${fmt(p.usd)}${p.payments > 1 ? `<br><span class="me-small">${p.payments} payments</span>` : ""}</td><td data-l="Sats">${p.sats != null ? `${p.satsApprox ? "≈ " : ""}${fmt(p.sats)}` : '<span class="me-small">being recorded</span>'}</td><td data-l="BTC price">${p.rate ? `$${fmt(p.rate)}` : "–"}</td><td data-l="By">${esc(p.rail.split(" + ").map((r) => RAILS[r] || r).join(" + "))}</td></tr>`).join("");
    return `<section class="me-card" id="fw-pay"><p class="me-label">Payouts · private</p><h2>Your payments</h2>
      <p class="fw-private">Only you and the organisers see this. Never shown publicly.</p>
      <div class="me-stats me-stats-3" style="grid-template-columns:repeat(3,1fr)"><span><strong>${pays.length}</strong>${pays.length === 1 ? "month paid" : "months paid"}</span><span><strong>$${fmt(usd)}</strong>received</span><span><strong>${missing.length ? "…" : fmt(satsTotal)}</strong>sats</span></div>
      <div class="fw-scroll"><table class="fw-pay"><thead><tr><th>For</th><th>Paid</th><th>USD</th><th>Sats</th><th>BTC price</th><th>By</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${missing.length ? `<p class="me-small" style="margin-top:10px">Sats for ${listWords(missing.map((p) => `month ${p.month}`))} aren't recorded yet. The organisers add them from the payment, so the total shows once they're in.</p>` : ""}
      ${pays.some((p) => p.satsApprox) ? `<p class="me-small">≈ means worked out from the BTC price on the day.</p>` : ""}
    </section>`;
  }

  // ── Rhythm and signing in ──
  // ── Path to a full-time grant: where the fellow is on the way, and the six things reviewers check ──
  function grantCard(S) {
    const { me, month } = S;
    const f = me.months ? month / me.months : 0;
    const now =
      month < 1 ? ["Before you start", "Agree a plan with your mentor that fits the project's roadmap."] :
      f < 0.5 ? ["Now: build your track record", "Steady PRs and real reviews in one project. Keep your check-ins coming."] :
      f < 0.8 ? ["Now: pick your grant programs", "Look at who funds work like yours. Ask us if you are not sure."] :
      month < me.months ? ["Now: draft your grant plan", "Write your 12-month plan and ask your mentor for a reference. Send us the draft."] :
      month === me.months ? ["Now: apply", "Send your application. We review it first, add our reference and make intros."] :
      ["Keep going", "Applied already? Keep shipping while you wait, and tell us what you hear back."];
    const w = gw();
    const done = Math.max(0, Math.min(month, me.months) - 1);
    const rows = [
      ["Months in one project", w ? `${w.stats.merged} merged, ${w.stats.reviews} reviewed so far` : "Merged PRs and real reviews, steady over time", !!w && w.stats.merged >= 2 && w.stats.reviews >= 4],
      ["A maintainer who vouches", me.mentor ? `Mentor: ${me.mentor}. Ask for a reference in month ${Math.max(1, me.months - 1)}` : "No mentor yet. Ask a maintainer, we can help with the intro", !!me.mentor],
      ["Work the project wants", "Tie each milestone to the roadmap or an open issue", null],
      ["You can explain it", "A write-up or talk each month, plus your Code Review Club demo", null],
      ["A clear 12-month plan", month >= me.months - 1 ? "Draft it now and send it to us" : `Draft it in month ${Math.max(1, me.months - 1)}`, null],
      ["You show up", `${D.standups.length} check-ins, ${D.reports.length} ${D.reports.length === 1 ? "report" : "reports"} sent`, D.standups.length >= 4 * done && D.reports.length >= done && month >= 2],
    ];
    const mark = (ok) => ok === true ? '<span style="color:var(--orange);font-weight:700">On track</span>' : ok === false ? '<span style="color:var(--muted)">Building</span>' : "";
    return `<section class="me-card me-wide"><p class="me-label">The goal</p><h2>Your path to a full-time grant</h2>
      <p style="margin:0 0 12px"><strong>${esc(now[0])}.</strong> ${esc(now[1])}</p>
      <ul class="fw-rhythm-list">${rows.map(([t, e, ok], i) => `<li><div><strong>${i + 1}. ${esc(t)}</strong>${esc(e)}${ok === null ? "" : `<br>${mark(ok)}`}</div></li>`).join("")}</ul>
      <p class="me-small" style="margin:0">These are the six things grant reviewers check. <a href="/fellowships/guidelines#path">Read the full guide</a></p></section>`;
  }

  function rhythmCard() {
    const n = D.me.months;
    const present = [2, 4, 6].filter((k) => k <= n);
    const calls = [[3, "45 min"], [6, "1 hour"]].filter(([k]) => k <= n);
    return `<section class="me-card me-wide"><p class="me-label">Your rhythm</p><h2>Every week, every month</h2>
      <ul class="fw-rhythm-list">
        <li><div><strong>Monday</strong>Check-in here: tick what happened, add a line if you like</div></li>
        <li><div><strong>Friday</strong>Review a PR by someone else: at least ${goal()} real reviews a month</div></li>
        <li><div><strong>Code Review Club</strong>Join every session${present.length ? `. Present what you're building in ${present.length === 1 ? "month" : "months"} ${listWords(present.map(String))}` : ""}</div></li>
        <li><div><strong>Privacy Track</strong>1st &amp; 3rd Tuesday, 07:00 UTC · 15:00 UTC+8</div></li>
        <li><div><strong>Learn in public</strong>Share one thing a month: a thread, a Nostr note or a session</div></li>
        <li><div><strong>Monthly</strong>30–60 min call with your mentor${D.me.mentor ? ` (${esc(D.me.mentor)})` : ""}${calls.length ? `, plus review calls at ${listWords(calls.map(([k, t]) => `month ${k} (${t})`))}` : ""}</div></li>
        <li><div><strong>Monthly report</strong>${isEnd() ? "Report by the 21st, paid before the month ends" : "Report by the 5th of the next month, paid by the 10th"}</div></li>
      </ul>
      <p class="me-small"><a href="/fellowships/guidelines">Guidelines</a> · <a href="https://discord.gg/ZtvA79paWa" target="_blank" rel="noopener">#fellowships on Discord</a> · <a href="/calendar">Calendar</a> · <a href="/privacy-track">Privacy Track</a></p>
      <details class="fw-fold"><summary>Signing in</summary>
        <p class="me-small">No password: your personal link is your key, and this device stays signed in. Keep the link private. On a new device, open codeorange.dev/fellowships/me and ask for your link by email. Think someone else has it? Get a new link: the old one stops working everywhere.</p>
        <p class="me-small"><button class="ghost small" type="button" id="fw-signout">Sign out on this device</button> <button class="ghost small" type="button" id="fw-rotate">Get a new link</button></p>
      </details></section>`;
  }

  // ── Wiring ──
  function wire(S) {
    const sf = $("#fw-standup-form");
    if (sf) {
      const weekSel = sf.querySelector("select[name=week]");
      weekSel && weekSel.addEventListener("change", () => {
        const pre = prefillFor(weekSel.value);
        $("#fw-week-range").textContent = weekRange(weekSel.value);
        sf.querySelectorAll("input[name=tick]").forEach((x) => (x.checked = !!pre && pre.ticks.includes(x.value)));
        const note = $("#fw-prefill");
        note.hidden = !pre;
        note.textContent = pre ? `Pre-ticked from GitHub: ${pre.text}. Untick anything that's wrong.` : "";
      });
      sf.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = e.target;
        saving(f.querySelector("button[type=submit]"), async () => {
          try {
            const ticks = [...f.querySelectorAll("input[name=tick]:checked")].map((x) => x.value);
            await post({ action: "standup", week: f.week.value, ticks, hours: f.hours.value === "" ? null : Number(f.hours.value), did: f.did.value, next: f.next.value, blockers: f.blockers.value, links: f.links.value, help: f.help.checked });
            toast(f.help.checked ? "Check-in posted. We'll reach out to help." : "Check-in posted ✓");
            load();
          } catch (err) { toast(err.message); }
        });
      });
    }
    const rf = $("#fw-report-form");
    if (rf) {
      fillReport(Number(rf.month.value));
      rf.month.addEventListener("change", () => fillReport(Number(rf.month.value)));
      $("#fw-fill").addEventListener("click", fillFromGithub);
      rf.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = e.target;
        const rail = (f.querySelector("input[name=rail]:checked") || {}).value || "";
        saving(f.querySelector("button[type=submit]"), async () => {
          try {
            await post({ action: "report", month: Number(f.month.value), summary: f.summary.value, prs: f.prs.value, reviews: f.reviews.value, other: f.other.value, next: f.next.value, mentorNote: f.mentorNote.value, blockers: f.blockers.value, rail, address: f.address.value, help: f.help.checked });
            toast(`Report sent ✓ We'll review it; once approved you're ${payLine(Number(f.month.value))}.`);
            load();
          } catch (err) { toast(err.message); }
        });
      });
    }
    // "Write my report" in the next step opens the right month.
    app.querySelectorAll("[data-report-month]").forEach((a) => a.addEventListener("click", () => {
      const sel = rf && rf.month;
      if (sel && sel.value !== a.dataset.reportMonth) { sel.value = a.dataset.reportMonth; fillReport(Number(sel.value)); }
    }));
    const pf = $("#fw-plan-form");
    if (pf) {
      pf.querySelectorAll(".fw-ms").forEach((li) => {
        const i = li.dataset.i;
        const ta = pf[`goal${i}`];
        const ch = pf[`changed${i}`];
        const why = li.querySelector(".fw-ms-why");
        // Rewording a goal usually means it changed: tick it for them (a typo fix can untick it).
        ta.addEventListener("input", () => {
          if (!ch.checked && ta.dataset.orig.trim() && ta.value.trim() !== ta.dataset.orig.trim()) { ch.checked = true; why.hidden = false; }
        });
        ch.addEventListener("change", () => (why.hidden = !ch.checked));
        pf[`done${i}`].addEventListener("change", () => li.classList.toggle("is-done", pf[`done${i}`].checked));
      });
      pf.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = e.target;
        saving(f.querySelector("button[type=submit]"), async () => {
          try {
            await post({ action: "plan", plan: planPayload(f), bio: f.bio.value, links: f.links.value, projectUrl: f.projectUrl.value, focus: f.focus.value });
            toast("Plan saved ✓");
            load();
          } catch (err) { toast(err.message); }
        });
      });
    }
    const unwatch = $("#fw-unwatch");
    unwatch && unwatch.addEventListener("click", () => saving(unwatch, async () => {
      // Take the extra entries out of the field and leave everything else as the fellow wrote it.
      const project = (String(D.me.projectUrl).match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/) || [])[1] || "";
      const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      let focus = String(D.me.focus || "");
      for (const r of extraWatched()) {
        focus = focus.replace(new RegExp(`https?://github\\.com/${reEsc(r.repo)}/(?:pull|issues)/${r.number}(?![0-9])[^\\s,]*`, "gi"), " ");
        if (project && r.repo.toLowerCase() === project.toLowerCase()) focus = focus.replace(new RegExp(`(^|[\\s,(])#${r.number}(?![0-9])`, "g"), "$1");
      }
      focus = focus.split("\n").map((l) => l.replace(/\s*,(\s*,)+/g, ",").replace(/[ \t]{2,}/g, " ").trim().replace(/^,\s*|\s*,$/g, "")).filter(Boolean).join("\n");
      try {
        await post({ action: "plan", plan: planPayload(null), bio: D.me.bio, links: D.me.links, projectUrl: D.me.projectUrl, focus });
        toast("Tidied ✓");
        load();
      } catch (err) { toast(err.message); }
    }));
    const copy = $("#fw-copy");
    copy && copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(`${location.origin}/fellowships/f/${D.me.github}`); toast("Link copied"); } catch { toast("Couldn't copy"); }
    });
    const manage = $("#fw-manage-body");
    if (manage) {
      syncCuration();
      manage.addEventListener("click", (e) => {
        const b = e.target.closest("[data-cur]");
        if (b && !b.disabled) curate(b);
      });
    }
    $("#fw-signout").addEventListener("click", () => { store.set(""); signIn(); });
    $("#fw-rotate").addEventListener("click", async () => {
      if (!confirm("Get a new sign-in link? Your old link stops working on every device, and the new one is emailed to you.")) return;
      try {
        const r = await post({ action: "rotate" });
        store.set(r.token);
        toast("New link emailed to you. You're still signed in here.");
      } catch (err) { toast(err.message); }
    });
    app.querySelectorAll("[data-check]").forEach((b) => b.addEventListener("click", async () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      const month = Number(b.dataset.month) || D.me.month;
      b.disabled = true;
      try {
        await post({ action: "check", month, key: b.dataset.check, on });
        if (on) toast("Ticked ✓");
        const prevOpen = !!(document.querySelector(".fw-prev") || {}).open;
        await load();
        if (prevOpen && $(".fw-prev")) $(".fw-prev").open = true;
      } catch (err) { toast(err.message); b.disabled = false; }
    }));
    loadPrStates();
  }

  load();
})();
