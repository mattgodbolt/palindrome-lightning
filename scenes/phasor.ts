/**
 * "Phase is an angle" from the PAL slide, as PALindrome's C++: the set's
 * crystal oscillator (ChromaDecoder's nco_phasor_, kept in step with the
 * burst), a dot going round a circle.
 *
 * A unit complex number multiplied by a fixed step once per sample IS the dot:
 * the oscillator every PAL decoder needs. Three beats: the multiply, what
 * std::complex's operator* really compiles to (a NaN check and a call), and
 * rounding drift with the counted renormalisation that cures it.
 *
 * Everything on the circle is a pure function of one number, `spin.a` (turns
 * so far), so the drift and the renormalisation sawtooth seek cleanly.
 */

import gsap from "gsap";

import type { SceneContext } from "../anim/reveal-scene.js";
import { captions } from "./caption.js";
import { codeBlock } from "./code.js";
import { el } from "./lib.js";

const CX = 1270;
const CY = 270;
const R = 190;
const SAMPLES_PER_TURN = 16;
const TRAIL = 20;
const DRIFT = 0.15; // radius gained per turn: rounding error, exaggerated hugely

// Turns: spin cleanly to A1, drift to A2, then renormalise once a turn to A3.
const A1 = 2;
const A2 = 4;
const A3 = 7;

/** |z| as a function of turns so far: 1, then a ramp, then a sawtooth. */
function radius(a: number): number {
  if (a <= A1) return 1;
  if (a <= A2) return 1 + DRIFT * (a - A1);
  return 1 + DRIFT * (a - A2 - Math.floor(a - A2));
}

const SOURCE = [
  "class Phasor {",
  "  std::complex<double> z_{1.0, 0.0};",
  "  unsigned since_renorm_ = 0;",
  "",
  "public:",
  "  void advance(std::complex<double> step) noexcept {",
  "    z_ = z_ * step;",
  "    if (++since_renorm_ >= 1024) [[unlikely]] {",
  "      z_ /= std::abs(z_);",
  "      since_renorm_ = 0;",
  "    }",
  "  }",
  "};",
];
const MULTIPLY = 6;
const RENORM = [7, 8, 9];

// What `z_ * step` compiles to: GCC 16.2, -O2 -march=haswell (checked on
// Compiler Explorer). The finite path, then a NaN test that calls out.
const ASM = [
  "vfmaddsub132pd  xmm1, xmm0, xmm2",
  "vunpckhpd       xmm0, xmm1, xmm1",
  "vucomisd        xmm1, xmm0",
  "jp              .L5",
  "...",
  "call            __muldc3",
];

// The panel under the circle: the asm, later swapped for a |z| graph.
const PX = 980;
const PY = 540;
const PW = 580;

export default function ({ stage, steps }: SceneContext): void {
  const back = stage.clusterLayer;
  const code = codeBlock(back, { x: 60, y: 30, lines: SOURCE, size: 26, width: 880 });
  const line = code.lines;
  // The rewrite of the multiply, laid over the original line.
  const cmul = codeBlock(back, {
    x: 60,
    y: 30 + MULTIPLY * code.lineH,
    lines: ["    z_ = cmul(z_, step);   // by hand"],
    size: 26,
    width: 880,
    opacity: 0,
  });

  // --- the circle ------------------------------------------------------------
  el("circle", { class: "phase-circle", cx: CX, cy: CY, r: R }, back);
  const axes = el("g", { class: "wave-axes" }, back);
  el("line", { x1: CX - R - 40, x2: CX + R + 40, y1: CY, y2: CY }, axes);
  el("line", { x1: CX, x2: CX, y1: CY - R - 40, y2: CY + R + 40 }, axes);
  const trail = Array.from({ length: TRAIL }, () =>
    el("circle", { class: "sample-dot", r: 7, opacity: 0 }, back),
  );
  const arm = el("line", { class: "phasor-arm", x1: CX, y1: CY, x2: CX + R, y2: CY }, back);
  const dot = el("circle", { class: "phase-dot reference", cx: CX + R, cy: CY, r: 15 }, back);
  stage.label({ x: CX + R + 50, y: CY - 24, text: "re", className: "axis-label" });
  stage.label({ x: CX + 20, y: CY - R - 40, text: "im", className: "axis-label", anchor: "start" });

  // --- the panel: asm first ---------------------------------------------------
  const asmPanel = el("g", { opacity: 0 }, back);
  stage.label({
    x: PX,
    y: PY - 26,
    text: "z_ * step, compiled:",
    anchor: "start",
    className: "panel-label",
    parent: asmPanel,
  });
  const asm = codeBlock(asmPanel, {
    x: PX,
    y: PY,
    lines: ASM,
    size: 24,
    width: PW,
    className: "asm",
  });
  const strike = el("g", { class: "strike", opacity: 0 }, asmPanel);
  for (const i of [3, 5]) {
    const yy = PY + i * asm.lineH + asm.lineH / 2;
    el("line", { x1: PX - 6, x2: PX + PW - 30, y1: yy, y2: yy }, strike);
  }

  // --- ...then the |z| graph --------------------------------------------------
  const GX = PX + 70;
  const GW = PW - 90;
  const GY = PY + 190; // |z| = 1
  const GH = 400; // px per unit of |z|
  const gx = (a: number) => GX + (a / A3) * GW;
  const gy = (r: number) => GY - (r - 1) * GH * 1.0;
  const graph = el("g", { opacity: 0 }, back);
  el("line", { class: "graph-axis", x1: GX, x2: GX + GW, y1: GY, y2: GY }, graph);
  el("line", { class: "graph-axis", x1: GX, x2: GX, y1: GY + 10, y2: gy(1 + DRIFT * 2.4) }, graph);
  stage.label({
    x: GX - 16,
    y: GY,
    text: "1.0",
    anchor: "end",
    className: "panel-label",
    parent: graph,
  });
  stage.label({
    x: GX - 16,
    y: gy(1 + DRIFT * 2),
    text: "|z|",
    anchor: "end",
    className: "axis-label",
    parent: graph,
  });
  const trace = el("path", { class: "wave magnitude" }, graph);

  // --- drawing, from spin.a alone ---------------------------------------------
  const spin = { a: 0 };
  const point = (a: number) => {
    const r = R * radius(a);
    const ang = 2 * Math.PI * a;
    return { x: CX + r * Math.cos(ang), y: CY - r * Math.sin(ang) };
  };
  const render = () => {
    const a = spin.a;
    const p = point(a);
    arm.setAttribute("x2", `${p.x}`);
    arm.setAttribute("y2", `${p.y}`);
    dot.setAttribute("cx", `${p.x}`);
    dot.setAttribute("cy", `${p.y}`);
    // The samples so far: one dot per advance(), fading with age.
    const latest = Math.floor(a * SAMPLES_PER_TURN);
    trail.forEach((c, i) => {
      const n = latest - i;
      const sa = n / SAMPLES_PER_TURN;
      const visible = n >= 0 && a > 0;
      const q = point(sa);
      c.setAttribute("cx", `${q.x}`);
      c.setAttribute("cy", `${q.y}`);
      c.setAttribute("opacity", visible ? `${0.9 * (1 - i / TRAIL)}` : "0");
    });
    const pts: string[] = [];
    for (let s = 0; s <= a + 1e-9; s += 0.02)
      pts.push(`${gx(s).toFixed(1)},${gy(radius(s)).toFixed(1)}`);
    trace.setAttribute("d", pts.length > 1 ? `M${pts.join("L")}` : "");
  };
  const turn = (from: number, to: number, at: number) =>
    steps.fromTo(
      spin,
      { a: from },
      { a: to, duration: (to - from) * 0.9 + 0.6, ease: "sine.inOut", immediateRender: false },
      at,
    );

  const caption = captions(stage, steps, { x: 60, y: 600 });
  const light = (idx: number[], t: number) => {
    line.forEach((l, i) => {
      const on = idx.includes(i);
      steps.to(
        l.g,
        { "--active": on ? 1 : 0, opacity: on || idx.length === 0 ? 1 : 0.45, duration: 0.3 },
        t,
      );
    });
  };

  // 1. One multiply per sample: once round per cycle.
  let t = steps.now();
  light([MULTIPLY], t);
  turn(0, A1, t);
  caption(t, null, "one complex multiply per sample");
  steps.step();

  // 2. What that multiply compiles to.
  t = steps.now();
  steps.to(asmPanel, { opacity: 1, duration: 0.4 }, t);
  for (const i of [3, 5]) steps.to(asm.lines[i].g, { "--warn": 1, duration: 0.3 }, t + 0.4);
  caption(t, null, "operator*: checks for NaN, then calls out", "warn");
  steps.step();

  // 3. Do the arithmetic by hand: same maths, no branch, no call.
  t = steps.now();
  steps
    .to(line[MULTIPLY].text, { opacity: 0, duration: 0.3 }, t)
    .to(line[MULTIPLY].g, { "--active": 0, duration: 0.3 }, t)
    .to(cmul.group, { opacity: 1, duration: 0.3 }, t + 0.2)
    .to(cmul.lines[0].g, { "--active": 1, duration: 0.3 }, t + 0.2)
    .to(strike, { opacity: 1, duration: 0.3 }, t + 0.4);
  caption(t, null, "same maths by hand: no branch, no call");
  steps.step();

  // 4. Rounding: every multiply nudges |z| a little. It adds up.
  t = steps.now();
  steps
    .to(asmPanel, { opacity: 0, duration: 0.3 }, t)
    .to(graph, { opacity: 1, duration: 0.3 }, t + 0.2)
    .to(cmul.lines[0].g, { "--active": 0, duration: 0.3 }, t);
  light([], t);
  turn(A1, A2, t + 0.2);
  caption(t, null, "rounding: |z| drifts off the circle (exaggerated!)", "warn");
  steps.step();

  // 5. Every 1024 samples, put it back on the circle.
  t = steps.now();
  light(RENORM, t);
  steps.to(cmul.group, { opacity: 0.45, duration: 0.3 }, t);
  turn(A2, A3, t + 0.2);
  caption(t, null, "every 1024 samples: back on the circle");
  steps.step();

  // Redraw from the ticker, only when the spin moved (see scenes/pal.ts for why
  // not from the timeline itself).
  let drawn = NaN;
  gsap.ticker.add(() => {
    if (spin.a === drawn) return;
    drawn = spin.a;
    render();
  });
  render();
}
