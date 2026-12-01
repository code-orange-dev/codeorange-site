// Public proof-of-work page for one fellow (/fellowships/f/<github>), and the fellows list on
// /fellowships (#fw-fellows). Only public data comes from /api/fellowship: no payouts, ever.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthNo = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const ymLabel = (ym, k = 0) => { const n = monthNo(ym) + k; return `${MONTHS[n % 12]} ${Math.floor(n / 12)}`; };
  const day = (iso) => { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const monthOf = (iso) => { const d = new Date(iso); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  function ago(iso) {
    const days = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
    if (!(days >= 0)) return "";
    if (days === 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.round(days / 7)} weeks ago`;
    return `${Math.round(days / 30)} months ago`;
  }
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const avatar = (gh, size) => `https://github.com/${encodeURIComponent(gh)}.png?size=${size}`;
  const progress = (f) => Math.max(0, Math.min(f.month, f.months));
  const safeUrl = (u) => (/^https:\/\/github\.com\//.test(String(u || "")) ? String(u) : "#");
  const repoName = (repo) => String(repo || "").split("/")[1] || String(repo || "");
  const refLabel = (repo, n) => `${repoName(repo)} #${n}`;
  const keyOf = (repo, n) => `${String(repo).toLowerCase()}#${Number(n)}`;
  const keyOfUrl = (u) => { const m = String(u).match(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d+)/i); return m ? keyOf(m[1], m[2]) : ""; };
  const stateBadge = (st) => (st ? `<span class="fw-state ${esc(st)}">${esc(st)}</span>` : "");

  // ── The list on /fellowships ──
  const list = $("#fw-fellows");
  if (list) {
    fetch("/api/fellowship?fellows=1")
      .then((r) => (r.ok ? r.json() : { fellows: [] }))
      .then(({ fellows }) => {
        if (!fellows || !fellows.length) return;
        $("#fw-fellows-grid").innerHTML = fellows
          .map((f) => {
            const work = [f.merged ? `${f.merged} merged` : "", f.reviews ? plural(f.reviews, "review") : ""].filter(Boolean).join(" · ");
            return `<a class="fw-person" href="/fellowships/f/${encodeURIComponent(f.github)}"><img src="${avatar(f.github, 112)}" alt="" loading="lazy" width="56" height="56"><strong>${esc(f.name)}</strong><span>${esc(f.project)}</span>
            <span>${f.graduated ? "Graduated 🎓" : f.month < 1 ? `Starts ${ymLabel(f.startMonth)}` : `Month ${progress(f)} of ${f.months}`} · ${f.milestonesDone}/${f.months} milestones${work ? ` · ${esc(work)}` : ""}</span>
            <div class="fw-bar"><i style="width:${Math.round((progress(f) / f.months) * 100)}%"></i></div></a>`;
          })
          .join("");
        list.hidden = false;
      })
      .catch(() => {});
    return;
  }

  // ── One fellow ──
  const app = $("#fw-pow");
  if (!app) return;
  const m = location.pathname.match(/\/fellowships\/f\/([^/]+)/);
  const handle = decodeURIComponent((m && m[1]) || new URLSearchParams(location.search).get("f") || "");

  // Give each fellow's page its own canonical URL and description; hide empty or unknown pages from search.
  function setHead(canonical, description) {
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.appendChild(link); }
    link.href = canonical;
    const meta = document.querySelector('meta[name="description"]');
    if (meta && description) meta.content = description;
  }
  function noindex() {
    const robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.content = "noindex, follow";
  }
  const ghSearchUrl = (q) => `https://github.com/search?type=pullrequests&q=${encodeURIComponent(q)}`;
  const ghIssuesUrl = (q) => `https://github.com/search?type=issues&q=${encodeURIComponent(q)}`;

  // ── Review verdicts, read the same way as on our server ──
  // Bitcoin projects write the verdict at the start of a line ("ACK 3f2a1b", "utACK", "Concept
  // ACK", "NACK"); otherwise GitHub's review state counts. Quoted lines are someone else's.
  const ACK_RE = /^[ \t*_~]*((?:Concept|Approach)[ \t]+N?ACK|Code[ \t-]?[Rr]eview[ \t]+ACK|Tested[ \t]+ACK|[Rr]e-?ACK|utACK|tACK|crACK|NACK|ACK)\b/m;
  const ACK_LOOSE_RE = /^[ \t*_~]*(concept[ \t]+n?ack|approach[ \t]+n?ack|re-?ack|utack|tack|crack|nack|ack)(?=[ \t]+[0-9a-f]{7,40}\b|[ \t.!]*$)/im;
  const ACK_NAMES = {
    "concept ack": "Concept ACK", "concept nack": "Concept NACK", "approach ack": "Approach ACK", "approach nack": "Approach NACK",
    "code review ack": "crACK", "codereview ack": "crACK", "code-review ack": "crACK", "tested ack": "tACK",
    "reack": "re-ACK", "re-ack": "re-ACK", "utack": "utACK", "tack": "tACK", "crack": "crACK", "nack": "NACK", "ack": "ACK",
  };
  function ackOf(body) {
    const text = String(body || "").split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");
    const mm = text.match(ACK_RE) || text.match(ACK_LOOSE_RE);
    return mm ? ACK_NAMES[mm[1].toLowerCase().replace(/[ \t]+/g, " ")] || mm[1] : null;
  }
  const STATE_VERDICT = { APPROVED: "Approved", CHANGES_REQUESTED: "Changes requested", COMMENTED: "Commented", DISMISSED: "Dismissed" };
  const DECISIONS = new Set([...Object.values(ACK_NAMES), "Approved", "Changes requested"]);
  function verdictClass(v) {
    if (!v) return "comment";
    if (/NACK/.test(v)) return "nack";
    if (/^(Concept|Approach) ACK$/.test(v)) return "concept";
    if (/ACK$/.test(v) || v === "Approved") return "ack";
    if (v === "Changes requested") return "changes";
    return "comment";
  }
  const verdictBadge = (v) => `<span class="fw-verdict ${verdictClass(v)}">${esc(v || "Reviewed")}</span>`;

  // ── Which repositories count as Bitcoin or Nostr work (for the fallback below) ──
  const BITCOIN_NAME_RE = /bitcoin|btc|lightning|nostr|cashu|ecash|fedimint|payjoin|utreexo|floresta|miniscript|taproot|silent.?payment|\bbdk\b|\bldk\b|\blnd\b|psbt|satoshi|\bsats?\b/i;
  const repoOfUrl = (url) => (String(url || "").match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]|$)/i) || [])[1] || "";

  // If our server couldn't reach GitHub (and had nothing saved), ask GitHub from the browser.
  async function ghFromBrowser(base, f) {
    const qs = base.queries;
    const shape = (it) => {
      const pr = it.pull_request || null;
      const repo = (it.repository_url || "").split("/repos/")[1] || "";
      return { key: keyOf(repo, it.number), title: it.title, url: it.html_url, repo, number: it.number, state: pr && pr.merged_at ? "merged" : it.state === "open" && it.draft ? "draft" : it.state, createdAt: it.created_at, updatedAt: it.updated_at, closedAt: it.closed_at, mergedAt: (pr && pr.merged_at) || null };
    };
    const search = async (q) => {
      const r = await fetch(`https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=100`, { headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      return ((await r.json()).items || []).map(shape);
    };
    const [authored, reviewed, issues] = await Promise.all([search(qs.authored || qs.prs), search(qs.reviewed || qs.reviews), qs.issues ? search(qs.issues) : []]);
    const cur = base.curation || { pin: [], hide: [], hideRepos: [] };
    const hidden = (it) => cur.hide.includes(it.key) || cur.hideRepos.includes(String(it.repo).toLowerCase());
    const startIso = `${f.startMonth}-01T00:00:00Z`;
    const owners = new Set((base.owners || []).map((o) => o.toLowerCase()));
    const project = repoOfUrl(f.projectUrl);
    if (project) owners.add(project.split("/")[0].toLowerCase());
    for (const it of [...authored.filter((p) => p.createdAt >= startIso || (p.mergedAt || "") >= startIso), ...issues]) owners.add(it.repo.split("/")[0].toLowerCase());
    const relevant = (repo) => { const [o = "", n = ""] = String(repo).toLowerCase().split("/"); return owners.has(o) || BITCOIN_NAME_RE.test(n) || BITCOIN_NAME_RE.test(o); };
    const kindOf = (p) => (p.mergedAt && p.mergedAt >= startIso ? "merged" : p.createdAt >= startIso ? "opened" : (p.state === "open" || p.state === "draft") && p.updatedAt >= startIso ? "active" : null);
    const prs = authored.filter((p) => !hidden(p)).map((p) => ({ ...p, kind: kindOf(p) })).filter((p) => p.kind && (p.kind !== "active" || relevant(p.repo)));
    const before = authored.filter((p) => !hidden(p) && p.mergedAt && p.mergedAt < startIso).sort((x, y) => String(y.mergedAt).localeCompare(String(x.mergedAt)));
    const groups = new Map();
    for (const p of before) {
      if (!groups.has(p.repo)) groups.set(p.repo, { repo: p.repo, relevant: relevant(p.repo), items: [] });
      groups.get(p.repo).items.push(p);
    }
    const isProject = (g) => (project && g.repo.toLowerCase() === project.toLowerCase() ? 1 : 0);
    const beforeGroups = [...groups.values()].map((g) => ({ ...g, count: g.items.length })).sort((x, y) => isProject(y) - isProject(x) || y.relevant - x.relevant || y.count - x.count);
    const keptIssues = issues.filter((i) => !hidden(i));
    const pending = reviewed.filter((r) => !hidden(r)).map((r) => ({ key: r.key, title: r.title, url: r.url, repo: r.repo, number: r.number, prState: r.state }));
    const beforeRelevant = before.filter((p) => relevant(p.repo)).length;
    return {
      ok: true, browser: true, start: f.startMonth, at: new Date().toISOString(), queries: qs,
      stats: { merged: prs.filter((p) => p.kind === "merged").length, opened: prs.filter((p) => p.createdAt >= startIso).length, active: prs.filter((p) => p.kind === "active").length, reviews: 0, issues: keptIssues.length, beforeRelevant, beforeOther: before.length - beforeRelevant },
      prs, reviews: [], pendingReviews: pending, issues: keptIssues, pinned: [], beforeGroups, beforeTotal: before.length, beforeComplete: authored.length < 100, titles: base.titles || {},
    };
  }

  // Reviews our server knows about but couldn't date yet (GitHub busy): ask GitHub from the browser.
  const PENDING_MAX = 10;
  async function datePending(r, f) {
    const cacheKey = `fw-rv:${handle.toLowerCase()}:${r.key}`;
    try { const c = JSON.parse(sessionStorage.getItem(cacheKey) || "null"); if (c) return c; } catch {}
    const login = handle.toLowerCase();
    const since = `${f.startMonth}-01T00:00:00Z`;
    const get = async (path) => {
      const res = await fetch(`https://api.github.com${path}`, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(`GitHub ${res.status}`);
      return res.json();
    };
    const [reviews, comments] = await Promise.all([
      get(`/repos/${r.repo}/pulls/${r.number}/reviews?per_page=100`),
      get(`/repos/${r.repo}/issues/${r.number}/comments?since=${encodeURIComponent(since)}&per_page=100`),
    ]);
    const mine = [
      ...(Array.isArray(reviews) ? reviews : []).filter((x) => x.user && String(x.user.login).toLowerCase() === login && x.submitted_at && x.state !== "PENDING").map((x) => ({ at: x.submitted_at, verdict: ackOf(x.body) || STATE_VERDICT[x.state] || "Commented", url: x.html_url })),
      ...(Array.isArray(comments) ? comments : []).filter((x) => x.user && String(x.user.login).toLowerCase() === login && x.created_at >= since).map((x) => ({ at: x.created_at, verdict: ackOf(x.body), url: x.html_url })).filter((x) => x.verdict),
    ].filter((x) => x.at >= since).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    const top = mine.find((x) => DECISIONS.has(x.verdict)) || mine[0] || null;
    const out = top ? { verdict: top.verdict, reviewedAt: top.at, reviewUrl: top.url, times: mine.length } : { none: true };
    try { sessionStorage.setItem(cacheKey, JSON.stringify(out)); } catch {}
    return out;
  }
  async function fillPending(f, gh) {
    const todo = (gh.pendingReviews || []).slice(0, PENDING_MAX);
    if (!todo.length) return;
    for (const r of todo) {
      try {
        const got = await datePending(r, f);
        gh.pendingReviews = gh.pendingReviews.filter((x) => x.key !== r.key);
        if (!got.none) gh.reviews.push({ ...r, state: r.prState, ...got });
      } catch {
        break; // GitHub said no (rate limit): keep the rest as they are
      }
    }
    gh.reviews.sort((x, y) => String(y.reviewedAt).localeCompare(String(x.reviewedAt)));
    gh.stats.reviews = gh.reviews.length;
    const card = $("#fw-reviews");
    if (card) card.outerHTML = reviewsCard(f, gh);
    const stat = $("#fw-stat-reviews");
    if (stat) stat.textContent = gh.stats.reviews + (gh.pendingReviews.length || 0);
  }

  // ── Building blocks ──
  const item = (badge, url, title, meta) => `<li>${badge}<div class="fw-item-main"><a class="fw-item-title" href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(title)}</a><small>${meta}</small></div></li>`;
  function prMeta(p, startIso) {
    const ref = esc(refLabel(p.repo, p.number));
    if (p.kind === "merged") return `${ref} · merged ${day(p.mergedAt)}${p.createdAt < startIso ? ` · opened ${monthOf(p.createdAt)}, before the fellowship` : ""}`;
    if (p.kind === "opened") return `${ref} · opened ${day(p.createdAt)}${p.state === "closed" ? " · closed" : ""}`;
    return `${ref} · open since ${monthOf(p.createdAt)} · updated ${ago(p.updatedAt)}`;
  }
  const prItem = (p, startIso) => item(stateBadge(p.state), p.url, p.title, prMeta(p, startIso));
  function reviewItem(r) {
    const ref = esc(refLabel(r.repo, r.number));
    if (!r.reviewedAt) return `<li class="is-pending">${verdictBadge("Reviewed")}<div class="fw-item-main"><a class="fw-item-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title)}</a><small>${ref} · loading the review…</small></div></li>`;
    const pr = r.prState || r.state;
    return item(verdictBadge(r.verdict), r.url, r.title, `${ref} · reviewed ${day(r.reviewedAt)}${r.reviewUrl ? ` · <a href="${esc(safeUrl(r.reviewUrl))}" target="_blank" rel="noopener">see the review</a>` : ""}${r.times > 1 ? ` · ${r.times} reviews` : ""}${pr ? ` · PR ${esc(pr)}` : ""}`);
  }
  const issueItem = (i) => item(stateBadge(i.state === "open" ? "open" : "closed"), i.url, i.title, `${esc(refLabel(i.repo, i.number))} · issue opened ${day(i.createdAt)}`);
  const pastItem = (p) => item(stateBadge("merged"), p.url, p.title, `${esc(refLabel(p.repo, p.number))} · merged ${day(p.mergedAt)}`);
  // A long list shows its first few, the rest one click away.
  function capped(list, n, render, more) {
    if (list.length <= n) return `<ul class="fw-items">${list.map(render).join("")}</ul>`;
    return `<ul class="fw-items">${list.slice(0, n).map(render).join("")}</ul><details class="fw-fold"><summary>${esc(more(list.length - n))}</summary><ul class="fw-items">${list.slice(n).map(render).join("")}</ul></details>`;
  }

  // Report text: GitHub PR and issue links become titled chips; "#123" links to the project.
  function chip(url, titles) {
    const mm = String(url).match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:pull|issues)\/(\d+)/i);
    if (!mm) return "";
    const t = titles[keyOf(`${mm[1]}/${mm[2]}`, mm[3])];
    const fill = t && t.title ? "" : ` data-fill="${esc(`${mm[1]}/${mm[2]}/${mm[3]}`)}"`;
    return `<a class="fw-ref" href="${esc(url)}" target="_blank" rel="noopener"${fill}>${t ? stateBadge(t.state) : ""}<span class="fw-ref-num">${esc(`${mm[2]} #${mm[3]}`)}</span>${t && t.title ? ` <span class="fw-ref-title">${esc(t.title)}</span>` : ""}</a>`;
  }
  // Report links our server couldn't title yet (GitHub busy): ask GitHub from the browser, a few
  // per visit, remembered for the tab.
  const CHIP_MAX = 6;
  async function fillChips() {
    const done = new Map();
    let calls = 0;
    for (const el of document.querySelectorAll(".fw-ref[data-fill]")) {
      const ref = el.dataset.fill;
      let got = done.get(ref);
      if (got === undefined) {
        const ck = `fw-t:${ref.toLowerCase()}`;
        try { got = JSON.parse(sessionStorage.getItem(ck) || "null"); } catch { got = null; }
        if (!got) {
          if (calls >= CHIP_MAX) break;
          calls++;
          const [o, r, n] = ref.split("/");
          const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(o)}/${encodeURIComponent(r)}/issues/${Number(n)}`, { headers: { Accept: "application/vnd.github+json" } }).catch(() => null);
          if (!res || res.status === 403 || res.status === 429) break; // rate limit: keep the plain links
          const d = res.ok ? await res.json().catch(() => null) : null;
          got = d && d.title ? { title: String(d.title), state: d.pull_request && d.pull_request.merged_at ? "merged" : d.state === "open" && d.draft ? "draft" : d.state } : { none: true };
          try { sessionStorage.setItem(ck, JSON.stringify(got)); } catch {}
        }
        done.set(ref, got);
      }
      if (got && got.title) {
        el.insertAdjacentHTML("afterbegin", stateBadge(got.state));
        el.insertAdjacentHTML("beforeend", ` <span class="fw-ref-title">${esc(got.title)}</span>`);
      }
      el.removeAttribute("data-fill");
    }
  }
  function hashRefs(escaped, f, titles) {
    const project = repoOfUrl(f.projectUrl);
    if (!project) return escaped;
    return escaped.replace(/(^|[\s(])#(\d{1,7})\b/g, (all, pre, n) => {
      const t = titles[keyOf(project, n)];
      return `${pre}<a href="https://github.com/${esc(project)}/pull/${n}" target="_blank" rel="noopener"${t ? ` title="${esc(t.title)}"` : ""}>#${n}</a>`;
    });
  }
  function richText(text, f, titles) {
    const s = String(text || "");
    const re = /https?:\/\/[^\s<>"']+/g;
    let out = "";
    let last = 0;
    let mm;
    while ((mm = re.exec(s))) {
      const url = mm[0].replace(/[.,;:!?)\]]+$/, "");
      out += hashRefs(esc(s.slice(last, mm.index)), f, titles);
      out += chip(url, titles) || `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>`;
      last = mm.index + url.length;
      re.lastIndex = last;
    }
    return out + hashRefs(esc(s.slice(last)), f, titles);
  }
  // A field that is just links, one per line, becomes a tidy list of chips.
  function linkField(label, text, f, titles) {
    if (!String(text || "").trim()) return "";
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const allLinks = lines.every((l) => /^https?:\/\/\S+$/.test(l));
    return `<p class="fw-sub">${esc(label)}</p>${allLinks ? `<div class="fw-refs">${lines.map((l) => chip(l, titles) || `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(l.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>`).join("")}</div>` : `<p>${richText(text, f, titles)}</p>`}`;
  }

  // ── Cards ──
  function profileCard(f, gh, d) {
    const s = gh.stats || {};
    const links = (f.links || "").split(/\s+/).filter((u) => /^https?:\/\//.test(u));
    const url = location.origin + location.pathname;
    const share = encodeURIComponent(`${f.name} is building ${f.project} as a Code Orange developer fellow. Proof of work:`);
    const reviewsN = (s.reviews || 0) + (gh.pendingReviews || []).length;
    const stats = gh.ok
      ? [[s.merged, "PRs merged"], [s.opened, "PRs opened"], [reviewsN, "PRs reviewed", "fw-stat-reviews"], [s.issues, "issues opened"], [d.standupWeeks, "weekly check-ins"], ...(s.beforeRelevant ? [[s.beforeRelevant, "merged before"]] : [])]
      : [[d.standupWeeks, "weekly check-ins"]];
    return `<section class="me-card me-wide fw-profile">
      <img class="fw-avatar" src="${avatar(f.github, 176)}" alt="" width="88" height="88">
      <p class="me-label">Proof of work</p>
      <h2>${esc(f.project)}</h2>
      ${f.bio ? `<p>${esc(f.bio)}</p>` : ""}
      <p class="fw-links"><a class="fw-nowrap" href="https://github.com/${encodeURIComponent(f.github)}" target="_blank" rel="noopener">GitHub @${esc(f.github)}</a>${f.projectUrl ? `<a href="${esc(f.projectUrl)}" target="_blank" rel="noopener">Project repo</a>` : ""}${links.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 40))}</a>`).join("")}</p>
      <div class="me-stats fw-stats">${stats.map(([n, l, id]) => `<span><strong${id ? ` id="${id}"` : ""}>${esc(n ?? 0)}</strong>${esc(l)}</span>`).join("")}</div>
      <div class="fw-bar" title="Fellowship progress"><i style="width:${Math.round((progress(f) / f.months) * 100)}%"></i></div>
      <p class="me-small" style="margin-top:8px">${ymLabel(f.startMonth)} to ${ymLabel(f.startMonth, f.months - 1)}${f.mentor ? ` · mentored by ${esc(f.mentor)}${f.mentorConfirmed ? ' <span class="fw-ok" title="Mentor confirmed">✓</span>' : ""}` : ""}${gh.ok ? ` · counted from 1 ${ymLabel(f.startMonth)}: PRs by the day they merged, reviews by the day they were written${gh.at ? `, updated ${esc(ago(gh.at))}` : ""}` : ""}</p>
      <div class="me-row" style="justify-content:flex-start"><a class="ghost small" href="https://x.com/intent/post?text=${share}&url=${encodeURIComponent(url)}" target="_blank" rel="noopener">Share on X</a><button class="ghost small" type="button" id="fw-copy">Copy link</button></div>
    </section>`;
  }

  function highlightsCard(f, gh) {
    const pins = gh.pinned || [];
    if (!pins.length) return "";
    const startIso = `${f.startMonth}-01T00:00:00Z`;
    const row = (it) =>
      it.type === "review" ? reviewItem(it)
      : it.type === "issue" ? issueItem(it)
      : it.type === "past" ? item(stateBadge("merged"), it.url, it.title, `${esc(refLabel(it.repo, it.number))} · merged ${day(it.mergedAt)}, before the fellowship`)
      : prItem(it, startIso);
    return `<section class="me-card me-wide"><p class="me-label">Highlights</p><h2>Picked by ${esc(f.nick || f.name.split(" ")[0])}</h2><ul class="fw-items fw-hl">${pins.map(row).join("")}</ul></section>`;
  }

  function msStatus(f, i, p) {
    const k = i + 1;
    if (p.done) return ["done", "Done ✓"];
    if (f.month < 1) return k === 1 ? ["next", "Up first"] : ["later", "Later"];
    if (k === f.month) return ["now", "In progress"];
    if (k === f.month + 1) return ["next", "Up next"];
    if (k > f.month) return ["later", "Later"];
    return ["missed", f.month > f.months ? "Not done" : "Not done yet"];
  }
  function milestonesCard(f) {
    const done = f.plan.filter((p) => p.done).length;
    return `<section class="me-card" id="fw-plan"><p class="me-label">Milestones · ${done}/${f.months} done</p><h2>The ${f.months}-month plan</h2>
      <ol class="fw-ms-read">${f.plan.map((p, i) => {
        const [cls, label] = msStatus(f, i, p);
        return `<li class="${p.done ? "is-done" : ""}"><span class="fw-m">${i + 1}</span><div><div class="fw-ms-head"><span class="fw-ms-when">${ymLabel(f.startMonth, i)}</span><span class="fw-ms-pill ${cls}">${esc(label)}</span>${p.was ? '<span class="fw-ms-pill changed">Changed</span>' : ""}</div>
          <p>${esc(p.goal)}</p>${p.was ? `<p class="fw-was">Was: <s>${esc(p.was)}</s>${p.why ? `<br>Why: ${esc(p.why)}` : ""}</p>` : ""}</div></li>`;
      }).join("")}</ol></section>`;
  }

  function prsCard(f, gh) {
    const startIso = `${f.startMonth}-01T00:00:00Z`;
    const since = ymLabel(f.startMonth);
    if (!gh.ok) return `<section class="me-card" id="fw-prs"><p class="me-label">Live from GitHub</p><h2>Pull requests</h2><p>GitHub is busy right now, so this list didn't load. <a href="${ghSearchUrl(gh.queries.opened || gh.queries.prs)}" target="_blank" rel="noopener">See the PRs on GitHub</a>.</p></section>`;
    const merged = gh.prs.filter((p) => p.kind === "merged").sort((x, y) => String(y.mergedAt).localeCompare(String(x.mergedAt)));
    const opened = gh.prs.filter((p) => p.kind === "opened").sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
    const active = gh.prs.filter((p) => p.kind === "active").sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)));
    const issues = gh.issues || [];
    const group = (title, list, render) => (list.length ? `<p class="fw-sub">${esc(title)} <span>${list.length}</span></p>${capped(list, 8, render, (n) => `Show ${n} more`)}` : "");
    const empty = !merged.length && !opened.length && !active.length;
    return `<section class="me-card" id="fw-prs"><p class="me-label">Since ${since} · live from GitHub</p><h2>Pull requests${issues.length ? " and issues" : ""}</h2>
      ${empty ? `<p>${f.month < 1 ? `The fellowship starts in ${since}. Pull requests show up here from then.` : "No pull requests yet since the fellowship started."}</p>` : ""}
      ${group("Merged during the fellowship", merged, (p) => prItem(p, startIso))}
      ${group("Opened", opened, (p) => prItem(p, startIso))}
      ${group("Still in progress", active, (p) => prItem(p, startIso))}
      ${group("Issues opened", issues, issueItem)}
      <p class="me-small" style="margin-top:12px"><a href="${ghSearchUrl(gh.queries.authored || gh.queries.prs)}" target="_blank" rel="noopener">All PRs on GitHub</a>${gh.queries.issues ? ` · <a href="${ghIssuesUrl(gh.queries.issues)}" target="_blank" rel="noopener">issues</a>` : ""}</p></section>`;
  }

  function reviewsCard(f, gh) {
    const first = f.nick || f.name.split(" ")[0];
    if (!gh.ok) return `<section class="me-card" id="fw-reviews"><p class="me-label">Live from GitHub</p><h2>Code reviews</h2><p><a href="${ghSearchUrl(gh.queries.reviewed || gh.queries.reviews)}" target="_blank" rel="noopener">See the reviews on GitHub</a>.</p></section>`;
    const all = [...gh.reviews, ...(gh.pendingReviews || [])];
    return `<section class="me-card" id="fw-reviews"><p class="me-label">Since ${ymLabel(f.startMonth)} · live from GitHub</p><h2>Code reviews</h2>
      ${all.length ? `<p class="me-small">Each one shows ${esc(first)}'s own verdict, the day they wrote it and a link to the review.</p>${capped(all, 10, reviewItem, (n) => `Show ${n} more`)}
        <details class="fw-fold"><summary>What ACK, utACK and NACK mean</summary><p class="me-small">Bitcoin projects review with short verdicts. <strong>ACK</strong>: reviewed and approves. <strong>utACK</strong>: approves from reading the code, without testing it. <strong>tACK</strong>: tested it and approves. <strong>Concept ACK</strong>: agrees with the idea. <strong>NACK</strong>: against the change. <strong>Changes requested</strong>, <strong>Approved</strong> and <strong>Commented</strong> are GitHub's own review states.</p></details>`
        : `<p>${f.month < 1 ? "Reviews show up here once the fellowship starts." : "No reviews yet since the fellowship started."}</p>`}
      <p class="me-small" style="margin-top:12px"><a href="${ghSearchUrl(gh.queries.reviewed || gh.queries.reviews)}" target="_blank" rel="noopener">All reviews on GitHub</a></p></section>`;
  }

  function beforeCard(f, gh) {
    const groups = gh.beforeGroups || [];
    if (!groups.length) return "";
    const rel = groups.filter((g) => g.relevant);
    const other = groups.filter((g) => !g.relevant);
    const relN = rel.reduce((n, g) => n + g.count, 0);
    const otherN = other.reduce((n, g) => n + g.count, 0);
    const groupHtml = (g) => `<div class="fw-group"><p class="fw-group-head"><a href="https://github.com/${esc(g.repo)}" target="_blank" rel="noopener">${esc(g.repo)}</a><span>${plural(g.count, "merged PR")}</span></p>${capped(g.items, 4, pastItem, (n) => `Show ${n} more`)}</div>`;
    return `<section class="me-card" id="fw-before"><p class="me-label">Before the fellowship</p><h2>${rel.length ? `${plural(relN, "merged PR")} in Bitcoin and Nostr` : plural(otherN, "merged PR")}</h2>
      <p class="me-small">Merged into other people's projects before ${ymLabel(f.startMonth)}, grouped by project.</p>
      ${rel.map(groupHtml).join("")}
      ${other.length ? (rel.length ? `<details class="fw-fold"><summary>Other repositories (${plural(otherN, "PR")})</summary>${other.map(groupHtml).join("")}</details>` : other.map(groupHtml).join("")) : ""}
      ${!gh.beforeComplete && gh.queries.before ? `<p class="me-small" style="margin-top:10px"><a href="${ghSearchUrl(gh.queries.before)}" target="_blank" rel="noopener">See all ${gh.beforeTotal} on GitHub</a></p>` : ""}</section>`;
  }

  function reportsCard(f, d, gh) {
    const titles = gh.titles || {};
    return `<section class="me-card me-wide" id="fw-reports"><p class="me-label">Monthly reports</p><h2>Month by month</h2>
      ${d.reports.length ? `<div class="fw-log fw-reports">${d.reports.map((r, i) => `<details ${i === 0 ? "open" : ""}><summary>Month ${r.month} · ${ymLabel(f.startMonth, r.month - 1)}</summary>
        <p>${richText(r.summary, f, titles)}</p>${linkField("Pull requests", r.prs, f, titles)}${linkField("Reviews", r.reviews, f, titles)}${linkField("Other work", r.other, f, titles)}${r.next ? `<p class="fw-sub">Next</p><p>${richText(r.next, f, titles)}</p>` : ""}</details>`).join("")}</div>`
        : "<p>The first monthly report appears here after month 1.</p>"}</section>`;
  }

  const ctaCard = () => `<section class="me-card me-wide fw-cta-card"><p class="me-label">Code Orange developer fellowship</p><h2>Want a page like this?</h2>
    <p>Code Orange fellows get paid in bitcoin to build Bitcoin and Nostr open source, with a mentor and a clear weekly rhythm. Their proof of work builds itself from GitHub, like this page.</p>
    <div class="me-row" style="justify-content:flex-start"><a class="button" href="/fellowships/apply">Apply</a><a class="ghost" href="/fellowships/guidelines">How the fellowship works</a><a class="ghost" href="/fellowships">Meet the fellows</a></div></section>`;

  function render(d) {
    const f = d.fellow;
    const gh = d.github;
    for (const k of ["prs", "reviews", "pendingReviews", "issues", "pinned", "beforeGroups"]) gh[k] = gh[k] || [];
    gh.stats = gh.stats || {};
    gh.queries = gh.queries || {};
    document.title = `${f.name} · Code Orange developer fellow`;
    setHead(`https://codeorange.dev/fellowships/f/${encodeURIComponent(handle)}`, `${f.name} is building ${f.project} as a Code Orange developer fellow: public pull requests, code reviews and monthly reports.`);
    $("#me-hello").textContent = f.name;
    $("#me-sub").innerHTML = `Code Orange developer fellow building <strong>${esc(f.project)}</strong> · ${f.graduated ? "Graduated 🎓" : f.month < 1 ? `starts ${ymLabel(f.startMonth)}` : f.month > f.months ? "Fellowship finished" : `month ${f.month} of ${f.months}`}`;
    app.innerHTML = [profileCard(f, gh, d), highlightsCard(f, gh), prsCard(f, gh), reviewsCard(f, gh), milestonesCard(f), beforeCard(f, gh), reportsCard(f, d, gh), ctaCard()].join("");
    const url = location.origin + location.pathname;
    $("#fw-copy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(url); $("#fw-copy").textContent = "Copied ✓"; } catch {}
    });
    if (gh.ok) fillPending(f, gh);
    fillChips();
  }

  if (!handle) {
    noindex();
    app.innerHTML = '<div class="me-card me-wide">No fellow picked. <a href="/fellowships">See all fellows</a>.</div>';
    return;
  }
  fetch(`/api/fellowship?fellow=${encodeURIComponent(handle)}`)
    .then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "This page didn't load.");
      if (d.github && !d.github.ok && d.github.queries) {
        try { d.github = await ghFromBrowser(d.github, d.fellow); } catch {}
      }
      render(d);
    })
    .catch((err) => {
      noindex();
      $("#me-hello").textContent = "Fellow not found";
      $("#me-sub").textContent = "";
      app.innerHTML = `<div class="me-card me-wide">${esc(err.message)} <a href="/fellowships">See all fellows</a>.</div>`;
    });
})();
