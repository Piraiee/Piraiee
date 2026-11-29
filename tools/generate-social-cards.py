#!/usr/bin/env python3
"""Generate deterministic, crop-safe 1200x630 Open Graph cards."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1200, 630
MARGIN = 66
FONT_REGULAR = "/System/Library/Fonts/Supplemental/Arial.ttf"
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
BRAND_MARK = ROOT / "public" / "assets" / "brand" / "folded-p-light.png"

CORE_CARDS = [
    ("home", "/ 0 / HOME", "Turn unclear ideas into executable direction.", "Clarity for founders, executives, and innovation teams before they invest time, money, and people."),
    ("about", "/ 01 / ABOUT", "Turning uncertainty into execution.", "Twenty years of pattern recognition across ventures, innovation, technology, and human behavior."),
    ("startups", "/ 02 / STARTUPS", "Building a startup has changed. Most advice hasn't.", "Validate what deserves to be built before accelerating execution."),
    ("deals", "/ 03 / DEALS", "Curated offers for founders, operators, and startup teams.", "Useful software, services, workspace access, and partner advantages selected for real operating needs."),
    ("writing", "/ 04 / WRITING", "Notes on startups, capital, markets, and ecosystem momentum.", "High-signal observations on technology, venture, operators, and European market movement."),
    ("reading", "/ 05 / READING", "Books that shaped my thinking.", "Ideas and mental models spanning strategy, technology, behavioral science, and human decision-making."),
]


def load_content() -> dict:
    code = """
const [{ posts }, { deals }] = await Promise.all([
  import('./src/data/posts.ts'),
  import('./src/data/deals.ts')
]);
console.log(JSON.stringify({
  posts: posts.map(({ slug, title, category, date }) => ({ slug, title, category, date })),
  deals: deals.map(({ slug, name, category, summary }) => ({ slug, name, category, summary }))
}));
"""
    result = subprocess.run(
        ["node", "--experimental-strip-types", "-e", code],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REGULAR, size)


def wrap(draw: ImageDraw.ImageDraw, text: str, selected_font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if draw.textbbox((0, 0), candidate, font=selected_font)[2] <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def fitted_title(draw: ImageDraw.ImageDraw, title: str, max_width: int, max_height: int) -> tuple[ImageFont.FreeTypeFont, list[str], int]:
    for size in range(76, 37, -2):
        selected = font(size)
        spacing = max(6, round(size * 0.12))
        lines = wrap(draw, title, selected, max_width)
        height = len(lines) * size + max(0, len(lines) - 1) * spacing
        if len(lines) <= 5 and height <= max_height:
            return selected, lines, spacing
    selected = font(38)
    return selected, wrap(draw, title, selected, max_width), 6


def draw_tracked(draw: ImageDraw.ImageDraw, position: tuple[int, int], text: str, selected_font: ImageFont.FreeTypeFont, fill: str, tracking: int = 5) -> None:
    x, y = position
    for character in text:
        draw.text((x, y), character, font=selected_font, fill=fill)
        x += draw.textlength(character, font=selected_font) + tracking


def stamp_brand(image: Image.Image, mark: Image.Image, domain_left: int, domain_center_y: int) -> None:
    image.paste(mark, (domain_left - mark.width - 7, domain_center_y - mark.height // 2), mark)


def create_card(path: Path, label: str, title: str, mark: Image.Image, subtitle: str = "") -> None:
    image = Image.new("RGB", (WIDTH, HEIGHT), "#F5F7FB")
    draw = ImageDraw.Draw(image)

    for x in range(64, WIDTH, 64):
        draw.line((x, 0, x, HEIGHT), fill="#E3E8F0", width=1)
    for y in range(64, HEIGHT, 64):
        draw.line((0, y, WIDTH, y), fill="#E3E8F0", width=1)
    draw.rectangle((804, 0, WIDTH, HEIGHT), fill="#F0F4F9")

    draw_tracked(draw, (MARGIN, 66), label.upper(), font(16, bold=True), "#68758A")
    title_font, title_lines, spacing = fitted_title(draw, title, WIDTH - (2 * MARGIN), 330)
    title_text = "\n".join(title_lines)
    title_box = draw.multiline_textbbox((MARGIN, 102), title_text, font=title_font, spacing=spacing)
    draw.multiline_text((MARGIN, 102), title_text, font=title_font, fill="#081126", spacing=spacing)

    subtitle_y = min(455, title_box[3] + 30)
    if subtitle and subtitle_y < 500:
        subtitle_font = font(27)
        subtitle_lines = wrap(draw, subtitle, subtitle_font, WIDTH - (2 * MARGIN))[:2]
        draw.multiline_text((MARGIN, subtitle_y), "\n".join(subtitle_lines), font=subtitle_font, fill="#68758A", spacing=8)

    draw.line((MARGIN, 540, WIDTH - MARGIN, 540), fill="#D1D8E3", width=2)
    draw.text((MARGIN, 558), "AHMAD PIRAIEE", font=font(15, bold=True), fill="#68758A")
    domain = "piraiee.com"
    domain_font = font(16, bold=True)
    domain_left = round(WIDTH - MARGIN - draw.textlength(domain, font=domain_font))
    draw.text((domain_left, 557), domain, font=domain_font, fill="#68758A")
    stamp_brand(image, mark, domain_left, 566)

    assert title_box[0] >= MARGIN - 4 and title_box[2] <= WIDTH - MARGIN + 4, (path, title_box)
    assert title_box[1] >= 96 and title_box[3] <= 500, (path, title_box)
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)


def generate_writing_cards(posts: list[dict], mark: Image.Image) -> None:
    for post in posts:
        create_card(
            ROOT / "public" / "social" / "blog" / f"{post['slug']}.png",
            f"/ WRITING / {post['category']} / {post['date']}",
            post["title"],
            mark,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--writing-only", action="store_true", help="Only regenerate the article share previews.")
    args = parser.parse_args()
    content = load_content()
    with Image.open(BRAND_MARK) as logo:
        mark = logo.convert("RGBA").resize((33, 33), Image.Resampling.LANCZOS)
    if args.writing_only:
        generate_writing_cards(content["posts"], mark)
        print(f"Generated {len(content['posts'])} Writing social cards.")
        return
    for slug, label, title, subtitle in CORE_CARDS:
        core = ROOT / "public" / "social" / "core"
        create_card(core / f"{slug}-landscape.png", label, title, mark, subtitle)

        # Preserve the manually composed titles, copy and layout of the
        # optional channel formats; only refresh the footer lockup.
        for ratio, domain_left, center_y in (("square", 1023, 1107), ("portrait", 915, 1269)):
            path = core / f"{slug}-{ratio}.png"
            with Image.open(path) as source:
                variant = source.convert("RGB")
            # Restore the original card background in the stamp area before
            # compositing, so repeated runs don't build up the antialiasing.
            left, top = domain_left - mark.width - 7, center_y - mark.height // 2
            background = variant.crop((left, top - 64, left + mark.width, top - 64 + mark.height))
            variant.paste(background, (left, top))
            stamp_brand(variant, mark, domain_left, center_y)
            variant.save(path, format="PNG", optimize=True)

    generate_writing_cards(content["posts"], mark)

    for deal in content["deals"]:
        create_card(
            ROOT / "public" / "social" / "deals" / f"{deal['slug']}.png",
            f"/ DEAL / {deal['category']}",
            deal["name"],
            mark,
            deal["summary"],
        )

    print(f"Generated {len(CORE_CARDS) + len(content['posts']) + len(content['deals'])} social cards.")


if __name__ == "__main__":
    main()
