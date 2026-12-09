/**
 * The std::simd teaser. PALindrome's front-end FIR, decimating by two, is
 * hand-written AVX2 today: eight outputs at once, each wanting every other
 * input sample, which in intrinsics is a load-shuffle-permute dance. In C++26
 * std::simd the "every other sample" is a lambda.
 *
 * Both listings are real. The AVX2 one is the 8-wide d == 2 tier of
 * convolve_strip in PALindrome's lib/fir.cpp; the std::simd one compiles on
 * GCC 16.2 (x86-64) to vpermd/vblendps + vfmadd231ps, checked on Compiler
 * Explorer 2026-12-09. The status board was checked the same day: GCC 16.2 and
 * trunk for AArch64 have no <simd>, nor does Clang trunk's libc++, and GCC's
 * has no simd math (std::simd::fma fails to compile).
 */

import type { SceneContext } from "../anim/reveal-scene.js";
import { captions } from "./caption.js";
import { codeBlock } from "./code.js";
import { el } from "./lib.js";

const AVX2 = [
  "const __m256i even = _mm256_setr_epi32(0, 1, 4, 5, 2, 3, 6, 7);",
  "for (; k + 8 <= outputs; k += 8) {",
  "  __m256 a = _mm256_setzero_ps();",
  "  for (std::size_t t = 0; t < n; ++t) {",
  "    const __m256 lo = _mm256_loadu_ps(window + 2 * k + t);",
  "    const __m256 hi = _mm256_loadu_ps(window + 2 * k + t + 8);",
  "    const __m256 sh = _mm256_shuffle_ps(lo, hi, _MM_SHUFFLE(2, 0, 2, 0));",
  "    a = _mm256_fmadd_ps(_mm256_broadcast_ss(taps + t),",
  "                        _mm256_permutevar8x32_ps(sh, even), a);",
  "  }",
  "  _mm256_storeu_ps(y + k, a);",
  "}",
];
const AVX2_UGLY = [0, 4, 5, 6, 8];

const SIMD = [
  "using V = std::simd::vec<float, 8>;",
  "using W = std::simd::vec<float, 16>;",
  "for (; k + 8 <= outputs; k += 8) {",
  "  V a{};",
  "  for (std::size_t t = 0; t < n; ++t) {",
  "    auto w = std::simd::unchecked_load<W>(window + 2 * k + t, 16);",
  "    a += taps[t] * std::simd::permute<8>(w, [](auto i) { return 2 * i; });",
  "  }",
  "  std::simd::unchecked_store(a, y + k, 8);",
  "}",
];
const SIMD_NICE = 6;

const STATUS: [string, boolean][] = [
  ["GCC 16, x86-64", true],
  ["GCC 16, AArch64", false],
  ["Clang (libc++)", false],
  ["simd maths (fma)", false],
];

// The lane diagram.
const WX = 220;
const CELL = 48;
const N_WINDOW = 24;
const WY = 40;
const AY = 200;
const LANES = 8;
const TAPS = 3;

export default function ({ stage, steps }: SceneContext): void {
  const back = stage.clusterLayer;

  // --- lanes: window samples above, eight accumulators below ------------------
  const lanes = el("g", {}, back);
  const windowCells = Array.from({ length: N_WINDOW }, (_, j) => {
    const r = el(
      "rect",
      { class: "lane-cell", x: WX + j * CELL, y: WY, width: CELL - 6, height: 50, rx: 6 },
      lanes,
    );
    return r;
  });
  const accX = (l: number) => WX + (2 * l + 1) * CELL + (CELL - 6) / 2;
  const accCells = Array.from({ length: LANES }, (_, l) =>
    el(
      "rect",
      { class: "lane-cell acc", x: accX(l) - 42, y: AY, width: 84, height: 50, rx: 6 },
      lanes,
    ),
  );
  stage.label({
    x: WX - 24,
    y: WY + 25,
    text: "window",
    anchor: "end",
    className: "row-label",
    parent: lanes,
  });
  stage.label({
    x: WX - 24,
    y: AY + 25,
    text: "8 outputs",
    anchor: "end",
    className: "row-label",
    parent: lanes,
  });
  const wires = Array.from({ length: TAPS }, (_, t) =>
    Array.from({ length: LANES }, (_, l) => {
      const j = 2 * l + t;
      const x0 = WX + j * CELL + (CELL - 6) / 2;
      return el(
        "line",
        { class: "lane-wire", x1: x0, y1: WY + 54, x2: accX(l), y2: AY - 4, opacity: 0 },
        lanes,
      );
    }),
  );
  const tapLabels = Array.from({ length: TAPS }, (_, t) => {
    const l = stage.label({
      x: WX + N_WINDOW * CELL + 40,
      y: (WY + AY + 50) / 2,
      text: `× taps[${t}]`,
      anchor: "start",
      className: "tap-label",
      parent: lanes,
    });
    l.el.setAttribute("opacity", "0");
    return l.el;
  });

  // --- the code: AVX2, then std::simd in the same place -----------------------
  const CODE_Y = 300;
  const avx = codeBlock(back, { x: 50, y: CODE_Y, lines: AVX2, size: 23, width: 1070, opacity: 0 });
  const simd = codeBlock(back, {
    x: 50,
    y: CODE_Y,
    lines: SIMD,
    size: 23,
    width: 1070,
    opacity: 0,
  });

  const board = el("g", { opacity: 0 }, back);
  STATUS.forEach(([what, ok], i) => {
    const y = CODE_Y + 30 + i * 72;
    stage.label({
      x: 1180,
      y,
      text: what,
      anchor: "start",
      className: "status-label",
      parent: board,
    });
    stage.label({
      x: 1560,
      y,
      text: ok ? "✓" : "✗",
      anchor: "end",
      className: `status-mark ${ok ? "ok" : "no"}`,
      parent: board,
    });
  });

  const caption = captions(stage, steps, { x: 50, y: 735 });

  // 1. Decimate by two: eight outputs at once, each from every other sample.
  let t = steps.now();
  for (let tap = 0; tap < TAPS; tap++) {
    const at = t + tap * 0.9;
    const on = new Set(Array.from({ length: LANES }, (_, l) => 2 * l + tap));
    windowCells.forEach((c, j) =>
      steps.to(c, { "--active": on.has(j) ? 1 : 0, duration: 0.25 }, at),
    );
    wires.forEach((set, k) => steps.to(set, { opacity: k === tap ? 1 : 0, duration: 0.25 }, at));
    tapLabels.forEach((l, k) => steps.to(l, { opacity: k === tap ? 1 : 0, duration: 0.25 }, at));
    steps
      .to(accCells, { "--active": 1, duration: 0.15 }, at + 0.3)
      .to(accCells, { "--active": 0.35, duration: 0.3 }, at + 0.45);
  }
  caption(t, null, "8 outputs at once, each from every other sample");
  steps.step();

  // 2. Today: hand-written AVX2. Most of it is getting "every other sample".
  t = steps.now();
  steps.to(avx.group, { opacity: 1, duration: 0.4 }, t);
  for (const i of AVX2_UGLY) steps.to(avx.lines[i].g, { "--warn": 1, duration: 0.3 }, t + 0.5);
  caption(t, null, "today: AVX2 intrinsics. Shuffle soup, x86 only", "warn");
  steps.step();

  // 3. C++26: say what you mean.
  t = steps.now();
  steps
    .to(avx.group, { opacity: 0, duration: 0.3 }, t)
    .to(simd.group, { opacity: 1, duration: 0.4 }, t + 0.2)
    .to(simd.lines[SIMD_NICE].g, { "--active": 1, duration: 0.3 }, t + 0.6);
  caption(t, null, 'C++26: "every other sample" is a lambda');
  steps.step();

  // 4. ...portable, eventually.
  t = steps.now();
  steps.to(board, { opacity: 1, duration: 0.4 }, t);
  caption(t, null, "portable! (to x86, for now)");
  steps.step();
}
