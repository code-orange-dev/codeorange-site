// "Put our classes in your calendar": one card per Code Orange class, each with a
// one-click "add every session" button for Google Calendar and an .ics for Apple/Outlook.
// Fills any element with [data-addcal]. The static "subscribe to everything" links in the
// HTML keep working even if /api/calendar can't be reached (the class list just stays hidden).
(function () {
  "use strict";
  var CAL_ID = "466de2be7431d78be2049f96f5fd31f9b06b5a9cd94f909ba3182b18442ed499@group.calendar.google.com";
  var TZ = "Asia/Makassar";
  var DAYS = { MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday", SU: "Sunday" };
  var NTH = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th", "-1": "last" };

  function stamp(iso) { return iso.length === 10 ? iso.replace(/-/g, "") : iso.replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
  function details(ev) {
    return (ev.url ? "Join: " + ev.url + "\n\n" : "") + "Free Code Orange class. All classes: https://codeorange.dev/calendar";
  }
  // Google Calendar "add event" link. With every=true it adds the whole series (RRULE).
  function gcal(ev, every) {
    var q = "action=TEMPLATE&text=" + encodeURIComponent(ev.title) + "&dates=" + stamp(ev.start) + "/" + stamp(ev.end) +
      "&details=" + encodeURIComponent(details(ev)) +
      (ev.location ? "&location=" + encodeURIComponent(ev.location) : "");
    if (every && ev.rrule) {
      q += "&recur=" + encodeURIComponent("RRULE:" + ev.rrule.replace(/;?COUNT=\d+/i, "").replace(/^;/, ""));
      if (ev.tz && ev.tz !== "UTC") q += "&ctz=" + encodeURIComponent(ev.tz);
    }
    return "https://calendar.google.com/calendar/render?" + q;
  }
  function ics(ev, every) {
    return every && ev.series ? "/api/calendar?ics=" + encodeURIComponent(ev.series) : "/api/calendar?event=" + encodeURIComponent(ev.id);
  }

  var timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  var dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
  function hm(iso) { return timeFmt.format(new Date(iso)).replace(":00", "").replace(" ", "").toLowerCase(); }

  // "Every Monday", "Every 1st & 3rd Tuesday", "Every 2nd Wednesday"... falls back to "Repeats".
  function rhythm(ev) {
    if (!ev.rrule) return "One-off session";
    var r = {};
    ev.rrule.split(";").forEach(function (p) { var kv = p.split("="); r[kv[0].toUpperCase()] = kv[1]; });
    var iv = +r.INTERVAL || 1;
    var by = (r.BYDAY || "").split(",").filter(Boolean).map(function (s) { var m = s.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] || "", d: m[2] } : null; }).filter(Boolean);
    if (r.FREQ === "WEEKLY") {
      var names = by.length ? by.map(function (b) { return DAYS[b.d]; }).join(" & ") : "week";
      return iv === 2 ? "Every other " + names : iv === 1 ? "Every " + names : "Repeats";
    }
    if (r.FREQ === "MONTHLY" && by.length && by.every(function (b) { return b.n && b.d === by[0].d; }) && iv === 1) {
      return "Every " + by.map(function (b) { return NTH[b.n] || b.n; }).join(" & ") + " " + DAYS[by[0].d] + " of the month";
    }
    if (r.FREQ === "MONTHLY" && r.BYMONTHDAY && iv === 1) return "Every month on the " + r.BYMONTHDAY;
    if (r.FREQ === "DAILY") return "Every day";
    return "Repeats";
  }
  function place(ev) {
    var t = (ev.location || "") + " " + (ev.url || "");
    if (/discord\./i.test(t)) return "Discord";
    if (/^https?:/i.test(ev.location || "")) return "Online";
    return (ev.location || "").split(",")[0];
  }

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function link(cls, text, href, label) {
    var a = el("a", cls, text); a.href = href;
    if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener"; }
    if (label) a.setAttribute("aria-label", label);
    return a;
  }

  // A real workshop photo for each class card, picked by the class title in the calendar.
  // First match wins; a class with no match gets the neutral "class-default" photo.
  // Files: /assets/class-cards/<name>.webp, 720x405 (16:9), faces already covered in the source photos.
  var PHOTO_DIR = "/assets/class-cards/", PHOTO_V = "?v=20261221a";
  var PHOTOS = [
    [/decoding/i, "decoding-bitcoin", "Class watching a projected slide at a Code Orange session"],
    [/agentic|vibe/i, "agentic-bali", "Builders with laptops around a table at a Code Orange workshop", /bali|bitcoin house/i],
    [/agentic|vibe/i, "agentic-online", "Laptop showing a synced Bitcoin node dashboard at a workshop"],
    [/reading/i, "reading-club", "T-shirt printed with the Bitcoin white paper"],
    [/bitcoin house|bitcoin workshop/i, "bitcoin-house-workshop", "People in discussion at a Code Orange workshop in Bali"],
    [/privacy/i, "privacy-track", "Group around a long table at a Code Orange privacy workshop"],
    [/basics/i, "bitcoin-basics", "Teacher at a whiteboard in front of a Code Orange class"],
    [/sovereign/i, "sovereign-bitcoiner", "Bitcoin nodes and a hardware wallet from the Code Orange kit"],
    [/self[ -]?custody/i, "self-custody", "Hand on a signing device among hardware wallets and seed cards"],
    [/code review/i, "code-review-club", "Hands holding a hardware wallet next to a laptop"],
    [/protocol/i, "protocol-fundamentals", "Circuit boards and a small miner on a workshop table"]
  ];
  function photo(ev) {
    var t = ev.title + " " + (ev.location || ""), hit = ["", "class-default", "Hardware wallets and Code Orange kit on a workshop table"];
    for (var i = 0; i < PHOTOS.length; i++) {
      if (PHOTOS[i][0].test(ev.title) && (!PHOTOS[i][3] || PHOTOS[i][3].test(t))) { hit = PHOTOS[i]; break; }
    }
    var box = el("div", "coadd-photo"), img = document.createElement("img");
    img.src = PHOTO_DIR + hit[1] + ".webp" + PHOTO_V;
    img.alt = hit[2];
    img.width = 720; img.height = 405;
    img.loading = "lazy"; img.decoding = "async";
    img.onerror = function () { box.remove(); }; // a missing photo never leaves a broken-image box
    box.appendChild(img);
    return box;
  }

  // Next upcoming session per class (recurring classes first, then one-offs), max 8.
  function classes(events) {
    var now = Date.now(), seen = {}, out = [];
    events.forEach(function (ev) {
      if (Date.parse(ev.end) < now) return;
      var key = ev.rrule ? ev.series : ev.id;
      var tkey = ev.title.toLowerCase();
      if (seen[key] || seen[tkey]) return;
      seen[key] = seen[tkey] = 1;
      out.push(ev);
    });
    out.sort(function (a, b) { return (b.rrule ? 1 : 0) - (a.rrule ? 1 : 0) || a.start.localeCompare(b.start); });
    return out.slice(0, 8);
  }

  function card(ev) {
    var c = el("article", "coadd-card");
    c.appendChild(photo(ev));
    c.appendChild(el("h4", "coadd-title", ev.title));
    var meta = el("p", "coadd-meta");
    meta.appendChild(el("b", "", rhythm(ev)));
    meta.appendChild(document.createTextNode(ev.allDay ? "" : " · " + hm(ev.start) + " UTC+8"));
    var where = place(ev);
    if (where) meta.appendChild(document.createTextNode(" · " + where));
    c.appendChild(meta);
    c.appendChild(el("p", "coadd-next", "Next: " + dateFmt.format(new Date(ev.start))));
    var acts = el("div", "coadd-acts");
    var every = !!ev.rrule;
    acts.appendChild(link("coadd-btn coadd-primary", every ? "Add all sessions" : "Add to calendar", gcal(ev, every), (every ? "Add every " : "Add ") + ev.title + " session to Google Calendar"));
    acts.appendChild(link("coadd-btn", "Apple / Outlook", ics(ev, every), "Download " + ev.title + " for Apple Calendar or Outlook"));
    c.appendChild(acts);
    return c;
  }

  window.COAddCal = { gcal: gcal, ics: ics, rhythm: rhythm };

  var boxes = [].slice.call(document.querySelectorAll("[data-addcal]"));
  if (!boxes.length || !window.fetch) return;
  fetch("/api/calendar", { headers: { Accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var list = classes((data && data.events) || []);
      if (!list.length) return;
      boxes.forEach(function (box) {
        var grid = box.querySelector(".coadd-list");
        if (!grid) return;
        var max = +box.getAttribute("data-addcal-max") || 8;
        list.slice(0, max).forEach(function (ev) { grid.appendChild(card(ev)); });
        grid.hidden = false;
        box.classList.add("is-ready");
      });
    })
    .catch(function () { /* the subscribe links still work */ });
})();
