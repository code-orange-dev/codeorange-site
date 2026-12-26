// Real next dates from the Workshops calendar (/api/calendar), so no page keeps its own copy of the schedule.
//
//   <a data-next="basics" hidden></a>        the next session of one class: date, time, where, link
//   <div data-where="online"></div>          every class held on Discord, next date first
//   <div data-where="inperson"></div>        every class held at a venue, next date first
//   <a data-cohort> with [data-cohort-*]     the Decoding Bitcoin card: this week's call, or the next cohort
//
// If the calendar can't be loaded, each page keeps the plain text that is already in its HTML.
(function () {
  "use strict";
  var TZ = "Asia/Makassar";
  // What each class is, in one plain line. First match wins.
  var CLASSES = [
    ["decoding", /decoding/i, "Ten weeks of lessons on how Bitcoin works, with one group call a week."],
    ["privacy", /privacy/i, "Learn who can see your payments, and the tools that keep them private."],
    ["basics", /basics/i, "Keys, wallets and transactions for complete beginners."],
    ["reading", /reading/i, "We read the Bitcoin white paper out loud and explain it line by line."],
    ["review", /(code|product) review/i, "Look at real Bitcoin code and products together, and ask anything."],
    ["selfcustody", /self[ -]?custody/i, "Hold your own bitcoin: wallets, backups and staying safe."],
    ["sovereign", /sovereign/i, "Run your own node, share keys between devices and plan for your family."],
    ["protocol", /protocol/i, "What is inside a Bitcoin transaction, and the rules every node checks."],
    ["agentic", /agentic|vibe/i, "Build a useful tool with AI, even if you don't code."],
    ["meetup", /meetup/i, "Meet local bitcoiners. No talk to prepare, just come."],
    ["workshop", /workshop/i, "A hands-on evening with wallets, nodes and people to ask."]
  ];
  var about = function (title) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i][1].test(title)) return CLASSES[i];
    return ["", null, ""];
  };
  var fmt = function (ms, o) { return new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: TZ }, o)).format(new Date(ms)); };
  var hour = function (ms, tz) {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(ms)).replace(":00", "");
  };
  var online = function (e) { return /discord\./i.test(e.location || ""); };
  var day = function (ms) { return fmt(ms, { weekday: "short", day: "numeric", month: "short" }).replace(",", ""); };
  // "7 PM Bali time", plus the visitor's own time when their clock differs.
  var clock = function (ms) {
    var bali = hour(ms, TZ) + " Bali time", own = "";
    try {
      var here = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (here && hour(ms, here) !== hour(ms, TZ)) {
        var d = new Intl.DateTimeFormat("en-GB", { timeZone: here, weekday: "short" }).format(new Date(ms));
        own = " (" + (d !== fmt(ms, { weekday: "short" }) ? d + " " : "") + hour(ms, here) + " yours)";
      }
    } catch (e) { /* Bali time is enough */ }
    return bali + own;
  };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var go = function (a, href) { a.href = href; if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener"; } };
  var tile = function (ms) {
    var t = el("span", "cn-tile");
    t.appendChild(el("small", "", fmt(ms, { weekday: "short" })));
    t.appendChild(el("b", "", fmt(ms, { day: "numeric" })));
    t.appendChild(el("small", "", fmt(ms, { month: "short" })));
    return t;
  };
  var css = ".cn-next[hidden]{display:none}" +
    ".cn-next{display:flex!important;align-items:center;gap:14px;margin:12px 0 2px;padding:10px 14px 10px 10px;border:1px solid rgba(247,147,26,.45);border-radius:14px;background:rgba(247,147,26,.08);color:inherit!important;text-decoration:none!important}" +
    ".cn-next:hover{border-color:#F7931A;background:rgba(247,147,26,.14)}" +
    ".cn-tile{flex:0 0 54px;display:grid;justify-items:center;gap:1px;padding:7px 0;border-radius:10px;background:#F7931A;color:#0A0A0A;line-height:1.05}" +
    ".cn-tile b{font-size:21px;font-weight:800}.cn-tile small{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}" +
    ".cn-text{display:grid;gap:2px;min-width:0}.cn-text strong{font-size:16px;line-height:1.3}.cn-text span{font-size:14px;line-height:1.45;font-weight:500;color:var(--muted,#B8B8B8)}" +
    ".cn-text em{font-style:normal;font-weight:700;font-size:14px;color:var(--orange,#F7931A)}" +
    ":root[data-theme=light] .cn-text em{color:#B45F06}" +
    ".cn-list{display:grid;gap:10px;margin:0;padding:0;list-style:none}.cn-list .cn-next{margin:0;height:100%}";
  var addCss = function () { if (!document.getElementById("cn-css")) { var s = el("style"); s.id = "cn-css"; s.textContent = css; document.head.appendChild(s); } };

  function start(events) {
    var now = Date.now();
    var up = events.filter(function (e) { return !e.allDay && Date.parse(e.end) > now; })
      .map(function (e) { return { title: e.title, s: Date.parse(e.start), e: Date.parse(e.end), url: e.url, online: online(e), place: (e.location || "").split(",")[0], info: about(e.title), raw: e }; })
      .sort(function (a, b) { return a.s - b.s; });
    if (!up.length) return;
    addCss();

    // 1. One class: a whole button with its next date.
    [].forEach.call(document.querySelectorAll("[data-next]"), function (a) {
      var want = a.getAttribute("data-next");
      var ev = up.filter(function (x) { return x.info[0] === want && x.online; })[0];
      if (!ev) return;
      var live = ev.s <= now;
      a.textContent = "";
      a.className = "cn-next";
      a.appendChild(tile(ev.s));
      var t = el("span", "cn-text");
      t.appendChild(el("strong", "", live ? "Live right now on Discord" : "Next: " + day(ev.s)));
      t.appendChild(el("span", "", clock(ev.s) + ", online on Discord"));
      t.appendChild(el("em", "", live ? "Join now →" : "Join free on Discord →"));
      a.appendChild(t);
      go(a, ev.url || "/calendar");
      a.hidden = false;
      var old = a.parentNode.querySelector("[data-next-fallback]");
      if (old) old.hidden = true;
    });

    // 2. All classes, split by where they happen.
    [].forEach.call(document.querySelectorAll("[data-where]"), function (box) {
      var on = box.getAttribute("data-where") === "online", seen = {}, ul = el("ul", "cn-list");
      up.forEach(function (ev) {
        var k = ev.title.toLowerCase();
        if (ev.online !== on || seen[k] || ev.s > now + 62 * 864e5) return;
        seen[k] = 1;
        var li = el("li"), a = el("a", "cn-next"), t = el("span", "cn-text");
        a.appendChild(tile(ev.s));
        t.appendChild(el("strong", "", ev.title.replace(/ - Code Orange$/, "")));
        t.appendChild(el("span", "", ev.info[2]));
        t.appendChild(el("em", "", clock(ev.s) + (on ? "" : " · " + ev.place)));
        a.appendChild(t);
        // In-person cards open our own guide to that city, with the address and how to join.
        go(a, on ? ev.url || "/calendar" : /cebu/i.test(ev.title + ev.raw.location) ? "/articles/bitcoin-meetup-cebu" : "/articles/bitcoin-in-bali");
        li.appendChild(a);
        ul.appendChild(li);
      });
      if (!ul.children.length) return;
      box.textContent = "";
      box.appendChild(ul);
    });

    // 3. The Decoding Bitcoin card on the homepage: which call is next, or the list for the next cohort.
    var card = document.querySelector("[data-cohort]");
    if (card) {
      var call = up.filter(function (x) { return x.info[0] === "decoding"; })[0];
      var put = function (k, v) { var n = card.querySelector("[data-cohort-" + k + "]"); if (n) n.textContent = v; };
      if (call) {
        var week = Math.round((call.s - Date.UTC(2026, 10, 16, 11)) / 6048e5) + 1;
        put("tag", week > 1 && week <= 10 ? "Week " + week + " of 10 · still open" : "Free study cohort");
        put("title", "Decoding Bitcoin: " + day(call.s));
        put("text", clock(call.s) + " on Discord. New? Watch one recording first, then come live.");
        if (week > 1) card.href = "/decoding-bitcoin#catch-up";
      } else {
        put("tag", "Free study cohort");
        put("title", "Decoding Bitcoin: the next group");
        put("text", "Leave your email and we tell you when it starts. Every past week is recorded.");
        card.href = "/decoding-bitcoin#next-cohort";
      }
    }
    window.CO_NEXT = { events: up, day: day, clock: clock };
    document.dispatchEvent(new Event("co-next"));
  }

  if (!window.fetch) return;
  fetch("/api/calendar", { headers: { Accept: "application/json" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (d && d.events) start(d.events); })
    .catch(function () { /* the text already on the page stays */ });
})();
