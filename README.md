# Flotilla: an 8-bit space layout for Herdr

Every coding agent you run in Herdr becomes a Dart-class probe on a pixel star map. Probes fly while their agent works, flash red when one needs you, come home to L1LY, a seed ship at the center of the map, when they finish, and warp off on a survey when you close their tab. TAD-OHW, L1LY's ship computer (a deadpan frog in a radio headset and work coveralls), sits beside your terminal with a log of what changed and can say alerts out loud.

![Flotilla](layouts/flotilla.png)

## What you need

- The Herdr app.
- Optional: the GitHub CLI (`gh`), signed in, for pull request beacons over each sector.
- Optional: macOS, for TAD-OHW's voice (it uses the built-in `say` command).

## Install

1. Copy the files into your Herdr folder (`~/.config/herdr-app`, or `$HERDR_APP_HOME` if you set it):
   - `layouts/flotilla.json` and `layouts/flotilla.png` into `layouts/`
   - `themes/flotilla.json` into `themes/`
   - the `mods/flotilla-map` folder into `mods/`

   If you already have a layout, theme or mod with one of those names, rename the new one first.
2. Switch to it with `ctrl-shift-l`, or pick **Flotilla** in Settings > Look.
3. If the pixel font doesn't show, quit and reopen Herdr once. Herdr loads fonts from mod folders when it starts.

A short tour opens the first time. After that, the **?** in the top bar opens the field guide, which explains everything on the map and has the tour again.

## Settings

Everything is under Settings > Look while the layout is showing:

- **Terminal text**: a modern font in the terminals (default) or pixel text everywhere.
- **Scenery**: how strongly the nebula, planets, the Lattice and traffic show (low, medium or high).
- **Space traffic**: drifting asteroids, a patrol drone and the odd comet.
- **Reduced motion**: stops the ambient animation. Probes still move to show their status.
- **Mission tally**: today's finished missions in the top bar.
- **Flotilla sounds**: a chime for deliveries and a klaxon when an agent needs you. Herdr plays its own alert sounds too, so turn those off in Settings > Alerts if you only want one.
- **TAD-OHW's voice**: TAD-OHW says deliveries, alerts and pull request news out loud (macOS). A delivery comes with the agent's own recap, and coming back after a while gets a short spoken briefing.
- **TAD-OHW speaks after**: how long a task must run before he says it finished or needs you, from every task up to 30 minutes (default 5).
- **Demo fleet**: a made-up fleet that cycles through every status, for a look around without running agents.
- **Busy demo fleet**: with Demo fleet on, a crowded day of 8 sectors and 23 ships.

## Uninstall

Switch to another layout with `ctrl-shift-l`, then delete the files you copied.

## Changing the art and sounds

The sprites are generated. Edit the grids and colors in `mods/flotilla-map/art.py` and run `python3 mods/flotilla-map/art.py`. The sounds come from `mods/flotilla-map/chime.py`, which needs `lame` to write MP3s.

## Credits

The art, names and characters are original to this layout. The pixel font is PxPlus IBM VGA 8x16 from VileR's Ultimate Oldschool PC Font Pack, under CC BY-SA 4.0 (see `mods/flotilla-map/fonts/LICENSE-PxPlus.txt`).

Flotilla's code and art are under the MIT license (see `LICENSE`). The font keeps its own license.
