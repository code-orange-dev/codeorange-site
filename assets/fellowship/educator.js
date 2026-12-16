// Educator fellowship application (/fellowships/educator): readiness check, then the form, posted to /api/fellowship (track "educator").
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const DRAFT = "fw-educator-draft";
  const DISCORD = "https://discord.gg/ZtvA79paWa";

  // key, label, why, highly recommended, what to do if not yet
  const CHECKS = [
    ["discord", "I'm in the Code Orange Discord and I talk there", "Say hi, ask questions, help others.", true, `Step 1: <a href="${DISCORD}" target="_blank" rel="noopener">join the Discord</a> and say hi in the chat.`],
    ["attended", "I've joined Code Orange workshops or study cohort sessions", "The best way to learn how we teach is to be a student first.", true, 'Step 2: join <a href="/decoding-bitcoin">Decoding Bitcoin</a> or a session from the <a href="/calendar">calendar</a>.'],
    ["known", "The founders or a fellow know me from the community", "We choose educator fellows we already know.", true, 'Step 3: talk to the team on Discord and at <a href="/calendar">sessions</a>. Offer to help run one.'],
    ["taught", "I've taught Bitcoin before: a meetup, workshop, class, talk, video or articles", "Small counts. One meetup in your city is proof of work.", true, "Step 4: teach something small this month, then share photos, slides or a recap in Discord."],
    ["time", "I can give 10–15 hours a week for 6 months", "", true, "If your time is tighter right now, keep showing up and apply later."],
    ["plan", "I know what I want to run: a study cohort or a workshop series, online or in person", "", true, "Pick one format and sketch one goal per month."],
    ["course", "I've finished (or I'm taking) Decoding Bitcoin or a similar course", "", false, ""],
    ["hands", "I can teach hands-on: run a node, set up a wallet, send a transaction", "", false, ""],
    ["group", "I have a group to teach: a meetup, a university, a community or an audience", "", false, ""],
    ["open", "I'm happy to share my slides and session recaps openly", "", false, ""],
  ];

  const draft = (() => { try { return JSON.parse(localStorage.getItem(DRAFT) || "{}"); } catch { return {}; } })();
  const saveDraft = () => { try { localStorage.setItem(DRAFT, JSON.stringify(draft)); } catch {} };
  draft.ready ||= {};

  const ready = $("#fw-ready");
  ready.innerHTML = CHECKS.map(([k, label, why, must]) => `<label><input type="checkbox" data-k="${k}" ${draft.ready[k] ? "checked" : ""}><span>${esc(label)}${must ? '<span class="must">Highly recommended</span>' : ""}${why ? `<small>${esc(why)}</small>` : ""}</span></label>`).join("");

  function verdict() {
    const musts = CHECKS.filter((c) => c[3]);
    const missing = musts.filter((c) => !draft.ready[c[0]]);
    const score = CHECKS.filter((c) => draft.ready[c[0]]).length;
    $("#fw-meter").style.width = `${Math.round((score / CHECKS.length) * 100)}%`;
    const list = `<ul>${missing.map((c) => `<li><strong>${esc(c[1])}.</strong> ${c[4]}</li>`).join("")}</ul>`;
    let html;
    if (!missing.length) {
      html = `<h3>🟠 You're ready. Apply below.</h3><p class="me-small" style="margin:0">Add links to your best teaching: photos, slides, recordings or recaps.</p>`;
    } else if (musts.length - missing.length >= 4) {
      html = `<h3>🟠 Almost there. You can apply below.</h3><p class="me-small" style="margin:0 0 4px">These would make your application much stronger:</p>${list}`;
    } else {
      html = `<h3>Start with the path first.</h3><p class="me-small" style="margin:0 0 4px">You can still apply, but we choose educator fellows we already know from the community. Do these first:</p>${list}`;
    }
    $("#fw-verdict").innerHTML = html;
  }
  ready.addEventListener("change", (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    draft.ready[k] = e.target.checked;
    saveDraft();
    verdict();
  });
  verdict();

  // ── Form ──
  const form = $("#fw-form");
  form.plan.placeholder = "Month 1: …\nMonth 2: …\nMonth 3: …\nMonth 4: …\nMonth 5: …\nMonth 6: …";
  for (const el of form.elements) {
    if (!el.name || el.name === "website") continue;
    if (draft[el.name] != null) el.type === "checkbox" ? (el.checked = !!draft[el.name]) : (el.value = draft[el.name]);
  }
  const otherBox = $("#fw-other");
  const syncOther = () => { otherBox.hidden = form.project.value !== "other"; };
  const planCount = () => {
    const n = form.plan.value.trim().length;
    $("#fw-plan-count").textContent = n < 200 ? `${n} / 200 characters at least` : `${n} characters ✓`;
  };
  syncOther();
  planCount();
  form.addEventListener("input", (e) => {
    const el = e.target;
    if (!el.name || el.name === "website") return;
    draft[el.name] = el.type === "checkbox" ? el.checked : el.value;
    saveDraft();
    if (el.name === "plan") planCount();
  });
  form.project.addEventListener("change", syncOther);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const note = $("#fw-note");
    const btn = form.querySelector("button[type=submit]");
    const v = (n) => form[n].value.trim();
    const project = form.project.value === "other" ? v("projectOther") : form.project.value;
    const problem =
      v("name").length < 2 ? "Please add your name (a nym is fine)." :
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("email")) ? "Please check your email." :
      !v("discord") ? "Please add your Discord username, so we can find you in the community." :
      !project ? "What do you want to run?" :
      v("plan").length < 200 ? "Your 6-month plan needs a goal for each month (200 characters at least)." :
      !form.agree.checked ? "Please tick the box at the end." : "";
    if (problem) {
      note.textContent = problem;
      return;
    }
    btn.disabled = true;
    note.textContent = "Sending…";
    try {
      const res = await fetch("/api/fellowship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply", track: "educator",
          name: v("name"), email: v("email"), github: v("github"), discord: v("discord"), nostr: v("nostr"), region: v("region"),
          project, project_url: v("project_url"), hours: form.hours.value, proof: v("proof"), plan: v("plan"), why: v("why"), mentor: v("mentor"),
          agree: form.agree.checked, ready: draft.ready, website: form.website.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "That didn't work. Please try again.");
      try { localStorage.removeItem(DRAFT); } catch {}
      $("#fw-apply").innerHTML = `<div class="fw-done"><p class="me-label">Application sent</p><h2>Thank you, ${esc(v("name"))}! 🧡</h2>
        <p>We've emailed you a copy. A person reads every application and we'll get back to you within 2 weeks.</p>
        <p>What happens next: keep showing up. Join the next workshop, help in the cohort, and share what you teach in Discord. When a fellowship spot opens, we pick from the people we know.</p>
        <div class="fw-cta" style="justify-content:center"><a class="button" href="/calendar">See this week's sessions</a><a class="ghost" href="${DISCORD}" target="_blank" rel="noopener">Say hi on Discord</a></div></div>`;
      $("#fw-apply").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      note.textContent = err.message;
      btn.disabled = false;
    }
  });
})();
