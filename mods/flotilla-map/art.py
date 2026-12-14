"""Builds every sprite the star map draws. Run: python3 art.py
Edit the grids and settings here, not the SVGs.

Hand-drawn sprites (ships, station, TAD-OHW) start as small letter grids.
Each is doubled with Scale2x, which rounds off stair-step edges instead of
just fattening pixels, then lit: lighter along top edges, darker underneath,
with a thin dark outline. Planets, L1LY, the Lattice and the nebula are
drawn procedurally with ordered (Bayer) dithering between shade levels."""
import math
import random
import os

os.chdir(os.path.dirname(os.path.abspath(__file__)))

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
OUTLINE = "#05071a"


# ---- color -------------------------------------------------------------

def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def hexc(c):
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(v))) for v in c)


def mix(a, b, t):
    A, B = rgb(a), rgb(b)
    return hexc([A[i] + (B[i] - A[i]) * t for i in range(3)])


def lighten(c, t):
    return mix(c, "#ffffff", t)


def darken(c, t):
    return mix(c, "#000000", t)


def dither(x, y):
    return (BAYER[y % 4][x % 4] + 0.5) / 16


# ---- noise -------------------------------------------------------------

def hash2(ix, iy, seed):
    n = (ix * 374761393 + iy * 668265263 + seed * 982451653) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return (n ^ (n >> 16)) / 0xFFFFFFFF


def vnoise(x, y, seed):
    ix, iy = math.floor(x), math.floor(y)
    fx, fy = x - ix, y - iy
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = hash2(ix, iy, seed), hash2(ix + 1, iy, seed)
    c, d = hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed)
    top, bottom = a + (b - a) * sx, c + (d - c) * sx
    return top + (bottom - top) * sy


def fbm(x, y, seed, octaves=4):
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total += amp * vnoise(x * 2 ** o, y * 2 ** o, seed + o)
        norm += amp
        amp *= 0.5
    return total / norm


# ---- output ------------------------------------------------------------

def write(name, pixels, width, height):
    """pixels maps (x, y) to (color, opacity). Same-colored runs in a row
    become one rect, which keeps the detailed sprites small."""
    rects = []
    for y in range(height):
        x = 0
        while x < width:
            p = pixels.get((x, y))
            if not p:
                x += 1
                continue
            run = 1
            while pixels.get((x + run, y)) == p:
                run += 1
            color, opacity = p
            alpha = "" if opacity >= 1 else f' opacity="{opacity:.2f}"'
            rects.append(f'<rect x="{x}" y="{y}" width="{run}" height="1" fill="{color}"{alpha}/>')
            x += run
    with open(f"{name}.svg", "w") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" shape-rendering="crispEdges">\n  '
                + "\n  ".join(rects) + "\n</svg>\n")
    print(f"wrote {name}.svg {width}x{height}")


# ---- hand-drawn sprites --------------------------------------------------

def scale2x(grid):
    h, w = len(grid), len(grid[0])

    def at(x, y):
        return grid[y][x] if 0 <= x < w and 0 <= y < h else "."

    out = [[None] * (w * 2) for _ in range(h * 2)]
    for y in range(h):
        for x in range(w):
            p, a, b, c, d = at(x, y), at(x, y - 1), at(x + 1, y), at(x - 1, y), at(x, y + 1)
            out[2 * y][2 * x] = a if c == a and c != d and a != b else p
            out[2 * y][2 * x + 1] = b if a == b and a != c and b != d else p
            out[2 * y + 1][2 * x] = c if d == c and d != b and c != a else p
            out[2 * y + 1][2 * x + 1] = d if b == d and b != a and d != c else p
    return ["".join(row) for row in out]


def rotated(grid, degrees):
    """Samples backwards from each output pixel (nearest neighbor), so the
    pixels stay hard-edged."""
    a = math.radians(degrees)
    h, w = len(grid), len(grid[0])
    cx, cy = w / 2, h / 2
    corners = [(-cx, -cy), (cx, -cy), (cx, cy), (-cx, cy)]
    xs = [x * math.cos(a) - y * math.sin(a) for x, y in corners]
    ys = [x * math.sin(a) + y * math.cos(a) for x, y in corners]
    ow, oh = math.ceil(max(xs) - min(xs)), math.ceil(max(ys) - min(ys))
    out = []
    for oy in range(oh):
        row = ""
        for ox in range(ow):
            dx, dy = ox + 0.5 - ow / 2, oy + 0.5 - oh / 2
            sx = dx * math.cos(-a) - dy * math.sin(-a) + cx
            sy = dx * math.sin(-a) + dy * math.cos(-a) + cy
            ix, iy = int(sx), int(sy)
            row += grid[iy][ix] if 0 <= ix < w and 0 <= iy < h else "."
        out.append(row)
    return out


def lit(name, grid, palette, flat="", marks=()):
    """Doubles the grid, lights it from above, outlines it, and writes it
    with a one-pixel margin for the outline. Letters in `flat` (lights,
    eyes) keep their exact color. `marks` are (x, y, letter) pixels set after
    doubling, for details Scale2x would smooth away, like an eye's sparkle."""
    hi = scale2x(grid)
    if marks:
        rows = [list(row) for row in hi]
        for x, y, letter in marks:
            rows[y][x] = letter
        hi = ["".join(row) for row in rows]
    h, w = len(hi), len(hi[0])

    def filled(x, y):
        return 0 <= x < w and 0 <= y < h and hi[y][x] != "."

    pixels = {}
    for cy in range(h + 2):
        for cx in range(w + 2):
            x, y = cx - 1, cy - 1
            if not filled(x, y):
                if any(filled(x + dx, y + dy) for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))):
                    pixels[(cx, cy)] = (OUTLINE, 0.9)
                continue
            c = hi[y][x]
            color = palette[c]
            if c not in flat:
                if not filled(x, y - 1):
                    color = lighten(color, 0.24)
                elif not filled(x, y + 1) or not filled(x, y + 2):
                    color = darken(color, 0.3)
                elif not filled(x - 1, y):
                    color = lighten(color, 0.1)
                elif not filled(x + 1, y):
                    color = darken(color, 0.16)
            pixels[(cx, cy)] = (color, 1)
    write(name, pixels, w + 2, h + 2)


# Dart-class probe, facing right: a needle nose, swept fins above and below,
# and twin engine pods at the back. F fins, W hull, G hull shade, D seams,
# N canopy, n canopy glint, L running lights (engine glow and a hull strip).
SHIP = [
    "...FFFF.....................",
    "....FGGGF...................",
    "LL...FGGGWWWWD..............",
    "LLFFWWWWWWWWWWWWWNNn........",
    "..FWWDWLLLWWWDWWWWWWWWWWWn..",
    "..FGGDGGGGGGGDGGGGGGGGGGDD..",
    "LLFFGGGGGGGGGGGGGDDD........",
    "LL...FGGGGGGGD..............",
    "....FGGGF...................",
    "...FFFF.....................",
]
# Lance-class (Codex), facing right: long and needle-thin, with small canards
# fore and aft and a lit spine down its length.
LANCE = [
    "............................",
    "...........FF...............",
    "LL........FGGF..............",
    "LLDGGGGGGGWWWWWWWWWWWNNn....",
    "LLDWWWDWLLLLLLWWWWWWWWWWWWn.",
    "LLDGGGDGGGGGGGGGGGGGGGGGDD..",
    "LLDGGGGGGGGGGGGGGGGDD.......",
    "LL........FGGF..............",
    "...........FF...............",
    "............................",
]

# Skiff-class (any other agent), facing right: short and broad, with a blunt
# nose and two big engines stacked at the back.
SKIFF = [
    "......FFFF..................",
    "LLL..FGGGGF.................",
    "LLLFFGGGGGGWWWD.............",
    "....FWWWWWWWWWWWNNn.........",
    "....FWWDWLLWWDWWWWWWn.......",
    "....FGGDGGGGGDGGGGGGD.......",
    "....FGGGGGGGGGGGGDD.........",
    "LLLFFGGGGGGGGD..............",
    "LLL..FGGGGF.................",
    "......FFFF..................",
]
for name, grid in (("LANCE", LANCE), ("SKIFF", SKIFF)):
    assert len(grid) == 10 and all(len(row) == 28 for row in grid), name

SHIP_PAL = {"F": "#7a8099", "W": "#d9dbe6", "G": "#9aa0b8", "D": "#4a5070", "N": "#2a2f45", "n": "#7fd3ff"}
SHIP_LIGHTS = {"flight": "#5ff2e8", "alert": "#ff4f6e", "delivered": "#6bff8f", "docked": "#3b4675"}
# A departing ship heads off in any direction, so it is drawn turned every
# 30 degrees (clockwise on screen) with its engines lit.
DEPART_LIGHT = "#a6fff8"
DEPART_HEADINGS = range(0, 360, 30)

STATION = [
    "........AA........",
    "........DD........",
    "....RRRRRRRRRR....",
    "..RR..........RR..",
    ".R....WWWWWW....R.",
    "R....WWGGGGWW....R",
    "R...WWGYNNYGWW...R",
    "R...WWGNYYNGWW...R",
    "R....WWGGGGWW....R",
    ".R....WWWWWW....R.",
    "..RR..........RR..",
    "....RRRRRRRRRR....",
    "........DD........",
    "........DD........",
]

HALL = [
    "..............AA..............",
    "..............DD..............",
    "...........WWWWWWWW...........",
    ".........WWHHWWWWWWWW.........",
    "........WWHWWWWWWWWWWW........",
    ".......WWWWWWWWWWWWWWWW.......",
    "..RRRRRRRRRRRRRRRRRRRRRRRRRR..",
    ".RGGGGGGGGGGGGGGGGGGGGGGGGGGR.",
    "RGGYGGYGGYGGYGGYGGYGGYGGYGGYGR",
    ".RGGGGGGGGGGGGGGGGGGGGGGGGGGR.",
    "..RRRRRRRRRRRRRRRRRRRRRRRRRR..",
    "......DDDDDDDDDDDDDDDDDD......",
    "........NNNNNNNNNNNNNN........",
    "..........NNNNNNNNNN..........",
    "............DDDDDD............",
    "..............AA..............",
]
# A cargo crate: an amber box with cross bracing, one per few changed files.
CRATE = [
    "DDDDDDDD",
    "DWGGGGWD",
    "DGWGGWGD",
    "DGGWWGGD",
    "DGWGGWGD",
    "DDDDDDDD",
]
CRATE_PAL = {"D": "#7a5a2a", "W": "#ffd98a", "G": "#c9963a"}

BUILDING_PAL = {"R": "#7a8099", "W": "#d9dbe6", "G": "#9aa0b8", "D": "#4a5070", "N": "#2a2f45",
                "Y": "#ffc04d", "A": "#5ff2e8", "H": "#ffffff"}

# TAD-OHW: L1LY's ship computer, a frog who runs the radio. A wide flat
# head with his eyes up on domes, a long deadpan mouth and a pale jaw; a
# one-sided headset, an ear cup on his left with a mic boom whose tip (B)
# lights in the mood's color; orange work coveralls with a collar, zip, chest
# pocket and belt, his arms hanging straight at his sides (Q marks the seam)
# with his hands at his hips. e/f mark his left and right eyes.
TAD = [
    "..HHH......HHH..",
    ".GeeeG....GfffG.",
    ".GeeeGGGGGGfffG.",
    "GGeeeGGGGGGfffGG",
    "KKGGGGGGGGGGGGGG",
    "KkkkkBGGGGGGGGGG",
    "KKGGGMMMMMMMGGGG",
    ".GLLLLLLLLLLLLG.",
    "...GLLLLLLLLG...",
    "....ccOOOOcc....",
    "...OOOOzzOOOO...",
    "..OOOOOzzOOOOO..",
    "..OQOQQzzOOOQO..",
    "..OQOQQzzOOOQO..",
    "..OQOOOzzOOOQO..",
    "..GQOOOzzOOOQG..",
    "..GDDDDDDDDDDG..",
    "....OOOOOOOO....",
    "....OOO..OOO....",
    "....OOO..OOO....",
    "...GGGG..GGGG...",
    "..GGGGG..GGGGG..",
]
TAD_PAL = {"G": "#5fae4a", "H": "#9ad870", "M": "#1e2e1a", "R": "#7a2a30", "L": "#e4e4a8",
             "O": "#d98a3a", "z": "#8a5420", "Q": "#b06a28", "D": "#5a3a1a", "K": "#262d55", "k": "#6a7ac0",
             "Y": "#e8c44a", "P": "#14101c", "W": "#fffbe6", "c": "#f0e6c8"}
# Per mood: both eyes (3 rows of 3), the mic light, and whether the mouth is
# open. Frog pupils are horizontal slits.
# Moods whose single pupil cell grows from 2x2 to 3x3 after doubling, so a
# half-lidded eye still shows a full pupil.
BIG_PUPILS = {"calm"}

TAD_MOODS = {
    # Calm: lids half down over a centered pupil, a sleepy version of alert's
    # wide-open eyes.
    "calm": (["GGG", "YPY", "YYY"], "#5ff2e8", False),
    "busy": (["YYY", "YPP", "YYY"], "#ffc04d", False),
    "alert": (["YYY", "YPY", "YYY"], "#ff4f6e", True),
    "happy": (["GMG", "MGM", "GGG"], "#6bff8f", False),
}
# Idle frames: a mood's mouth and mic light with other eyes. A blink drops
# the lid to the middle of the eye, sleep drops it to the bottom, and a
# glance moves the pupil to one side.
TAD_IDLE = {
    "calm-blink": ("calm", ["GGG", "MMM", "GGG"]),
    "busy-blink": ("busy", ["GGG", "MMM", "GGG"]),
    "alert-blink": ("alert", ["GGG", "MMM", "GGG"]),
    "calm-left": ("calm", ["GGG", "PYY", "YYY"]),
    "calm-right": ("calm", ["GGG", "YYP", "YYY"]),
    "calm-sleep": ("calm", ["GGG", "GGG", "MMM"]),
}


# ---- procedural art -----------------------------------------------------

LIGHT = (-0.55, -0.6, 0.58)
LIGHT_NORM = math.sqrt(sum(v * v for v in LIGHT))


def sphere_pixel(nx, ny, bands, seed, x, y):
    """One pixel of a banded sphere lit from the upper left, with dithered
    steps between four shade levels and a glow along the lit rim."""
    nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
    lambert = max(0.0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / LIGHT_NORM)
    wobble = 0.45 * math.sin(nx * 5 + ny * 2 + seed) + 0.6 * (fbm(nx * 3 + 5, ny * 3, seed) - 0.5)
    band = bands[int(((ny + 1) / 2) * len(bands) + wobble) % len(bands)]
    levels = [darken(band, 0.68), darken(band, 0.4), band, lighten(band, 0.2)]
    color = levels[max(0, min(3, int(lambert * 3.3 + (dither(x, y) - 0.5) * 0.9)))]
    if nz < 0.28 and lambert > 0.35:
        color = lighten(color, 0.3)
    return color


def planet(name, size, bands, seed, ring=None, tilt=-0.28):
    """A shaded planet, optionally inside a tilted ring with a gap. The ring's
    back half is drawn first and its front half last, so it passes behind the
    disc."""
    r = size / 2
    width, height = (int(size * 2.3), int(size * 1.6)) if ring else (size, size)
    cx, cy = width / 2, height / 2
    rx, ry = size * 1.05, size * 0.3
    cos_t, sin_t = math.cos(tilt), math.sin(tilt)
    back, disc, front = {}, {}, {}
    for y in range(height):
        for x in range(width):
            dx, dy = x + 0.5 - cx, y + 0.5 - cy
            if dx * dx + dy * dy <= r * r:
                disc[(x, y)] = (sphere_pixel(dx / r, dy / r, bands, seed, x, y), 1)
            if not ring:
                continue
            u = dx * cos_t + dy * sin_t
            v = -dx * sin_t + dy * cos_t
            e = (u / rx) ** 2 + (v / ry) ** 2
            if 0.6 < e < 1.0 and not 0.78 < e < 0.83:
                base = ring[0] if e < 0.78 else ring[1]
                light = 0.5 - u / (2 * rx) + (dither(x, y) - 0.5) * 0.5
                color = lighten(base, 0.18) if light > 0.62 else darken(base, 0.3) if light < 0.3 else base
                (front if v > 0 else back)[(x, y)] = (color, 0.95)
    write(name, {**back, **disc, **front}, width, height)


def lattice(name, size=88):
    """The Lattice: a ring of mirror panels being built around a red dwarf.
    The ring is tilted toward you and split into segments; some are still
    bare frame. A thinner scaffold ring crosses it at another angle. Back
    halves draw first and front halves last, so both pass behind the star."""
    c = size / 2
    back, star, front = {}, {}, {}
    for y in range(size):
        for x in range(size):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            d = math.hypot(dx, dy)
            if d < 6:
                star[(x, y)] = ("#ffe6c0" if d < 3.5 else "#ff9a5c", 1)
            elif d < 9 and dither(x, y) < (9 - d) / 3:
                star[(x, y)] = ("#ff7a5c", 1)
            elif d < 18 and dither(x, y) < (18 - d) / 14:
                star[(x, y)] = ("#e0573c", 0.35)
            for tilt, rx, ry, inner, segments, seed, scaffold in (
                    (-0.32, 42, 19, 0.6, 18, 13, False), (0.62, 33, 11, 0.78, 12, 17, True)):
                u = dx * math.cos(tilt) + dy * math.sin(tilt)
                v = -dx * math.sin(tilt) + dy * math.cos(tilt)
                e = (u / rx) ** 2 + (v / ry) ** 2
                if not inner < e < 1.0:
                    continue
                angle = (math.atan2(v / ry, u / rx) / (2 * math.pi)) % 1 * segments
                seg, frac = int(angle), angle % 1
                strut = frac < 0.12 or e < inner + 0.05 or e > 0.94
                built = not scaffold and hash2(seg, 0, seed) < 0.75
                if strut:
                    color = "#7a8099" if v < 0 else "#4a5070"
                elif built:
                    # Panels facing the star's side catch its light.
                    light = 0.55 - u / (2 * rx) + (dither(x, y) - 0.5) * 0.4
                    panel = "#d9b45a" if hash2(seg, 1, seed) < 0.6 else "#b8c4e0"
                    color = lighten(panel, 0.3) if light > 0.75 else panel if light > 0.4 else darken(panel, 0.4)
                else:
                    continue
                (front if v > 0 else back)[(x, y)] = (color, 1)
    pixels = {**back, **star, **front}
    # Work lights on the unfinished segments.
    for lx, ly in ((-0.62, -0.28), (0.7, 0.2), (0.15, 0.4)):
        pixels[(int(c + lx * 40), int(c + ly * 30))] = ("#5ff2e8", 1)
    write(name, pixels, size, size)


def nebula(name, width=200, height=100):
    """A soft dithered cloud behind the map, faded out toward its edges."""
    pixels = {}
    for y in range(height):
        for x in range(width):
            edge = min(x, width - x, y * 2, (height - y) * 2) / (width * 0.25)
            n = fbm(x / 34, y / 22, 3) * min(1.0, edge)
            if n > 0.32 + dither(x, y) * 0.18:
                tint = fbm(x / 50 + 9, y / 40, 11)
                color = mix("#5a2a8a", "#1f6a7a", tint) if n < 0.5 else mix("#9a3a8a", "#3fb4c4", tint)
                pixels[(x, y)] = (color, round(0.1 + (n - 0.32) * 0.5, 2))
    write(name, pixels, width, height)


def outlined(pixels, width, height):
    """Adds a one-pixel margin and a dark outline around filled pixels."""
    out = {(x + 1, y + 1): p for (x, y), p in pixels.items()}
    for cy in range(height + 2):
        for cx in range(width + 2):
            if (cx, cy) in out:
                continue
            if any((cx + dx - 1, cy + dy - 1) in pixels for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0))):
                out[(cx, cy)] = (OUTLINE, 0.9)
    return out, width + 2, height + 2


def lilypad(name, width=96, height=40):
    """L1LY, a seed ship: a glass greenhouse dome at the bow, a habitat
    drum ringed with lit decks, a long cargo truss hung with seed pods, and
    three engine bells glowing at the stern."""
    pixels = {}
    my = height / 2
    # The habitat drum: a cylinder lit from above, with rows of lit windows
    # and a raised rim at each end.
    d0, d1, dr = 24, 56, 12
    for x in range(d0, d1):
        rim = x < d0 + 3 or x >= d1 - 3
        half = dr + (2 if rim else 0)
        for y in range(int(my - half), int(my + half)):
            v = (y + 0.5 - my) / half
            light = 1 - (v + 0.6) * 0.7 + (dither(x, y) - 0.5) * 0.12
            base = "#9aa0b8" if rim else "#c4c8d4"
            color = lighten(base, 0.2) if light > 1.05 else base if light > 0.6 else darken(base, 0.28) if light > 0.25 else darken(base, 0.5)
            if not rim and x % 4 == 1 and abs(v) < 0.8 and (y - int(my)) % 4 == 0:
                color = "#ffc04d" if hash2(x, y, 5) < 0.75 else "#3b4675"
            if not rim and (x - d0) % 8 == 0:
                color = darken(color, 0.25)
            pixels[(x, y)] = (color, 1)
    # The greenhouse dome at the bow: glass over a dithered garden.
    gx, gr = 18, 11
    for y in range(height):
        for x in range(4, d0 + 1):
            dx, dy = x + 0.5 - gx, (y + 0.5 - my) * 1.05
            d = math.hypot(dx, dy)
            if d > gr or (dx > 0 and x >= d0):
                continue
            if d > gr - 1.2:
                color = "#a6c8ff"
            elif dy > gr * 0.1 or fbm(x / 3, y / 3, 41) > 0.55 - dy / gr * 0.3:
                color = "#6bff8f" if fbm(x / 2, y / 2, 43) > 0.55 else "#2f9a5a" if dither(x, y) < 0.6 else "#1f6a46"
            else:
                color = "#14304a"
            # A glint on the glass toward the light.
            if -0.7 < (dx + dy) / gr < -0.45 and dx < 0 and dy < 0 and d > gr * 0.5:
                color = "#e8f4ff"
            pixels[(x, y)] = (color, 1)
    # The cargo truss: two rails with cross braces, seed pods above and below.
    top, bottom = int(my) - 2, int(my) + 1
    for x in range(d1, width - 12):
        for y in range(top, bottom + 1):
            if y in (top, bottom) or (x - d1) % 5 == 0:
                pixels[(x, y)] = ("#b8bcc8" if y == top else "#4a5070" if y == bottom else "#8a90a6", 1)
        if (x - d1) % 7 in (2, 3, 4, 5) and x < width - 15:
            pod = "#3cbcb4" if ((x - d1) // 7) % 2 else "#e0573c"
            for y in list(range(top - 5, top)) + list(range(bottom + 1, bottom + 6)):
                edge = y in (top - 5, bottom + 5) or (x - d1) % 7 in (2, 5)
                pixels[(x, y)] = (darken(pod, 0.3) if edge else lighten(pod, 0.15) if y in (top - 4, bottom + 1) else pod, 1)
    # The engine block and three bells, each with a glow.
    for x in range(width - 12, width - 6):
        for y in range(int(my) - 8, int(my) + 8):
            pixels[(x, y)] = ("#c4c8d4" if y == int(my) - 8 else "#4a5070" if y == int(my) + 7 else "#9aa0b8", 1)
    for bell in (-5, 0, 5):
        cy = int(my) + bell
        for i, x in enumerate(range(width - 6, width - 2)):
            for y in range(cy - 1 - i // 2, cy + 2 + i // 2):
                pixels[(x, y)] = ("#6a7090" if y in (cy - 1 - i // 2, cy + 1 + i // 2) else "#2a2f45", 1)
        for y in range(cy - 2, cy + 3):
            pixels[(width - 2, y)] = ("#5ff2e8", 1)
            if y % 2 == 0:
                pixels[(width - 1, y)] = ("#a6fff8", 0.8)
    # A docking light at the tip of the dome.
    pixels[(gx - gr, int(my))] = ("#ffc04d", 1)
    out, w, h = outlined(pixels, width, height)
    write(name, out, w, h)


def asteroid(name, size, seed):
    """A lumpy, cratered rock: a lit sphere whose edge is pushed in and out
    by noise."""
    c = size / 2
    pixels = {}
    for y in range(size):
        for x in range(size):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            angle = math.atan2(dy, dx)
            edge = c * (0.5 + 0.55 * fbm(math.cos(angle) * 2.2 + 3, math.sin(angle) * 2.2, seed))
            if math.hypot(dx, dy) > edge:
                continue
            nx, ny = dx / edge, dy / edge
            nz = math.sqrt(max(0.0, 1 - nx * nx - ny * ny))
            lambert = max(0.0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / LIGHT_NORM)
            rock = mix("#5a5466", "#8a8296", fbm(x / 3, y / 3, seed + 9))
            levels = [darken(rock, 0.65), darken(rock, 0.35), rock, lighten(rock, 0.2)]
            pixels[(x, y)] = (levels[max(0, min(3, int(lambert * 3.3 + (dither(x, y) - 0.5) * 0.9)))], 1)
    out, w, h = outlined(pixels, size, size)
    write(name, out, w, h)


def comet(name, heading_right, length=30, height=9):
    """A bright head trailing a dithered tail that fades away behind it."""
    pixels = {}
    cy = height / 2
    head = length - 4 if heading_right else 3
    for y in range(height):
        for x in range(length):
            behind = (head - x) if heading_right else (x - head)
            spread = 0.6 + behind * 0.12
            d = abs(y + 0.5 - cy)
            if behind < -2.5 or d > spread:
                continue
            if behind <= 2.5 and math.hypot(x + 0.5 - head - 0.5, y + 0.5 - cy) < 2.2:
                pixels[(x, y)] = ("#ffffff" if math.hypot(x - head, y + 0.5 - cy) < 1.2 else "#c8f4ff", 1)
                continue
            fade = 1 - behind / length
            if fade > 0 and dither(x, y) < fade * (1 - d / (spread + 0.01)) * 1.3:
                pixels[(x, y)] = (mix("#3f6aa8", "#a6e8ff", fade), round(0.3 + 0.6 * fade, 2))
    write(name, pixels, length, height)


DRONE = [
    "....AA....",
    "..WWWWWW..",
    ".GGGGGGGG.",
    "RRLRRLRRLR",
    ".DDDDDDDD.",
]


# A helper's escort probe: a tiny cousin of the Dart hull.
ESCORT = [
    "FF.......",
    "LFWWD....",
    ".FWWWWWNn",
    "LFGGD....",
    "FF.......",
]
ESCORT_LIGHTS = {"working": "#ffc04d", "idle": "#5ff2e8", "done": "#6bff8f", "blocked": "#ff4f6e"}


def burst(name, size, core, glow, rays=True):
    """A small light burst: a bright core, a dithered glow, and four rays."""
    c = (size - 1) / 2
    pixels = {}
    for y in range(size):
        for x in range(size):
            d = math.hypot(x - c, y - c)
            on_ray = rays and (abs(x - c) < 0.6 or abs(y - c) < 0.6) and d < c + 0.5
            if d < size * 0.12:
                pixels[(x, y)] = ("#ffffff", 1)
            elif d < size * 0.24:
                pixels[(x, y)] = (core, 1)
            elif on_ray:
                pixels[(x, y)] = (core, round(max(0.25, 1 - d / (c + 1)), 2))
            elif d < size * 0.45 and dither(x, y) < 1 - d / (size * 0.45):
                pixels[(x, y)] = (glow, 0.55)
    write(name, pixels, size, size)


def warp(name, degrees, size=64):
    """A warp streak for one heading: the head at the canvas center, the tail
    running back away from the heading, tapering and fading out. A white core
    sits inside a cyan glow, with a dithered haze at the edges."""
    a = math.radians(degrees)
    hx, hy = math.cos(a), math.sin(a)
    c = size / 2
    length = c - 1
    pixels = {}
    for y in range(size):
        for x in range(size):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            along = -(dx * hx + dy * hy)  # distance behind the head
            across = abs(-dx * hy + dy * hx)
            if along < -1.5 or along > length:
                continue
            t = max(0.0, along) / length  # 0 at the head, 1 at the tail
            width = 3.2 * (1 - t) + 0.6
            if across > width:
                continue
            core = across < width * 0.35
            strength = (1 - t) ** 1.4
            if core and t < 0.7:
                pixels[(x, y)] = ("#ffffff", round(min(1, 0.4 + strength), 2))
            elif across < width * 0.75:
                pixels[(x, y)] = ("#a6fff8", round(0.15 + 0.75 * strength, 2))
            elif dither(x, y) < strength:
                pixels[(x, y)] = ("#5ff2e8", round(0.1 + 0.4 * strength, 2))
    write(name, pixels, size, size)


def ring(name, size=32):
    """A thin shockwave ring, brightest on its leading edge."""
    c = (size - 1) / 2
    r = c - 1
    pixels = {}
    for y in range(size):
        for x in range(size):
            d = math.hypot(x - c, y - c)
            if abs(d - r) < 1.0:
                pixels[(x, y)] = ("#a6fff8", 0.9)
            elif abs(d - r + 1.8) < 0.9 and dither(x, y) < 0.6:
                pixels[(x, y)] = ("#5ff2e8", 0.45)
    write(name, pixels, size, size)


# ---- build -------------------------------------------------------------

for pose, light in SHIP_LIGHTS.items():
    lit(f"ship-{pose}", SHIP, {**SHIP_PAL, "L": light}, flat="Ln")
for heading in DEPART_HEADINGS:
    lit(f"ship-depart-{heading:03d}", rotated(SHIP, heading), {**SHIP_PAL, "L": DEPART_LIGHT}, flat="Ln")
for cls, grid in (("lance", LANCE), ("skiff", SKIFF)):
    for pose, light in SHIP_LIGHTS.items():
        lit(f"ship-{cls}-{pose}", grid, {**SHIP_PAL, "L": light}, flat="Ln")
    for heading in DEPART_HEADINGS:
        lit(f"ship-{cls}-depart-{heading:03d}", rotated(grid, heading), {**SHIP_PAL, "L": DEPART_LIGHT}, flat="Ln")

def sky(name, width, height, density=30):
    """The map's still starfield as one picture, so the scene draws one image
    instead of hundreds of star elements. Same spacing, shapes and tints as
    the live stars: dots, small pluses and sparkles, mostly in the theme's
    dim blue with a few blue-white and warm ones."""
    shapes = {
        "dot": [(0, 0), (1, 0), (0, 1), (1, 1)],
        "plus": [(2, 0), (2, 1), (0, 2), (1, 2), (2, 2), (3, 2), (4, 2), (2, 3), (2, 4)],
        "spark": [(0, 0), (4, 0), (1, 1), (3, 1), (2, 2), (1, 3), (3, 3), (0, 4), (4, 4)],
    }
    glyphs = ["dot", "dot", "plus", "dot", "spark", "dot"]
    tints = ["#5d6a9e", "#5d6a9e", "#a6c8ff", "#5d6a9e", "#ffe6a8", "#5d6a9e", "#ffffff"]
    count = (width * height) // (density * 60)
    # One path per tint, each pixel a 1x1 square, keeps the file small.
    paths = {}
    # A seeded generator: the same sky on every build, with no streaks.
    rng = random.Random(7)
    for i in range(count):
        x = rng.randrange(width - 5)
        y = rng.randrange(height - 5)
        cells = paths.setdefault(tints[i % len(tints)], [])
        for dx, dy in shapes[glyphs[i % len(glyphs)]]:
            cells.append(f"M{x + dx} {y + dy}h1v1h-1z")
    with open(f"{name}.svg", "w") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" shape-rendering="crispEdges">\n')
        for color, cells in paths.items():
            f.write(f'<path fill="{color}" d="{"".join(cells)}"/>\n')
        f.write("</svg>\n")
    print(f"wrote {name}.svg {width}x{height} ({count} stars)")


lit("station", STATION, BUILDING_PAL, flat="AY")
sky("starfield", 2400, 1500)
# The antenna light shows the status of the sector's most recently changed
# chat, in the same colors as TAD-OHW's mic light.
STATION_LIGHTS = {"working": "#ffc04d", "blocked": "#ff4f6e", "done": "#6bff8f", "idle": "#5ff2e8"}
for status, light in STATION_LIGHTS.items():
    lit(f"station-{status}", STATION, {**BUILDING_PAL, "A": light}, flat="AY")
lit("crate", CRATE, CRATE_PAL)
lilypad("hall")

def tad(name, mood, eye):
    _, light, mouth_open = TAD_MOODS[mood]
    g = [list(row) for row in TAD]
    for i in range(3):
        g[1 + i][2:5] = list(eye[i])
        g[1 + i][11:14] = list(eye[i])
    if mouth_open:
        # The open mouth covers the line except its first pixel, so that one
        # goes back to skin.
        g[6][5] = "G"
        g[6][6:12] = list("RRRRRR")
        g[7][7:11] = list("RRRR")
    # A glint by the first pupil cell of each eye, set after doubling so
    # Scale2x keeps it.
    glints = []
    for x0 in (2, 11):
        cells = [(x, y) for y in range(1, 4) for x in range(x0, x0 + 3) if g[y][x] == "P"]
        if cells:
            x, y = cells[0]
            if mood in BIG_PUPILS:
                # The pupil grows toward the middle of the eye, so a pupil in
                # the eye's last column grows to the left.
                left = 2 * x - 1 if x == x0 + 2 else 2 * x
                glints += [(left + dx, 2 * y + dy, "P") for dy in range(3) for dx in range(3)]
                glints.append((left, 2 * y, "W"))
            else:
                glints.append((2 * x, 2 * y, "W"))
    lit(f"tad-{name}", ["".join(row) for row in g], {**TAD_PAL, "B": light}, flat="YPWBMRk", marks=glints)


for mood, (eye, _, _) in TAD_MOODS.items():
    tad(mood, mood, eye)
for name, (mood, eye) in TAD_IDLE.items():
    tad(name, mood, eye)

planet("planet-big", 52, ["#ff9ad5", "#e86fb8", "#ffb0de", "#c45a9e", "#e86fb8", "#ff9ad5", "#b24c8f"], 1)
planet("planet-moon", 18, ["#8fb0ff", "#5c8dff", "#8fb0ff", "#4a6fd0"], 2)
planet("planet-red", 12, ["#ff7a5c", "#e0573c", "#ff9a7c", "#c4432c"], 3)
planet("planet-gold", 36, ["#e8c46a", "#c9a24a", "#f0d890", "#b08838", "#e8c46a"], 4, ring=("#f3e6b8", "#c9b582"))
planet("planet-teal", 21, ["#5ff2e8", "#3cbcb4", "#8ff8f0", "#2a9a94"], 5, ring=("#bff8f4", "#7ab8bc"), tilt=0.22)
planet("planet-violet", 16, ["#c77dff", "#a45ae0", "#dfadff", "#8a44c4"], 6, ring=("#e8d0ff", "#a88ad0"), tilt=-0.4)
planet("planet-ice", 12, ["#e4f0ff", "#b8d4f4", "#e4f0ff"], 7, ring=("#ffffff", "#b4c8e8"), tilt=0.1)
lattice("lattice")
nebula("nebula")
asteroid("asteroid-a", 16, 31)
asteroid("asteroid-b", 11, 47)
lit("drone", DRONE, {**BUILDING_PAL, "L": "#ffc04d"}, flat="AL")
comet("comet-right", True)
comet("comet-left", False)

for pose, light in ESCORT_LIGHTS.items():
    lit(f"escort-{pose}", ESCORT, {**SHIP_PAL, "L": light}, flat="Ln")

# A helper running inside its agent's session: a little quad drone with a
# violet light, the same size as an escort so it orbits the same way.
AGENT_DRONE = [
    "D.......D",
    "GGWWWWWGG",
    ".GWnLnWG.",
    "D.GLLLG.D",
    "...D.D...",
]
assert len(AGENT_DRONE) == len(ESCORT) and all(len(row) == len(ESCORT[0]) for row in AGENT_DRONE)
lit("escort-agent", AGENT_DRONE, {**SHIP_PAL, "L": "#c77dff"}, flat="Ln")

# A review request's courier: an envelope with fins and a soft white-blue
# running light, the same size as an escort. E is the envelope's flap.
COURIER = [
    "F.DDDDDD.",
    "LFWEWWEW.",
    ".FWWEEWWN",
    "LFGGGGGGn",
    "F.DDDDDD.",
]
assert len(COURIER) == len(ESCORT) and all(len(row) == len(ESCORT[0]) for row in COURIER)
lit("courier", COURIER, {**SHIP_PAL, "E": "#5a6080", "L": "#cfe3ff"}, flat="Ln")
# A request that has waited over a day turns amber, over two days red: the
# hull takes on the color and the light burns in it.
for level, light in (("amber", "#ffc04d"), ("red", "#ff4f6e")):
    lit(f"courier-{level}", COURIER, {**SHIP_PAL, "W": mix("#d9dbe6", light, 0.55), "G": mix("#9aa0b8", light, 0.5),
                                       "E": mix("#5a6080", light, 0.45), "L": light}, flat="Ln")

burst("flash", 15, "#a6fff8", "#5ff2e8")
burst("flare", 13, "#ffd98a", "#ffc04d")

for heading in DEPART_HEADINGS:
    warp(f"warp-{heading:03d}", heading)
ring("ring")

# A collapsed sector: a small cousin of the station, with the same antenna
# light, and its docked ships as tiny hulls in a close orbit around it.
STATION_MINI = [
    "....AA....",
    "....DD....",
    "..RRRRRR..",
    ".R..WW..R.",
    "R..WGGW..R",
    "R..WYYW..R",
    ".R..WW..R.",
    "..RRRRRR..",
    "....DD....",
]
for status, light in STATION_LIGHTS.items():
    lit(f"station-mini-{status}", STATION_MINI, {**BUILDING_PAL, "A": light}, flat="AY")

SHIP_MINI = [
    "FF.....",
    "LFWWWNn",
    "FF.....",
]
for pose, light in SHIP_LIGHTS.items():
    lit(f"ship-mini-{pose}", SHIP_MINI, {**SHIP_PAL, "L": light}, flat="Ln")

# A shield around a ship while its agent runs a shell command: a cyan
# honeycomb in an oval, faint in the middle so the hull shows through and
# brighter toward the rim. shield-0 is the resting frame; shield-1 to
# shield-6 sweep a bright band across it, for the shimmer.
HONEYCOMB = [
    "###.....",
    "...#...#",
    "....###.",
    "...#...#",
]
SHIELD = {"w": 72, "h": 36, "frames": 6}


def shield(name, band=None, w=SHIELD["w"], h=SHIELD["h"]):
    cx, cy = (w - 1) / 2, (h - 1) / 2

    def inside(x, y):
        return math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) <= 1.0

    def lit(x, y):
        return band is not None and abs((x - band) + (y - cy) * 0.5) < 5

    pixels = {}
    for y in range(h):
        for x in range(w):
            if not inside(x, y):
                continue
            if not all(inside(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                pixels[(x, y)] = ("#a6fff8", 0.95 if lit(x, y) else 0.8)
            elif HONEYCOMB[(y + 1) % 4][(x + 2) % 8] == "#":
                rim = math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) ** 3
                strength = 0.1 + 0.5 * rim
                pixels[(x, y)] = ("#a6fff8", round(min(0.85, strength + 0.45), 2)) if lit(x, y) else ("#5ff2e8", round(strength, 2))
    write(name, pixels, w, h)


shield("shield-0")
for i in range(SHIELD["frames"]):
    shield(f"shield-{i + 1}", band=-8 + i * (SHIELD["w"] + 16) / (SHIELD["frames"] - 1))
