import { div, image } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle, InputState, Input } from "gpui-base";
import { theme, hc, exec, run, settings, shared, setShared, layoutOptions, checking, playSound, window as appWindow } from "herdr";
import { SELECTED, REPORT, WORDS, Log, dayKey, debriefKey, emptyDay, callsign, label, missionName, selectedShip, starfield, clock, elapsed, fleetNow, sectorsNow, helpersNow, beaconsNow, cargoNow, prsNow, reviewsNow, inboxNow, mainCiNow, commsNow, collisionsNow, command, openUrl, demoOn, visible, screensNow } from "./fleet.js";
import { REVIEWS_KEY } from "./reviews.js";
import { INBOX_KEY } from "./inbox.js";
import { MAINCI_KEY } from "./mainci.js";
import { COLLISIONS_KEY } from "./links.js";
import { COMMS_KEY, SCREENS_KEY } from "./screens.js";
import { DEMO_TRANSMISSION, DEMO_PROMPT } from "./demo.js";
import { PIXEL, MOTION, SPACE, colors, pulse, loop, stillness } from "./tokens.js";
import { framed, button } from "./ui.js";
import { attentionQueue } from "./attention.js";
import { COLLAPSED_KEY, COLLAPSE_CHOICES_KEY } from "./collapse.js";

const LOG_SIZE = 8;
// His 34x46 sprite at 3x, in a frame with room to bob.
const SPRITE = { w: 102, h: 138 };
const FRAME_H = 156;
const PORTRAIT_W = 118;
const MOODS = {
  alert: "RED ALERT",
  happy: "PAYLOAD READY",
  busy: "MONITORING",
  calm: "STANDING BY",
};
// His panel folds to a narrow strip and opens back to the width it had.
const FOLDED_W = 56;
const OPEN_W = 340;
const WIDTH_KEY = "flotilla.tad-width";
const SMALL_SPRITE = { w: 34, h: 46 };

// A report shows the agent's last few messages, newest first, each cut to
// a readable length.
const REPORT_MESSAGES = 3;
const MESSAGE_CHARS = 280;
const MESSAGE_START = /^\s*(⏺|●|•|※)\s?/;
const TOOL_NOISE = /^(Ran|Read|Wrote|Edited|Updated|Searched|Listed|Found|Called)\b.*\b(commands?|files?|patterns?|tools?)\b/i;
// TAD-OHW's voice: macOS's classic computer voice, a touch slow and flat. He
// says one thing at a time, at most once a minute, most urgent first. News
// that comes in while he's quiet only goes in the log.
const VOICE = ["-v", "Fred", "-r", "170"];
const SPEAK_GAP_MS = 60000;
const SPEAK_ORDER = ["blocked", "done", "working", "launch", "idle"];
// The Flotilla's own alert sounds (Settings > Look > Flotilla sounds): a chime for a
// delivery, a klaxon when something needs you.
const SOUNDS = { done: "mods/flotilla-map/sounds/delivered.mp3", blocked: "mods/flotilla-map/sounds/red-alert.mp3" };
const SOUND_GAP_MS = 2000;
// Coming back to the window after at least this long gets a briefing.
const AWAY_MIN_MS = 3 * 60000;
const BRIEFING_ITEMS = 5;
// A spoken recap is the first sentence or two of the agent's latest recap or
// message, kept short enough to listen to.
const RECAP_SPOKEN_CHARS = 180;
// While idle he blinks now and then and, when calm, glances to one side.
// After ten minutes calm with nothing new in his log he dozes off until the
// next event. Each mood's idle frames are the sprites drawn for it.
const IDLE_FRAMES = { calm: ["blink", "left", "right", "sleep"], busy: ["blink"], alert: ["blink"] };
const IDLE_TICK_MS = 120;
const BLINK_MS = 150;
const BLINK_GAP_MS = [3000, 7000];
const GLANCE_MS = [1500, 2500];
const GLANCE_GAP_MS = [15000, 35000];
const DOZE_MS = 10 * 60000;

function between([min, max]) {
  return min + Math.random() * (max - min);
}

// TAD-OHW is pleased while deliveries wait at the hall, until you review them.
function mood(fleet) {
  if (fleet.some((a) => a.status === "blocked")) return "alert";
  if (fleet.some((a) => a.status === "done")) return "happy";
  if (fleet.some((a) => a.status === "working")) return "busy";
  return "calm";
}

// Lines that are mostly box-drawing, like Claude Code's dividers, which can
// carry a label ("──── #123 ─").
function isRule(line) {
  const chars = [...line.trim()];
  return chars.filter((c) => "─━═-".includes(c)).length > chars.length * 0.7;
}

// The agent's own words from the bottom of its screen. Claude Code ends its
// screen with divider rules, the input line (which may hold an unsent draft),
// its mode line and a turn timer; hc adds a note when history is cut short.
// None of that is part of the transmission.
function isChrome(line) {
  return isRule(line)
    || /^\s*[❯>]/.test(line)
    || /^\s*[⎿└]/.test(line)
    || /auto mode|shift\+tab|esc to interrupt|⏵⏵|^\[hc\]|^\s*✻ |^\s*Tip:/.test(line);
}

// The agent's latest messages, newest first. A screen wraps each message
// over several indented lines, so lines are joined back into whole messages:
// one starts at a reply or recap marker (⏺ ● • ※) or after a blank line.
// Tool summaries ("Ran 1 shell command") aren't messages and are dropped.
export function transmission(text) {
  const messages = [];
  let current = null;
  const close = () => {
    if (current) messages.push(current);
    current = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || isChrome(line)) {
      close();
      continue;
    }
    const start = line.match(MESSAGE_START);
    if (start || !current) {
      close();
      const body = line.replace(MESSAGE_START, "").trim();
      const recap = start?.[1] === "※";
      current = { recap, text: recap ? body.replace(/^recap:\s*/i, "") : body };
    } else {
      current.text += ` ${line.trim()}`;
    }
  }
  close();
  return messages
    .map((m) => ({ ...m, text: m.text.replace(/\(turn off recaps in \/config\)/, "").replace(/\s+/g, " ").trim() }))
    .filter((m) => m.text && !TOOL_NOISE.test(m.text))
    .slice(-REPORT_MESSAGES)
    .reverse()
    .map((m) => ({ ...m, text: m.text.length > MESSAGE_CHARS ? `${m.text.slice(0, MESSAGE_CHARS - 1).trimEnd()}…` : m.text }));
}

// A choice an agent is waiting on, read from the bottom of its screen: the
// numbered options, the question above them and up to four lines of what it
// is asking about (often the command it wants to run). Claude Code draws
// these with or without a │ box around them; the box is stripped first. Null
// when the screen doesn't end in a numbered choice.
const OPTION = /^(?:❯\s*)?(\d)\.\s+(.+)$/;
const PROMPT_CONTEXT = 4;

function promptFrom(text) {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/^\s*│\s?/, "").replace(/\s*│\s*$/, "").trim())
    .filter((line) => line && !/^[╭╰─━┌└]/.test(line) && !isRule(line));
  let end = lines.length;
  // Hints under the options ("Esc to cancel", "Enter to confirm") aren't part of it.
  while (end > 0 && !OPTION.test(lines[end - 1]) && /esc|enter|tab|cancel|confirm|navigate/i.test(lines[end - 1])) end -= 1;
  const options = [];
  let i = end - 1;
  // Options can have a description line under them, so lines between options
  // are skipped until option 1 is found.
  while (i >= 0 && options[0]?.key !== "1") {
    const option = lines[i].match(OPTION);
    if (option) options.unshift({ key: option[1], label: option[2] });
    else if (!options.length) break;
    i -= 1;
  }
  if (options.length < 2 || options[0].key !== "1") return null;
  let question = "";
  while (i >= 0 && !question) {
    if (lines[i].endsWith("?")) question = lines[i];
    i -= 1;
  }
  if (!question) return null;
  const context = lines.slice(Math.max(0, i + 1 - PROMPT_CONTEXT), i + 1).filter((line) => !isChrome(line));
  return { question, context, options };
}

function requestReport(address) {
  setShared(REPORT, { address, at: Date.now() });
}

// Something worth saying out loud from a written message: no paths, links or
// code marks, and only its first sentence or two.
function spoken(text) {
  // A link or file path is said as "a link" or "a file", keeping the
  // punctuation after it so the sentence it ends still ends.
  const plain = text
    .replace(/`([^`]*)`/g, "$1")
    .replace(/https?:\/\/\S*?([.,;:!?]?)(?=\s|$)/g, "a link$1")
    .replace(/\S*\/\S*?([.,;:!?]?)(?=\s|$)/g, "a file$1")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = plain.match(/[^.!?]+[.!?]+/g) ?? [plain];
  let said = "";
  for (const sentence of sentences.slice(0, 2)) {
    if ((said + sentence).length > RECAP_SPOKEN_CHARS && said) break;
    said += sentence;
  }
  return said.trim();
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function duration(minutes) {
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60}m` : `${minutes}m`;
}

// What happened while you were away: counts first, then the newest events.
// Deliveries and alerts are an agent's; CI failures are a sector's beacon.
function briefing(events, fleet, awayMs) {
  const delivered = events.filter((e) => e.kind === "done" && e.address).length;
  const alerts = events.filter((e) => e.kind === "blocked" && e.address && !e.collision).length;
  const ciFailed = events.filter((e) => e.kind === "blocked" && !e.address).length;
  const waiting = fleet.filter((a) => a.status === "blocked").length;
  const parts = [
    delivered && plural(delivered, "delivery").replace("deliverys", "deliveries"),
    alerts && plural(alerts, "alert"),
    ciFailed && `CI failed ${ciFailed === 1 ? "once" : `${ciFailed} times`}`,
  ].filter(Boolean);
  return {
    minutes: Math.round(awayMs / 60000),
    summary: parts.length ? parts.join(" · ") : "All quiet. Nothing new.",
    waiting,
    items: events.filter((e) => ["done", "blocked"].includes(e.kind)).slice(0, BRIEFING_ITEMS),
    spoken: parts.length ? `Welcome back. ${parts.join(", ")}.${waiting ? ` ${plural(waiting, "probe")} ${waiting === 1 ? "needs" : "need"} your input.` : ""}` : null,
  };
}

export class Tad {
  constructor(cx) {
    this.width = OPEN_W;
    // When the panel was folded, so the strip can count updates since then.
    this.foldedAt = null;
    this.startLog();
    // The report and the log scroll together under the portrait.
    this.feed = ScrollHandle.new();
    // A typed reply to an agent that asked something in plain text.
    this.reply = InputState.new({ placeholder: "Reply to the agent…" });
    this.reply.on("submit", (_e, cx) => this.sendReply(cx));
    // Requests are made by other copies (a ship clicked on the map), so the
    // panel checks for a new one rather than being called directly.
    this.answered = shared(REPORT)?.at ?? 0;
    // His idle frame ("blink", "left", "right", "sleep" or null), picked by a
    // timer since it's random. Render keeps it only if his mood has it.
    this.face = "calm";
    this.frame = null;
    this.blinkAt = Date.now() + between(BLINK_GAP_MS);
    this.blinkUntil = 0;
    this.glance = null;
    this.glanceAt = Date.now() + between(GLANCE_GAP_MS);
    this.glanceUntil = 0;
    this.resting = stillness();
    cx.timer.every(IDLE_TICK_MS, (cx) => {
      // Focus came or went: redraw once so his bob starts or stops. While he
      // isn't resting, every tick is a frame of his stepped bob.
      if (stillness() !== this.resting || !stillness()) {
        this.resting = stillness();
        if (visible()) cx.notify();
      }
      // While the window is hidden he shows his plain mood sprite.
      if (!visible()) {
        this.frame = null;
        return;
      }
      const frame = this.idleFrame(Date.now());
      if (frame === this.frame) return;
      this.frame = frame;
      cx.notify();
    });
    cx.timer.every(400, (cx) => {
      // Sounds and speech play even while the window is hidden: that's when
      // they help most.
      if (this.toPlay) {
        playSound(this.toPlay);
        this.toPlay = null;
      }
      if (this.toSay) {
        exec("say", [...VOICE, this.toSay]).catch(() => null);
        this.toSay = null;
      }
      if (this.toRecap) {
        this.sayWithRecap(this.toRecap, cx);
        this.toRecap = null;
      }
      // After an answer, the agent's screen is read again so the card clears
      // or shows what it asks next.
      if (this.rereadAt && Date.now() >= this.rereadAt && this.report) {
        this.rereadAt = null;
        this.fetchReport(this.report.address, cx);
      }
      if (this.toReport) {
        this.fetchReport(this.toReport, cx);
        this.toReport = null;
      }
      if (!this.trackAway(cx)) return;
      const request = shared(REPORT);
      if (!request || request.at === this.answered) return;
      this.answered = request.at;
      if (request.sector) this.ciReport(request.sector, cx);
      else this.fetchReport(request.address, cx);
    });
    // The selected ship's T+ counter only changes once a minute.
    cx.timer.every(60000, (cx) => {
      if (visible()) cx.notify();
    });
  }

  // Switching the demo fleet on or off starts TAD-OHW's log and report over,
  // so real and made-up updates never mix.
  startLog() {
    const fleet = fleetNow();
    this.demo = demoOn();
    // The day's debrief numbers carry on from before a restart.
    const saved = shared(debriefKey());
    const day = saved?.day === dayKey(Date.now()) ? saved : emptyDay(dayKey(Date.now()));
    this.log = new Log(fleet, helpersNow(fleet), beaconsNow(), cargoNow(), LOG_SIZE, day);
    this.report = null;
    this.spokeAt = 0;
    this.toSay = null;
    this.soundedAt = 0;
    this.toPlay = null;
    this.toRecap = null;
    this.briefing = null;
    this.awaySince = null;
    this.lastEventAt = Date.now();
  }

  // Moves his blink and glance schedule on and returns the frame to show now.
  idleFrame(now) {
    if (stillness()) return null;
    const calm = this.face === "calm";
    if (calm && now - this.lastEventAt >= DOZE_MS) return "sleep";
    if (now >= this.blinkAt) {
      this.blinkUntil = now + BLINK_MS;
      this.blinkAt = now + between(BLINK_GAP_MS);
    }
    if (calm && now >= this.glanceAt) {
      this.glance = Math.random() < 0.5 ? "left" : "right";
      this.glanceUntil = now + between(GLANCE_MS);
      this.glanceAt = this.glanceUntil + between(GLANCE_GAP_MS);
    }
    if (this.face !== "happy" && now < this.blinkUntil) return "blink";
    if (calm && now < this.glanceUntil) return this.glance;
    return null;
  }

  // His sprite for a mood and the current idle frame, or the plain mood
  // sprite when motion is reduced.
  sprite(face) {
    const still = stillness() || !IDLE_FRAMES[face]?.includes(this.frame);
    return `mods/flotilla-map/tad-${still ? face : `${face}-${this.frame}`}.svg`;
  }

  // Notes when the window goes away and, if it was gone long enough, builds a
  // briefing when it comes back. Returns whether the window is on screen.
  trackAway(cx) {
    const now = Date.now();
    if (!visible()) {
      this.awaySince ??= now;
      return false;
    }
    if (this.awaySince !== null) {
      const away = now - this.awaySince;
      const from = this.awaySince;
      this.awaySince = null;
      if (away >= AWAY_MIN_MS) {
        this.briefing = briefing(this.log.since(from), fleetNow(), away);
        if (this.briefing.spoken && this.voiceOn()) this.toSay = this.briefing.spoken;
        this.feed.scroll_to_item(0);
        cx.notify();
      }
    }
    return true;
  }

  voiceOn() {
    return layoutOptions().tad_voice === true && !this.demo && !checking() && appWindow()?.platform === "macos";
  }

  // Says a delivery, then the agent's own latest recap (or message) from its
  // screen, so you hear what finished without looking.
  sayWithRecap({ address, say }, cx) {
    cx.spawn(async () => {
      const read = await hc(["read", address, "--lines", "40"]).catch(() => null);
      const messages = read && read.code === 0 ? transmission(read.stdout) : [];
      const latest = messages.find((m) => m.recap) ?? messages[0];
      const recap = latest ? spoken(latest.text) : "";
      exec("say", [...VOICE, recap ? `${say} Recap: ${recap}` : say]).catch(() => null);
    });
  }

  // Picks the sound for the most urgent new event, when Flotilla sounds are on.
  // Host calls started during a render don't run, so the timer plays it.
  sound(events) {
    const now = Date.now();
    if (layoutOptions().flotilla_sounds === false || this.demo || checking() || now - this.soundedAt < SOUND_GAP_MS) return;
    const kind = ["blocked", "done"].find((k) => events.some((e) => e.kind === k));
    if (!kind) return;
    this.soundedAt = now;
    this.toPlay = SOUNDS[kind];
  }

  // Picks the most urgent new event to say out loud, when his voice is on.
  // Host calls started during a render don't run, so the timer says it.
  speak(events) {
    const now = Date.now();
    if (!this.voiceOn() || now - this.spokeAt < SPEAK_GAP_MS) return;
    const line = events
      .filter((e) => e.say)
      .sort((a, b) => SPEAK_ORDER.indexOf(a.kind) - SPEAK_ORDER.indexOf(b.kind))[0];
    if (!line) return;
    this.spokeAt = now;
    // A delivery comes with the agent's recap; anything else is said as is.
    if (line.kind === "done" && line.address) this.toRecap = { address: line.address, say: line.say };
    else this.toSay = line.say;
  }

  // A sector's failed pull request checks, from the beacon already polled.
  ciReport(sectorId, cx) {
    const beacon = beaconsNow()[sectorId];
    if (!beacon) return;
    this.report = { ci: beacon, name: `${beacon.sector} · PR #${beacon.number}`, at: Date.now() };
    this.feed.scroll_to_item(0);
    cx.notify();
  }

  fetchReport(address, cx) {
    const a = fleetNow().find((x) => x.address === address);
    if (!a) return;
    const name = label(a);
    const flight = this.log.flight(address, Date.now());
    const blocked = a.status === "blocked";
    if (a.demo) {
      this.report = { address, name, flight, blocked, prompt: blocked ? DEMO_PROMPT : null, demo: true, messages: DEMO_TRANSMISSION, at: Date.now() };
      this.feed.scroll_to_item(0);
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      const read = await hc(["read", address, "--lines", "40"]).catch(() => null);
      const screen = read && read.code === 0 ? read.stdout : "";
      const prompt = blocked ? promptFrom(screen) : null;
      this.report = { address, name, flight, blocked, prompt, messages: transmission(screen), at: Date.now() };
      // A new report is the first item in the feed; show it from its top.
      this.feed.scroll_to_item(0);
      cx.notify();
    });
  }

  // Picks an option on the choice the agent is waiting on, as if you pressed
  // its number in the agent's terminal.
  answer(option, cx) {
    const { address, name, demo } = this.report;
    // Talking to an agent through his panel is activity too: it wakes him.
    this.lastEventAt = Date.now();
    this.report = { ...this.report, prompt: null, blocked: false };
    if (demo) {
      this.log.note("working", `[Demo: answered ${name}: ${option.label}.]`, address);
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      const sent = await hc(["keys", address, option.key]).catch(() => null);
      this.log.note(sent?.code === 0 ? "working" : "blocked",
        sent?.code === 0 ? `[Answered ${name}: ${option.label}.]` : `[Couldn't reach ${name}. Go to its tab.]`, address);
      this.rereadAt = Date.now() + 1500;
      cx.notify();
    });
    cx.notify();
  }

  // Sends what you typed to an agent that asked in plain text.
  sendReply(cx) {
    const text = this.reply.value().trim();
    if (!text || !this.report) return;
    const { address, name, demo } = this.report;
    this.lastEventAt = Date.now();
    this.reply.set_value("");
    const quoted = text.length > 60 ? `${text.slice(0, 59)}…` : text;
    if (demo) {
      this.log.note("working", `[Demo: replied to ${name}: "${quoted}"]`, address);
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      const sent = await hc(["send", address, text]).catch(() => null);
      this.log.note(sent?.code === 0 ? "working" : "blocked",
        sent?.code === 0 ? `[Replied to ${name}: "${quoted}"]` : `[Couldn't reach ${name}. Go to its tab.]`, address);
      this.rereadAt = Date.now() + 1500;
      cx.notify();
    });
  }

  // The selected ship, beside TAD-OHW in his frame: who he's reporting on, with
  // Go (to its tab) and Next, which goes to the next thing that needs you
  // (see attention.js), or looks at the next ship when nothing does.
  shipCard(t, fleet) {
    const c = colors(t);
    const a = selectedShip(fleet);
    if (!a) return v_flex().flex_1().p(SPACE.one).justify_center().text_color(c.faint).child("No ships in the fleet.");
    const status = c.status[a.status];
    const tab = sectorsNow().flatMap((s) => s.tabs).find((x) => x.id === a.tab);
    return v_flex()
      .flex_1()
      .min_w(0)
      .gap(SPACE.half)
      .p(SPACE.one)
      .child(div().truncate().text_color(c.faint).child(`REPORTING ON · ${callsign(a)}`))
      .child(div().truncate().text_color(c.text).child(label(a)))
      .child(h_flex().gap(SPACE.half).items_center()
        .child(div().size(SPACE.one).flex_none().bg(status))
        .child(div().text_color(status).child(WORDS[a.status]))
        .child(div().text_color(c.faint).child(elapsed(a.since, Date.now()))))
      .child(div().truncate().text_color(c.quiet).child(`${a.space_name} · ${tab ? missionName(tab, fleet) : a.tab_name}`))
      .child(div().flex_1())
      .child(h_flex().gap(SPACE.half)
        .child(button(t, "ship-go", "Go", () => command("agent.focus", { terminal: a.address })))
        .child(this.nextButton(t, fleet, a)));
  }

  // Next walks the whole queue: each click goes to the item after the one it
  // last visited, wrapping to the top. If that item has left the queue
  // (dealt with), it carries on from the same place rather than the top.
  nextButton(t, fleet, a) {
    const c = colors(t);
    const queue = attentionQueue({ fleet, prs: prsNow(), beacons: beaconsNow(), reviews: reviewsNow(), name: label });
    const visit = (address) => {
      setShared(SELECTED, address);
      requestReport(address);
    };
    if (!queue.length) {
      return button(t, "ship-next", "All clear", () => visit(fleet[(fleet.findIndex((x) => x.address === a.address) + 1) % fleet.length].address))
        .text_color(c.quiet)
        .tooltip("Nothing needs you. Click to look at the next ship");
    }
    const keyOf = (x) => x.go.terminal ?? x.go.url;
    const last = queue.findIndex((x) => keyOf(x) === this.queueKey);
    const index = (last >= 0 ? last + 1 : this.queueIndex ?? 0) % queue.length;
    const item = queue[index];
    const tint = { blocked: c.status.blocked, done: c.status.done }[item.kind] ?? c.text;
    return button(t, "ship-next", `Next (${queue.length}) »`, () => {
      this.queueKey = keyOf(item);
      this.queueIndex = index;
      if (item.go.url) {
        openUrl(item.go.url);
        return;
      }
      command("agent.focus", { terminal: item.go.terminal });
      visit(item.go.terminal);
    })
      .text_color(tint)
      .tooltip(`${index + 1} of ${queue.length} · Next: ${item.title} · ${item.detail}`);
  }

  fold() {
    localStorage.setItem(WIDTH_KEY, String(Math.round(this.width)));
    run("layout.resize", { id: "tad", px: FOLDED_W });
  }

  unfold() {
    run("layout.resize", { id: "tad", px: Number(localStorage.getItem(WIDTH_KEY)) || OPEN_W });
  }

  trackWidth(size, cx) {
    this.width = size.width / (settings().zoom ?? 1);
    cx.notify();
  }

  // Folded, TAD-OHW is a strip: his face, a light for his mood, and how many
  // updates came in since you folded him. He still speaks.
  strip(t, face, tint) {
    const c = colors(t);
    const unread = this.log.entries.filter((e) => e.at > this.foldedAt).length;
    const light = div().size(SPACE.one).bg(tint);
    return v_flex()
      .id("flotilla-tad")
      .size_full()
      .items_center()
      .gap(SPACE.one)
      .py(SPACE.one)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .on_size_change((size, cx) => this.trackWidth(size, cx))
      .child(div().id("tad-open").text_color(c.faint).hover((s) => s.text_color(c.interactive))
        .tooltip("Open TAD-OHW").on_click(() => this.unfold()).child("«"))
      .child(div().id("tad-face").tooltip(`TAD-OHW: ${MOODS[face].toLowerCase()}`).on_click(() => this.unfold())
        .child(image(this.sprite(face)).w(SMALL_SPRITE.w).h(SMALL_SPRITE.h)))
      .child(face === "alert" ? pulse(light, "urgent") : face === "happy" ? pulse(light, "ambient") : light)
      .when(unread > 0, (el) => el.child(div().text_color(c.text).tooltip(`${unread} new ${unread === 1 ? "update" : "updates"}`).child(`${unread}`)));
  }

  render() {
    const t = theme();
    const c = colors(t);
    if (demoOn() !== this.demo) this.startLog();
    const fleet = fleetNow();
    // Before the scene's first poll there is no review list yet, which isn't
    // the same as nothing waiting.
    const reviews = demoOn() || shared(REVIEWS_KEY) != null ? reviewsNow() : null;
    const inbox = demoOn() || shared(INBOX_KEY) != null ? inboxNow() : null;
    const mainCi = demoOn() || shared(MAINCI_KEY) != null ? mainCiNow() : null;
    const collisions = demoOn() || shared(COLLISIONS_KEY) != null ? collisionsNow() : null;
    const comms = demoOn() || shared(COMMS_KEY) != null ? commsNow() : null;
    const screens = demoOn() || shared(SCREENS_KEY) != null ? screensNow() : null;
    const events = [
      ...this.log.track(fleet, helpersNow(fleet), beaconsNow(), cargoNow(), prsNow()),
      ...this.log.trackReviews(reviews),
      ...this.log.trackInbox(inbox),
      ...this.log.trackMainCi(mainCi),
      ...this.log.trackCollisions(collisions),
      ...this.log.trackComms(comms),
      ...this.log.trackScreens(screens, fleet),
      ...this.log.trackCollapsed(shared(COLLAPSED_KEY) ?? null, sectorsNow(), shared(COLLAPSE_CHOICES_KEY) ?? {}),
    ];
    // Any news wakes him.
    if (events.length) {
      this.lastEventAt = Date.now();
      if (this.frame === "sleep") this.frame = null;
    }
    if (this.log.dayChanged) {
      this.log.dayChanged = false;
      setShared(debriefKey(), { ...this.log.day, sectors: { ...this.log.day.sectors } });
    }
    this.sound(events);
    this.speak(events);
    // Answered somewhere else (in its own tab, say): the card's question is
    // gone, so its buttons go too.
    if (this.report?.blocked && fleet.find((a) => a.address === this.report.address)?.status !== "blocked") {
      this.report = { ...this.report, blocked: false, prompt: null };
    }
    // A new red alert opens its card over anything but another alert's card,
    // so it never pushes aside a question you're in the middle of answering.
    const alert = events.find((e) => e.kind === "blocked" && e.address && !e.collision);
    if (alert && !this.report?.blocked) this.toReport = alert.address;
    const face = mood(fleet);
    this.face = face;
    const sprite = this.sprite(face);
    const tint = { alert: c.status.blocked, happy: c.status.done, busy: c.status.working, calm: c.quiet }[face];
    const kindColor = { done: c.status.done, blocked: c.status.blocked, working: c.status.working };
    const moodWord = div().text_color(tint).child(MOODS[face]);

    // Too narrow for the panel (folded, or dragged small): the strip.
    if (this.width < 160) {
      this.foldedAt ??= Date.now();
      return this.strip(t, face, tint);
    }
    this.foldedAt = null;

    const portrait = div()
      .id("tad-portrait")
      .relative()
      .w(PORTRAIT_W)
      .h_full()
      .flex_none()
      .overflow_hidden()
      .bg(c.space)
      .hover((s) => s.bg(t.hover))
      .tooltip("Ask TAD-OHW for a report on the selected ship")
      .on_click(() => {
        const a = selectedShip(fleet);
        if (a) requestReport(a.address);
      })
      .children(starfield(PORTRAIT_W, FRAME_H, c.faint, 40))
      .child(h_flex().absolute().left(0).top(0).size_full().items_center().justify_center()
        .child(loop(image(sprite).w(SPRITE.w).h(SPRITE.h),
          "top", { from: 0, to: face === "alert" ? -6 : -3, period: face === "alert" ? MOTION.urgent : MOTION.ambient })))
      // Dozing: a slow "z z" drifts up by his head.
      .when(sprite.endsWith("-sleep.svg"), (el) => el.child(
        loop(loop(div().absolute().right(SPACE.half).text_color(c.faint).child("z z"),
          "top", { from: 18, to: 4, period: MOTION.ambient * 2 }),
        "opacity", { from: 0.2, to: 0.8, period: MOTION.ambient * 2 })));

    const ci = this.report?.ci;
    const ciBody = ci && [
      div().text_color(c.status.blocked).child(ci.kind === "failed" ? `${plural(ci.failures.length, "check")} failed` : "Checks are passing now."),
      ...ci.failures.map((f, i) => div().id(`ci-check-${i}`).text_color(c.text)
        .when(Boolean(f.url), (el) => el.hover((s) => s.text_color(c.interactive)).on_click(() => openUrl(f.url)))
        .child(`× ${f.name}`)),
      div().id("ci-open").text_color(c.faint).when(Boolean(ci.url), (el) => el.hover((s) => s.text_color(c.interactive)).on_click(() => openUrl(ci.url)))
        .child(`${clock(this.report.at)} · open PR »`),
    ];
    // What a ship on red alert is waiting on: its choice as buttons, or a
    // reply field when it asked in plain text.
    const ask = this.report?.prompt;
    const needsYou = this.report?.blocked && [
      div().text_color(c.status.blocked).child("NEEDS YOU"),
      ...(ask
        ? [
          ...ask.context.map((line) => div().truncate().text_color(c.faint).child(line)),
          div().text_color(c.text).child(ask.question),
          ...ask.options.map((option) => div()
            .id(`answer-${option.key}`)
            .px(SPACE.half)
            .py(SPACE.half)
            .truncate()
            .bg(c.panel)
            .border(1)
            .border_color(c.bevel)
            .text_color(c.text)
            .hover((s) => s.bg(t.hover).border_color(c.interactive))
            .tooltip(option.label)
            .on_click((_e, cx) => this.answer(option, cx))
            .child(`${option.key} · ${option.label}`)),
        ]
        : [
          h_flex().gap(SPACE.half)
            .child(div().flex_1().min_w(0).px(SPACE.half).border(1).border_color(c.bevel).bg(c.space)
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(Input.new(this.reply).text_color(c.text)))
            .child(div().w(64).flex_none().child(button(t, "reply-send", "Send", (_e, cx) => this.sendReply(cx)))),
        ]),
    ];
    const report = this.report && framed(t, v_flex()
      .gap(SPACE.half)
      .p(SPACE.one)
      .child(h_flex().justify_between().gap(SPACE.one)
        .child(div().min_w(0).truncate().text_color(c.text).child(`${ci ? "CI REPORT" : this.report.blocked ? "RED ALERT" : "TRANSMISSION"} · ${this.report.name}`))
        .child(div().id("report-close").text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click((_e, cx) => {
            this.report = null;
            cx.notify();
          })
          .child("×")))
      .when(Boolean(ci), (el) => el.children(ciBody))
      .when(!ci && Boolean(this.report.blocked), (el) => el.children(needsYou))
      // Its flight log: each status and how long it lasted, newest first.
      .when(!ci && this.report.flight.length > 0, (el) => el.child(h_flex().flex_wrap().gap(SPACE.half)
        .children(this.report.flight.map((seg, i) => div()
          .text_color(i === 0 ? c.status[seg.status] ?? c.quiet : c.faint)
          .child(`${i > 0 ? "‹ " : ""}${WORDS[seg.status] ?? seg.status} ${duration(seg.minutes)}`)))))
      // The latest message leads in full strength; earlier ones step back.
      .when(!ci, (el) => el.children(this.report.messages.length
        ? this.report.messages.map((m, i) => v_flex()
          .child(div().text_color(c.faint).child(
            [i === 0 ? "LATEST" : "EARLIER", m.recap ? "RECAP" : null].filter(Boolean).join(" · ")))
          .child(div().text_color(i === 0 ? c.text : c.quiet).opacity(i === 0 ? 1 : 0.8).child(m.text)))
        : [div().text_color(c.faint).child("[No signal.]")]))
      .when(!ci, (el) => el.child(div().id("report-go").text_color(c.faint).hover((s) => s.text_color(c.interactive))
        .on_click(() => command("agent.focus", { terminal: this.report.address }))
        .child(`${clock(this.report.at)} · go to ship »`))));

    const b = this.briefing;
    const briefingCard = b && framed(t, v_flex()
      .gap(SPACE.half)
      .p(SPACE.one)
      .child(h_flex().justify_between().gap(SPACE.one)
        .child(div().text_color(c.heading).child(`WHILE YOU WERE AWAY · ${duration(b.minutes)}`))
        .child(div().id("briefing-close").text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click((_e, cx) => {
            this.briefing = null;
            cx.notify();
          })
          .child("×")))
      .child(div().text_color(c.text).child(b.summary))
      .when(b.waiting > 0, (el) => el.child(div().text_color(c.status.blocked).child(`${plural(b.waiting, "probe")} waiting on you`)))
      .children(b.items.map((e, i) => div()
        .id(`briefing-${i}`)
        .text_color(kindColor[e.kind] ?? c.quiet)
        .when(Boolean(e.address), (el) => el.hover((s) => s.text_color(c.interactive))
          .on_click(() => command("agent.focus", { terminal: e.address })))
        .child(`${clock(e.at)} ${e.text}`))));

    return v_flex()
      .id("flotilla-tad")
      .size_full()
      .gap(SPACE.one)
      .p(SPACE.one)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .on_size_change((size, cx) => this.trackWidth(size, cx))
      .child(
        h_flex().gap(SPACE.one).items_center()
          .child(div().flex_1().text_color(c.heading).child("TAD-OHW"))
          // His mood word only pulses when he has news for you.
          .child(face === "alert" ? pulse(moodWord, "urgent") : face === "happy" ? pulse(moodWord, "ambient") : moodWord)
          .child(div().id("tad-fold").px(SPACE.half).text_color(c.faint).hover((s) => s.text_color(c.interactive))
            .tooltip("Fold TAD-OHW").on_click(() => this.fold()).child("»")))
      .child(framed(t, h_flex().h(FRAME_H).child(portrait).child(this.shipCard(t, fleet))))
      .child(
        v_flex().id("tad-feed").flex_1().min_h(0).gap(SPACE.one).overflow_y_scrollbar().track_scroll(this.feed)
          .when(Boolean(briefingCard), (el) => el.child(briefingCard))
          .when(Boolean(report), (el) => el.child(report))
          .children(this.log.entries.map((entry, i) =>
            div()
              .id(`tad-line-${i}`)
              .text_color(i === 0 ? (kindColor[entry.kind] ?? c.text) : c.quiet)
              .opacity(i < 3 ? 1 : 0.6)
              .when(Boolean(entry.address), (el) =>
                el.hover((s) => s.text_color(c.interactive)).on_click(() => command("agent.focus", { terminal: entry.address })))
              .when(Boolean(entry.sector), (el) =>
                el.hover((s) => s.text_color(c.interactive)).on_click((_e, cx) => this.ciReport(entry.sector, cx)))
              // Inbox and main branch news open their issue, PR or run on GitHub.
              .when(Boolean(entry.url) && !entry.address && !entry.sector, (el) =>
                el.hover((s) => s.text_color(c.interactive)).on_click(() => openUrl(entry.url)))
              .child(`${clock(entry.at)} ${entry.text}`))));
  }
}
