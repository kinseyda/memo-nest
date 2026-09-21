"""Generate the MemoNest favicon / app-icon SVGs.

Layout: a rounded-square birdhouse frame around an elliptical spiral
twig-nest with an egg resting in it. Tweak any constant below, then run:

    python scripts/generate_icon.py

Writes one SVG per entry in the VARIANTS table (white-on-black,
black-on-white, and a transparent currentColor variant for Tailwind
recoloring) into the directory of OUTPUT_PATH. Standard library only
(Python 3.9+).
"""

import math
import os
from typing import Optional

# --- Canvas ---------------------------------------------------------------
VIEWBOX = 1024.0

# --- Birdhouse frame ------------------------------------------------------
BIRDHOUSE_MARGIN_X = 128.0
BIRDHOUSE_MARGIN_Y = 64.0
BIRDHOUSE_WALL_HEIGHT = 512.0
BIRDHOUSE_EAVE_WIDTH = 64.0
BIRDHOUSE_ROOF_HEIGHT = 256.0
BIRDHOUSE_STROKE_WIDTH = 96.0

# --- Nest spiral ------------------------------------------------------------
# Ring spacing should comfortably exceed the stroke width, otherwise the
# revolutions blend into a solid blob instead of reading as a twig coil.
NEST_CX = 512.0
NEST_CY = 860.0
NEST_SPACING = 100.0  # radius growth per full revolution
NEST_TURNS = 3.5
NEST_ELLIPSE_RATIO = 0.4  # vertical squash factor; 1.0 = perfect circle
NEST_STROKE_WIDTH = 32.0
POINTS_PER_REVOLUTION = 60

# --- Egg ------------------------------------------------------------------
# Drawn with the universal egg equation (Narushin et al., Ann. N.Y. Acad.
# Sci. 2021) as a sampled polygon. Length runs vertically, pointed end up.
EGG_CX = 512.0
EGG_CY = 578.0  # center of the egg; lower half nestles into the nest
EGG_SIZE = 600.0  # L: egg length on screen
EGG_ROUNDNESS = 0.75  # B/L ratio of breadth to length (<= 1)
EGG_POINTINESS = 0.90  # D/B ratio of tip width at L/4 (0.5-1.0 realistic)
EGG_FLATTENING = 3.0  # n in w = (L - B)/2n; lower = flatter bottom
EGG_SEGMENTS = 120  # polygon sides used to approximate the egg

# --- Color variants ---------------------------------------------------------
# Each entry is (filename, stroke color, egg fill color, background color).
# The background being None leaves the canvas transparent. Use currentColor
# for the transparent variant so Tailwind text-* utilities can recolor it.
VARIANTS = [
    ("favicon-white-on-black.svg", "#ffffff", "#ffffff", "#000000"),
    ("favicon-black-on-white.svg", "#000000", "#000000", "#ffffff"),
    ("favicon.svg", "currentColor", "currentColor", None),
]

# --- Output ---------------------------------------------------------------
# Lives beside index.html so Vite serves it at /favicon.svg.
OUTPUT_PATH = os.path.join("frontend", "public", "favicon.svg")


def birdhouse_frame(stroke: str) -> str:
    """Two walls and a roof"""
    ret = ""
    # Left wall - vertical line from bottom left corner to top left corner of
    # the wall. Margin applies to the bottom and left.
    ret += f'<path d="M {BIRDHOUSE_MARGIN_X:.2f},{VIEWBOX - BIRDHOUSE_MARGIN_Y:.2f} '
    ret += f'L {BIRDHOUSE_MARGIN_X:.2f},{VIEWBOX - BIRDHOUSE_MARGIN_Y - BIRDHOUSE_WALL_HEIGHT:.2f}" '
    ret += f'fill="none" stroke="{stroke}" stroke-width="{BIRDHOUSE_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>\n'

    # Right wall - vertical line from bottom right corner to top right corner of
    # the wall. Margin applies to the bottom and right.
    ret += f'<path d="M {VIEWBOX - BIRDHOUSE_MARGIN_X:.2f},{VIEWBOX - BIRDHOUSE_MARGIN_Y:.2f} '
    ret += f'L {VIEWBOX - BIRDHOUSE_MARGIN_X:.2f},{VIEWBOX - BIRDHOUSE_MARGIN_Y - BIRDHOUSE_WALL_HEIGHT:.2f}" '
    ret += f'fill="none" stroke="{stroke}" stroke-width="{BIRDHOUSE_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>\n'

    # Roof left slope - diagonal line from roof peak (center top of viewbox) to
    # the x-coordinate of the left wall and the y-coordinate being the top left
    # subtract the roof height. The diagonal line extends beyond the wall corner
    # by the eave width, so the roof overhangs the walls.
    ret += f'<path d="M {VIEWBOX / 2:.2f},{BIRDHOUSE_MARGIN_Y:.2f} '
    ret += f'L {BIRDHOUSE_MARGIN_X - BIRDHOUSE_EAVE_WIDTH:.2f},{BIRDHOUSE_MARGIN_Y + BIRDHOUSE_ROOF_HEIGHT:.2f}" '
    ret += f'fill="none" stroke="{stroke}" stroke-width="{BIRDHOUSE_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>\n'

    # Roof right slope - diagonal line from roof peak (center top of viewbox) to
    # the x-coordinate of the right wall and the y-coordinate being the top
    # right subtract the roof height. The diagonal line extends beyond the wall
    # corner by the eave width, so the roof overhangs the walls.
    ret += f'<path d="M {VIEWBOX / 2:.2f},{BIRDHOUSE_MARGIN_Y:.2f} '
    ret += f'L {VIEWBOX - BIRDHOUSE_MARGIN_X + BIRDHOUSE_EAVE_WIDTH:.2f},{BIRDHOUSE_MARGIN_Y + BIRDHOUSE_ROOF_HEIGHT:.2f}" '
    ret += f'fill="none" stroke="{stroke}" stroke-width="{BIRDHOUSE_STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>\n'

    return ret


def spiral_path() -> str:
    """Elliptical Archimedean spiral, unwinding outward from the center."""
    points = []
    turns = float(NEST_TURNS)
    t_max = turns * 2.0 * math.pi
    count = int(turns * POINTS_PER_REVOLUTION)
    outer_radius = NEST_SPACING * turns
    for i in range(count + 1):
        t = t_max * i / count
        radius = outer_radius * i / count
        x = NEST_CX + radius * math.cos(t)
        y = NEST_CY + radius * math.sin(t) * NEST_ELLIPSE_RATIO
        points.append(f"{x:.2f},{y:.2f}")
    return "M " + " L ".join(points)


def egg_half_width(l: float, b: float, w: float, d: float, x: float) -> float:
    """Half-width at length-coordinate x, from the universal egg equation.

    The equation's coordinate space is flattened into a few packed constants
    (alpha..epsilon) that only depend on L, B, and w.
    """
    alpha = l * l + 4 * w * w
    beta = l * l + 2 * w * l + 4 * w * w
    gamma = l * l + 8 * w * l - 4 * w * w
    delta = 5.5 * l * l + 11 * l * w + 4 * w * w
    epsilon = 2 * l * w * w + l * l * w + l**3
    s3 = math.sqrt(3)

    baseline = (b / 2) * math.sqrt((l * l - 4 * x * x) / (8 * w * x + alpha))
    k = (math.sqrt(delta) * (s3 * b * l - 2 * d * math.sqrt(beta))) / (
        s3 * b * l * (math.sqrt(delta) - 2 * math.sqrt(beta))
    )
    ptip = math.sqrt(
        (l * (8 * w * x + alpha)) / (2 * (l - 2 * w) * x * x + gamma * x + epsilon)
    )
    return baseline / (1 - k * (1 - ptip))


def egg_path() -> str:
    """Egg outline as a polygon sampled along the universal egg equation.

    Length axis x runs from -L/2 (blunt end) to +L/2 (pointed end); the
    pointed end is drawn at the top. The blunt end is the endpoint that
    keeps its width longest, so point it down.
    """
    l = EGG_SIZE
    b = EGG_ROUNDNESS * l
    w = (l - b) / (2 * EGG_FLATTENING)
    d = EGG_POINTINESS * b

    def sample(x: float, side: float) -> tuple[float, float]:
        raw = egg_half_width(l, b, w, d, x)
        # x runs from -L/2 (pointed end) to +L/2 (blunt end); negate it so
        # the pointed end lands at the bottom of the canvas.
        sx = EGG_CX + side * raw
        sy = EGG_CY - x
        return sx, sy

    # Right edge runs tip -> blunt end; the left edge returns the other way.
    right = [sample(x, 1) for x in _linspace(-l / 2, l / 2, EGG_SEGMENTS)]
    left = [sample(x, -1) for x in _linspace(l / 2, -l / 2, EGG_SEGMENTS)]

    fmt = " ".join(f"{x:.2f},{y:.2f}" for x, y in right)
    fmt += " " + " ".join(f"{x:.2f},{y:.2f}" for x, y in left)
    return "M " + fmt + " Z"


def _linspace(start: float, stop: float, n: int) -> list[float]:
    """n + 1 evenly spaced samples from start to stop inclusive."""
    return [start + (stop - start) * i / n for i in range(n + 1)]


def build_svg(stroke: str, fill: str, background: Optional[str] = None) -> str:
    """Assemble the icon with the given stroke/fill colors and optionally a
    solid background rect. With background=None the canvas stays transparent."""
    bg = (
        f'<rect width="{VIEWBOX}" height="{VIEWBOX}" fill="{background}"/>\n'
        if background
        else ""
    )
    birdhouse = birdhouse_frame(stroke)
    nest = (
        f'<path d="{spiral_path()}" fill="none" stroke="{stroke}" '
        f'stroke-width="{NEST_STROKE_WIDTH}" stroke-linecap="round" '
        f'stroke-linejoin="round"/>'
    )
    egg = f'<path d="{egg_path()}" fill="{fill}"/>'
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'viewBox="0 0 {VIEWBOX} {VIEWBOX}">\n'
        f"  {bg}"
        f"  {birdhouse}\n"
        f"  {nest}\n"
        f"  {egg}\n"
        f"</svg>\n"
    )


def main() -> None:
    dir_name = os.path.dirname(OUTPUT_PATH)
    os.makedirs(dir_name, exist_ok=True)
    for filename, stroke, fill, background in VARIANTS:
        path = os.path.join(dir_name, filename)
        with open(path, "w", encoding="utf-8") as f:
            f.write(build_svg(stroke, fill, background))
        print(f"Wrote {os.path.abspath(path)}")


if __name__ == "__main__":
    main()
