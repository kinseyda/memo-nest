"""Generate the MemoNest Android launch icons, Android notification status bar
icon, and iOS AppIcon from the white-on-black favicon.

`frontend/public/favicon-white-on-black.svg` is the single source of truth
for the brand mark, so this script rasterizes that file rather than
duplicating its geometry. Pillow renders each element supersampled (4x and
downscaled) for smooth edges:

- Android legacy launchers (`ic_launcher`, `ic_launcher_round`): the full
  white-on-black square, one per mipmap density.
- Android adaptive-icon foregrounds (`ic_launcher_foreground`): the white
  birdhouse art alone (no black square) scaled into the central 66dp safe
  zone, so launcher masks can never clip it. The adaptive background is the
  solid black color resource in `values/ic_launcher_background.xml`.
- Android notification status bar icons (`ic_stat_memonest`): the same white
  art on a transparent drawable, one per density. Android discards the alpha
  channel of a status bar icon and re-tints the silhouette to a flat colour,
  so a black backdrop would render as a solid block.
- iOS universal AppIcon (`AppIcon-512@2x.png`, 1024x1024).

Requires Pillow. Run from the repo root:

    python scripts/generate_mobile_icons.py
"""

import os
import re

from PIL import Image, ImageDraw

# --- Input / output --------------------------------------------------------
FAVICON = os.path.join("frontend", "public", "favicon-white-on-black.svg")
ANDROID_RES = os.path.join("frontend", "android", "app", "src", "main", "res")
IOS_ICON = os.path.join(
    "frontend",
    "ios",
    "App",
    "App",
    "Assets.xcassets",
    "AppIcon.appiconset",
    "AppIcon-512@2x.png",
)

# Launcher (legacy) icon edge length per density bucket.
LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
# Adaptive-icon foregrounds are 108dp canvases: 108 * density scale.
FOREGROUND_SIZES = {
    "mdpi": 108,
    "hdpi": 162,
    "xhdpi": 216,
    "xxhdpi": 324,
    "xxxhdpi": 432,
}

# Adaptive icons guarantee visibility only inside the central 66dp circle.
ADAPTIVE_SAFE_FRACTION = 66.0 / 108.0

# Status bar icons are 24dp; anything larger is downscaled by the launcher.
NOTIFICATION_SIZES = {
    "mdpi": 24,
    "hdpi": 36,
    "xhdpi": 48,
    "xxhdpi": 72,
    "xxxhdpi": 96,
}

IOS_SIZE = 1024
SUPERSAMPLE = 4

COLOR_RE = re.compile(r"#[0-9a-fA-F]{6}")


def parse_path_data(d: str) -> tuple[list[tuple[float, float]], bool]:
    """Parse SVG path data into an (x, y) point list and a closed flag.

    The generated favicon only uses M/L commands with absolute x,y pairs
    (and implicit L pairs, plus a final Z on the egg), so token pairing is
    enough.
    """
    tokens = re.findall(r"[A-Za-z]|[-+]?\d*\.?\d+", d)
    points: list[tuple[float, float]] = []
    closed = False
    pending_x = None
    for tok in tokens:
        if tok.isalpha():
            if tok in ("Z", "z"):
                closed = True
            continue
        value = float(tok)
        if pending_x is None:
            pending_x = value
        else:
            points.append((pending_x, value))
            pending_x = None
    return points, closed


def parse_color(value: str) -> tuple[int, int, int, int] | None:
    """Parse a #rrggbb fill/stroke color, ignoring none/currentColor."""
    if not value or value in ("none", "currentColor"):
        return None
    m = COLOR_RE.match(value)
    if not m:
        return None
    c = m.group(0)[1:]
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), 255)


def render_svg(
    svg: str,
    px: int,
    include_background: bool = True,
    inset_fraction: float = 0.0,
) -> Image.Image:
    """Rasterize the favicon SVG to a px x px RGBA image.

    Elements are drawn in document order. With include_background=False the
    black backdrop rect is skipped so only the white artwork remains on a
    transparent canvas (used for Android adaptive foregrounds and status bar
    icons). inset_fraction shrinks the artwork into the middle of the canvas,
    leaving a transparent margin on every side; the backdrop rect, when drawn,
    always covers the full canvas regardless.
    """
    canvas = px * SUPERSAMPLE
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    vb = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg)
    vb_w, vb_h = float(vb.group(1)), float(vb.group(2))

    offset = canvas * inset_fraction
    span = canvas - offset * 2

    def tx(x: float) -> float:
        return offset + x * span / vb_w

    def ty(y: float) -> float:
        return offset + y * span / vb_h

    def ts(w: str) -> int:
        return max(1, int(round(float(w) * span / vb_w)))

    if include_background:
        for rect in re.finditer(r"<rect\b([^>]*?)/>", svg):
            fill = re.search(r'fill="([^"]+)"', rect.group(1))
            color = parse_color(fill.group(1)) if fill else None
            if color:
                draw.rectangle([0, 0, canvas, canvas], fill=color)

    for path in re.finditer(r"<path\b([^>]*?)/>", svg):
        attrs = path.group(1)
        dm = re.search(r'd="([^"]*)"', attrs)
        if not dm:
            continue
        points, _ = parse_path_data(dm.group(1))
        pts = [(tx(x), ty(y)) for x, y in points]

        fill = re.search(r'fill="([^"]+)"', attrs)
        stroke = re.search(r'stroke="([^"]+)"', attrs)
        fill_color = parse_color(fill.group(1)) if fill else None
        stroke_color = parse_color(stroke.group(1)) if stroke else None

        if fill_color and stroke_color is None:
            # The egg: a closed filled outline over the nest.
            if len(pts) >= 3:
                draw.polygon(pts, fill=fill_color)
            continue

        if stroke_color and len(pts) >= 2:
            # Birdhouse frame and nest twigs. joint="curve" rounds the
            # corners (linejoin=round); end circles add the linecap=round.
            width = float(ts("1"))
            sw = re.search(r'stroke-width="([^"]+)"', attrs)
            if sw:
                width = ts(sw.group(1))
            draw.line(pts, fill=stroke_color, width=width, joint="curve")
            radius = width / 2.0
            for x, y in (pts[0], pts[-1]):
                draw.ellipse(
                    [x - radius, y - radius, x + radius, y + radius],
                    fill=stroke_color,
                )

    return img.resize((px, px), Image.LANCZOS)


def adaptive_foreground(svg: str, px: int) -> Image.Image:
    """Render the white artwork scaled into the adaptive safe zone."""
    logo = render_svg(svg, px, include_background=False)
    bbox = logo.getchannel("A").getbbox()
    if not bbox:
        return logo
    width, height = bbox[2] - bbox[0], bbox[3] - bbox[1]
    target = ADAPTIVE_SAFE_FRACTION * px
    scale = target / max(width, height)
    new_size = (max(1, round(width * scale)), max(1, round(height * scale)))
    art = logo.crop(bbox).resize(new_size, Image.LANCZOS)

    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    out.paste(art, ((px - new_size[0]) // 2, (px - new_size[1]) // 2), art)
    return out


def main() -> None:
    with open(FAVICON, encoding="utf-8") as f:
        svg = f.read()

    render_svg(svg, IOS_SIZE).save(IOS_ICON)
    print(f"Wrote {os.path.abspath(IOS_ICON)}")

    for density, legacy_px in LEGACY_SIZES.items():
        mipmap_dir = os.path.join(ANDROID_RES, f"mipmap-{density}")
        for name in ("ic_launcher", "ic_launcher_round"):
            path = os.path.join(mipmap_dir, f"{name}.png")
            render_svg(svg, legacy_px).save(path)
            print(f"Wrote {os.path.abspath(path)}")
        path = os.path.join(mipmap_dir, "ic_launcher_foreground.png")
        adaptive_foreground(svg, FOREGROUND_SIZES[density]).save(path)
        print(f"Wrote {os.path.abspath(path)}")

    for density, px in NOTIFICATION_SIZES.items():
        # Directly under res/, not res/drawable/: the resource directory name
        # carries the type and the density qualifier, so nesting it one level
        # deeper produces a directory AAPT2 silently ignores.
        drawable_dir = os.path.join(ANDROID_RES, f"drawable-{density}")
        os.makedirs(drawable_dir, exist_ok=True)
        path = os.path.join(drawable_dir, "ic_stat_memonest.png")
        # A status bar icon is a silhouette, so the art is inset rather than
        # bled to the edges: Android masks it to a circle or a squircle, and
        # edge-to-edge art would be clipped away to nothing.
        render_svg(svg, px, include_background=False, inset_fraction=0.16).save(
            path
        )
        print(f"Wrote {os.path.abspath(path)}")


if __name__ == "__main__":
    main()
