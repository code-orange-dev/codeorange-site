/* Code Orange light / dark mode (2026-12-16).
   Loaded in <head> right after theme.css, on every page. Dark is the default look.
   Choosing light mode is remembered on this device (localStorage "co-theme").

   How light mode works: the site was designed dark, with colours written in each page's own
   <style> and in style="" attributes. Instead of keeping a second copy of every page, this file
   reads the page's styles once and adds a light version of every rule that sets a colour:
   near-black surfaces become warm paper, white text becomes ink, Bitcoin orange stays orange
   (darker where it is text, so it stays readable). Rules in theme.css that mention
   [data-theme] are hand-tuned light styles and are left alone. */
(function () {
  "use strict";
  var KEY = "co-theme", d = document, root = d.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var theme = saved === "light" ? "light" : "dark";
  root.setAttribute("data-theme", theme);

  // Until the light styles are built, keep the page hidden (max 1.2s) so it never flashes dark.
  var early = d.createElement("style");
  early.id = "co-theme-early";
  early.textContent =
    "html[data-theme=light]{background:#FAF7F2;color-scheme:light}" +
    "html.co-light-pending body{visibility:hidden;animation:co-theme-show 0s 1.2s forwards}" +
    "@keyframes co-theme-show{to{visibility:visible}}";
  d.head.appendChild(early);
  if (theme === "light") root.classList.add("co-light-pending");

  /* ── Colour maths ── */
  var NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };
  var COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|hsla?\([^()]*\)|\b(?:white|black)\b/g;
  var ACCENT_TEXT = "#B45F06"; // Bitcoin orange, darkened for text on light paper (about 4.6:1)

  function parse(tok) {
    var t = tok.toLowerCase();
    if (NAMED[t]) return NAMED[t].slice();
    if (t[0] === "#") {
      var h = t.slice(1);
      if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
      if (h.length !== 6 && h.length !== 8) return null;
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    }
    var m = t.match(/^(rgba?|hsla?)\(([^)]*)\)$/);
    if (!m) return null;
    var p = m[2].replace(/\//g, " ").replace(/,/g, " ").trim().split(/\s+/);
    if (p.length < 3 || /var|calc/.test(m[2])) return null;
    var a = p[3] == null ? 1 : (p[3].slice(-1) === "%" ? parseFloat(p[3]) / 100 : parseFloat(p[3]));
    if (m[1].charAt(0) === "r") {
      var c = p.slice(0, 3).map(function (v) { return v.slice(-1) === "%" ? parseFloat(v) * 2.55 : parseFloat(v); });
      return [c[0], c[1], c[2], a];
    }
    var rgb = hsl2rgb(parseFloat(p[0]) / 360, parseFloat(p[1]) / 100, parseFloat(p[2]) / 100);
    return [rgb[0], rgb[1], rgb[2], a];
  }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, h = 0, s = 0;
    if (max !== min) {
      var dd = max - min;
      s = l > .5 ? dd / (2 - max - min) : dd / (max + min);
      h = max === r ? (g - b) / dd + (g < b ? 6 : 0) : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    if (!s) return [l * 255, l * 255, l * 255];
    var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) { t < 0 && (t += 1); t > 1 && (t -= 1); return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  function out(rgb, a) {
    var r = Math.round(rgb[0]), g = Math.round(rgb[1]), b = Math.round(rgb[2]);
    return a >= 1 ? "rgb(" + r + ", " + g + ", " + b + ")" : "rgba(" + r + ", " + g + ", " + b + ", " + (Math.round(a * 1000) / 1000) + ")";
  }
  // Lightness curve for greys: dark surfaces -> warm paper (raised cards get whiter), light text -> ink.
  function flipL(l) {
    if (l < .1) return .962 + l * .38;
    if (l < .3) return 1 - (l - .1) * 1.72;
    return Math.max(.06, .92 - l * .9);
  }
  // role: "text" | "bg" | "line" | "shadow"
  function mapColor(c, role) {
    var r = c[0], g = c[1], b = c[2], a = c[3];
    if (a === 0) return null;
    var hsl = rgb2hsl(r, g, b), h = hsl[0], s = hsl[1], l = hsl[2];
    var grey = s < .14 || (l < .06 || l > .97);
    if (role === "shadow") {
      if (l > .6 && grey) return null;                   // white highlights stay white
      if (grey) return out([40, 28, 12], Math.min(a, .6) * .32); // soft warm shadows
      return out([r, g, b], a * .7);                      // orange glows, a bit softer
    }
    if (grey) {
      var nl = flipL(l);
      var warm = nl > .9 ? .32 : nl < .25 ? .1 : .06;     // paper is a little warm, ink is near-neutral
      return out(hsl2rgb(.1, warm, nl), a);
    }
    if (role === "text") {
      if (l > .42 && a > .5) { var t = hsl2rgb(h, Math.min(s, .92), Math.min(l, .37)); return out(t, a); }
      return null;                                         // dark coloured text (e.g. brown on orange) stays
    }
    if (role === "bg" && l < .26) return out(hsl2rgb(h, Math.min(s, .55), .935 - l * .2), a); // dark tinted panels -> light tints
    return null;                                           // orange fills, lines and glows stay as they are
  }

  // A bright orange custom property used as text colour (var(--orange)) gets the darker text orange.
  var varCache = {};
  function accentVar(name) {
    if (name in varCache) return varCache[name];
    var raw = getComputedStyle(root).getPropertyValue(name).trim(), res = null;
    var c = raw && /^(#|rgb|hsl)/i.test(raw) ? parse(raw) : null;
    if (c) {
      var hl = rgb2hsl(c[0], c[1], c[2]);
      if (hl[1] > .35 && hl[2] > .42 && c[3] > .5) res = mapColor(c, "text");
    }
    return (varCache[name] = res);
  }
  function roleOf(prop, val) {
    if (prop === "color" || prop === "-webkit-text-fill-color" || prop === "caret-color" || prop === "fill" || prop === "stroke") return "text";
    if (prop.indexOf("shadow") > -1 || prop === "filter") return "shadow";
    if (prop.indexOf("background") === 0) return "bg";
    if (prop.indexOf("--") === 0) {
      var n = prop.toLowerCase();
      if (/text|ink|fg|muted|fore|heading|body-color|copy/.test(n)) return "text";
      if (/bg|surface|card|panel|paper|back|base|dark|black|ground|ink-bg/.test(n)) return "bg";
      if (/line|border|stroke|rule|edge/.test(n)) return "line";
      if (/shadow|glow/.test(n)) return "shadow";
      return "auto";
    }
    return "line";
  }
  function mapValue(prop, val, keepText) {
    if (!val) return null;
    var hasColor = COLOR_RE.test(val); COLOR_RE.lastIndex = 0;
    if (!hasColor && !(/var\(--/.test(val) && roleOf(prop, val) === "text")) return null;
    if (/on-accent|keep/.test(prop)) return null;
    var role = roleOf(prop, val);
    if (role === "text" && keepText) return null;
    // Leave url(...) and var(...) names untouched.
    var urls = [];
    var v = val.replace(/url\((?:[^()]|\([^()]*\))*\)/g, function (u) { urls.push(u); return "\u0000" + (urls.length - 1) + "\u0000"; });
    var changed = false;
    v = v.replace(COLOR_RE, function (tok) {
      var c = parse(tok);
      if (!c) return tok;
      var r = role;
      if (r === "auto") { var hl = rgb2hsl(c[0], c[1], c[2]); r = hl[1] > .14 && hl[2] > .42 ? "line" : "bg"; }
      var m = mapColor(c, r);
      if (m == null) return tok;
      changed = true;
      return m;
    });
    if (role === "text") v = v.replace(/var\((--[\w-]+)(?:\s*,[^()]*)?\)/g, function (all, name) {
      var dark = accentVar(name);
      if (!dark) return all;
      changed = true;
      return dark;
    });
    if (!changed) return null;
    return v.replace(/\u0000(\d+)\u0000/g, function (_, i) { return urls[+i]; });
  }
  // A rule that paints a solid colour (orange button) or a photo behind its text keeps its text colour.
  function keepsText(style) {
    var bi = style.getPropertyValue("background-image");
    if (/url\(/.test(bi)) return true;
    var bc = style.getPropertyValue("background-color") || style.getPropertyValue("background");
    var m = bc && bc.match(COLOR_RE); COLOR_RE.lastIndex = 0;
    if (!m) return false;
    var c = parse(m[0]);
    if (!c || c[3] < .7) return false;
    var hl = rgb2hsl(c[0], c[1], c[2]);
    return hl[1] > .45 && hl[2] > .3 && hl[2] < .8;
  }
  function lightDecls(style) {
    var keep = keepsText(style), outp = [], seen = {};
    for (var i = 0; i < style.length; i++) {
      var prop = style[i];
      if (seen[prop]) continue; seen[prop] = 1;
      var val = style.getPropertyValue(prop);
      var nv = mapValue(prop, val, keep);
      if (nv != null) outp.push([prop, nv, style.getPropertyPriority(prop)]);
    }
    return outp;
  }

  /* ── Stylesheets ── */
  // Photo sections (dark photo behind white text) stay dark in light mode: they get
  // data-theme-keep, and every light rule skips them and everything inside them.
  var NOT_KEPT = ":not([data-theme-keep],[data-theme-keep] *)";
  var PSEUDO_END = /(::?(?:before|after|placeholder|selection|marker|first-line|first-letter|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)(?:\([^)]*\))?)+$/i;
  function splitTop(sel) {
    var parts = [], depth = 0, cur = "";
    for (var i = 0; i < sel.length; i++) {
      var ch = sel[i];
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth--;
      if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
    }
    parts.push(cur);
    return parts;
  }
  function guard(sel) {
    return splitTop(sel).map(function (p) {
      p = p.trim();
      var m = p.match(PSEUDO_END);
      return m ? p.slice(0, m.index) + NOT_KEPT + m[0] : p + NOT_KEPT;
    }).join(",");
  }
  var keepVars = {};
  function ruleText(rule) {
    var T = rule.type;
    if (T === 1) { // style rule
      if (/data-theme|co-theme-/.test(rule.selectorText)) return "";
      var ds = lightDecls(rule.style);
      if (!ds.length) return "";
      if (/^\s*(:root|html|body)(\s*,\s*(:root|html|body))*\s*$/.test(rule.selectorText)) {
        ds.forEach(function (x) { if (x[0].indexOf("--") === 0) keepVars[x[0]] = rule.style.getPropertyValue(x[0]) + (x[2] ? " !important" : ""); });
      }
      return guard(rule.selectorText) + "{" + ds.map(function (x) { return x[0] + ":" + x[1] + (x[2] ? " !important" : ""); }).join(";") + "}";
    }
    if (T === 4 || T === 12) { // @media, @supports
      var inner = rulesText(rule.cssRules);
      return inner ? (T === 4 ? "@media " + rule.media.mediaText : "@supports " + rule.conditionText) + "{" + inner + "}" : "";
    }
    if (T === 7) { // @keyframes: re-declare with light colours if any frame has a colour
      var frames = [], any = false;
      for (var i = 0; i < rule.cssRules.length; i++) {
        var f = rule.cssRules[i], ds2 = lightDecls(f.style), all = [];
        if (ds2.length) any = true;
        var map = {}; ds2.forEach(function (x) { map[x[0]] = x[1]; });
        for (var j = 0; j < f.style.length; j++) { var p = f.style[j]; all.push(p + ":" + (map[p] || f.style.getPropertyValue(p))); }
        frames.push(f.keyText + "{" + all.join(";") + "}");
      }
      return any ? "@keyframes " + rule.name + "{" + frames.join("") + "}" : "";
    }
    return "";
  }
  function rulesText(rules) {
    var s = "";
    for (var i = 0; i < rules.length; i++) { try { s += ruleText(rules[i]); } catch (e) {} }
    return s;
  }

  var done = typeof WeakSet === "function" ? new WeakSet() : null;
  var lightSheet = null;
  function sheetOK(sheet) {
    var n = sheet.ownerNode;
    if (!n || n.id === "co-theme-light" || n.id === "co-theme-early" || n.hasAttribute("data-co-theme-skip")) return false;
    if (n.tagName === "LINK" && !/^\/|^https?:\/\/(www\.)?codeorange\.dev|^\.\.?\//.test(n.getAttribute("href") || "") && n.href.indexOf(location.origin) !== 0) return false;
    return true;
  }
  function buildSheets() {
    var css = "";
    var sheets = d.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var sh = sheets[i];
      if (!sheetOK(sh) || (done && done.has(sh))) continue;
      var rules = null;
      try { rules = sh.cssRules; } catch (e) { continue; }
      if (!rules) continue;
      if (done) done.add(sh);
      var media = sh.media && sh.media.mediaText;
      var t = rulesText(rules);
      if (t) css += media && media !== "all" ? "@media " + media + "{" + t + "}" : t;
    }
    var kv = Object.keys(keepVars);
    if (kv.length) css += "[data-theme-keep]{" + kv.map(function (k) { return k + ":" + keepVars[k]; }).join(";") + "}";
    if (!css) return;
    if (!lightSheet) {
      lightSheet = d.createElement("style");
      lightSheet.id = "co-theme-light";
    }
    lightSheet.textContent += css;
    // Keep it last in <head> so it wins over the rules it copies.
    d.head.appendChild(lightSheet);
  }

  /* ── style="" attributes ── */
  var touched = []; // [el, {prop: [original, priority, mapped]}]
  var writing = false;
  function mapInline(el) {
    if (!el.style || !el.style.length) return;
    if (el.closest && el.closest("[data-theme-keep]")) return;
    var ds = lightDecls(el.style);
    if (!ds.length) return;
    var rec = null;
    for (var k = 0; k < touched.length; k++) if (touched[k][0] === el) { rec = touched[k][1]; break; }
    if (!rec) { rec = {}; touched.push([el, rec]); }
    writing = true;
    ds.forEach(function (x) {
      var p = x[0];
      if (rec[p] && rec[p][2] === el.style.getPropertyValue(p)) return;
      rec[p] = [el.style.getPropertyValue(p), el.style.getPropertyPriority(p), null];
      el.style.setProperty(p, x[1], x[2]);
      rec[p][2] = el.style.getPropertyValue(p);
    });
    writing = false;
  }
  function restoreInline() {
    writing = true;
    touched.forEach(function (t) {
      var el = t[0], rec = t[1];
      Object.keys(rec).forEach(function (p) {
        if (el.style.getPropertyValue(p) === rec[p][2]) el.style.setProperty(p, rec[p][0], rec[p][1]);
      });
    });
    touched = [];
    writing = false;
  }

  /* ── Logo: dark-ink copy of the wordmark on light paper ── */
  function swapLogos(light) {
    var imgs = d.querySelectorAll('img[src*="logo-v3-wordmark"]');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i], src = im.getAttribute("src");
      if (im.closest("[data-theme-keep]")) continue;
      if (light && src.indexOf("-ink.svg") < 0) im.setAttribute("src", src.replace("logo-v3-wordmark.svg", "logo-v3-wordmark-ink.svg"));
      if (!light) im.setAttribute("src", src.replace("logo-v3-wordmark-ink.svg", "logo-v3-wordmark.svg"));
    }
  }
  function setMetaColor(light) {
    var m = d.querySelector('meta[name="theme-color"]');
    if (!m) { m = d.createElement("meta"); m.name = "theme-color"; d.head.appendChild(m); }
    if (!m.hasAttribute("data-dark")) m.setAttribute("data-dark", m.content || "#0A0A0A");
    m.content = light ? "#FAF7F2" : m.getAttribute("data-dark");
  }

  function isPhoto(bg) { return /url\(/.test(bg) && !/url\(["']?data:image\/svg/.test(bg); }
  function markKeeps() {
    // Runs while the dark styles are still active.
    var all = d.body ? d.body.querySelectorAll("*") : [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.hasAttribute("data-theme-keep") || el.closest("[data-theme-keep]")) continue;
      if (/^(IMG|VIDEO|PICTURE|SOURCE|SVG|svg|path|SCRIPT|STYLE|IFRAME|CANVAS|BR|SPAN|B|I|STRONG|EM|SMALL)$/.test(el.tagName)) continue;
      if (el.closest(".hero, .co-hero, header, [data-theme-light]")) continue;
      var w = el.offsetWidth, h = el.offsetHeight;
      if (w < 180 || h < 110) continue;
      var cs = getComputedStyle(el);
      var photo = isPhoto(cs.backgroundImage);
      // A photo on ::before / ::after counts only when it covers the whole box (not a small side picture).
      ["::before", "::after"].forEach(function (pe) {
        if (photo) return;
        var ps = getComputedStyle(el, pe);
        if (!isPhoto(ps.backgroundImage)) return;
        var pw = parseFloat(ps.width), ph = parseFloat(ps.height);
        if (pw >= w * .85 && ph >= h * .85 && parseFloat(ps.opacity) > .5) photo = true;
      });
      if (!photo) {
        // A photo or video laid behind the content (absolutely positioned, covering the box).
        var kids = el.children;
        for (var k = 0; k < kids.length && !photo; k++) {
          var kid = kids[k], media = /^(IMG|VIDEO|PICTURE)$/.test(kid.tagName) ? kid : null;
          if (!media && kid.children.length === 1 && /^(IMG|VIDEO|PICTURE)$/.test(kid.firstElementChild.tagName)) media = kid;
          if (!media) continue;
          var ks = getComputedStyle(media);
          if ((ks.position === "absolute" || ks.position === "fixed") && media.offsetWidth >= w * .9 && media.offsetHeight >= h * .9 && el.textContent.trim().length > 0) photo = true;
        }
      }
      if (photo) el.setAttribute("data-theme-keep", /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ? "bg" : "auto");
    }
  }

  var observer = null;
  function enableLight() {
    if (lightSheet) lightSheet.disabled = true;
    markKeeps();
    buildSheets();
    var els = d.querySelectorAll("[style]");
    for (var i = 0; i < els.length; i++) mapInline(els[i]);
    swapLogos(true);
    if (lightSheet && !lightSheet.parentNode) d.head.appendChild(lightSheet);
    if (lightSheet) lightSheet.disabled = false;
    if (!observer && "MutationObserver" in window) {
      var queued = false;
      observer = new MutationObserver(function (list) {
        if (writing || root.getAttribute("data-theme") !== "light") return;
        var newSheet = false;
        list.forEach(function (m) {
          if (m.type === "attributes") { if (m.attributeName === "style") mapInline(m.target); else if (m.target.tagName === "IMG") swapLogos(true); return; }
          m.addedNodes.forEach(function (n) {
            if (n.nodeType !== 1) return;
            if (n.tagName === "STYLE" || n.tagName === "LINK") { if (n.id !== "co-theme-light") newSheet = true; return; }
            if (n.hasAttribute("style")) mapInline(n);
            var inner = n.querySelectorAll ? n.querySelectorAll("[style]") : [];
            for (var j = 0; j < inner.length; j++) mapInline(inner[j]);
            if (n.querySelector && n.querySelector('img[src*="logo-v3-wordmark"]') || n.tagName === "IMG") swapLogos(true);
            if (n.querySelector && n.querySelector("style")) newSheet = true;
          });
        });
        if (newSheet && !queued) { queued = true; setTimeout(function () { queued = false; buildSheets(); }, 0); }
      });
      observer.observe(d.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "src"] });
    }
    root.classList.remove("co-light-pending");
  }
  function disableLight() {
    if (lightSheet) lightSheet.disabled = true;
    restoreInline();
    swapLogos(false);
  }

  function apply(next, animate, from) {
    var go = function () {
      root.setAttribute("data-theme", next);
      if (next === "light") enableLight(); else disableLight();
      syncButtons();
    };
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (animate && d.startViewTransition && !reduce) {
      var r = from && from.getBoundingClientRect();
      var x = r ? r.left + r.width / 2 : innerWidth - 40, y = r ? r.top + r.height / 2 : 40;
      root.style.setProperty("--co-tx", x + "px");
      root.style.setProperty("--co-ty", y + "px");
      root.classList.add("co-theme-switching");
      var vt = d.startViewTransition(go);
      vt.finished.then(function () { root.classList.remove("co-theme-switching"); }, function () { root.classList.remove("co-theme-switching"); });
    } else go();
  }

  /* ── The switch ── */
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg>';
  var buttons = [];
  function syncButtons() {
    var light = root.getAttribute("data-theme") === "light";
    buttons.forEach(function (b) {
      b.innerHTML = (light ? MOON : SUN) + (b.classList.contains("co-theme-row") ? "<span>" + (light ? "Dark mode" : "Light mode") + "</span>" : "");
      b.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
      b.setAttribute("title", light ? "Dark mode" : "Light mode");
      b.setAttribute("aria-pressed", String(light));
    });
  }
  function makeButton(cls) {
    var b = d.createElement("button");
    b.type = "button";
    b.className = cls;
    b.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, next); } catch (e) {}
      apply(next, true, b);
    });
    buttons.push(b);
    return b;
  }
  function placeButtons() {
    if (d.querySelector(".co-theme-toggle")) return;
    var header = d.querySelector("header.site-header, #static-homepage header, header");
    var spot = header && header.querySelector(".co-actions, .header-actions, [data-mq=\"nav-actions\"]");
    var b = makeButton("co-theme-toggle");
    if (spot) spot.insertBefore(b, spot.firstChild);
    else if (header) {
      var row = header.querySelector("nav") || header.firstElementChild || header;
      (row.parentElement === header ? row.parentElement : row).appendChild(b);
    } else { b.classList.add("co-theme-float"); d.body.appendChild(b); }
    syncButtons();
  }
  // The phone menu (built by site-menu.js) gets a full-width "Light mode" row too.
  function placeMenuRow() {
    var box = d.querySelector(".co-menu-actions");
    if (!box || box.querySelector(".co-theme-row")) return !!box;
    box.appendChild(makeButton("co-theme-row"));
    syncButtons();
    return true;
  }

  /* ── Small touches that work in both modes ── */
  function extras() {
    // Header gets a soft shadow once the page scrolls.
    var hdr = d.querySelector("header.site-header, #static-homepage header.co-band");
    var onScroll = function () {
      var y = window.scrollY || 0;
      if (hdr) hdr.classList.toggle("co-scrolled", y > 8);
      if (bar) {
        var max = d.documentElement.scrollHeight - innerHeight;
        bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, y / max) : 0) + ")";
      }
    };
    // Reading progress line on articles and session notes.
    var bar = null;
    if (/^\/(articles|session-notes)\/[^/]+/.test(location.pathname)) {
      bar = d.createElement("div");
      bar.className = "co-progress";
      bar.setAttribute("aria-hidden", "true");
      d.body.appendChild(bar);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // If the header gets too tight (long buttons, small phones) the header switch steps aside;
  // the same switch is always in the phone menu.
  function fitHeader() {
    var t = d.querySelector(".co-theme-toggle");
    if (!t || t.classList.contains("co-theme-float")) return;
    t.style.display = "";
    if (!d.querySelector(".co-menu-actions .co-theme-row")) return;
    var hdr = t.closest("header");
    if (!hdr) return;
    var over = false, els = hdr.querySelectorAll("a, button, img");
    for (var i = 0; i < els.length && !over; i++) { var r = els[i].getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) over = true; }
    var logo = hdr.querySelector(".brand img, .co-brand img, a img");
    if (!over && logo) { var lr = logo.getBoundingClientRect(), tr = t.getBoundingClientRect(); if (tr.width && tr.left < lr.right + 6 && tr.top < lr.bottom && tr.bottom > lr.top) over = true; }
    if (over) t.style.display = "none";
  }
  function ready() {
    if (theme === "light") enableLight();
    placeButtons();
    if (!placeMenuRow()) setTimeout(function () { placeMenuRow(); fitHeader(); }, 60);
    fitHeader();
    window.addEventListener("resize", fitHeader);
    window.addEventListener("load", fitHeader);
    extras();
    // Late stylesheets (slow network): pick them up once everything has loaded.
    window.addEventListener("load", function () { if (root.getAttribute("data-theme") === "light") buildSheets(); });
  }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", ready); else ready();

  window.coTheme = { set: function (t) { try { localStorage.setItem(KEY, t); } catch (e) {} apply(t, false); } };
})();
