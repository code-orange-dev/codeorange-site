#!/usr/bin/env python3
"""Writes a static HTML page per builder (/builders/<github>) and per fellow (/fellowships/f/<github>).

Why: both URLs used to be served by one shared file (builders.html, fellowships/fellow.html) through
a rewrite in vercel.json. Google saw the same head on every profile (canonical /builders, or no
canonical at all) and skipped the profiles as duplicates. Each static page carries its own title,
description, canonical and a short text summary; the page's script still renders the live data on
top. Vercel serves a file on disk before it applies a rewrite, so the rewrite stays as the fallback
for handles without a page yet.

Run after the PR data or the fellows change:
    python3 tools/builders/profile-pages.py [path/to/prs.json] [path/to/fellows.json]
prs.json     defaults to a sibling checkout: ../PR-tracking-dashboard/data/prs.json
fellows.json is the output of https://codeorange.dev/api/fellowship?fellows=1 (a list, or {"fellows": [...]});
             without it the fellow pages are left as they are.
It also rewrites the /builders/<x> and /fellowships/f/<x> entries in sitemap.xml.
"""
import html, json, pathlib, re, sys

SITE = pathlib.Path(__file__).resolve().parents[2]
E = html.escape
prs_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SITE.parent / 'PR-tracking-dashboard' / 'data' / 'prs.json'
fellows_path = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None


def set_head(page, title, desc, url):
    def sub(pattern, repl):
        nonlocal page
        # \1 in repl means "keep what the pattern matched"; a lambda does not expand it by itself.
        page, n = re.subn(pattern, lambda m: repl.replace('\\1', m.group(1)) if m.re.groups else repl, page, count=1)
        return n
    sub(r'<title>[^<]*</title>', f'<title>{E(title)}</title>')
    sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{E(desc)}">')
    sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{E(title)}">')
    sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{E(desc)}">')
    if not sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{E(url)}">'):
        sub(r'(<meta property="og:title")', f'<meta property="og:url" content="{E(url)}">\n\\1')
    if not sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{E(url)}">'):
        sub(r'(<meta name="description" content="[^"]*">)', f'\\1\n<link rel="canonical" href="{E(url)}">')
    return page


def write(rel, text):
    if re.search(r'^\\\d', text, re.M):
        raise SystemExit(f'{rel}: a \\1 was left in the page, so visitors would see it')
    for p in (SITE / f'{rel}.html', SITE / rel / 'index.html'):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)


def clear(folder):
    """Remove pages this script wrote before (x.html and x/index.html), so a renamed handle leaves nothing behind."""
    d = SITE / folder
    if not d.is_dir():
        return
    for f in d.glob('*.html'):
        f.unlink()
        idx = d / f.stem / 'index.html'
        if idx.exists():
            idx.unlink()
            try: (d / f.stem).rmdir()
            except OSError: pass


def plural(n, w):
    return f'{n} {w}' + ('' if n == 1 else 's')


# ── Builders ──
raw = json.loads(prs_path.read_text())
projects = raw['projects']
merged = [p for p in raw['prs'] if p['status'] == 'merged']
reviews = raw.get('reviews') or []
builders = []
for c in raw['contributors']:
    gh = c['github']
    mine = [p for p in merged if p['github'] == gh]
    rev = [r for r in reviews if r['github'] == gh]
    if not mine and not rev:
        continue  # same rule as the list on /builders
    projs = []
    for p in sorted(mine, key=lambda p: not projects.get(p['repo'], {}).get('key')):
        n = projects.get(p['repo'], {}).get('name', p['repo'])
        if n not in projs: projs.append(n)
    counts = {}
    for r in rev:
        n = projects.get(r['repo'], {}).get('name', r['repo'])
        counts[n] = counts.get(n, 0) + 1
    for n in sorted(counts, key=lambda n: -counts[n]):
        if n not in projs: projs.append(n)
    builders.append(dict(c, mine=mine, rev=rev, projects=projs))

tpl = (SITE / 'builders.html').read_text()
loading = '<div id="view"><p class="note">Loading…</p></div>'
assert loading in tpl, 'builders.html changed: update the loading placeholder in this script'
clear('builders')
for b in builders:
    gh, name = b['github'], b['name']
    url = f'https://codeorange.dev/builders/{gh}'
    summary = (f"{name} has {plural(len(b['mine']), 'pull request')} merged into Bitcoin open source"
               + (f" and has reviewed {plural(len(b['rev']), 'pull request')} by other developers" if b['rev'] else '')
               + f": {', '.join(b['projects'])}.")
    items = ''.join(
        f'<li><a href="{E(p.get("url") or "https://github.com/%s/pull/%d" % (p["repo"], p["number"]))}" target="_blank" rel="noopener">'
        f'{E(p["repo"])}#{p["number"]}</a> · {E(projects.get(p["repo"], {}).get("name", p["repo"]))} · {E(p["month"])}</li>'
        for p in b['mine'])
    static = (f'<div id="view"><p class="eyebrow"><a href="/builders" style="text-decoration:none;">Builders</a> / {E(name)}</p>'
              f'<h1>{E(name)}</h1><p style="color:#B8B8B8; font-size:17px; line-height:1.6; max-width:680px;">{E(summary)} '
              f'<a href="https://github.com/{E(gh)}" target="_blank" rel="noopener">@{E(gh)} on GitHub ↗</a></p>'
              + (f'<h2 style="font-size:20px;">Merged pull requests</h2><ul style="color:#B8B8B8; line-height:1.8;">{items}</ul>' if items else '')
              + '</div>')
    page = set_head(tpl, f'{name} - Code Orange builder', summary, url).replace(loading, static)
    write(f'builders/{gh}', page)
print(f'builders: {len(builders)} pages')

# ── Fellows ──
fellows = None
if fellows_path:
    data = json.loads(fellows_path.read_text())
    fellows = data['fellows'] if isinstance(data, dict) else data
    ftpl = (SITE / 'fellowships' / 'fellow.html').read_text()
    hello, sub_ = '<h1 id="me-hello">Developer fellow</h1>', '<p id="me-sub">Loading…</p>'
    assert hello in ftpl and sub_ in ftpl, 'fellowships/fellow.html changed: update the placeholders in this script'
    clear('fellowships/f')
    for f in fellows:
        gh, name, proj = f['github'], f['name'], f['project']
        url = f'https://codeorange.dev/fellowships/f/{gh}'
        desc = f'{name} is building {proj} as a Code Orange developer fellow: public pull requests, code reviews and monthly reports.'
        page = set_head(ftpl, f'{name} · Code Orange developer fellow', desc, url)
        page = page.replace(hello, f'<h1 id="me-hello">{E(name)}</h1>').replace(
            sub_, f'<p id="me-sub">Code Orange developer fellow building <strong>{E(proj)}</strong>. '
                  f'<a href="https://github.com/{E(gh)}" rel="noopener">@{E(gh)} on GitHub</a></p>')
        write(f'fellowships/f/{gh}', page)
    print(f'fellows: {len(fellows)} pages')

# ── Sitemap ──
sm = SITE / 'sitemap.xml'
s = sm.read_text()
def entry(path, lastmod):
    return (f'  <url>\n    <loc>https://codeorange.dev{path}</loc>\n    <lastmod>{lastmod}</lastmod>\n'
            f'    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>\n')
drop = r'/builders/[^<]+' if fellows is None else r'/(?:builders|fellowships/f)/[^<]+'
s = re.sub(r'  <url>\n    <loc>https://codeorange\.dev' + drop + r'</loc>\n(?:    <[^\n]*\n)*?  </url>\n', '', s)
new = ''.join(entry(f'/builders/{b["github"]}', raw['checked']) for b in builders)
if fellows is not None:
    new += ''.join(entry(f'/fellowships/f/{f["github"]}', raw['checked']) for f in fellows)
s = s.replace('</urlset>', new + '</urlset>')
sm.write_text(s)
