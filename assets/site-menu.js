// The Programs button opens a small drop-down on desktop: the main programs first
// (Decoding Bitcoin on top, with the student dashboard right under it), then the rest.
// On phones the menu gets one "Decoding Bitcoin" row; signed-in students land on their dashboard.
const CO_PROGRAMS = [
  ["/decoding-bitcoin", "Decoding Bitcoin", "Free 10-week cohort"],
  ["/decoding-bitcoin/me", "My dashboard", "Students: your week and questions", "sub"],
  ["/privacy-track", "Privacy Track"],
  ["/programs/sovereign-bitcoiner", "Sovereign Bitcoiner"],
  ["/programs/agentic-engineering", "Agentic Engineering"],
  ["/programs", "All programs"],
];
const CO_EXTRA = [["/articles", "Articles"], ["/community", "Community"]];
const coSignedIn = () => { try { return !!localStorage.getItem("mb-token"); } catch { return false; } };
(() => {
  const nav = document.querySelector('.co-links, .desktop-nav, .nav-links, [data-mq="nav-links"]');
  if (!nav) return;
  const host = [...nav.querySelectorAll("a[href]")].find((a) => /^\/programs\/?$/.test(a.getAttribute("href")));
  if (!host) return;
  const css = document.createElement("style");
  css.textContent =
    ".co-dd-host::after{content:'';display:inline-block;width:5px;height:5px;margin:0 0 3px 7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);opacity:.7}" +
    ".co-dd{position:fixed;z-index:1000;min-width:190px;padding:8px;border-radius:14px;background:#141414;border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 50px rgba(0,0,0,.55);display:none}" +
    ".co-dd.open{display:block}" +
    ".co-dd a{display:block;padding:10px 14px;border-radius:9px;color:#F5F5F5;font:600 14px/1.2 Inter,system-ui,sans-serif;text-decoration:none;white-space:nowrap}" +
    ".co-dd a:hover,.co-dd a:focus-visible{background:rgba(247,147,26,.14);color:#F7931A;outline:none}" +
    ".co-dd a small{display:block;margin-top:4px;color:#858585;font:500 12px/1.2 Inter,system-ui,sans-serif}" +
    ".co-dd a.sub{margin-left:14px;padding-left:12px;border-left:2px solid rgba(247,147,26,.5);border-radius:0 9px 9px 0;color:#F7931A}" +
    ".co-dd hr{height:1px;margin:6px 8px;border:0;background:rgba(255,255,255,.1)}";
  document.head.appendChild(css);
  host.classList.add("co-dd-host");
  host.setAttribute("aria-haspopup", "true");
  const dd = document.createElement("div");
  dd.className = "co-dd";
  dd.setAttribute("role", "menu");
  dd.innerHTML =
    CO_PROGRAMS.map(([h, t, note, cls]) => `<a role="menuitem" href="${h}"${cls ? ` class="${cls}"` : ""}>${t}${note ? `<small>${note}</small>` : ""}</a>`).join("") +
    "<hr>" + CO_EXTRA.map(([h, t]) => `<a role="menuitem" href="${h}">${t}</a>`).join("");
  document.body.appendChild(dd);
  let timer;
  const show = () => {
    clearTimeout(timer);
    if (getComputedStyle(nav).display === "none") return;
    const r = host.getBoundingClientRect();
    dd.style.left = Math.max(8, Math.min(r.left - 14, innerWidth - 260)) + "px";
    dd.style.top = r.bottom + 6 + "px";
    dd.classList.add("open");
  };
  const hide = (now) => { clearTimeout(timer); timer = setTimeout(() => dd.classList.remove("open"), now ? 0 : 180); };
  host.addEventListener("mouseenter", show);
  host.addEventListener("mouseleave", () => hide());
  host.addEventListener("focus", show);
  host.addEventListener("blur", () => hide());
  dd.addEventListener("mouseenter", show);
  dd.addEventListener("mouseleave", () => hide());
  dd.addEventListener("focusin", show);
  dd.addEventListener("focusout", () => hide());
  host.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); show(); dd.querySelector("a").focus(); } });
  dd.addEventListener("keydown", (e) => { if (e.key === "Escape") { hide(true); host.focus(); } });
  window.addEventListener("scroll", () => hide(true), { passive: true });
  window.addEventListener("resize", () => hide(true));
})();

// Full-screen mobile menu, shared by every page. It reuses the page's own
// primary nav links, so menus stay in sync with each page's header.
(() => {
  // Pages rendered by support.js keep their own built-in mobile nav.
  if (document.querySelector("[data-dc-script], [data-mq=\"nav-mobile\"]")) return;
  const nav = document.querySelector('.co-links, .desktop-nav, .nav-links, [data-mq="nav-links"]');
  if (!nav) return;
  const links = [...nav.querySelectorAll("a[href]")];
  if (!links.length) return;
  const row = nav.parentElement;
  const header = nav.closest("header") || row;
  const actions = header.querySelector(".co-actions, .header-actions");
  const logo = header.querySelector("img");

  const icon = (paths) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const menuIcon = icon('<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>');
  const closeIcon = icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');

  const button = document.createElement("button");
  button.type = "button";
  button.className = "co-burger";
  button.setAttribute("aria-label", "Open menu");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "co-menu");
  button.innerHTML = menuIcon;
  button.hidden = true;
  row.appendChild(button);

  const menu = document.createElement("div");
  menu.id = "co-menu";
  menu.className = "co-menu";
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-modal", "true");
  menu.setAttribute("aria-label", "Site menu");
  menu.setAttribute("aria-hidden", "true");
  menu.innerHTML =
    `<div class="co-menu-top">${logo ? `<img src="${logo.getAttribute("src")}" alt="${logo.getAttribute("alt") || ""}">` : "<span></span>"}` +
    `<button type="button" class="co-menu-close" aria-label="Close menu">${closeIcon}</button></div>` +
    `<nav class="co-menu-links" aria-label="Menu"></nav><div class="co-menu-actions"></div>`;
  const list = menu.querySelector(".co-menu-links");
  links.forEach((a) => {
    const copy = document.createElement("a");
    copy.href = a.getAttribute("href");
    copy.textContent = a.textContent.trim();
    if (a.target) { copy.target = a.target; copy.rel = a.rel || "noopener"; }
    list.appendChild(copy);
  });
  // Phone menu: one row for Decoding Bitcoin, right under Programs. Signed-in students go straight to their dashboard.
  if (!links.some((a) => /^\/decoding-bitcoin(\/me)?\/?$/.test(a.getAttribute("href")))) {
    const db = document.createElement("a");
    db.href = coSignedIn() ? "/decoding-bitcoin/me" : "/decoding-bitcoin";
    db.textContent = "Decoding Bitcoin";
    db.style.color = "#F7931A";
    const prog = [...list.children].find((a) => /^\/programs\/?$/.test(a.getAttribute("href")));
    list.insertBefore(db, prog ? prog.nextSibling : null);
  }
  // Phone menu only: one extra row for Community (Session notes took its place in the top bar).
  if (!links.some((a) => /^\/community\/?$/.test(a.getAttribute("href")))) {
    const extra = document.createElement("a");
    extra.href = "/community";
    extra.textContent = "Community";
    const before = [...list.children].find((a) => /^\/about\/?$/.test(a.getAttribute("href")));
    list.insertBefore(extra, before || null);
  }
  if (actions) {
    const box = menu.querySelector(".co-menu-actions");
    actions.querySelectorAll("a[href]").forEach((a) => {
      const copy = a.cloneNode(true);
      copy.removeAttribute("style");
      box.appendChild(copy);
    });
  }
  document.body.appendChild(menu);
  document.documentElement.classList.add("co-has-menu");

  const closeBtn = menu.querySelector(".co-menu-close");
  const setOpen = (open) => {
    menu.classList.toggle("open", open);
    menu.setAttribute("aria-hidden", String(!open));
    button.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("co-menu-open", open);
    if (open) closeBtn.focus();
    else if (document.activeElement && menu.contains(document.activeElement)) button.focus();
  };
  button.addEventListener("click", () => setOpen(true));
  closeBtn.addEventListener("click", () => setOpen(false));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.classList.contains("open")) setOpen(false); });

  // Show the button only when the page's own desktop nav is hidden.
  const sync = () => {
    const hidden = getComputedStyle(nav).display === "none";
    button.hidden = !hidden;
    if (!hidden && menu.classList.contains("open")) setOpen(false);
  };
  sync();
  window.addEventListener("resize", sync);
})();

// Signed-in Decoding Bitcoin students: the orange banner at the top of every page
// becomes a one-tap way back to their dashboard instead of a sign-up prompt.
(() => {
  if (!coSignedIn() || /^\/decoding-bitcoin\/me\/?$/.test(location.pathname)) return;
  const ME = "/decoding-bitcoin/me";
  document.querySelectorAll("a.announce").forEach((a) => {
    if (!/^(\/decoding-bitcoin\/?|#signup)$/.test(a.getAttribute("href"))) return;
    a.href = ME;
    a.innerHTML = "Decoding Bitcoin &middot; this week's lessons and your question <span>My dashboard &rarr;</span>";
  });
  const last = document.querySelector(".co-announce a:last-child");
  if (last && /^\/decoding-bitcoin\/?$/.test(last.getAttribute("href"))) { last.href = ME; last.textContent = "My dashboard \u2192"; }
})();

/* Cookie-free visitor counts (Vercel Web Analytics): no cookies, no personal data, skipped on localhost. */
(function () {
  if (/^(localhost|127\.)/.test(location.hostname) || document.querySelector('script[src*="/_vercel/insights/"]')) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  var s = document.createElement("script"); s.defer = true; s.src = "/_vercel/insights/script.js";
  document.head.appendChild(s);
})();

/* BOSS Challenge 2027 (sign-ups 1-31 Dec 2026). Until 1 Jan 2027 (UTC+8):
   - the orange top bar on every page points to the BOSS sign-up (not on Decoding Bitcoin / Privacy Track, not for signed-in students)
   - the header "Apply now" button becomes "Join BOSS"
   From 1 Jan 2027 the orange header button is "Join Discord" and the plain one next to it is "Apply".
   Elements with data-until remove themselves after that time; hidden elements with data-from appear at that time;
   data-primary-after turns a button primary.
   Applications close on 31 Dec with no time zone given, so /boss and the sign-up links switch once
   31 Dec is over everywhere (1 Jan, 20:00 UTC+8).
   To see a later date on a Vercel preview or localhost, add ?date=2027-01-02 to the address. */
(() => {
  const URL = "https://tally.so/r/X5589O?referrer=codeorange";
  const testDate = /(^localhost|\.vercel\.app)$/.test(location.hostname) && Date.parse(new URLSearchParams(location.search).get("date"));
  const now = testDate || Date.now();
  document.querySelectorAll("[data-until]").forEach((el) => { if (now >= Date.parse(el.dataset.until)) el.remove(); });
  document.querySelectorAll("[data-from]").forEach((el) => { if (now >= Date.parse(el.dataset.from)) el.hidden = false; });
  document.querySelectorAll("[data-primary-after]").forEach((el) => { if (now >= Date.parse(el.dataset.primaryAfter)) el.classList.add("primary"); });
  if (now >= Date.parse("2027-01-01T20:00:00+08:00")) document.querySelectorAll(`a[href="${URL}"]`).forEach((a) => { a.href = "/boss"; a.removeAttribute("target"); });
  if (now >= Date.parse("2027-01-01T00:00:00+08:00")) {
    document.querySelectorAll("header .co-actions, header .header-actions, .co-menu-actions").forEach((box) => {
      const discord = box.querySelector('a[href^="https://discord.gg/"]');
      const apply = box.querySelector('a.primary[href="/apply"], a.button[href="/apply"]');
      if (!discord || !apply) return;
      [discord.className, apply.className] = [apply.className, discord.className];
      discord.textContent = "Join Discord";
      apply.textContent = "Apply"; // short, so the light/dark switch still fits beside it
      box.append(apply, discord);
      if (box.closest("header")) box.style.gap = "8px"; // keeps the wider button inside a 1440px window
    });
    return;
  }
  const small = window.matchMedia("(max-width: 640px)").matches;
  const open = (a) => { a.href = URL; a.target = "_blank"; a.rel = "noopener"; };
  document.querySelectorAll('header .co-actions a.co-button.primary[href="/apply"], header .header-actions a.button[href="/apply"]').forEach((a) => {
    open(a); a.textContent = "Join BOSS";
  });
  if (coSignedIn() || /^\/(decoding-bitcoin|privacy-track)(\/|$)/.test(location.pathname)) return;
  const home = document.querySelector(".co-announce");
  if (home) {
    home.innerHTML = "";
    const a = document.createElement("a"); open(a);
    a.innerHTML = small ? "BOSS Challenge 2027 &middot; free &middot; apply by 31 Dec &rarr;" : "BOSS Challenge 2027 &middot; free Bitcoin dev program with Chaincode Labs &middot; apply by 31 Dec &rarr;";
    home.appendChild(a);
    home.setAttribute("aria-label", "BOSS Challenge sign-up");
  }
  document.querySelectorAll("a.announce").forEach((a) => {
    open(a);
    a.innerHTML = small ? "BOSS Challenge 2027 &middot; free dev program <span>Apply &rarr;</span>" : "BOSS Challenge 2027 &middot; free Bitcoin dev program with Chaincode Labs <span>Apply by 31 Dec &rarr;</span>";
  });
})();
