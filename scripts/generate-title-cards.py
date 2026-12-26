#!/usr/bin/env python3
"""Generate The Daily Rep title cards for every blog post.

Blog image system (adopted by Gavin 2026-12-09): every post gets a
generated title card — no photo, ever. Locked template: "THE DAILY REP"
masthead, a plain-words category chip from the post's registry cluster,
and the post's exact approved title. No sell line on the card.

Run at publish time (batch pipeline) and for backfills:
    python3 scripts/generate-title-cards.py

Reads id/title/cluster straight from components/blog/data/posts/*.js so
the card can never drift from the post data. Writes, per post, into
public/images/cards/<post-id>/:
    master.png   2400x1260 PNG master (OG ratio, rendered from text)
    og.png       1200x630  OG / share image
    og.jpg       1200x630  JPEG fallback for platforms that reject WebP/PNG
    og.webp      1200x630
    hero.webp    2400x1350 in-post hero (16:9 layout) — the full master
                 itself, saved LOSSLESS, so no display surface (post page
                 or lightbox, incl. retina) ever has to upscale it
    card.webp    800x450   blog index card

RENDERING PIPELINE (replaced 2026-12-10 on Gavin's directive after
three Pillow rounds still looked pixelated to him): text is NOT
rasterized by Pillow anymore. Each card is an HTML/CSS template that
reproduces the locked design, rendered by headless Chromium
(scripts/render-title-card.mjs, CDP, no npm dependencies) — the same
font engine that renders the site's own HTML titles, so card letters
get exactly the edges Gavin sees on the page's real text. Chromium
renders master/hero at deviceScaleFactor 2 and the OG at 1. Pillow is
used only to re-encode or downscale already-rendered pixels (og.jpg /
og.webp from the OG render, card.webp from the hero render) — it never
draws a glyph. Font: Liberation Sans (system font, same family the
Pillow pipeline used). Title is capped at 3 lines with a font floor:
if a title cannot fit at the floor size the script fails loudly
(shorten the title at draft stage, do not squeeze it here).

Chromium binary resolution: $TITLE_CARD_CHROME, else the newest
~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome, else
chromium / google-chrome on PATH.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
POSTS_DIR = ROOT / "components" / "blog" / "data" / "posts"
OUT_ROOT = ROOT / "public" / "images" / "cards"
RENDER_JS = Path(__file__).resolve().parent / "render-title-card.mjs"

# Plain-words card category per registry cluster (blog-system registry).
CARD_CATEGORIES = {
    "safety_permission": "SAFETY FIRST",
    "starting_point": "GETTING STARTED",
    "dose": "HOW OFTEN",
    "independence_problem": "STAYING INDEPENDENT",
    "setting_trust": "FORM FIRST",
    "proof_continuation": "SEEING PROGRESS",
}

# Design geometry, in CSS px at the 1200-wide design scale (the layout
# the Pillow pipeline used; positions calibrated against its output).
# Variants differ only in canvas height, title room, and footer place.
VARIANTS = {
    # name: (canvas w, canvas h, dsf, title max height, rule top, footer top)
    "master": (1200, 630, 2, 242, 534, 558),
    "og": (1200, 630, 1, 242, 534, 558),
    "hero": (1200, 675, 2, 287, 579, 603),
}

HTML_TEMPLATE = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  html,body {{ width:1200px; height:{height}px; overflow:hidden; }}
  body {{
    font-family:"Liberation Sans", Arial, sans-serif;
    background: linear-gradient(180deg, rgb(13,21,38) 0%, rgb(19,30,53) 100%);
    color: rgb(245,247,250);
    position: relative;
  }}
  .accent {{ position:absolute; top:0; left:0; width:1200px; height:10px; background:rgb(47,125,246); }}
  .masthead {{ position:absolute; left:62px; top:61px; font-size:46px; font-weight:700; line-height:1; white-space:nowrap; }}
  .sub {{ position:absolute; left:62px; top:119px; font-size:40px; font-weight:700; line-height:1; white-space:pre; }}
  .chip {{ position:absolute; left:62px; top:186px; height:62px; border:2px solid rgb(47,125,246); border-radius:31px; background:rgb(22,40,63); }}
  .chip span {{ position:absolute; left:26px; top:15px; font-size:30px; font-weight:700; line-height:1; white-space:nowrap; }}
  .title {{ position:absolute; left:62px; width:1076px; font-weight:700; }}
  .rule {{ position:absolute; left:62px; top:{rule_top}px; width:1076px; height:2px; background:rgb(58,74,99); }}
  .footer {{ position:absolute; left:62px; top:{footer_top}px; font-size:36px; font-weight:700; line-height:1; white-space:nowrap; }}
</style></head>
<body>
  <div class="accent"></div>
  <div class="masthead">THE DAILY REP</div>
  <div class="sub">FL Best Trainer  ·  Strength training after 50</div>
  <div class="chip" id="chip"><span id="chipText"></span></div>
  <div class="title" id="title"></div>
  <div class="rule"></div>
  <div class="footer">flbesttrainer.com</div>
<script type="application/json" id="card-data">{data_json}</script>
<script>
  var DATA = JSON.parse(document.getElementById('card-data').textContent);
  var MAXW = 1076, TITLE_TOP = 288, MAXH = {maxh};
  function fitAndRender() {{
    var chip = document.getElementById('chip');
    var ct = document.getElementById('chipText');
    ct.textContent = DATA.chip;
    chip.style.width = (ct.getBoundingClientRect().width + 52) + 'px';
    var cv = document.createElement('canvas').getContext('2d');
    function wrap(title, size) {{
      cv.font = '700 ' + size + 'px "Liberation Sans"';
      var words = title.split(' '), lines = [], cur = '';
      for (var i = 0; i < words.length; i++) {{
        var trial = cur ? cur + ' ' + words[i] : words[i];
        if (cv.measureText(trial).width <= MAXW) {{ cur = trial; }}
        else {{ if (cur) lines.push(cur); cur = words[i]; }}
      }}
      if (cur) lines.push(cur);
      return lines;
    }}
    var size = 104, lines = null;
    while (size >= 50) {{
      var ls = wrap(DATA.title, size);
      var lh = Math.floor(size * 1.22);
      var ok = ls.length <= 3 && lh * ls.length <= MAXH;
      if (ok) {{
        cv.font = '700 ' + size + 'px "Liberation Sans"';
        for (var j = 0; j < ls.length; j++) {{
          if (cv.measureText(ls[j]).width > MAXW) {{ ok = false; break; }}
        }}
      }}
      if (ok) {{ lines = ls; break; }}
      size -= 2;
    }}
    if (!lines) {{
      window.__cardError = 'title does not fit 3 lines at the font floor';
      return;
    }}
    var el = document.getElementById('title');
    var lh2 = Math.floor(size * 1.22);
    el.style.fontSize = size + 'px';
    el.style.lineHeight = lh2 + 'px';
    el.style.top = (TITLE_TOP - (lh2 - 1.125 * size) / 2) + 'px';
    el.innerHTML = lines.map(function (s) {{
      return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    }}).join('<br>');
    window.__cardReady = true;
  }}
  Promise.all([
    document.fonts.load('700 104px "Liberation Sans"'),
    document.fonts.load('700 46px "Liberation Sans"'),
    document.fonts.load('700 40px "Liberation Sans"'),
    document.fonts.load('700 36px "Liberation Sans"'),
    document.fonts.load('700 30px "Liberation Sans"')
  ]).then(function () {{ return document.fonts.ready; }}).then(fitAndRender)
    .catch(function (e) {{ window.__cardError = String(e); }});
</script>
</body></html>
"""


def load_posts():
    posts = []
    for path in sorted(POSTS_DIR.glob("*.js")):
        if path.name.startswith("_"):
            continue
        text = path.read_text(encoding="utf-8")
        def field(name):
            m = re.search(rf'^\s*{name}:\s*"((?:[^"\\]|\\.)*)"', text, re.M)
            return m.group(1).replace('\\"', '"') if m else None
        post = {k: field(k) for k in ("id", "title", "cluster")}
        if not all(post.values()):
            sys.exit(f"FAIL: {path.name} is missing id/title/cluster")
        if post["cluster"] not in CARD_CATEGORIES:
            sys.exit(f"FAIL: {post['id']} cluster {post['cluster']!r} has no card_category")
        posts.append(post)
    return posts


def find_chrome():
    env = os.environ.get("TITLE_CARD_CHROME")
    if env and Path(env).exists():
        return env
    cached = sorted(glob.glob(
        str(Path.home() / ".cache" / "ms-playwright" / "chromium-*"
            / "chrome-linux64" / "chrome")))
    if cached:
        return cached[-1]
    for name in ("chromium", "chromium-browser", "google-chrome",
                 "google-chrome-stable"):
        found = shutil.which(name)
        if found:
            return found
    sys.exit("FAIL: no Chromium binary found (set $TITLE_CARD_CHROME)")


def render_variant(chrome, post, variant, tmpdir):
    width, height, dsf, maxh, rule_top, footer_top = VARIANTS[variant]
    data = {"title": post["title"], "chip": CARD_CATEGORIES[post["cluster"]]}
    html = HTML_TEMPLATE.format(
        height=height, rule_top=rule_top, footer_top=footer_top,
        maxh=maxh, data_json=json.dumps(data))
    html_path = Path(tmpdir) / f"{post['id']}-{variant}.html"
    png_path = Path(tmpdir) / f"{post['id']}-{variant}.png"
    html_path.write_text(html, encoding="utf-8")
    proc = subprocess.run(
        ["node", str(RENDER_JS), chrome, str(html_path), str(png_path),
         str(width), str(height), str(dsf)],
        capture_output=True, text=True, timeout=180)
    if proc.returncode != 0:
        sys.exit(f"FAIL: Chromium render of {post['id']} ({variant}): "
                 f"{proc.stderr.strip()}")
    img = Image.open(png_path)
    expected = (width * dsf, height * dsf)
    if img.size != expected:
        sys.exit(f"FAIL: {post['id']} ({variant}) rendered {img.size}, "
                 f"expected {expected}")
    return img


def save(img, path, **kw):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, **kw)


def main():
    chrome = find_chrome()
    posts = load_posts()
    with tempfile.TemporaryDirectory() as tmpdir:
        for post in posts:
            out = OUT_ROOT / post["id"]
            master = render_variant(chrome, post, "master", tmpdir)
            save(master, out / "master.png")
            og = render_variant(chrome, post, "og", tmpdir)
            save(og, out / "og.png")
            save(og, out / "og.jpg", quality=90)
            save(og, out / "og.webp", quality=90)
            hero = render_variant(chrome, post, "hero", tmpdir)
            # Hero ships at full master size, lossless: the Next.js
            # optimizer re-encodes from this file, so it must start
            # from clean pixels — a lossy WebP source double-compresses
            # and softens text.
            save(hero, out / "hero.webp", lossless=True)
            save(hero.resize((800, 450), Image.LANCZOS),
                 out / "card.webp", quality=100)
            print(f"card: {post['id']}")
    print(f"Generated title cards for {len(posts)} posts.")


if __name__ == "__main__":
    main()
