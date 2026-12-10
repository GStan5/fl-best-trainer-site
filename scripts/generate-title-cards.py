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
    hero.webp    1600x900  in-post hero (16:9 layout, master 2400x1350),
                 saved LOSSLESS so the site image optimizer re-encodes
                 from clean pixels instead of double-compressing
    card.webp    800x450   blog index card

Text is rendered at master resolution and only ever downscaled — never
upscaled — so cards cannot look pixelated. Title is capped at 3 lines
with a font floor: if a title cannot fit at the floor size the script
fails loudly (shorten the title at draft stage, do not squeeze it here).
"""
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
POSTS_DIR = ROOT / "components" / "blog" / "data" / "posts"
OUT_ROOT = ROOT / "public" / "images" / "cards"

FONT_DIR = Path("/usr/share/fonts/truetype/liberation")
BOLD = str(FONT_DIR / "LiberationSans-Bold.ttf")
REGULAR = str(FONT_DIR / "LiberationSans-Regular.ttf")

# Plain-words card category per registry cluster (blog-system registry).
CARD_CATEGORIES = {
    "safety_permission": "SAFETY FIRST",
    "starting_point": "GETTING STARTED",
    "dose": "HOW OFTEN",
    "independence_problem": "STAYING INDEPENDENT",
    "setting_trust": "FORM FIRST",
}

BG_TOP = (13, 21, 38)       # dark navy slate
BG_BOTTOM = (19, 30, 53)
ACCENT = (47, 125, 246)     # blue accent bar / chip outline
CHIP_FILL = (22, 40, 63)
WHITE = (245, 247, 250)
SLATE = (147, 165, 196)     # masthead sub + footer
TITLE_FLOOR = 100           # px at 2400-wide master; never render smaller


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


def wrap_title(draw, title, font, max_width):
    words, lines, current = title.split(), [], ""
    for word in words:
        trial = f"{current} {word}".strip()
        if draw.textlength(trial, font=font) <= max_width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def fit_title(draw, title, max_width, start_size, max_height):
    size = start_size
    while size >= TITLE_FLOOR:
        font = ImageFont.truetype(BOLD, size)
        lines = wrap_title(draw, title, font, max_width)
        if (
            len(lines) <= 3
            and all(draw.textlength(line, font=font) <= max_width for line in lines)
            and int(font.size * 1.22) * len(lines) <= max_height
        ):
            return font, lines
        size -= 8
    return None, None


def render(post, width, height):
    """Render one card at the given master size."""
    s = width / 1200.0  # layout scale vs the 1200px design mock
    grad = Image.linear_gradient("L").resize((1, height))
    top = Image.new("RGB", (1, height), BG_TOP)
    bottom = Image.new("RGB", (1, height), BG_BOTTOM)
    img = Image.composite(bottom, top, grad).resize((width, height))
    d = ImageDraw.Draw(img)

    margin = int(62 * s)
    accent_h = max(6, int(10 * s))
    d.rectangle([0, 0, width, accent_h], fill=ACCENT)

    y = int(58 * s)
    masthead = ImageFont.truetype(BOLD, int(46 * s))
    d.text((margin, y), "THE DAILY REP", font=masthead, fill=WHITE)
    y += int(58 * s)
    # Legibility fix (Gavin approved 2026-12-10): at blog-grid display
    # size the old regular-weight slate sub-line rendered ~10px tall and
    # smeared. Bold, larger, near-white so it stays readable at 390px.
    sub = ImageFont.truetype(BOLD, int(40 * s))
    d.text((margin, y), "FL Best Trainer  ·  Strength training after 50",
           font=sub, fill=WHITE)

    # Category chip
    chip_text = CARD_CATEGORIES[post["cluster"]]
    chip_font = ImageFont.truetype(BOLD, int(30 * s))
    y += int(70 * s)
    chip_pad_x, chip_h = int(26 * s), int(62 * s)
    chip_w = int(d.textlength(chip_text, font=chip_font)) + chip_pad_x * 2
    d.rounded_rectangle([margin, y, margin + chip_w, y + chip_h],
                        radius=chip_h // 2, fill=CHIP_FILL, outline=ACCENT,
                        width=max(2, int(2 * s)))
    d.text((margin + chip_pad_x, y + int(13 * s)), chip_text,
           font=chip_font, fill=WHITE)

    # Title — 3 lines max, font floor enforced
    title_top = y + chip_h + int(40 * s)
    footer_h = int(100 * s)
    title_font, lines = fit_title(d, post["title"], width - 2 * margin,
                                  int(104 * s), height - footer_h - title_top)
    if title_font is None:
        sys.exit(f"FAIL: title for {post['id']} does not fit 3 lines at the "
                 f"font floor — shorten the title at draft stage.")
    line_h = int(title_font.size * 1.22)
    ty = title_top
    for line in lines:
        d.text((margin, ty), line, font=title_font, fill=WHITE)
        ty += line_h

    # Footer
    line_y = height - int(96 * s)
    d.line([margin, line_y, width - margin, line_y], fill=(58, 74, 99),
           width=max(2, int(2 * s)))
    foot = ImageFont.truetype(BOLD, int(36 * s))
    d.text((margin, line_y + int(22 * s)), "flbesttrainer.com",
           font=foot, fill=WHITE)
    return img


def save(img, path, **kw):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, **kw)


def main():
    posts = load_posts()
    for post in posts:
        out = OUT_ROOT / post["id"]
        og_master = render(post, 2400, 1260)
        save(og_master, out / "master.png")
        og = og_master.resize((1200, 630), Image.LANCZOS)
        save(og, out / "og.png")
        save(og, out / "og.jpg", quality=90)
        save(og, out / "og.webp", quality=90)
        hero_master = render(post, 2400, 1350)
        # Lossless source (2026-12-10 sharpness fix): the Next.js image
        # optimizer re-encodes from this file, so it must start from clean
        # pixels — a q90 WebP source double-compresses and softens text.
        save(hero_master.resize((1600, 900), Image.LANCZOS),
             out / "hero.webp", lossless=True)
        save(hero_master.resize((800, 450), Image.LANCZOS),
             out / "card.webp", quality=100)
        print(f"card: {post['id']}")
    print(f"Generated title cards for {len(posts)} posts.")


if __name__ == "__main__":
    main()
