#!/usr/bin/env python3
"""Builds the session notes pages on codeorange.dev from tools/session-notes/sessions/.

Each session is two files in sessions/: <slug>.json (metadata, TL;DR, chapters,
resources) and <slug>.html (the Highlights + Key takeaways body). Running this script
writes session-notes/<slug>.html, session-notes.html, resources.html, their clean-URL
mirrors (x/index.html) and missing sitemap.xml entries. Run from anywhere:
    python3 tools/session-notes/build.py
"""
import re, pathlib, datetime
site = pathlib.Path(__file__).resolve().parents[2]
src = (site/'articles.html').read_text()
# The Articles page's topic filter belongs to that page only: keep it out of the shared frame.
src = re.sub(r'<style>\s*\.topic-chips.*?</style>\s*<script>\s*/\* Topic filter.*?</script>\s*', '', src, count=1, flags=re.S)

# shared pieces from the Articles page
head_end = src.index('</style>')
style = src[src.index('<style>'):head_end] + """
.notes-link { display:inline-flex; align-items:center; gap:8px; margin-top:4px; color: var(--dim); font: 600 13px "Plus Jakarta Sans", monospace; text-decoration:none; }
.notes-link:hover { color: var(--orange); }
.note-meta { display:flex; flex-wrap:wrap; gap:8px; margin:0; }
.prose h3 { margin: 30px 0 12px; font-size: 21px; color: var(--text); }
.prose ol li strong:first-child { color: var(--text); }
.source-box { margin: 40px 0 0; padding: 20px; background: var(--card); border: 1px solid var(--line); border-radius: 16px; color: var(--dim); font-size: 15px; line-height: 1.6; }
.source-box a { color: var(--orange); }
.tldr { margin: 0 0 40px; padding: 22px 24px; background: linear-gradient(145deg, rgba(247,147,26,.12), rgba(20,20,20,.9) 55%); border: 1px solid rgba(247,147,26,.3); border-radius: 16px; }
.tldr .eyebrow { margin: 0 0 10px; }
.tldr ul { margin: 0; padding-left: 20px; }
.tldr li { margin: 0 0 6px; color: var(--text); }
.viz { margin: 8px 0 36px; padding: 24px; background: var(--band); border: 1px solid var(--line); border-radius: 16px; font-size: 16px; line-height: 1.55; }
.viz .eyebrow { margin: 0 0 6px; }
.viz-title { margin: 0 0 18px; color: var(--text); font-size: 21px; font-weight: 600; }
.flow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 18px; }
.flow-step { flex: 1 1 0; min-width: 92px; padding: 14px 12px; text-align: center; background: var(--card); border: 1px solid rgba(255,255,255,.12); border-radius: 12px; color: var(--text); font-weight: 600; }
.flow-step small { display: block; margin-top: 4px; color: var(--dim); font: 600 11px "Plus Jakarta Sans", monospace; letter-spacing: .12em; text-transform: uppercase; }
.flow-hop { color: var(--orange); font: 700 15px "Plus Jakarta Sans", monospace; white-space: nowrap; }
.viz ul { margin: 0 0 16px; padding-left: 20px; }
.viz li { margin: 0 0 4px; }
.viz-fix { margin: 0; padding: 14px 16px; border-radius: 12px; background: rgba(247,147,26,.12); border: 1px solid rgba(247,147,26,.4); color: var(--text); }
.viz-fix b { color: var(--orange); }
.layers { display: grid; gap: 10px; }
.layer { padding: 16px 18px; background: var(--card); border: 1px solid rgba(255,255,255,.1); border-radius: 12px; }
.layer.top { background: rgba(247,147,26,.12); border-color: rgba(247,147,26,.5); }
.layer strong { display: block; color: var(--text); font-size: 18px; }
.layer p { margin: 4px 0 6px; }
.layer span { color: var(--orange); font: 600 13px "Plus Jakarta Sans", monospace; }
.layer-scale { display: flex; justify-content: space-between; margin: 0 0 8px; color: var(--dim); font: 700 11px "Plus Jakarta Sans", monospace; letter-spacing: .12em; text-transform: uppercase; }
.layer-scale b { color: var(--orange); }
.q-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
.q { padding: 16px; background: var(--card); border: 1px solid rgba(255,255,255,.1); border-radius: 12px; }
.q b { display: block; color: var(--orange); font: 700 13px "Plus Jakarta Sans", monospace; margin-bottom: 4px; }
.q span { color: var(--text); }
.share-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 32px 0 0; }
.share-row strong { color: var(--text); margin-right: 4px; }
.share-row a, .share-row button { min-height: 38px; padding: 8px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,.16); background: transparent; color: var(--text); font: 600 14px "Inter", system-ui, sans-serif; text-decoration: none; cursor: pointer; }
.share-row a:hover, .share-row button:hover { border-color: var(--orange); color: var(--orange); }
.note-figure img { aspect-ratio: 1200 / 630; }
.video { position: relative; margin: 0 0 14px; aspect-ratio: 16 / 9; border-radius: 16px; overflow: hidden; border: 1px solid var(--line); background: #000; box-shadow: 0 24px 70px rgba(0,0,0,.32); }
.video img, .video iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; object-fit: cover; }
.video button { position: absolute; inset: 0; width: 100%; border: 0; padding: 0; background: transparent; cursor: pointer; }
.video .play { position: absolute; left: 72%; top: 50%; width: 84px; height: 84px; margin: -42px 0 0 -42px; border-radius: 50%; background: var(--orange); box-shadow: 0 10px 40px rgba(0,0,0,.5); transition: transform .15s ease; }
.video .play:after { content: ""; position: absolute; left: 33px; top: 26px; border-style: solid; border-width: 16px 0 16px 26px; border-color: transparent transparent transparent #0A0A0A; }
.video button:hover .play { transform: scale(1.08); }
.video-note { margin: 0 0 32px; color: var(--dim); font: 500 13px/1.5 "Plus Jakarta Sans", monospace; }
.video-note a { color: var(--orange); }
.chapters { margin: 0 0 40px; border: 1px solid var(--line); border-radius: 16px; background: var(--band); }
.chapters summary { padding: 16px 20px; cursor: pointer; color: var(--text); font-weight: 600; list-style: none; display: flex; justify-content: space-between; align-items: center; }
.chapters summary::-webkit-details-marker { display: none; }
.chapters summary:after { content: "+"; color: var(--orange); font-size: 22px; line-height: 1; }
.chapters[open] summary:after { content: "−"; }
.chapters ol { list-style: none; margin: 0; padding: 0 8px 12px; display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 2px 12px; }
.chapters li { margin: 0; }
.chapters a { display: flex; gap: 12px; padding: 8px 12px; border-radius: 8px; color: var(--muted); text-decoration: none; font-size: 15px; line-height: 1.4; }
.chapters a:hover { background: var(--card); color: var(--text); }
.chapters time { flex: 0 0 auto; min-width: 56px; color: var(--orange); font: 600 13px/1.6 "Plus Jakarta Sans", monospace; }
.quote { margin: 8px 0 32px; padding: 24px 26px; border-left: 3px solid var(--orange); background: var(--card); border-radius: 0 16px 16px 0; }
.quote p { margin: 0 0 10px; color: var(--text); font-size: 22px; line-height: 1.45; }
.quote cite { color: var(--dim); font: 600 13px "Plus Jakarta Sans", monospace; font-style: normal; }
.part { display: flex; align-items: center; gap: 12px; margin: 44px 0 14px; color: var(--orange); font: 700 12px "Plus Jakarta Sans", monospace; letter-spacing: .14em; text-transform: uppercase; }
.part::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(247,147,26,.5), transparent); }
.part b { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--orange); color: #0A0A0A; font-size: 13px; letter-spacing: 0; }
.term { margin: 8px 0 30px; border-radius: 14px; overflow: hidden; background: #0d0d0d; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 24px 60px rgba(0,0,0,.45); }
.term-bar { display: flex; align-items: center; gap: 7px; padding: 11px 14px; background: #1a1a1a; border-bottom: 1px solid rgba(255,255,255,.08); }
.term-bar i { width: 11px; height: 11px; border-radius: 50%; background: #3a3a3a; }
.term-bar i:first-child { background: #F7931A; }
.term-bar span { margin-left: 8px; color: var(--dim); font: 600 12px "Plus Jakarta Sans", monospace; }
.term pre { margin: 0; padding: 18px 20px; overflow-x: auto; color: #d8d8d8; font: 500 13.5px/1.75 ui-monospace, "SF Mono", Menlo, Consolas, monospace; white-space: pre; }
.term .p { color: #F7931A; } .term .ok { color: #7bd88f; } .term .bad { color: #ff6b6b; } .term .c { color: #7a7a7a; }
.term-note { margin: -22px 0 30px; color: var(--dim); font-size: 13px; }
.svg-viz svg { display: block; width: 100%; height: auto; }
.svg-scroll { overflow-x: auto; margin: 0 -6px 16px; padding: 0 6px; }
@media (max-width: 560px) { .svg-scroll svg { min-width: 540px; } .prose .term pre { font-size: 12px; } }
.prose .term-note { margin-top: -20px; }
.swipe { display: none; margin: -8px 0 14px; color: var(--dim); font-size: 13px; }
@media (max-width: 560px) { .swipe { display: block; } }
.svg-viz text { font-family: "Inter", system-ui, sans-serif; }
.anatomy { display: grid; grid-template-columns: auto 1fr; gap: 0; margin: 0; border: 1px solid rgba(255,255,255,.1); border-radius: 12px; overflow: hidden; font-size: 15px; }
.anatomy code { padding: 10px 14px; background: #0d0d0d; color: #F7931A; font: 600 13.5px ui-monospace, Menlo, Consolas, monospace; border-bottom: 1px solid rgba(255,255,255,.06); }
.anatomy span { padding: 10px 14px; color: var(--text); background: var(--card); border-bottom: 1px solid rgba(255,255,255,.06); }
.anatomy span em { color: var(--dim); font-style: normal; }
.more-notes { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; margin: 28px 0 0; }
.more-notes a { display: block; padding: 18px 20px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; text-decoration: none; color: var(--text); }
.more-notes a:hover { border-color: rgba(247,147,26,.5); }
.more-notes small { display: block; margin-bottom: 6px; color: var(--orange); font: 700 11px "Plus Jakarta Sans", monospace; letter-spacing: .12em; text-transform: uppercase; }
.more-notes a.newer { text-align: right; grid-column: 2; }
@media (max-width: 560px) { .more-notes { grid-template-columns: 1fr; } .more-notes a.newer { grid-column: 1; text-align: left; } }
.next-card { display: grid; grid-template-columns: 1fr auto; gap: 20px; align-items: center; margin: 40px 0 0; padding: 24px; background: linear-gradient(145deg, rgba(247,147,26,.14), rgba(20,20,20,.9) 55%); border: 1px solid rgba(247,147,26,.35); border-radius: 16px; }
.next-card .eyebrow { margin: 0 0 8px; }
.next-card h3 { font-size: 24px; }
.next-card p { margin: 6px 0 0; color: var(--muted); }
.next-card .cta-row { flex-wrap: wrap; }
.next-card.nx { grid-template-columns: minmax(0,1.2fr) minmax(0,1fr); align-items: start; }
.nx-list { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 10px; }
.nx-list li { display: grid; grid-template-columns: 54px 1fr auto; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 12px; background: rgba(0,0,0,.35); border: 1px solid var(--line); }
.nx-list li.same { border-color: rgba(247,147,26,.6); }
.nx-date { display: grid; justify-items: center; font: 800 20px/1.05 "Plus Jakarta Sans", sans-serif; color: var(--text); }
.nx-date b { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: var(--orange); }
.nx-date i { font: 600 11px "Plus Jakarta Sans", sans-serif; color: var(--dim); font-style: normal; text-transform: uppercase; }
.nx-text { display: grid; gap: 2px; min-width: 0; }
.nx-text strong { color: var(--text); font-size: 15px; line-height: 1.3; }
.nx-text span { color: var(--muted); font-size: 12.5px; }
.nx-text em { font: 700 10px "Plus Jakarta Sans", sans-serif; letter-spacing: .1em; text-transform: uppercase; color: var(--orange); font-style: normal; }
.nx-add { padding: 7px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.16); color: var(--text); text-decoration: none; font: 700 12px "Plus Jakarta Sans", sans-serif; white-space: nowrap; }
.nx-add:hover { border-color: var(--orange); color: var(--orange); }
.nx-head, .nx-side { min-width: 0; }
.nx-side { display: grid; gap: 14px; }
.nx-form label { display: block; margin-bottom: 8px; color: var(--muted); font: 600 13px "Plus Jakarta Sans", sans-serif; }
.nx-form div { display: flex; gap: 8px; flex-wrap: wrap; }
.nx-form input[type=email] { flex: 1 1 160px; min-width: 0; min-height: 40px; padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,.16); background: rgba(0,0,0,.45); color: var(--text); font: 15px "Inter", sans-serif; }
.nx-form input[type=email]:focus { outline: none; border-color: var(--orange); }
.nx-form button { flex: none; min-height: 40px; width: auto; cursor: pointer; background: transparent; font: inherit; font-weight: 700; }
.nx-msg { margin: 0; color: var(--orange); font-size: 13px; }
@media (max-width: 860px) { .next-card.nx { grid-template-columns: 1fr; } }
@media (max-width: 420px) { .nx-list li { grid-template-columns: 46px 1fr; } .nx-add { grid-column: 2; justify-self: start; } }
.qz { margin: 40px 0; padding: 24px; border: 1px solid rgba(247,147,26,.4); border-radius: 16px; background: linear-gradient(145deg, rgba(247,147,26,.1), rgba(20,20,20,.92)); }
.qz-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.qz-head .eyebrow { margin: 0; }
.qz-best { color: var(--dim); font: 600 12px "Plus Jakarta Sans", sans-serif; }
.qz-bar { height: 6px; border-radius: 99px; background: rgba(255,255,255,.08); margin: 14px 0; overflow: hidden; }
.qz-bar i { display: block; height: 100%; width: 0; background: var(--orange); transition: width .4s ease; }
.qz-n { margin: 0 0 4px; color: var(--dim); font: 600 12px "Plus Jakarta Sans", sans-serif; }
.prose .qz-q { margin: 0 0 14px; font-size: 20px; line-height: 1.35; }
.qz-opts { display: grid; gap: 10px; margin-bottom: 14px; }
.qz-opts button { text-align: left; min-height: 48px; padding: 12px 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,.16); background: rgba(0,0,0,.4); color: var(--text); font: 15px/1.45 "Inter", sans-serif; cursor: pointer; }
.qz-opts button:hover:not(:disabled) { border-color: var(--orange); }
.qz-opts button.right { border-color: #4ade80; background: rgba(74,222,128,.12); }
.qz-opts button.wrong { border-color: #f87171; background: rgba(248,113,113,.1); }
.prose .qz-why { padding: 12px 14px; border-radius: 10px; background: rgba(255,255,255,.05); font-size: 15px; margin: 0 0 14px; }
.qz button.button, .qz button.ghost { border: 0; cursor: pointer; font: inherit; font-weight: 700; }
.qz button.ghost { border: 1px solid rgba(255,255,255,.16); background: transparent; }
.prose .qz-score { margin: 10px 0 4px; font: 800 44px "Plus Jakarta Sans", sans-serif; color: var(--orange); }
/* v6 template pieces: reading progress, recording-coming-soon slot, series journey, homework checklist */
.rp { position: fixed; left: 0; top: 0; height: 3px; width: 0; background: linear-gradient(90deg, var(--orange), #FFB347); z-index: 200; pointer-events: none; }
.soon { position: relative; margin: 0 0 14px; border-radius: 16px; overflow: hidden; border: 1px solid var(--line); background: #000; }
.soon img { display: block; width: 100%; height: auto; filter: brightness(.5) saturate(.8); }
.soon-tag { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-radius: 99px; background: rgba(10,10,10,.82); border: 1px solid rgba(247,147,26,.55); color: var(--text); font: 700 14px/1.2 "Inter", system-ui, sans-serif; white-space: nowrap; }
.soon-tag i { width: 10px; height: 10px; border-radius: 50%; background: var(--orange); animation: soonp 1.6s ease-in-out infinite; }
@keyframes soonp { 50% { opacity: .2; } }
.chapters li > span { display: flex; gap: 12px; padding: 8px 12px; color: var(--muted); font-size: 15px; line-height: 1.4; }
.jr { margin: 0 0 30px; padding: 18px 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--band); }
.jr-top { display: flex; justify-content: space-between; gap: 6px 14px; align-items: baseline; flex-wrap: wrap; margin: 0 0 12px; }
.jr-top b { font: 700 12px "Plus Jakarta Sans", monospace; letter-spacing: .12em; text-transform: uppercase; color: var(--orange); }
.jr-top a { color: var(--dim); font-size: 13px; }
.jr ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0,1fr)); gap: 5px; }
.jr li { margin: 0; height: 9px; border-radius: 99px; background: rgba(255,255,255,.1); }
.jr li.done { background: rgba(247,147,26,.55); }
.jr li.now { background: var(--orange); box-shadow: 0 0 0 3px rgba(247,147,26,.22), 0 0 18px rgba(247,147,26,.45); }
.jr-now { margin: 12px 0 0; color: var(--muted); font-size: 14.5px; line-height: 1.5; }
.jr-now strong { color: var(--text); }
.todo { margin: 0 0 40px; padding: 20px 22px 14px; border: 1px solid rgba(247,147,26,.3); border-radius: 16px; background: var(--card); }
.todo .eyebrow { margin: 0 0 4px; display: flex; justify-content: space-between; gap: 10px; }
.todo .eyebrow span { color: var(--dim); letter-spacing: .06em; }
.todo label { display: flex; gap: 12px; align-items: flex-start; padding: 10px 0; border-top: 1px solid rgba(255,255,255,.06); cursor: pointer; color: var(--muted); font-size: 15.5px; line-height: 1.45; }
.todo label:first-of-type { border-top: 0; }
.todo input { accent-color: #F7931A; width: 18px; height: 18px; margin: 2px 0 0; flex: none; cursor: pointer; }
.todo label.on > span { color: var(--dim); text-decoration: line-through; }
.todo label a { color: var(--orange); }
.todo-msg { margin: 6px 0 0; color: var(--orange); font: 600 13px/1.5 "Plus Jakarta Sans", monospace; min-height: 1em; }
.join-cta { margin: 44px 0 0; padding: 28px; border-radius: 18px; border: 1px solid var(--orange); background: radial-gradient(120% 120% at 0 0, rgba(247,147,26,.22), transparent 60%) #141414; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px 28px; }
.join-cta > div { flex: 1 1 320px; }
.join-cta .eyebrow { margin: 0 0 8px; }
.join-cta h3 { margin: 0 0 8px; font-size: 26px; line-height: 1.2; color: var(--text); }
.join-cta p { margin: 0; color: var(--muted); font-size: 16px; line-height: 1.55; }
.join-cta .button { flex: none; }
@media (max-width: 700px) { .chapters ol { grid-template-columns: 1fr; } .next-card { grid-template-columns: 1fr; } .quote p { font-size: 19px; } }

@media (max-width: 560px) { .viz { padding: 18px; font-size: 15px; } .q-grid { grid-template-columns: 1fr; } .flow-hop { flex: 0 0 100%; text-align: center; } .flow-step { flex-basis: 100%; } .flow-hop i { display: inline-block; font-style: normal; transform: rotate(90deg); } }
"""
style += '</style>'
after_style = src[head_end+len('</style>'):]
tail_from = after_style.index('<link rel="stylesheet" href="/assets/theme.css')
header_to_main = after_style[tail_from:after_style.index('<main>')+len('<main>')]
hero_fx = re.search(r'<div class="co-fx".*?</div>\n', after_style, re.S).group(0)
final_cta = after_style[after_style.index('  <section class="section-inner final-cta">'):]
fonts = src[src.index('<link rel="preload" href="/assets/fonts/'):src.index('<style>')]

def meta_desc(d, limit=155):
    """Search snippets show about 155 characters: end on a full sentence if one fits, else on a word."""
    if len(_html.unescape(d)) <= limit: return d
    plain = _html.unescape(d)
    cut = plain[:limit + 1]
    end = max(cut.rfind('. '), cut.rfind('? '), cut.rfind('! '))
    out = cut[:end + 1] if end >= 80 else cut[:cut.rstrip().rfind(' ')].rstrip(' ,;:-') + '…'
    return _html.escape(out, quote=True)

def page_title(*options, limit=60):
    """First option that fits in a Google result title (about 60 characters), else the shortest."""
    for t in options:
        if len(_html.unescape(t)) <= limit: return t
    return min(options, key=len)

def head(title, desc, url, og_type='website', extra='', img='/assets/og-codeorange-2026.jpg', img_alt='Code Orange Dev School: learn to build on Bitcoin'):
    desc = meta_desc(desc)
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="https://codeorange.dev{url}">
<link rel="alternate" type="application/rss+xml" title="Code Orange session notes" href="https://codeorange.dev/session-notes/feed.xml">
<meta name="theme-color" content="#F7931A">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="Code Orange Dev School">
<meta property="og:url" content="https://codeorange.dev{url}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="https://codeorange.dev{img}">
<meta property="og:image:secure_url" content="https://codeorange.dev{img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{img_alt}">
{extra}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@CodeOrangeDevs">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="https://codeorange.dev{img}">
<link rel="icon" type="image/svg+xml" href="/assets/favicon-v3.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
{fonts}{style}
{header_to_main}'''

def hero(eyebrow, h1, lead, byline='', photo=''):
    """photo: a /assets/hero/*.webp shown faded behind the hero (JSON: hero_photo)."""
    style = f" style=\"--hero-photo:url('{photo}')\"" if photo else ''
    return f'''
  <section class="hero article-hero"{style}>{hero_fx}    <div class="glow"></div>
    <div class="hero-grid">
      <div>
        <p class="eyebrow">{eyebrow}</p>
        <h1>{h1}</h1>
        <p class="lead">{lead}</p>{byline}
      </div>
    </div>
  </section>
'''


import json, html as _html
from datetime import date as _date

style = style.replace('</style>', '''.res-tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 0 0 28px; }
.res-tools input { flex: 1 1 260px; min-height: 46px; padding: 10px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,.18); background: var(--card); color: var(--text); font: 500 16px "Inter", system-ui, sans-serif; }
.res-tools input:focus { outline: 2px solid var(--orange); outline-offset: 1px; }
.chip { min-height: 38px; padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,.16); background: transparent; color: var(--muted); font: 600 13px "Plus Jakarta Sans", monospace; cursor: pointer; }
.chip:hover, .chip[aria-pressed="true"] { border-color: var(--orange); color: var(--orange); }
.res-group { margin: 0 0 36px; }
.res-group h2 { font-size: clamp(24px, 2.4vw, 32px); margin: 0 0 14px; }
.res-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
.res { display: block; padding: 18px 20px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; text-decoration: none; transition: border-color .15s ease, transform .15s ease; }
a.res:hover { border-color: rgba(247,147,26,.55); transform: translateY(-2px); }
.res strong { display: block; color: var(--text); font-size: 17px; line-height: 1.35; }
.res p { margin: 6px 0 10px; color: var(--muted); font-size: 15px; line-height: 1.5; }
.res small { color: var(--dim); font: 600 12px "Plus Jakarta Sans", monospace; }
.res small a { color: var(--orange); text-decoration: none; position: relative; z-index: 1; }
.res-empty { color: var(--dim); }
@media (max-width: 700px) { .res-grid { grid-template-columns: 1fr; } }
</style>''')

REPO = 'https://github.com/code-orange-dev/session-notes'
DISCORD = 'https://discord.gg/ZtvA79paWa'
CAL_SUB = 'https://calendar.google.com/calendar/r?cid=466de2be7431d78be2049f96f5fd31f9b06b5a9cd94f909ba3182b18442ed499%40group.calendar.google.com'
HERE = pathlib.Path(__file__).resolve().parent
TOPIC_ORDER = ['Bitcoin basics', 'Self-custody', 'Hardware wallets', 'Privacy', 'PayJoin', 'Silent Payments', 'Cypherpunk history', 'History', 'Bitcoin network', 'Bitcoin Core', 'Code review', 'Nostr', 'Mesh networking', 'Lightning', 'Ecash', 'Wallets', 'Security', 'Post-quantum', 'Explorers', 'Messaging', 'AI agents', 'Vibe coding', 'Omarchy and Linux', 'Learning paths', 'Self-hosting', 'Productivity', 'Code Orange']

# Playlists (categories) for the session notes, YouTube style. A recap lands in one automatically:
# 1) JSON "category": "<id>" wins; 2) otherwise the first entry whose `match` words appear in its "series";
# 3) otherwise a new playlist named after the series is made on the fly. Display order = this list.
CATEGORIES = [
    {'id': 'decoding-bitcoin', 'name': 'Decoding Bitcoin', 'match': ['decoding bitcoin'], 'link': '/decoding-bitcoin',
     'blurb': 'Our 10-week cohort through the Bitcoin protocol. One recap every Monday, week by week.'},
    {'id': 'privacy-track', 'name': 'Privacy Track', 'match': ['privacy track'], 'link': '/privacy-track',
     'blurb': 'PayJoin, Silent Payments and the rest of Bitcoin privacy, every 1st and 3rd Tuesday.'},
    {'id': 'code-review-club', 'name': 'Code Review Club', 'match': ['code review'],
     'blurb': 'We read real Bitcoin pull requests together and learn how open source review works.'},
    {'id': 'workshops', 'name': 'Hands-on workshops', 'match': ['sovereign bitcoiner', 'self-custody', 'self custody', 'node', 'mining'],
     'blurb': 'Self-custody, multisig and private messaging: workshops where you set things up yourself.'},
    {'id': 'ai-and-vibe-coding', 'name': 'AI &amp; vibe coding', 'match': ['agentic', 'vibe coding', ' ai '],
     'blurb': 'Building with AI agents: vibe coding, agentic engineering and agents that pay in bitcoin.'},
    {'id': 'reading-club', 'name': 'Bitcoin Reading Club', 'match': ['reading club'],
     'blurb': 'Slow reading of the classics, starting with the whitepaper, line by line.'},
]

def slugify(x): return re.sub(r'[^a-z0-9]+', '-', strip_tags(x).lower()).strip('-')

def category_of(n):
    if n.get('category'):
        c = next((c for c in CATEGORIES if c['id'] == n['category']), None)
        if c: return c
    series = f" {strip_tags(n['series']).lower()} "
    for c in CATEGORIES:
        if any(m in series for m in c['match']): return c
    cid = slugify(n['series'])
    c = next((c for c in CATEGORIES if c['id'] == cid), None)
    if not c:
        c = {'id': cid, 'name': n['series'], 'match': [], 'blurb': f"Every {n['series']} session, newest first.", 'auto': True}
        CATEGORIES.append(c)
        print(f"Note: new playlist '{n['series']}' (/session-notes/{cid}). Add it to CATEGORIES in build.py to give it a blurb and a place in the order.")
    return c

def playlists(sessions):
    """[(category, [sessions oldest first])] in CATEGORIES order, empty ones dropped. Also sets n['cat'] and n['ep']."""
    groups = {}
    for n in sorted(sessions, key=lambda n: n['date']):
        c = category_of(n); groups.setdefault(c['id'], []).append(n)
        n['cat'], n['ep'] = c, len(groups[c['id']])
    return [(c, groups[c['id']]) for c in CATEGORIES if c['id'] in groups]

PL_CSS = """<style>
.pl-head { display:flex; align-items:end; justify-content:space-between; gap:16px; flex-wrap:wrap; margin:0 0 18px; }
.pl-head h2 { margin:0; font-size:clamp(26px,2.6vw,34px); }
.pl-head p { margin:6px 0 0; color:var(--muted); }
.pl-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:22px 18px; margin:0 0 64px; }
.pl { display:block; text-decoration:none; color:inherit; }
.pl-cover { position:relative; display:block; margin-top:12px; }
.pl-cover::before, .pl-cover::after { content:""; position:absolute; left:6%; right:6%; top:-6px; height:20px; border-radius:12px 12px 0 0; background:rgba(247,147,26,.35); }
.pl-cover::after { left:12%; right:12%; top:-12px; background:rgba(247,147,26,.16); }
.pl-cover img { position:relative; z-index:1; display:block; width:100%; height:auto; aspect-ratio:1200/630; object-fit:cover; border-radius:14px; border:1px solid var(--line); transition:transform .18s ease, border-color .18s ease; }
.pl:hover .pl-cover img { transform:translateY(-3px); border-color:rgba(247,147,26,.6); }
.pl-count { position:absolute; z-index:2; right:10px; bottom:10px; padding:6px 10px; border-radius:8px; background:rgba(0,0,0,.82); color:#fff; font:700 12px "Plus Jakarta Sans",sans-serif; }
.pl-play { position:absolute; z-index:2; inset:0; display:flex; align-items:center; justify-content:center; gap:8px; border-radius:14px; background:rgba(0,0,0,.6); color:#fff; font:700 14px "Plus Jakarta Sans",sans-serif; letter-spacing:.06em; text-transform:uppercase; opacity:0; transition:opacity .18s ease; }
.pl:hover .pl-play, .pl:focus-visible .pl-play { opacity:1; }
.pl h3 { margin:14px 0 4px; font-size:20px; color:var(--text); }
.pl:hover h3 { color:var(--orange); }
.pl p { margin:0; color:var(--muted); font-size:15px; line-height:1.5; }
.pl small { display:block; margin-top:8px; color:var(--dim); font:600 12px "Plus Jakarta Sans",monospace; }
.shelf { margin:0 0 56px; scroll-margin-top:96px; }
.shelf-row { display:grid; grid-auto-flow:column; grid-auto-columns:calc((100% - 48px) / 4); gap:16px; overflow-x:auto; scroll-snap-type:x mandatory; padding:4px 2px 14px; scrollbar-width:thin; scrollbar-color:rgba(247,147,26,.5) transparent; }
.ep { scroll-snap-align:start; display:block; text-decoration:none; color:inherit; }
.ep-img { position:relative; display:block; }
.ep-img img { display:block; width:100%; height:auto; aspect-ratio:1200/630; object-fit:cover; border-radius:12px; border:1px solid var(--line); transition:border-color .18s ease; }
.ep:hover .ep-img img { border-color:rgba(247,147,26,.6); }
.ep-num { position:absolute; left:8px; top:8px; padding:4px 8px; border-radius:6px; background:rgba(0,0,0,.82); color:var(--orange); font:700 11px "Plus Jakarta Sans",sans-serif; }
.ep-vid { position:absolute; right:8px; bottom:8px; padding:4px 8px; border-radius:6px; background:rgba(0,0,0,.82); color:#fff; font:700 11px "Plus Jakarta Sans",sans-serif; }
.ep strong { display:block; margin:10px 0 4px; color:var(--text); font-size:16px; line-height:1.35; }
.ep:hover strong { color:var(--orange); }
.ep small { color:var(--dim); font:600 12px "Plus Jakarta Sans",monospace; }
.ep [data-stamp] { margin-left:8px; color:var(--orange); } .ep [data-stamp][hidden], .ep [data-stamp]:not(.pp-got) { display:none; }
.pl-tabs { display:flex; gap:8px; flex-wrap:wrap; margin:0 0 30px; }
.pl-tabs a { min-height:38px; display:inline-flex; align-items:center; padding:8px 14px; border-radius:999px; border:1px solid rgba(255,255,255,.16); color:var(--muted); font:600 13px "Plus Jakarta Sans",monospace; text-decoration:none; }
.pl-tabs a:hover, .pl-tabs a[aria-current="page"] { border-color:var(--orange); color:var(--orange); }
.ep-list { display:grid; gap:16px; }
.ep-list .article-card { grid-template-columns:56px minmax(0,360px) 1fr; align-items:center; }
.ep-list .ep-n { align-self:stretch; display:flex; align-items:center; justify-content:center; color:var(--orange); font:700 22px "Plus Jakarta Sans",sans-serif; border-right:1px solid var(--line); }
.ep-list .article-card img { height:auto; min-height:0; aspect-ratio:1200/630; object-fit:cover; }
.ep-list .card-body { padding:20px 24px; }
.ep-list h3 { margin:12px 0 6px; } .ep-list p { margin:0 0 12px; }
@media (max-width:1000px) { .pl-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .shelf-row { grid-auto-columns:calc((100% - 32px) / 3); } }
@media (max-width:760px) { .shelf-row { grid-auto-columns:72%; } .ep-list .article-card { grid-template-columns:1fr; } .ep-list .ep-n { border-right:0; border-bottom:1px solid var(--line); padding:8px; justify-content:flex-start; padding-left:20px; font-size:15px; } }
@media (max-width:560px) { .pl-grid { grid-template-columns:1fr; } }
</style>
"""

def esc(s): return _html.escape(s, quote=True)
def strip_tags(s): return re.sub(r'<[^>]+>', '', s)

def human_date(iso):
    d = _date.fromisoformat(iso)
    return f"{d.strftime('%B')} {d.day}, {d.year}"

def ts(sec):
    h, m, x = sec // 3600, sec % 3600 // 60, sec % 60
    return f"{h}:{m:02d}:{x:02d}" if h else f"{m:02d}:{x:02d}"

def a(href, text):
    if href.startswith('/'): return f'<a href="{href}">{text}</a>'
    return f'<a href="{href}" target="_blank" rel="noopener">{text}</a>'

def load_sessions():
    out = []
    for jf in sorted((HERE/'sessions').glob('*.json')):
        n = json.loads(jf.read_text())
        n['body'] = jf.with_suffix('.html').read_text()
        n['url'] = f"/session-notes/{n['slug']}"
        n['img'] = n.get('image') or f"/assets/session-notes/{n['slug']}.jpg"  # optional "image": new filename when a share image changes (assets are cached a year)
        out.append(n)
    return sorted(out, key=lambda n: n['date'], reverse=True)

def ld_json(d): return '<script type="application/ld+json">' + json.dumps(d, ensure_ascii=False) + '</script>\n'

def article_ld(n):
    d = {"@context": "https://schema.org", "@type": "Article", "headline": f"{n['series']}: {n['title']}", "description": strip_tags(n['summary']),
         "datePublished": n['date'], "url": f"https://codeorange.dev{n['url']}", "image": f"https://codeorange.dev{n['img']}",
         "author": {"@type": "Organization", "name": "Code Orange Dev School", "url": "https://codeorange.dev"},
         "publisher": {"@type": "EducationalOrganization", "name": "Code Orange Dev School", "url": "https://codeorange.dev"}}
    if n.get('keywords'): d["keywords"] = ', '.join(n['keywords'])
    if n.get('about'): d["about"] = [{"@type": "Thing", "name": t[0], "sameAs": t[1]} for t in n['about']]
    if n.get('people'): d["mentions"] = [{"@type": "Person", "name": p['name'], "jobTitle": p.get('role', ''), "sameAs": p['links']} for p in n['people']]
    if n.get('video'):
        d["video"] = {"@type": "VideoObject", "name": n.get('video_title') or f"{n['series']}: {n['title']}", "description": strip_tags(n['summary']), "uploadDate": n.get('uploaded') or f"{n['date']}T21:00:00+08:00",  # Google wants a time and zone; "uploaded" in the JSON overrides
                      "thumbnailUrl": f"https://codeorange.dev{n.get('video_image') or n['img']}", "embedUrl": f"https://www.youtube-nocookie.com/embed/{n['video']}",
                      "contentUrl": f"https://www.youtube.com/watch?v={n['video']}"}
    return ld_json(d)

def resource_li(r):
    t = a(r['url'], r['title']) if r.get('url') else r['title']
    extra = ', '.join(x for x in [r.get('by')] if x)
    s = t + (f", {extra}" if extra else '') + (f": {r['note']}" if r.get('note') else '')
    return f'        <li>{s}</li>\n'

# Our own articles per resource topic: linked from /resources and from each recap,
# so readers (and search engines) find the in-depth guide next to the outside links.
GUIDES = {
    'Bitcoin basics': ['how-does-a-bitcoin-transaction-work', 'what-is-a-utxo', 'bitcoin-private-key-vs-public-key'],
    'Self-custody': ['what-is-a-seed-phrase', 'multisig-vs-hardware-wallet', 'how-to-recover-a-multisig-wallet'],
    'Hardware wallets': ['can-you-trust-a-hardware-wallet', 'multisig-vs-hardware-wallet', 'dice-seed-phrase'],
    'Privacy': ['how-chain-analysis-finds-your-change', 'what-is-payjoin', 'silent-payments-bitcoin'],
    'PayJoin': ['what-is-payjoin'],
    'Silent Payments': ['silent-payments-bitcoin'],
    'Bitcoin network': ['how-to-run-a-bitcoin-node', 'run-bitcoin-node-cheap-computer', 'testnet-vs-mainnet'],
    'Bitcoin Core': ['contribute-to-bitcoin-core', 'how-to-become-a-bitcoin-developer'],
    'Code review': ['contribute-to-bitcoin-core'],
    'Lightning': ['trace-a-lightning-payment', 'pay-for-an-api-with-lightning-l402', 'bitcoin-ark-protocol'],
    'Ecash': ['fedimint-explained-by-its-builders', 'fedimint-for-the-debanked'],
    'Wallets': ['what-is-a-seed-phrase', 'bitcoin-transaction-stuck'],
    'Security': ['five-dollar-wrench-attack', 'can-you-trust-a-hardware-wallet'],
    'Post-quantum': ['quantum-computing-and-bitcoin'],
    'Explorers': ['how-to-read-a-bitcoin-block-explorer', 'bitcoin-transaction-stuck'],
    'Mesh networking': ['bitchat-workshops'],
    'Messaging': ['bitchat-workshops'],
    'Learning paths': ['free-bitcoin-courses', 'how-to-become-a-bitcoin-developer'],
}

def guide_title(slug):
    f = site / 'articles' / f'{slug}.html'
    if not f.exists(): raise SystemExit(f"GUIDES points to a missing article: {slug}")
    t = re.search(r'<title>(.*?)</title>', f.read_text(), re.S).group(1).strip()
    return re.split(r'\s+[|\-]\s+Code Orange', t)[0]

def guide_links(slugs):
    return ' &middot; '.join(f'<a href="/articles/{s}">{guide_title(s)}</a>' for s in slugs)

def resources_html(n):
    groups = {}
    for r in n.get('resources', []): groups.setdefault(r['group'], []).append(r)
    out = '      <h2>Resources shared</h2>\n'
    for g, items in groups.items():
        out += f'      <h3>{g}</h3>\n      <ul>\n' + ''.join(resource_li(r) for r in items) + '      </ul>\n'
    if n.get('ideas'): out += f'      <p>{n["ideas"]}</p>\n'
    counts = {}
    for r in n.get('resources', []): counts[r.get('topic')] = counts.get(r.get('topic'), 0) + 1
    slugs = []
    for t in sorted(counts, key=lambda t: -counts[t]):
        for g in GUIDES.get(t, []):
            if g not in slugs: slugs.append(g)
    if slugs: out += f'      <p><strong>Our guides on this:</strong> {guide_links(slugs[:4])}</p>\n'
    out += '      <p><a href="/resources">Browse every resource from every session &rarr;</a></p>\n'
    return out

SCRIPT = '''<div class="rp" aria-hidden="true"></div><script>(function(){var b=document.querySelector('.rp');if(!b)return;function u(){var h=document.documentElement,m=h.scrollHeight-h.clientHeight;b.style.width=(m>0?Math.min(100,h.scrollTop/m*100):0)+'%';}addEventListener('scroll',u,{passive:true});u();})();
document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){navigator.clipboard&&navigator.clipboard.writeText(b.dataset.copy).then(function(){b.textContent='Link copied';});});});
(function(){var v=document.getElementById('video');if(!v)return;function play(t){v.innerHTML='<iframe src="https://www.youtube-nocookie.com/embed/'+v.dataset.yt+'?autoplay=1&rel=0&start='+(t||0)+'" title="Session recording" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';}v.querySelector('button').addEventListener('click',function(){play(0);});document.querySelectorAll('.chapters a[data-t]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();play(a.dataset.t);v.scrollIntoView({behavior:'smooth',block:'center'});});});})();</script>'''

def recap_page(n, sessions=()):
    url, title = n['url'], n.get('seo_title') or page_title(f"{n['series']}: {n['title']} - Session Notes", f"{n['series']}: {n['title']}", f"{n['title']} | {n['series']}", f"{n['title']} | Code Orange", n['title'])
    words = n['title'].rsplit(' ', 1)
    h1 = f'{words[0]} <span class="orange">{words[1]}.</span>' if len(words) == 2 else f'<span class="orange">{words[0]}.</span>'
    pills = [f'<a class="pill orange" href="/session-notes/{n["cat"]["id"]}" style="text-decoration:none" title="See the whole playlist">{n["series"]} &middot; #{n["ep"]}</a>', f'<span class="pill"><time datetime="{n["date"]}">{human_date(n["date"])}</time></span>']
    if n.get('host_html'): pills.append(f'<span class="pill">{n["host_html"]}</span>')  # optional: host line with links (e.g. X profiles)
    elif n.get('host'): pills.append(f'<span class="pill">Hosted by {n["host"]}</span>')
    if n.get('minutes'): pills.append(f'<span class="pill">{n["minutes"]} min read</span>')
    if n.get('video'): pills.append('<a class="pill" href="#video" style="text-decoration:none">&#9654; Recording</a>')
    pills.append(f'<a class="pill" href="{REPO}/blob/main/{n["date"][:4]}/{n["slug"]}.md" target="_blank" rel="noopener" style="text-decoration:none" title="These notes on GitHub">On GitHub &rarr;</a>')  # Code, 19 Dec 2026: every recap links its GitHub copy
    page = head(title, n.get('seo_description') or esc(strip_tags(n['summary'])), url, 'article',
                f'<meta property="article:published_time" content="{n["date"]}">\n' + article_ld(n), n['img'], esc(f"{n['series']}: {n['title']}"))
    page += hero(f'<a href="/session-notes" style="text-decoration:none">/Session-notes</a>/{n["date"]}_', h1, n['summary'],
                 '\n        <p class="note-meta">' + ''.join(pills) + '</p>', n.get('hero_photo', ''))
    page += '  <article class="article-wrap">\n'
    if n.get('video'):
        page += f'''    <div class="video" id="video" data-yt="{n['video']}"><img src="{n.get('video_image') or n['img']}" alt="{esc(n.get('video_title') or n['series'] + ': ' + n['title'])}" width="1200" height="630"><button type="button" aria-label="Play the session recording"><span class="play"></span></button></div>
    <p class="video-note">Full recording{', ' + n['duration'] if n.get('duration') else ''}. Plays from youtube-nocookie.com. <a href="https://www.youtube.com/watch?v={n['video']}" target="_blank" rel="noopener">Watch on YouTube</a></p>
'''
        if n.get('chapters'):
            lis = ''.join(f'<li><a href="https://www.youtube.com/watch?v={n["video"]}&amp;t={t}s" data-t="{t}"><time>{ts(t)}</time><span>{label}</span></a></li>' for t, label in n['chapters'])
            page += f'    <details class="chapters"><summary>Jump to a chapter <span style="color:var(--dim);font-weight:500">({len(n["chapters"])} chapters)</span></summary><ol>{lis}</ol></details>\n'
    elif n.get('video_pending'):
        page += f'    <div class="soon" id="recording"><img src="{n["img"]}" alt="{esc(n["series"] + ": " + n["title"])}" width="1200" height="630"><span class="soon-tag"><i></i>Recording coming soon</span></div>\n'
        page += '    <p class="video-note">The recording goes up on YouTube shortly and will play right here.</p>\n'
        if n.get('chapters'):
            lis = ''.join(f'<li><span><time>{ts(t)}</time><span>{label}</span></span></li>' for t, label in n['chapters'])
            page += f'    <details class="chapters"><summary>What we covered, minute by minute <span style="color:var(--dim);font-weight:500">({len(n["chapters"])} moments)</span></summary><ol>{lis}</ol></details>\n'
    else:
        page += f'    <figure class="article-figure note-figure"><img src="{n["img"]}" alt="{esc(n["series"] + ": " + n["title"])}" width="1200" height="630"></figure>\n'
    page += '    <div class="prose">\n' + journey_html(n)
    if n.get('tldr'):
        page += '      <div class="tldr">\n        <p class="eyebrow">TL;DR</p>\n        <ul>\n' + ''.join(f'          <li>{x}</li>\n' for x in n['tldr']) + '        </ul>\n      </div>\n\n'
    page += todo_html(n)
    page += n['body'] + '\n' + quiz_html(n) + resources_html(n) + '    </div>\n'
    page += join_html(n)
    static = f"<h3>{n['next']['title']}</h3><p>{n['next']['when']}</p>" if n.get('next') else '<h3>See what is coming up</h3><p>Every session is free and on Discord.</p>'
    key = next((k for k in ('privacy track', 'code review club', 'reading club', 'sovereign bitcoiner', 'self-custody', 'agentic', 'decoding bitcoin', 'bitcoin basics') if k in strip_tags(n['series']).lower()), '')
    page += f'''    <aside class="next-card nx" data-next data-match="{key}">
      <div class="nx-head"><p class="eyebrow">Come to the next one</p><div data-next-static>{static}</div>
        <div data-next-live hidden><h3>Up next at Code Orange</h3><ol class="nx-list" data-next-list></ol></div></div>
      <div class="nx-side">
        <div class="cta-row"><a class="button small" href="{CAL_SUB}" target="_blank" rel="noopener">Add all sessions to my calendar</a><a class="ghost small" href="{DISCORD}" target="_blank" rel="noopener">Join Discord</a></div>
        <form class="nx-form" action="https://assets.mailerlite.com/jsonp/2133495/forms/201289376620086972/subscribe" method="post"><label for="nx-email">Or get the week's sessions by email</label><div><input type="email" id="nx-email" name="fields[email]" placeholder="you@example.com" autocomplete="email" required><input type="hidden" name="ml-submit" value="1"><input type="hidden" name="anticsrf" value="true"><button class="ghost small" type="submit">Subscribe</button></div></form>
        <p class="nx-msg" role="status" aria-live="polite" hidden></p>
      </div>
    </aside>
    <script src="/assets/session-notes/next.js?v=20261112b" defer></script>
'''
    share = urllib.parse.quote(n.get('share_text') or f"{n['series']}: {n['title']} - notes from @CodeOrangeDevs", safe='')
    page += f'''    <div class="share-row"><strong>Share these notes:</strong><a href="https://x.com/intent/post?text={share}&amp;url={urllib.parse.quote('https://codeorange.dev' + url, safe='')}" target="_blank" rel="noopener">Post on X</a><button type="button" data-copy="https://codeorange.dev{url}">Copy link</button></div>
    {SCRIPT}
    <script src="/assets/session-notes/passport.js?v=20261201a" data-slug="{n['slug']}" data-total="{len(sessions)}"></script>
    {more_notes(n, sessions)}
    <p class="source-box">These notes are also on GitHub: {a(f"{REPO}/blob/main/{n['date'][:4]}/{n['slug']}.md", "code-orange-dev/session-notes")}. Free to share and reuse (CC0).</p>
  </article>
''' + final_cta
    return page

import urllib.parse

def journey_html(n):
    """Optional series tracker, e.g. "Week 1 of 10" for a cohort. JSON: journey {label, unit, current, steps[], link, link_text, next}."""
    j = n.get('journey')
    if not j: return ''
    steps, cur, unit = j['steps'], j['current'], j.get('unit', 'Week')
    lis = ''
    for i, t in enumerate(steps):
        cls = 'now' if i + 1 == cur else ('done' if i + 1 < cur else '')
        lis += f'<li class="{cls}" title="{esc(unit + " " + str(i + 1) + ": " + t)}"></li>'
    link = f'<a href="{j["link"]}">{j.get("link_text", "See all weeks")} &rarr;</a>' if j.get('link') else ''
    nxt = f' Next: <strong>{j["next"]}</strong>.' if j.get('next') else ''
    return (f'      <div class="jr" aria-label="{esc(j["label"])}"><div class="jr-top"><b>{j["label"]}: {unit} {cur} of {len(steps)}</b>{link}</div>'
            f'<ol style="--n:{len(steps)}">{lis}</ol><p class="jr-now">You are here: <strong>{steps[cur - 1]}</strong>.{nxt}</p></div>\n\n')

TODO_JS = """<script>(function(){var r=document.getElementById('todo'),K='co-todo-'+r.dataset.todo,S={};try{S=JSON.parse(localStorage.getItem(K))||{};}catch(e){}
      var bs=r.querySelectorAll('input'),c=r.querySelector('[data-todo-count]'),m=r.querySelector('.todo-msg');
      function draw(){var n=0;bs.forEach(function(b){b.checked=!!S[b.dataset.i];b.parentNode.classList.toggle('on',b.checked);if(b.checked)n++;});c.textContent=n+' / '+bs.length;m.textContent=n==bs.length?'All done. See you next time.':'';document.dispatchEvent(new CustomEvent('co-todo',{detail:{done:n,total:bs.length}}));}
      bs.forEach(function(b){b.addEventListener('change',function(){S[b.dataset.i]=b.checked?1:0;try{localStorage.setItem(K,JSON.stringify(S));}catch(e){}draw();});});draw();})();</script>"""

def todo_html(n):
    """Optional "before next time" checklist. JSON: todo {title, items[] (HTML allowed)}. Ticks stay in this browser (co-todo-<slug>) and fire a co-todo event."""
    t = n.get('todo')
    if not t: return ''
    items = ''.join(f'<label><input type="checkbox" data-i="{i}"><span>{x}</span></label>' for i, x in enumerate(t['items']))
    return (f'      <section class="todo" id="todo" data-todo="{n["slug"]}"><p class="eyebrow">{t.get("title", "Before next time")}<span data-todo-count>0 / {len(t["items"])}</span></p>{items}<p class="todo-msg" role="status" aria-live="polite"></p></section>\n'
            f'      {TODO_JS}\n\n')

def join_html(n):
    """Sign-up call to action at the bottom of every Decoding Bitcoin recap (or any recap with a "cta" {eyebrow, title, text, button, url})."""
    c = n.get('cta')
    if not c and 'decoding bitcoin' in n['series'].lower():
        c = {'eyebrow': 'Not too late', 'title': 'Join the Decoding Bitcoin study cohort',
             'text': 'Free, every Monday on Discord, and you can join at any time. Sign up in 30 seconds, catch up with the recaps and come to the next session.',
             'button': 'Register free', 'url': '/decoding-bitcoin#signup'}
    if not c: return ''
    return (f'    <aside class="join-cta" id="join"><div><p class="eyebrow">{c["eyebrow"]}</p><h3>{c["title"]}</h3><p>{c["text"]}</p></div>'
            f'<a class="button" href="{c["url"]}">{c["button"]} &rarr;</a></aside>\n')

def quiz_html(n):
    if not n.get('quiz'): return ''
    data = json.dumps(n['quiz'], ensure_ascii=False).replace('</', '<\\/')
    return f'''      <section class="qz" data-quiz="{n['slug']}" aria-label="Test yourself">
        <script type="application/json">{data}</script>
        <div class="qz-head"><p class="eyebrow">Test yourself</p><span class="qz-best"></span></div>
        <div class="qz-play"><div class="qz-bar"><i></i></div><p class="qz-n"></p><h3 class="qz-q"></h3><div class="qz-opts"></div><p class="qz-why" hidden></p><button type="button" class="button small qz-next" hidden>Next question</button></div>
        <div class="qz-done" hidden><p class="qz-score"></p><p class="qz-msg"></p><div class="cta-row"><button type="button" class="ghost small qz-again">Play again</button><a class="ghost small qz-x" href="#" target="_blank" rel="noopener">Post my score on X</a><a class="ghost small" href="/session-notes#passport">See my passport</a></div></div>
      </section>
      <script src="/assets/session-notes/quiz.js?v=20261112b" defer></script>
'''

def more_notes(n, sessions):
    # sessions are sorted newest first
    i = next((k for k, s in enumerate(sessions) if s['slug'] == n['slug']), None)
    if i is None or len(sessions) < 2: return ''
    older = sessions[i + 1] if i + 1 < len(sessions) else None
    newer = sessions[i - 1] if i > 0 else None
    card = lambda s, label, cls: f'<a class="{cls}" href="{s["url"]}"><small>{label}</small>{s["series"]}: {s["title"]}</a>'
    c = n['cat']; total = sum(1 for x in sessions if x['cat'] is c)
    pl = f'<p style="margin:18px 0 0"><a class="pill orange" href="/session-notes/{c["id"]}" style="text-decoration:none">&#9776; {c["name"]} playlist: all {plural(total)} &rarr;</a></p>'
    return pl + '<nav class="more-notes" aria-label="More session notes">' + (card(older, '&larr; Earlier session', 'older') if older else '') + (card(newer, 'Later session &rarr;', 'newer') if newer else '') + '</nav>'

def ep_card(n):
    vid = '<span class="ep-vid">&#9654; Recording</span>' if n.get('video') else ''
    return (f'<a class="ep" href="{n["url"]}"><span class="ep-img"><img src="{n["img"]}" alt="" loading="lazy" width="1200" height="630">'
            f'<span class="ep-num">#{n["ep"]}</span>{vid}</span><strong>{n["title"]}</strong>'
            f'<small>{human_date(n["date"])}<span data-stamp="{n["slug"]}" hidden></span></small></a>')

def pl_card(c, items):
    newest = items[-1]
    count = f'{len(items)} session' + ('s' if len(items) != 1 else '')
    return (f'<a class="pl" href="/session-notes/{c["id"]}"><span class="pl-cover"><img src="{newest["img"]}" alt="" loading="lazy" width="1200" height="630">'
            f'<span class="pl-count">&#9776; {count}</span><span class="pl-play">&#9654; View playlist</span></span>'
            f'<h3>{c["name"]}</h3><p>{c["blurb"]}</p><small>Latest: {newest["title"]}, {human_date(newest["date"])}</small></a>')

def pl_tabs(pls, current=''):
    cur = ' aria-current="page"'
    return ('<nav class="pl-tabs" aria-label="Playlists">' + f'<a href="/session-notes"{"" if current else cur}>All</a>'
            + ''.join(f'<a href="/session-notes/{c["id"]}"{cur if c["id"] == current else ""}>{c["name"]} ({len(i)})</a>' for c, i in pls) + '</nav>\n')

def passport_data(sessions):
    short = lambda n: {'Sovereign Bitcoiner Workshop': 'Sovereign', 'Bitcoin Reading Club': 'Reading Club', 'Agentic Engineering & Coding Workshop': 'Agentic', 'Agentic Engineering &amp; Coding Workshop': 'Agentic', 'Self-Custody Workshop': 'Self-custody', 'Code Review Club': 'Review Club'}.get(n['series'], n['series'])
    day = lambda n: f"{int(n['date'][8:10])} {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(n['date'][5:7]) - 1]}"
    data = json.dumps([{'slug': n['slug'], 'short': short(n), 'day': day(n), 'title': strip_tags(f"{n['series']}: {n['title']}")} for n in sessions]).replace('</', '<\\/')
    return f'  <script>window.SN_SESSIONS={data};</script>\n  <script src="/assets/session-notes/passport.js?v=20261201a"></script>\n'

def plural(k): return f"{k} session{'s' if k != 1 else ''}"

def shelf(c, items):
    return (f'    <section class="shelf" id="{c["id"]}">\n'
            f'      <div class="pl-head"><div><h2>{c["name"]}</h2><p>{plural(len(items))}, newest first</p></div>'
            f'<a class="pill orange" href="/session-notes/{c["id"]}" style="text-decoration:none">View playlist &rarr;</a></div>\n'
            f'      <div class="shelf-row">{"".join(ep_card(n) for n in reversed(items))}</div>\n    </section>\n')

def list_page(sessions, pls):
    desc = 'Recaps of every Code Orange Dev School session, sorted into playlists: Decoding Bitcoin, Privacy Track, Code Review Club, workshops and more. Highlights, recordings and every resource shared.'
    page = head('Bitcoin Workshop Recaps &amp; Session Notes - Code Orange', desc, '/session-notes', img='/assets/og/session-notes.jpg',
                extra=ld_json({"@context": "https://schema.org", "@type": "CollectionPage", "name": "Session Notes", "description": desc, "url": "https://codeorange.dev/session-notes",
                               "hasPart": [{"@type": "CollectionPage", "name": strip_tags(_html.unescape(c['name'])), "url": f"https://codeorange.dev/session-notes/{c['id']}"} for c, _ in pls]}))
    page += hero('/Session-notes_', 'Session <span class="orange">notes.</span>',
                 f'Short recaps of our sessions, sorted into playlists: {len(sessions)} sessions in {len(pls)} playlists. Search by topic, pick a playlist, or scroll for the newest in each.',
                 f'\n        <p class="note-meta"><a class="pill orange" href="#find" style="text-decoration:none">Find a session &darr;</a><a class="pill" href="#playlists" style="text-decoration:none">Playlists &darr;</a><a class="pill" href="/resources" style="text-decoration:none">Resource library &rarr;</a><a class="pill" href="{REPO}" target="_blank" rel="noopener" style="text-decoration:none">Also on GitHub &rarr;</a></p>', '/assets/hero/projector.webp')
    page += ('  <section class="section-inner" style="padding-top:56px">\n' + PL_CSS +
             '    <div id="passport" style="scroll-margin-top:96px"></div>\n'
             + finder_html(sessions) + '    <div id="sn-browse">\n'
             '    <div class="pl-head" id="playlists" style="scroll-margin-top:96px"><div><h2>Playlists</h2><p>Every session, grouped by series. Tap one to see it in order.</p></div></div>\n'
             f'    <div class="pl-grid">{"".join(pl_card(c, i) for c, i in pls)}</div>\n'
             + ''.join(shelf(c, i) for c, i in pls) + '    </div>\n  </section>\n' + passport_data(sessions) + FINDER_JS + final_cta)
    return page

def ep_row(n, attrs=''):
    host = f'<span class="pill">Hosted by {n["host"]}</span>' if n.get('host') else ''
    rec = '<span class="pill">&#9654; Recording</span>' if n.get('video') else ''
    return (f'      <a class="article-card" href="{n["url"]}"{attrs}>\n        <span class="ep-n">#{n["ep"]}</span>\n'
            f'        <img src="{n["img"]}" alt="" loading="lazy" width="1200" height="630">\n'
            f'        <div class="card-body">\n          <span class="pill orange">{n["tag"]}</span>\n          <h3>{n["title"]}</h3>\n          <p>{n["summary"]}</p>\n'
            f'          <div class="meta"><span class="pill"><time datetime="{n["date"]}">{human_date(n["date"])}</time></span>{host}{rec}<span class="pill" data-stamp="{n["slug"]}" hidden></span></div>\n'
            f'        </div>\n      </a>\n')

def playlist_page(c, items, sessions, pls):
    url = f"/session-notes/{c['id']}"
    name = strip_tags(_html.unescape(c['name']))
    desc = esc(f"{name}: recaps of all {plural(len(items))} at Code Orange Dev School, in order, with recordings, takeaways and every resource shared. {strip_tags(_html.unescape(c['blurb']))}")
    page = head(f'{c["name"]} - Session Notes Playlist - Code Orange', desc, url, img=items[-1]['img'], img_alt=esc(name),
                extra=ld_json({"@context": "https://schema.org", "@type": "ItemList", "name": f"{name} session notes", "url": f"https://codeorange.dev{url}",
                               "itemListElement": [{"@type": "ListItem", "position": n['ep'], "url": f"https://codeorange.dev{n['url']}", "name": strip_tags(n['title'])} for n in items]}))
    more = f'<a class="pill" href="{c["link"]}" style="text-decoration:none">About {c["name"]} &rarr;</a>' if c.get('link') else ''
    page += hero(f'<a href="/session-notes" style="text-decoration:none">/Session-notes</a>/{c["id"]}_', f'<span class="orange">{c["name"]}.</span>', c['blurb'],
                 f'\n        <p class="note-meta"><span class="pill orange">Playlist &middot; {plural(len(items))}</span><a class="pill" href="{items[0]["url"]}" style="text-decoration:none">&#9654; Start from #1</a>{more}<a class="pill" href="/session-notes" style="text-decoration:none">&larr; All playlists</a></p>',
                 items[-1].get('hero_photo', ''))
    page += ('  <section class="section-inner" style="padding-top:48px">\n' + PL_CSS + '    <div id="passport" hidden></div>\n    ' + pl_tabs(pls, c['id']) +
             f'    <div class="ep-list">\n{"".join(ep_row(n) for n in items)}    </div>\n  </section>\n' + passport_data(sessions) + final_cta)
    return page

def resources_page(sessions):
    by_url = {}
    for n in sorted(sessions, key=lambda n: n['date']):
        for r in n.get('resources', []):
            key = r.get('url') or strip_tags(r['title'])
            e = by_url.setdefault(key, dict(r, sessions=[]))
            e['sessions'].append(n)
    topics = {}
    for e in by_url.values(): topics.setdefault(e['topic'], []).append(e)
    order = [t for t in TOPIC_ORDER if t in topics] + sorted(t for t in topics if t not in TOPIC_ORDER)
    def card(e):
        src = ' &middot; '.join(f'<a href="{n["url"]}">{n["series"]}, {human_date(n["date"])}</a>' for n in e['sessions'])
        desc = ', '.join(x for x in [e.get('by'), e.get('note')] if x)
        text = esc(strip_tags(e['title'] + ' ' + desc + ' ' + e['topic'])).lower()
        inner = f'<strong>{e["title"]}</strong>' + (f'<p>{desc[0].upper() + desc[1:]}</p>' if desc else '<p></p>') + f'<small>Shared in: {src}</small>'
        if e.get('url'):
            ext = '' if e['url'].startswith('/') else ' target="_blank" rel="noopener"'
            # the session link sits inside the card, so the card is a div with an overlay link
            return f'<div class="res" data-text="{text}" style="position:relative"><a href="{e["url"]}"{ext} style="position:absolute;inset:0;z-index:0" aria-label="{esc(strip_tags(e["title"]))}"></a>{inner}</div>'
        return f'<div class="res" data-text="{text}">{inner}</div>'
    groups = ''.join(f'''    <div class="res-group" data-topic="{esc(t)}">
      <h2>{t}</h2>{(chr(10) + '      <p class="res-guides"><strong>Our guides:</strong> ' + guide_links(GUIDES[t]) + '</p>') if t in GUIDES else ''}
      <div class="res-grid">{''.join(card(e) for e in topics[t])}</div>
    </div>
''' for t in order)
    chips = '<button class="chip" type="button" aria-pressed="true" data-chip="">All</button>' + ''.join(f'<button class="chip" type="button" aria-pressed="false" data-chip="{esc(t)}">{t}</button>' for t in order)
    count = len(by_url)
    desc = f'Every Bitcoin book, article, tool and wallet shared in Code Orange Dev School sessions, in one searchable list by topic ({count} so far).'
    page = head('Bitcoin Learning Resources Library - Code Orange Dev School', desc, '/resources', img='/assets/og/resources.jpg',
                extra=ld_json({"@context": "https://schema.org", "@type": "CollectionPage", "name": "Resource Library", "description": desc, "url": "https://codeorange.dev/resources"}))
    page += hero('<a href="/session-notes" style="text-decoration:none">/Session-notes</a>/resources_', 'Resource <span class="orange">library.</span>',
                 f'Every book, article, tool and wallet shared in our sessions, in one place. {count} resources from {len(sessions)} session{"s" if len(sessions) != 1 else ""} so far.',
                 '\n        <p class="note-meta"><a class="pill" href="/session-notes" style="text-decoration:none">&larr; All session notes</a></p>', '/assets/hero/ecash-session.webp')
    page += f'''  <section class="section-inner" style="padding-top:48px">
    <div class="res-tools"><input type="search" id="res-q" placeholder="Search resources, e.g. Lightning, wallet, Schneier" aria-label="Search resources">{chips}</div>
{groups}    <p class="res-empty" id="res-empty" hidden>Nothing matches that search yet.</p>
  </section>
  <script>(function(){{var q=document.getElementById('res-q'),topic='';function run(){{var s=q.value.trim().toLowerCase(),any=false;document.querySelectorAll('.res-group').forEach(function(g){{var shown=0;g.querySelectorAll('.res').forEach(function(r){{var ok=(!topic||g.dataset.topic===topic)&&(!s||r.dataset.text.indexOf(s)>-1);r.hidden=!ok;if(ok)shown++;}});g.hidden=!shown;if(shown)any=true;}});document.getElementById('res-empty').hidden=any;}}q.addEventListener('input',run);document.querySelectorAll('[data-chip]').forEach(function(c){{c.addEventListener('click',function(){{topic=c.dataset.chip;document.querySelectorAll('[data-chip]').forEach(function(x){{x.setAttribute('aria-pressed',x===c);}});run();}});}});}})();</script>
''' + final_cta
    return page

# Code, 19 Dec 2026: make session notes easier to find (topic filter, RSS feed, links from articles, newest on the homepage).
def search_text(n):
    bits = [n['series'], n['title'], n.get('tag', ''), n.get('summary', ''), n.get('host', '')]
    bits += [t for t in n.get('tldr', []) if isinstance(t, str)]
    bits += [c[1] for c in n.get('chapters', []) if len(c) > 1 and isinstance(c[1], str)]
    bits += [r.get('topic', '') + ' ' + r.get('title', '') for r in n.get('resources', [])]
    return esc(re.sub(r'\s+', ' ', strip_tags(_html.unescape(' '.join(bits)))).lower())

def finder_html(sessions):
    tags = [t for t in TOPIC_ORDER if any(n.get('tag') == t for n in sessions)] + sorted({n['tag'] for n in sessions if n.get('tag') and n['tag'] not in TOPIC_ORDER})
    chips = '<button class="chip" type="button" aria-pressed="true" data-sn-chip="">All</button>' + ''.join(
        f'<button class="chip" type="button" aria-pressed="false" data-sn-chip="{esc(t)}">{t} ({sum(1 for n in sessions if n.get("tag") == t)})</button>' for t in tags)
    rows = ''.join(ep_row(n, f' data-text="{search_text(n)}" data-tag="{esc(n.get("tag", ""))}"') for n in sessions)
    return ('    <div class="pl-head" id="find" style="scroll-margin-top:96px"><div><h2>Find a session</h2><p>Pick a topic or search a word, like fees, multisig or PayJoin.</p></div></div>\n'
            f'    <div class="res-tools"><input type="search" id="sn-q" placeholder="Search sessions, e.g. RBF, Floresta, silent payments" aria-label="Search session notes">{chips}</div>\n'
            f'    <div class="ep-list" id="sn-results" style="display:none">\n{rows}    </div>\n'
            '    <p class="res-empty" id="sn-empty" hidden>No session matches that yet. Try another word, or browse the playlists below.</p>\n')

FINDER_JS = ("  <script>(function(){var q=document.getElementById('sn-q');if(!q)return;var tag='',res=document.getElementById('sn-results'),"
             "br=document.getElementById('sn-browse'),em=document.getElementById('sn-empty'),chips=document.querySelectorAll('[data-sn-chip]');"
             "function run(){var s=q.value.trim().toLowerCase(),on=!!(s||tag),n=0;res.querySelectorAll('[data-text]').forEach(function(r){"
             "var ok=(!tag||r.dataset.tag===tag)&&(!s||r.dataset.text.indexOf(s)>-1);r.style.display=ok?'':'none';if(ok)n++;});"
             "res.style.display=on&&n?'':'none';br.style.display=on?'none':'';em.hidden=!on||n>0;}"
             "function pick(t){tag=t;chips.forEach(function(x){x.setAttribute('aria-pressed',String(x.dataset.snChip===t));});run();}"
             "q.addEventListener('input',run);chips.forEach(function(c){c.addEventListener('click',function(){pick(c.dataset.snChip);});});"
             "var u=new URLSearchParams(location.search);if(u.get('q'))q.value=u.get('q');pick(u.get('topic')||'');})();</script>\n")

def rss(sessions, limit=40):
    x = lambda v: _html.escape(_html.unescape(strip_tags(v)), quote=True)
    def pub(n):
        y, m, d = map(int, n['date'].split('-'))
        return datetime.datetime(y, m, d, 13, tzinfo=datetime.timezone.utc).strftime('%a, %d %b %Y %H:%M:%S GMT')
    items = ''.join(
        '    <item>\n'
        f"      <title>{x(n['series'] + ': ' + n['title'])}</title>\n"
        f"      <link>https://codeorange.dev{n['url']}</link>\n"
        f"      <guid isPermaLink=\"true\">https://codeorange.dev{n['url']}</guid>\n"
        f"      <description>{x(n['summary'])}</description>\n"
        f"      <category>{x(n.get('tag', ''))}</category>\n"
        f"      <pubDate>{pub(n)}</pubDate>\n"
        '    </item>\n' for n in sessions[:limit])
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n'
            '    <title>Code Orange Dev School Session Notes</title>\n    <link>https://codeorange.dev/session-notes</link>\n'
            '    <description>Recaps of Code Orange Dev School sessions: Decoding Bitcoin, Privacy Track, Code Review Club, workshops and more, with recordings and resources.</description>\n'
            '    <language>en</language>\n    <atom:link href="https://codeorange.dev/session-notes/feed.xml" rel="self" type="application/rss+xml"/>\n'
            + items + '  </channel>\n</rss>\n')

def related_sessions(slug, sessions, k=3):
    """Recaps whose resource topics point (through GUIDES) to this article: most specific topic match first, then newest."""
    scored = []
    for n in sessions:
        topics = {r.get('topic') for r in n.get('resources', [])} | {n.get('tag')}
        score = sum(1 / len(GUIDES[t]) for t in topics if t in GUIDES and slug in GUIDES[t])
        if score: scored.append((score, n['date'], n))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [n for _, _, n in scored[:k]]

ART_START, ART_END = '<!-- session-notes:start -->', '<!-- session-notes:end -->'
def link_articles(sessions):
    """Adds a "Watch it in a session" box before Keep reading on each article that GUIDES maps to a recap."""
    done = 0
    for slug in sorted({s for v in GUIDES.values() for s in v}):
        rel = related_sessions(slug, sessions)
        for f in (site / 'articles' / f'{slug}.html', site / 'articles' / slug / 'index.html'):
            if not f.exists(): continue
            t = f.read_text()
            t = re.sub(re.escape(ART_START) + r'.*?' + re.escape(ART_END) + r'\n    ', '', t, flags=re.S)
            anchor = '<div class="prose" id="keep-reading">'
            if rel and anchor in t:
                lis = ''.join(f'<li><a href="{n["url"]}">{n["series"]}: {n["title"]}</a> ({human_date(n["date"])}{", with recording" if n.get("video") else ""})</li>' for n in rel)
                box = (f'{ART_START}<div class="prose" id="watch-sessions"><h2>Watch it in a session</h2><p>We covered this live. '
                       f'The notes have the highlights, the recording and every link shared.</p><ul>{lis}</ul></div>{ART_END}\n    ')
                t = t.replace(anchor, box + anchor, 1)
                done += f.name != 'index.html'
            f.write_text(t)
    return done

HOME_START, HOME_END = '<!-- latest-notes:start -->', '<!-- latest-notes:end -->'
def link_homepage(sessions, k=3):
    f = site / 'index.html'
    t = f.read_text()
    if HOME_START not in t: return False
    cards = ''.join(
        f'<a href="{n["url"]}"><img src="{n["img"]}" alt="" loading="lazy" width="1200" height="630"><span>{n["series"]} &middot; {human_date(n["date"])}</span>'
        f'<h3>{n["title"]}</h3><p>{meta_desc(esc(strip_tags(_html.unescape(n["summary"]))), 140)}</p>'
        f'<b>{"Watch and read" if n.get("video") else "Read the notes"} &rarr;</b></a>' for n in sessions[:k])
    sec = (f'{HOME_START}<section class="co-section co-dark" id="latest-notes"><div class="co-wrap"><p class="co-eyebrow">Session notes</p><h2>Missed a session? Catch up.</h2>'
           f'<p class="co-lead">Every session gets a short recap with the recording, the key ideas and every link shared.</p><div class="co-event-preview">{cards}</div>'
           f'<p style="margin-top:28px"><a class="co-button" href="/session-notes">All session notes &rarr;</a></p></div></section>{HOME_END}')
    t = re.sub(re.escape(HOME_START) + r'.*?' + re.escape(HOME_END), lambda m: sec, t, count=1, flags=re.S)
    f.write_text(t)
    return True

def write(rel, text):
    p = site / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)
    mirror = site / rel.replace('.html', '/index.html')
    mirror.parent.mkdir(parents=True, exist_ok=True)
    mirror.write_text(text)

sessions = load_sessions()
pls = playlists(sessions)
taken = {n['slug'] for n in sessions}
for c, items in pls:
    if c['id'] in taken: raise SystemExit(f"Playlist id {c['id']} clashes with a recap slug")
    write(f"session-notes/{c['id']}.html", playlist_page(c, items, sessions, pls))
for n in sessions:
    if not (site / n['img'].lstrip('/')).exists():
        raise SystemExit(f"Missing share image {n['img']}: run tools/session-notes/make-image.js first")
    write(f"session-notes/{n['slug']}.html", recap_page(n, sessions))
write('session-notes.html', list_page(sessions, pls))
write('resources.html', resources_page(sessions))
(site / 'session-notes' / 'feed.xml').write_text(rss(sessions))
linked = link_articles(sessions)
home = link_homepage(sessions)

sm = site / 'sitemap.xml'
xml = sm.read_text()
for path in ['/session-notes', '/resources'] + [f"/session-notes/{c['id']}" for c, _ in pls] + [n['url'] for n in sessions]:
    loc = f'<loc>https://codeorange.dev{path}</loc>'
    if loc not in xml:
        xml = xml.replace('</urlset>', f'  <url>\n    {loc}\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n</urlset>')
sm.write_text(xml)
print(f"Built {len(sessions)} session page(s), {len(pls)} playlist page(s), session-notes, resources, feed; linked {linked} article(s); homepage {'updated' if home else 'has no latest-notes markers'}")
for c, items in pls: print(f"  {strip_tags(_html.unescape(c['name']))}: {len(items)}")

# Keep the GitHub copy's README grouped the same way (sibling checkout, or SN_REPO=/path/to/session-notes).
import os
readme = pathlib.Path(os.environ.get('SN_REPO', site.parent / 'session-notes')) / 'README.md'
if readme.exists():
    md = readme.read_text()
    rows = {}
    for line in md.splitlines():
        m = re.match(r'\|\s*(?:\d+\s*\|\s*)?([^|]+?)\s*\|\s*\[([^\]]+)\]\((\d{4})/([^)]+)\.md\)\s*\|\s*(.*?)\s*\|\s*$', line)
        if m: rows[m.group(4)] = (m.group(2), m.group(5))
    out = ['## Playlists', '', 'Every session, grouped by series like a playlist, newest first. The same playlists are on the website: https://codeorange.dev/session-notes', '']
    out += [f"- [{strip_tags(_html.unescape(c['name']))}](#{re.sub(r'[^a-z0-9 -]', '', strip_tags(_html.unescape(c['name'])).lower()).replace(' ', '-')}) ({plural(len(items))})" for c, items in pls] + ['']
    for c, items in pls:
        out += [f"### {strip_tags(_html.unescape(c['name']))}", '', strip_tags(_html.unescape(c['blurb'])) + f" On the website: https://codeorange.dev/session-notes/{c['id']}", '',
                '| # | Date | Session | Topic |', '|---|---|---|---|']
        for n in reversed(items):
            label, topic = rows.get(n['slug'], (strip_tags(_html.unescape(n['series'])), strip_tags(_html.unescape(n['title']))))
            d = _date.fromisoformat(n['date'])
            out.append(f"| {n['ep']} | {d.day} {d.strftime('%b')} {d.year} | [{label}]({n['date'][:4]}/{n['slug']}.md) | {topic} |")
        out.append('')
    cut = re.search(r'^## (Playlists|\d{4})\s*$', md, re.M)
    readme.write_text((md[:cut.start()] if cut else md.rstrip() + '\n\n') + '\n'.join(out))
    print(f"Updated {readme}")

