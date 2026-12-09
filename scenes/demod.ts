/**
 * How a TV reads an angle: synchronous demodulation, as PALindrome does it.
 *
 * The colour arrives as a fast wiggle. The set spins its own dot in step with
 * the burst (the Phasor on the next slide); its real and imaginary parts are a
 * cos and a sin wave. Multiply the colour by each and average (low-pass): what
 * is left is U and V, the arrow from the PAL slide. Riding along with the dot,
 * the colour stands still.
 *
 * The maths is exact, not a cartoon: the average of cos(kx - h) cos(kx) is
 * cos(h)/2, and with sin it's sin(h)/2. Only the frequency is slowed (three
 * cycles on screen), as on the other slides.
 *
 * The code is the real loop from PALindrome's ChromaDecoder::decode_segment.
 * The last beat brings back the PAL slide's phase error: the wiggle slides,
 * the arrow turns, the colour goes wrong.
 */

import gsap from "gsap";

import type { SceneContext } from "../anim/reveal-scene.js";
import { captions } from "./caption.js";
import { codeBlock } from "./code.js";
import { SKIN, css, el, hueRing, plot, rgbToYuv, uniqueId, yuvToRgb } from "./lib.js";

const ERROR_DEG = 40; // as on the PAL slide

// The TV's own dot.
const DX = 175;
const DY = 300;
const DR = 95;

// Wave columns: the dot's shadows, then the products.
const REF_X = 360;
const PROD_X = 830;
const WAVE_W = 360;
const CYCLES = 3;
const AMP = 52;
const PAMP = 80; // products are taller, so their lopsidedness shows
const CHROMA_Y = 75;
const COS_Y = 225;
const SIN_Y = 380;

// The result: a small U/V wheel with the decoded arrow and colour.
const WX = 1410;
const WY = 230;
const WR = 140;

const SOURCE = [
  "for (std::size_t k = 0; k < n; ++k) {",
  "  mu[k] = chroma[k] * nco_phasor_.real_f();",
  "  mv[k] = chroma[k] * nco_phasor_.imag_f();",
  "  nco_phasor_.advance(nco_step_);",
  "}",
  "const auto raw_u = lp_u_.process(mu);  // low-pass",
  "const auto raw_v = lp_v_.process(mv);",
];

const k = (2 * Math.PI * CYCLES) / WAVE_W;
const rot = (theta: number) => (-theta * 180) / Math.PI;

export default function ({ stage, steps }: SceneContext): void {
  const back = stage.clusterLayer;
  const { y, u, v } = rgbToYuv(SKIN);
  const theta = Math.atan2(v, u);
  const mag = Math.hypot(u, v);
  const err = (ERROR_DEG * Math.PI) / 180;
  const colourAt = (angle: number, m = mag) =>
    css(yuvToRgb(y, m * Math.cos(angle), m * Math.sin(angle)));

  // The hue being sent, in radians; the last beat adds the phase error.
  const sig = { hue: theta };

  /** A wave group revealed left to right by a clip rect. */
  const revealed = (cls: string) => {
    const clipId = uniqueId("demod");
    const clip = el("clipPath", { id: clipId }, back);
    const reveal = el("rect", { x: 0, y: -50, width: 0, height: 900 }, clip);
    const path = el("path", { class: cls, "clip-path": `url(#${clipId})` }, back);
    return { path, reveal };
  };
  const axis = (x: number, yy: number) =>
    el("line", { class: "demod-axis", x1: x, x2: x + WAVE_W, y1: yy, y2: yy }, back);
  const rowLabel = (x: number, yy: number, text: string, cls = "") =>
    stage.label({ x, y: yy, text, anchor: "end", className: `demod-label ${cls}` });

  // --- the colour, arriving ------------------------------------------------------
  axis(REF_X, CHROMA_Y);
  const chroma = revealed("wave chroma");
  rowLabel(REF_X - 24, CHROMA_Y, "colour in", "chroma-label");

  // --- the TV's own dot, and its two shadows --------------------------------------
  const dotGroup = el("g", { opacity: 0 }, back);
  el("circle", { class: "phase-circle", cx: DX, cy: DY, r: DR }, dotGroup);
  const spinOuter = el("g", { transform: `translate(${DX},${DY})` }, dotGroup);
  const spin = el("g", {}, spinOuter);
  el("line", { class: "phasor-arm", x1: 0, y1: 0, x2: DR, y2: 0 }, spin);
  el("circle", { class: "phase-dot reference", cx: DR, cy: 0, r: 13 }, spin);
  gsap.set(spin, { svgOrigin: "0 0", rotation: 0 });
  stage.label({
    x: DX,
    y: DY + DR + 44,
    text: "nco_phasor_",
    className: "demod-code-label",
    parent: dotGroup,
  });

  const refRows = el("g", { opacity: 0 }, back);
  for (const [yy, text] of [
    [COS_Y, "real_f()"],
    [SIN_Y, "imag_f()"],
  ] as const) {
    el("line", { class: "demod-axis", x1: REF_X, x2: REF_X + WAVE_W, y1: yy, y2: yy }, refRows);
    stage.label({
      x: REF_X - 16,
      y: yy - AMP - 14,
      text,
      anchor: "start",
      className: "demod-code-label",
      parent: refRows,
    });
  }
  const cosWave = revealed("wave reference");
  const sinWave = revealed("wave reference");
  cosWave.path.setAttribute(
    "d",
    plot(REF_X, REF_X + WAVE_W, (x) => COS_Y - AMP * Math.cos(k * (x - REF_X))),
  );
  sinWave.path.setAttribute(
    "d",
    plot(REF_X, REF_X + WAVE_W, (x) => SIN_Y - AMP * Math.sin(k * (x - REF_X))),
  );

  // --- the products, and their averages -------------------------------------------
  const prodRows = el("g", { opacity: 0 }, back);
  for (const yy of [COS_Y, SIN_Y]) {
    el("line", { class: "demod-axis", x1: PROD_X, x2: PROD_X + WAVE_W, y1: yy, y2: yy }, prodRows);
    stage.label({
      x: (REF_X + WAVE_W + PROD_X) / 2,
      y: yy,
      text: "×",
      className: "demod-op",
      parent: prodRows,
    });
  }
  stage.label({
    x: PROD_X + WAVE_W / 2,
    y: CHROMA_Y,
    text: "colour × each",
    className: "demod-label chroma-label",
    parent: prodRows,
  });
  const prodU = revealed("wave product");
  const prodV = revealed("wave product");
  const meanU = el(
    "line",
    { class: "demod-mean", x1: PROD_X, x2: PROD_X + WAVE_W, opacity: 0 },
    back,
  );
  const meanV = el(
    "line",
    { class: "demod-mean", x1: PROD_X, x2: PROD_X + WAVE_W, opacity: 0 },
    back,
  );
  const meanLabels = el("g", { opacity: 0 }, back);
  const labelU = stage.label({
    x: PROD_X + WAVE_W + 18,
    y: COS_Y,
    text: "U",
    anchor: "start",
    className: "demod-uv",
    parent: meanLabels,
  });
  const labelV = stage.label({
    x: PROD_X + WAVE_W + 18,
    y: SIN_Y,
    text: "V",
    anchor: "start",
    className: "demod-uv",
    parent: meanLabels,
  });

  // --- the result: the arrow from the PAL slide, and its colour -------------------
  const result = el("g", { opacity: 0 }, back);
  hueRing(result, WX, WY, WR - 18, WR, (a) => colourAt(a, 0.3));
  const wheelAxes = el("g", { class: "wave-axes" }, result);
  el("line", { x1: WX - WR + 22, x2: WX + WR - 22, y1: WY, y2: WY }, wheelAxes);
  el("line", { x1: WX, x2: WX, y1: WY - WR + 22, y2: WY + WR - 22 }, wheelAxes);
  const arrowOuter = el("g", { transform: `translate(${WX},${WY})` }, result);
  const arrow = el("g", { class: "phasor sent" }, arrowOuter);
  const ALEN = WR - 30;
  el("line", { x1: 0, y1: 0, x2: ALEN - 18, y2: 0 }, arrow);
  el("polygon", { points: `${ALEN},0 ${ALEN - 24},-12 ${ALEN - 24},12` }, arrow);
  const swatch = el(
    "rect",
    { class: "swatch", x: WX - 90, y: WY + WR + 30, width: 180, height: 80, rx: 12 },
    result,
  );
  stage.label({
    x: WX,
    y: WY + WR + 145,
    text: "decoded",
    className: "swatch-label",
    parent: result,
  });

  // --- the code --------------------------------------------------------------------
  const code = codeBlock(back, { x: 50, y: 520, lines: SOURCE, size: 23, width: 730 });

  // Everything that depends on the hue being sent, redrawn when it changes.
  const render = () => {
    const h = sig.hue;
    const c = (x: number) => Math.cos(k * (x - REF_X) - h);
    const kp = (x: number) => k * (x - PROD_X);
    chroma.path.setAttribute(
      "d",
      plot(REF_X, REF_X + WAVE_W, (x) => CHROMA_Y - AMP * c(x)),
    );
    prodU.path.setAttribute(
      "d",
      plot(PROD_X, PROD_X + WAVE_W, (x) => COS_Y - PAMP * Math.cos(kp(x) - h) * Math.cos(kp(x))),
    );
    prodV.path.setAttribute(
      "d",
      plot(PROD_X, PROD_X + WAVE_W, (x) => SIN_Y - PAMP * Math.cos(kp(x) - h) * Math.sin(kp(x))),
    );
    const mu = Math.cos(h) / 2;
    const mv = Math.sin(h) / 2;
    for (const [line, label, base, m] of [
      [meanU, labelU, COS_Y, mu],
      [meanV, labelV, SIN_Y, mv],
    ] as const) {
      const yy = base - PAMP * m;
      line.setAttribute("y1", `${yy}`);
      line.setAttribute("y2", `${yy}`);
      label.el.setAttribute("y", `${yy}`);
    }
    gsap.set(arrow, { svgOrigin: "0 0", rotation: rot(h) });
    swatch.setAttribute("fill", colourAt(h));
  };

  const light = (idx: number[], t: number) =>
    code.lines.forEach((l, i) =>
      steps.to(l.g, { "--active": idx.includes(i) ? 1 : 0, duration: 0.3 }, t),
    );
  const draw = (w: { reveal: SVGRectElement }, x: number, at: number, duration = 1.2) =>
    steps.fromTo(
      w.reveal,
      { attr: { x: x - 10, width: 0 } },
      { attr: { x: x - 10, width: WAVE_W + 20 }, duration, ease: "none", immediateRender: false },
      at,
    );

  const caption = captions(stage, steps, { x: 1190, y: 600, anchor: "middle" });

  // 1. The colour arrives, wiggling 4.43 million times a second.
  let t = steps.now();
  draw(chroma, REF_X, t);
  caption(t, null, "4.43 MHz. What angle is that?");
  steps.step();

  // 2. The TV spins its own dot, in step with the burst: two shadows.
  t = steps.now();
  light([3], t);
  steps
    .to(dotGroup, { opacity: 1, duration: 0.3 }, t)
    .to(refRows, { opacity: 1, duration: 0.3 }, t)
    .to(spin, { rotation: -360 * CYCLES, duration: 1.8, ease: "none" }, t + 0.2);
  draw(cosWave, REF_X, t + 0.2, 1.8);
  draw(sinWave, REF_X, t + 0.2, 1.8);
  caption(t, null, "the TV's own dot, in step with the burst");
  steps.step();

  // 3. Multiply the colour by each shadow.
  t = steps.now();
  light([1, 2], t);
  steps.to(prodRows, { opacity: 1, duration: 0.3 }, t);
  draw(prodU, PROD_X, t + 0.2);
  draw(prodV, PROD_X, t + 0.2);
  caption(t, null, "multiply: wiggly, but lopsided");
  steps.step();

  // 4. Average (low-pass): U and V. That's the arrow, and the colour.
  t = steps.now();
  light([5, 6], t);
  steps
    .to([prodU.path, prodV.path], { opacity: 0.3, duration: 0.4 }, t)
    .to([meanU, meanV, meanLabels], { opacity: 1, duration: 0.4 }, t + 0.2)
    .to(result, { opacity: 1, duration: 0.5 }, t + 0.5)
    .fromTo(arrow, { scale: 0, immediateRender: false }, { scale: 1, duration: 0.6 }, t + 0.6);
  caption(t, null, "average: U and V. The arrow!");
  steps.step();

  // 5. The phase error from the PAL slide: the wiggle slides, the arrow turns.
  t = steps.now();
  light([], t);
  steps.to(sig, { hue: theta + err, duration: 1.4, ease: "sine.inOut" }, t);
  caption(t, null, "phase error: wrong angle, wrong colour", "warn");
  steps.step();

  // Redraw from the ticker when the hue moves (see scenes/pal.ts for why).
  let drawn = NaN;
  gsap.ticker.add(() => {
    if (sig.hue === drawn) return;
    drawn = sig.hue;
    render();
  });
  render();
}
