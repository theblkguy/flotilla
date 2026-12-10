# Flotilla

An 8-bit space layout where every coding agent is a probe ship on a pixel star map. Ships fly while their agent works, flash red when one needs you, come home to L1LY, a seed ship on the right of the map, when they deliver, and warp off on a mission when you close their tab. Beside the terminal sits TAD-OHW, a frog in a flight suit, who logs what changes, reports on any ship, briefs you on what happened while you were away and can say it out loud.

![Flotilla](preview.png)

## What you see

Everything uses the pixel font PxPlus IBM VGA 8x16 at 16px on a deep-space palette (`themes/flotilla.json`): canvas and chrome `#05071a`, surface `#0e1430`, border `#1f2b5c`, text `#d6e2ff`, muted `#9aa8d6`, dim `#5d6a9e`, accent `#5ff2e8`. Status colors only ever mean an agent's status: working `#ffc04d`, blocked `#ff4f6e`, done `#6bff8f`, idle `#5d6a9e`. Spacing sits on an 8px grid (4, 8, 16).

Top to bottom, left to right:

1. **Top bar** (40px, drags the window). `◀ FLOTILLA COMMAND ▶`, then fleet counts in their status colors (`5 in flight`, `1 red alert`, `1 delivered`, `2 docked`) and `★ 21 missions today`. On the right: the current sector, a **Hide map** button, **?** for the field guide, and a clock.
2. **Sectors** (left, 268px, folds to 44px with `«`). One bevelled card per Herdr space, numbered in Roman numerals (`I · web-app`), with `3 missions · 3 ships` and a row per tab, each with a status square. Below them, Herdr's own sidebar footer (`+ Mission`, `+ Sector`).
3. **Tabs** (46px): Herdr's tab strip.
4. **The map** (3/5 of the work area's height). A starfield with a nebula, ringed planets, the Lattice (a half-built ring of mirror panels around a red dwarf) and passing traffic: asteroids, the odd comet, and a patrol drone that scouts: it travels at 45px/s to a random area at least 220px away, then stays 35 to 70 seconds, either hanging in place for 2.5 to 6.5 seconds or drifting at 14px/s to a spot within 80px, before moving on. It spends about 85% of its time around one area. Each sector is a station on the left half of the map with its name under it. Its antenna light shows the status of the sector's most recently changed chat (the agent with the highest `seq`): amber working, red needs you, green delivered, cyan idle or no chats, the same colors as TAD-OHW's mic light. L1LY, a 196x84 seed ship with a green dome and a running-light spine, sits upper right with `N AWAITING REVIEW` or `ALL CLEAR` under it. Every agent is a 58x22 ship with its name plate under it:
   - **Dart** class for Claude Code, **Lance** (long and needle-thin) for Codex, **Skiff** (short and broad) for any other agent.
   - Running lights in the status color: cyan in flight, red on alert, green delivered, dim docked.
   - Up to 4 **escort probes** (20x12) orbit a ship, one per helper it started, each on its own seeded path.
   - Helpers an agent runs inside its own session (Claude Code's background agents, which have no terminal) fly as violet **drones** among the escorts. The scene reads them every 5s from the list Claude Code prints under `● main` at the bottom of each working agent's screen (`hc read --lines 12`), and TAD-OHW logs them coming and going like any helper.
   - A **beacon** tag above a station shows its branch's pull request: `#4200 IN REVIEW`, `CHECKS…`, `CI FAILED` (pulses) or `READY`.
   - **Crates** (amber, 18x14) stack beside a station for uncommitted changes: one per 5 files, up to 3.
5. **Terminal and TAD-OHW** (2/5 of the height). The active tab's panes on the left. On the right, TAD-OHW's panel (340px, folds to a 56px strip with `»`):
   - A framed portrait: TAD-OHW (34x46 sprite at 3x, bobbing) beside the **REPORTING ON · DART-21** card with the ship's name, status, time in it, sector and mission, and **Go** and **Next »** buttons.
   - While idle TAD-OHW blinks for 150ms every 3 to 7 seconds (not when happy, his eyes are already shut). When calm he also glances left or right for 1.5 to 2.5 seconds every 15 to 35 seconds, and after 10 minutes with nothing new in his log he dozes (eyes shut, a faint `z z` drifting by his head) until the next event. Reduced motion or a hidden window shows the plain mood sprite.
   - His mood word in the panel header: `STANDING BY`, `MONITORING`, `PAYLOAD READY` or `RED ALERT`.
   - A scrolling feed. A **WHILE YOU WERE AWAY** card when you come back, then any open report, then his log, newest first: `16:17 [Payload delivered: fix login. Awaiting review.]`.

## How it behaves

- **Working**: the ship flies a line from its station toward L1LY with a flickering engine trail and bobs. **Blocked**: it moves above its station, shakes, shows a pulsing `HELP!` tag, and a red frame pulses around the map once, then settles faint. **Done**: it flies to L1LY and parks under it with `DELIVERED!`. **Idle**: it docks beside its station and drifts slowly.
- A ship that moves more than a short hop turns nose-first along its path (12 headings, 30° apart) and levels out when it arrives.
- A new tab launches its ship from its station's pad with a flash and a ring. Closing a tab sends the ship off to a random point in space along a straight line with a warp streak behind it, shrinking and fading over the last 1.4s of a 3.2s trip. TAD-OHW logs `[fix login departing to survey system K-4821.]`.
- Ships never cover each other, stations, beacons or L1LY when the map has room: each takes the nearest free spot to where its status puts it. When the map gets crowded, ships show their callsign instead of their name, then only their hull; the selected ship and red alerts keep their names.
- **Click a ship**: select it and ask TAD-OHW for a report. **Double-click**: go to its tab (`agent.focus`). **Right-click**: a menu to go, report, rename, interrupt or close. Hover shows its callsign, sector and name. **Hover a ship**: its tooltip quotes the first sentence of its agent's latest message (read with `hc read` on hover, kept for 15s). **Click L1LY**: go to the delivery that has waited longest; looking at it docks it, so the next click finds the next one. **Click a station's crates**: switch to that sector and open Herdr's Changes panel (`layout.show {id: "panel"}`, `layout.select {stack: "panel-body", child: "changes"}`). A station whose antenna light is red gets a pulsing red halo behind it. **Click a station**: switch to that sector. **Drag a station or L1LY** (a press that moves more than 4px) to place it anywhere on the map: only it follows the pointer, and ships, beacons and crates find their places again on drop. Where it went is saved in shared state (`flotilla.map-pins`) as a fraction of the map's size, so it keeps its place when the map is resized and after a restart. Once anything has been moved, the map's right-click menu has **Reset map layout**. **Right-click a station**: the sector menu below.
- **Right-click the sector list or the map**: a menu listing every sector (numeral, status square and name; click one to switch to it, scrolling past 8), then **New sector in folder…**, which opens the system folder picker (`pickFolder`) and starts the space there (`space.new` with `folder`). Right-clicking one sector (its card, its numeral on the folded rail, or its station) shows the sector's name, **New mission**, **New sector in folder…** (`tab.new` in that space) and **Close sector** (`space.close`, which asks first while terminals are running). A right-click on a ship or a sector stops there, so only one menu opens. Nothing happens on cancel or in demo.
- **Click a beacon**: open the PR, except **CI FAILED**, which opens a CI report in TAD-OHW's panel listing each failed check. Click a check to open its run.
- **A report** shows the ship's flight log (`IN FLIGHT 12m ‹ RED ALERT 2m ‹ …`), then its agent's latest messages read from its screen, newest first: **LATEST** in full brightness and up to two **EARLIER** dimmed. Claude Code recaps are tagged **RECAP**. Wrapped lines are joined back into whole messages, and tool summaries are dropped.
- **A red alert** opens a **NEEDS YOU** card in TAD-OHW's panel, replacing any report except another alert's card. If the agent waits on a numbered choice (a permission prompt, a multiple-choice question), the card shows what it asks about, the question and one button per option; a click presses that number in the agent's terminal (`hc keys`). If it asked in plain text, the card has a reply field that sends with `hc send`. TAD-OHW logs the answer, reads the screen again 1.5s later, and clears the card once the ship leaves red alert.
- **Click the mission tally** in the top bar for the **MISSION DEBRIEF**: today's deliveries, red alerts, CI failures, launches, cargo secured and time in flight, the longest mission, the busiest sector, and a bar of deliveries per sector. TAD-OHW counts these from when he comes online, saves them in shared state so they survive a restart, and starts over at local midnight. The demo fleet keeps its own count.
- **Coming back** after 3 minutes or more away: a briefing card (`2 deliveries · 1 alert · CI failed once`, how many probes wait on you, the latest five events, each clickable).
- **Committing** in a sector's folder: TAD-OHW logs `[web-app: cargo secured. Commit a1b2c3d.]` and its crates go.
- **Sounds** (on by default): an 8-bit chime for a delivery and a klaxon for an alert, at most one every 2s.
- **Voice** (off by default, macOS): TAD-OHW says deliveries with the agent's recap, alerts, CI news and the briefing, at most once a minute, for tasks longer than the **TAD-OHW speaks after** setting.
- The window title and Dock badge show the fleet's state. Ambient motion pauses while the window is hidden.
- A tour opens the first time. **?** opens the field guide.
- Settings > Look: terminal font, scenery strength, space traffic, reduced motion, mission tally, Flotilla sounds, TAD-OHW's voice, TAD-OHW speaks after, Demo fleet and Busy demo fleet.

## Built from

- **Layout** `layouts/flotilla.json`: a root column of the `hud` block (40px) over a body row. The row holds the `sidebar` column (268px: the `sectors` block over Herdr's `sheet-side` foot) and the `work` column: Herdr's `sheet-tabs` (46px) over a rounded `sheet`. In the sheet, a `stage` column splits into the `scene` block (weight 3) and a `console` row (weight 2) of the active tab's panes and the `tad` block (340px, 44 to 520). A hidden `panel` stack holds Herdr's `files` and `changes` mods. Theme `flotilla`, title bar hidden, traffic lights at 14,13.
- **One mod** `mods/flotilla-map`, its role picked by the block's `props.role`: `hud`, `sectors`, `scene`, `tad`, plus overlays `ship-menu` (props `address`), `sector-menu` (props `space` and `name` when a sector was right-clicked), `guide`, `tour` and `debrief`. `tokens.js` holds every color role, spacing, motion and the scenery strength; `ui.js` the bevelled frame and button.
- **Shared state** between the copies, all under `flotilla.*`: the selected ship, report requests, PR beacons, cargo, the day's debrief numbers (`flotilla.debrief`, and `flotilla.debrief-demo` for the demo fleet), the demo phase, tour done.
- **herdr**: `agents`, `spaces`, `terminals` (helpers are live terminals whose parent is an agent), `shared`/`setShared`, `layoutOptions`, `openOverlay`, `run` (`agent.focus`, `space.select`, `layout.resize`, `app.settings`), `hc(["read", address, "--lines", "40"])` for reports, `playSound`, `setWindowTitle`, `setBadge`, `window()`.
- **Programs it runs**: `gh pr view <branch> --json number,state,reviewDecision,url,statusCheckRollup` per local sector every 90s (beacons, reaches GitHub); `git status --porcelain` and `git rev-parse --short HEAD` per local sector every 30s (cargo); `say -v Fred -r 170` for the voice; `open` for PR and check links. Apart from `git` and `gh` in each sector's folder and `hc read` on agent screens, it reads nothing outside its own folder.
- **Art**: every sprite is an SVG generated by `art.py` from letter grids. Each is doubled with Scale2x, lit and shaded, then outlined; Bayer dithering for planets, the nebula and the Lattice. Ships come in three hulls times four poses plus 12 turned headings each. Sounds come from `chime.py` (needs `lame`). The font ships in `fonts/` with its license.

## Watch out

- A `.transition()` only animates a property the element already declares, and only between renders of the same element id. Give ships, escorts and puffs stable ids, and declare `width`, `height` and `opacity` on live ships, or shrinking and fading jump.
- Async host calls (`exec`, `hc`, `playSound`) started inside `render()` never run. Queue them (`toSay`, `toPlay`) and run them from a `cx.timer`. Sync calls (`setShared`, `setWindowTitle`, `setBadge`, `localStorage`) are fine in `render()`.
- An agent can first appear already done or blocked: count that as the delivery or the alert, or quick agents never show up in the log or the tally.
- A departing ship's agent is gone, so keep each ship's class by address until it has flown off, or it departs as the wrong hull.
- Snap departure targets to a 30° heading and fly a straight line, or the warp streak and the turned sprite don't line up with the path.
- Timers keep doing bookkeeping while the window is hidden; only decoration stops. Otherwise ships sit on the launch pad when you come back.
- Report text needs Claude Code's screen furniture filtered out: divider rules, the `❯` input line (it may hold an unsent draft), the mode line, the `✻` turn timer, `⎿` tool output and hc's own notes.
- `herdr-app check` only runs the no-role path. To check a role, copy the mod to a scratch folder and force the role in `main.js`. The overlays need their props, so they fail that way by design.
- Herdr's own alert sounds play too unless turned off in Settings > Alerts.
- A crowded map steps its name plates down until ships fit: full names, then callsigns, then bare hulls. The selected ship and red alerts always keep their full names, and every ship's full name is in its tooltip. Placement runs again for each step, so compute the full-name pass first and only step down when a ship can't find a free spot. On a very small map with many ships even bare hulls can overlap; ships then keep their spot rather than leaving the map.

## Done when

- `herdr-app check mods/flotilla-map` passes, and so does each of `hud`, `sectors`, `scene` and `tad` forced in a scratch copy.
- With **Demo fleet** on, the map shows 4 sectors and 9 ships cycling through every status every 8s, beacons in all four states, crates, escorts and all three hull classes, and the top bar counts match the ships.
- With **Busy demo fleet** also on, 8 sectors and 23 ships settle with no overlapping labels at a 1517x622 map.
- Closing a tab sends its ship off along a straight line with its streak aligned; a new tab launches from its station.
- Clicking a ship shows its flight log and its agent's latest message first; clicking a CI FAILED beacon lists the failed checks.
- Hiding the window for 3 minutes and coming back shows the briefing card.
- Committing in a sector's folder logs `cargo secured` and clears its crates within 30s.
- Every sprite name the code builds at runtime exists: 3 hulls × (4 poses + 12 headings), 12 warp headings, 4 escort poses, 4 TAD-OHW moods and his 6 idle frames (a blink for calm, busy and alert, and calm's left, right and sleep).
