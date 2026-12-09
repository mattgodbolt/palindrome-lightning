/**
 * PALindrome's render pipeline: one description, run serially or as a
 * senders/receivers (stdexec) pipeline with a thread per stage.
 *
 * A Gantt chart on one shared time axis: the same six blocks of work, back to
 * back on one thread, then overlapped across three. The stdexec chain is what
 * hops a block from one stage's thread to the next. Both runs produce the same
 * picture, bit for bit (PipelineRunTest checks threaded == serial).
 *
 * Stage costs are a cartoon (roughly balanced, as docs/performance.md
 * measures them), not timings.
 */

import type { SceneContext } from "../anim/reveal-scene.js";
import { captions } from "./caption.js";
import { codeBlock } from "./code.js";
import { el } from "./lib.js";

const STAGES = [
  { name: "source", cls: "src", cost: 0.8 },
  { name: "decode", cls: "dec", cost: 1.0 },
  { name: "deposit", cls: "dep", cost: 0.9 },
];
const BLOCKS = 6;

const GX = 330;
const GW = 1230;
const ROW_H = 46;
const SERIAL_Y = 262;
const THREAD_Y = 380; // first threaded row; the rest follow at ROW_STEP
const ROW_STEP = 58;
const SECONDS_PER_UNIT = 0.16; // animation playback speed

const SOURCE = [
  "pipe::run(threaded, kInFlight,",
  "    [&](auto emit) { stream_envelope(rec, opts, emit, kBlock); },",
  "    pipe::transform<DecodedBlock>(kInFlight,",
  "        [&](auto env, auto &out) { decoder.decode_into(out, env); }),",
  "    pipe::sink([&](const DecodedBlock &b) { decoder.deposit(b); }));",
];
const STAGE_LINES = [1, 3, 4];

// Inside pipe::run, per block (simplified from pipeline_run.hpp).
const SENDER = [
  "just(std::move(block))",
  "  | continues_on(decode.scheduler())",
  "  | then(decode_into)",
  "  | continues_on(sink.scheduler())",
  "  | then(deposit);",
];

interface Bar {
  stage: number;
  block: number;
  start: number;
  end: number;
}

/** Serial: every stage of every block, one after another. */
function serialSchedule(): Bar[] {
  const bars: Bar[] = [];
  let t = 0;
  for (let b = 0; b < BLOCKS; b++)
    STAGES.forEach((s, i) => {
      bars.push({ stage: i, block: b, start: t, end: t + s.cost });
      t += s.cost;
    });
  return bars;
}

/** Threaded: a stage starts a block once it's free and the block has arrived. */
function threadedSchedule(): Bar[] {
  const bars: Bar[] = [];
  const free = STAGES.map(() => 0);
  for (let b = 0; b < BLOCKS; b++) {
    let ready = 0;
    STAGES.forEach((s, i) => {
      const start = Math.max(free[i], ready);
      bars.push({ stage: i, block: b, start, end: start + s.cost });
      free[i] = ready = start + s.cost;
    });
  }
  return bars;
}

export default function ({ stage, steps }: SceneContext): void {
  const back = stage.clusterLayer;
  const serial = serialSchedule();
  const threaded = threadedSchedule();
  const total = serial[serial.length - 1].end;
  const X = (u: number) => GX + (u / total) * GW;

  const code = codeBlock(back, { x: 50, y: 16, lines: SOURCE, size: 24, width: 1010 });
  STAGE_LINES.forEach((l, i) => code.lines[l].g.classList.add(`stage-${STAGES[i].cls}`));
  const sender = codeBlock(back, {
    x: 1110,
    y: 16,
    lines: SENDER,
    size: 21,
    width: 470,
    className: "sender",
    opacity: 0,
  });

  // --- rows -------------------------------------------------------------------
  const rowLabel = (y: number, text: string, cls: string, parent: Element) =>
    stage.label({
      x: GX - 24,
      y: y + ROW_H / 2,
      text,
      anchor: "end",
      className: `row-label ${cls}`,
      parent,
    });
  const serialRow = el("g", { opacity: 0 }, back);
  el(
    "rect",
    { class: "gantt-lane", x: GX, y: SERIAL_Y, width: GW, height: ROW_H, rx: 6 },
    serialRow,
  );
  rowLabel(SERIAL_Y, "--no-threads", "", serialRow);
  const threadRows = el("g", { opacity: 0 }, back);
  STAGES.forEach((s, i) => {
    const y = THREAD_Y + i * ROW_STEP;
    el("rect", { class: "gantt-lane", x: GX, y, width: GW, height: ROW_H, rx: 6 }, threadRows);
    rowLabel(y, `${s.name} thread`, `stage-${s.cls}`, threadRows);
  });

  const drawBars = (bars: Bar[], rowY: (b: Bar) => number) =>
    bars.map((b) => {
      const g = el("g", {}, back);
      const rect = el(
        "rect",
        {
          class: `gantt-bar stage-${STAGES[b.stage].cls}`,
          x: X(b.start),
          y: rowY(b) + 4,
          width: 0,
          height: ROW_H - 8,
          rx: 4,
        },
        g,
      );
      const num = stage.label({
        x: (X(b.start) + X(b.end)) / 2,
        y: rowY(b) + ROW_H / 2,
        text: `${b.block + 1}`,
        className: "gantt-num",
        parent: g,
      });
      num.el.setAttribute("opacity", "0");
      return { b, rect, num: num.el };
    });
  const serialBars = drawBars(serial, () => SERIAL_Y);
  const threadBars = drawBars(threaded, (b) => THREAD_Y + b.stage * ROW_STEP);

  /** Play a schedule in (cartoon) real time from `t`. */
  const play = (bars: ReturnType<typeof drawBars>, t: number) => {
    for (const { b, rect, num } of bars) {
      const at = t + b.start * SECONDS_PER_UNIT;
      const duration = (b.end - b.start) * SECONDS_PER_UNIT;
      steps
        .to(rect, { attr: { width: X(b.end) - X(b.start) - 2 }, duration, ease: "none" }, at)
        .to(num, { opacity: 1, duration: 0.1 }, at + duration);
    }
  };

  // Finish lines, so the gap between the two runs is the point.
  const finish = (u: number, y0: number, y1: number) =>
    el("line", { class: "finish-line", x1: X(u), x2: X(u), y1: y0, y2: y1, opacity: 0 }, back);
  const threadEnd = threaded[threaded.length - 1].end;
  const serialFinish = finish(total, SERIAL_Y - 10, THREAD_Y + 2 * ROW_STEP + ROW_H + 10);
  const threadFinish = finish(threadEnd, THREAD_Y - 10, THREAD_Y + 2 * ROW_STEP + ROW_H + 10);

  // The hops for one block: source -> decode -> deposit, each a continues_on.
  const HOP_BLOCK = 2;
  const hopOf = (s: number) => threaded.find((b) => b.block === HOP_BLOCK && b.stage === s)!;
  const hops = [0, 1].map((s) => {
    const from = hopOf(s);
    const to = hopOf(s + 1);
    const x0 = X(from.end);
    const y0 = THREAD_Y + s * ROW_STEP + ROW_H - 4;
    const x1 = X(to.start) + 10;
    const y1 = THREAD_Y + (s + 1) * ROW_STEP + 4;
    return stage.path({
      className: "hop",
      d: `M${x0},${y0} C${x0 + 30},${y0 + 10} ${x1 - 20},${y1 - 14} ${x1},${y1}`,
    });
  });

  // --- the result: two pictures, the same ---------------------------------------
  const result = el("g", { opacity: 0 }, back);
  const pic = (x: number, label: string) => {
    el("rect", { class: "tv-bezel", x: x - 10, y: 606, width: 260, height: 208, rx: 14 }, result);
    el("image", { href: "images/wb3-frame.jpg", x, y: 616, width: 240, height: 188 }, result);
    stage.label({ x: x + 120, y: 590, text: label, className: "swatch-label", parent: result });
  };
  pic(980, "serial");
  pic(1340, "threaded");
  stage.label({ x: 1295, y: 710, text: "==", className: "equals", parent: result });

  const caption = captions(stage, steps, { x: 50, y: 660 });

  // 1. One description; run it serially: one block after another.
  let t = steps.now();
  STAGE_LINES.forEach((l, i) =>
    steps.to(code.lines[l].g, { "--active": 1, duration: 0.3 }, t + i * 0.15),
  );
  steps.to(serialRow, { opacity: 1, duration: 0.3 }, t);
  play(serialBars, t + 0.4);
  steps.to(serialFinish, { opacity: 1, duration: 0.2 }, t + 0.4 + total * SECONDS_PER_UNIT);
  caption(t, null, "serial: one block after another");
  steps.step();

  // 2. Threaded: a thread per stage, the blocks overlap.
  t = steps.now();
  steps.to(threadRows, { opacity: 1, duration: 0.3 }, t);
  play(threadBars, t + 0.4);
  steps.to(threadFinish, { opacity: 1, duration: 0.2 }, t + 0.4 + threadEnd * SECONDS_PER_UNIT);
  caption(t, null, "threaded: a thread per stage, overlapped");
  steps.step();

  // 3. How a block gets from thread to thread: senders.
  t = steps.now();
  steps.to(sender.group, { opacity: 1, duration: 0.4 }, t);
  for (const i of [1, 3]) steps.to(sender.lines[i].g, { "--active": 1, duration: 0.3 }, t + 0.5);
  hops.forEach((h, i) => steps.draw(h, { duration: 0.4 }, t + 0.6 + i * 0.3));
  for (const { b, rect } of threadBars)
    if (b.block === HOP_BLOCK) steps.to(rect, { "--active": 1, duration: 0.3 }, t + 0.5);
  caption(t, null, "stdexec: continues_on hops to the next thread");
  steps.step();

  // 4. And the picture is the same, bit for bit.
  t = steps.now();
  steps.to(result, { opacity: 1, duration: 0.5 }, t);
  caption(t, null, "same pixels, bit for bit (tested!)");
  steps.step();
}
