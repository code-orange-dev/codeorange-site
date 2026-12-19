# Session notes builder

Builds codeorange.dev/session-notes (one page per recap), the list page, and /resources (every link from every session).

## Add a recap

1. `sessions/<YYYY-MM-DD-series>.json`: copy the newest one and edit. Fields: slug, date, series, title, host, tag, summary, share_text, minutes, video (YouTube id, optional), duration, tldr[], chapters [[seconds, label]], next {title, when}, resources [{group, topic, title, url, by, note}], ideas.
2. `sessions/<slug>.html`: the Highlights and Key takeaways body. Reuse the `viz` blocks (`flow`, `layers`, `q-grid`, `quote`) for diagrams.
3. Share image: `node tools/session-notes/make-image.js <slug> assets/event-cards/<photo>.jpg`
4. Build: `python3 tools/session-notes/build.py` (writes x.html and x/index.html, sitemap entries). A new resource topic goes in `TOPIC_ORDER`.
5. Check desktop and phone, push to main, confirm the Vercel deploy is READY.
6. Also add the markdown copy to github.com/code-orange-dev/session-notes (`YYYY/<slug>.md`, image in `YYYY/img/`, row in README).

## Playlists (categories)

The list page groups recaps into playlists, and each playlist has its own page at `/session-notes/<id>` (in order, numbered #1, #2...). A new recap lands in one by itself:
1. `"category": "<id>"` in the JSON wins, if set.
2. Otherwise the first `CATEGORIES` entry in build.py whose `match` words appear in the `series`.
3. Otherwise a new playlist named after the series is made (the build prints a note: add it to `CATEGORIES` for a blurb and its place in the order).

The build also regroups the GitHub copy's README (sibling checkout `../session-notes`, or `SN_REPO=/path`): add the new row anywhere in a table, or skip it, and the build files it under its playlist.

Rules: credit hosts only, never attendees' Discord handles. Chapter times come from the transcript.

## What the build also writes (since 19 Dec 2026)

- `session-notes/feed.xml`: RSS of the newest 40 recaps, linked from every session-notes page. It is separate from `/feed.xml`, which stays articles only.
- A "Find a session" search and topic filter at the top of `/session-notes`. Topics are each recap's `tag`; `?topic=Privacy` or `?q=fees` in the address opens it pre-filtered.
- A "Watch it in a session" box on articles, before Keep reading: up to 3 recaps whose resource topics map to the article through `GUIDES`. It sits between `<!-- session-notes:start -->` and `<!-- session-notes:end -->`; edit `GUIDES`, not the box.
- The 3 newest recaps on the homepage, between `<!-- latest-notes:start -->` and `<!-- latest-notes:end -->` in `index.html`.
- Give each recap a `seo_title` (60 characters or fewer) in the words people search for, like "Bitcoin Fees, Coin Selection, RBF and CPFP Explained". Without one the title is built from series and title.
