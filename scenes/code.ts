/**
 * Source code drawn inside a scene, so a listing can be choreographed with the
 * diagram beside it: lines light up, dim, or swap for a rewrite on the same
 * timeline as everything else, and so stay seekable.
 *
 * The highlighting is a deliberately tiny tokeniser (comments, strings,
 * numbers, keywords, `ns::` qualifiers). It only has to be right for the few
 * listings in this talk.
 */

import { el } from "./lib.js";

const KEYWORDS = new Set(
  (
    "auto bool break class const constexpr double else float for if noexcept public private " +
    "return struct template typename unsigned using void while"
  ).split(" "),
);
const TOKEN =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*")|(\[\[\w+\]\])|(\b\d[\w.]*\b)|((?:\w+::)+)|(\b[A-Za-z_]\w*\b)|(\s+)|(.)/g;

function tokens(line: string): { text: string; cls: string }[] {
  const out: { text: string; cls: string }[] = [];
  for (const m of line.matchAll(TOKEN)) {
    const [text, comment, str, attr, num, ns, word] = m;
    const cls = comment
      ? "tok-comment"
      : str
        ? "tok-string"
        : attr
          ? "tok-attr"
          : num
            ? "tok-number"
            : ns
              ? "tok-ns"
              : word && KEYWORDS.has(word)
                ? "tok-keyword"
                : "";
    out.push({ text, cls });
  }
  return out;
}

export interface CodeLine {
  /** The line's group: tween its opacity, or `--active` to light its bar. */
  g: SVGGElement;
  /** The text, for swapping in a rewrite with a cross-fade. */
  text: SVGTextElement;
}

export interface CodeBlock {
  group: SVGGElement;
  lines: CodeLine[];
  /** Line height in px, for placing a second listing in step with this one. */
  lineH: number;
  /** Width of one character in px. */
  charW: number;
}

export interface CodeOpts {
  x: number;
  y: number;
  lines: string[];
  size?: number;
  /** Width of the highlight bars; defaults to the longest line. */
  width?: number;
  className?: string;
  opacity?: number;
}

/** A monospaced listing, one group per line with a highlight bar behind it. */
export function codeBlock(parent: Element, opts: CodeOpts): CodeBlock {
  const { x, y, lines, size = 26, className = "", opacity = 1 } = opts;
  const lineH = Math.round(size * 1.45);
  const charW = size * 0.6; // IBM Plex Mono advance
  const width = opts.width ?? Math.max(...lines.map((l) => l.length)) * charW + 24;
  const group = el("g", { class: `code ${className}`, opacity }, parent);
  const out: CodeLine[] = lines.map((line, i) => {
    const g = el("g", { class: "code-line" }, group);
    el("rect", { class: "code-bar", x: x - 12, y: y + i * lineH, width, height: lineH, rx: 6 }, g);
    const text = el(
      "text",
      { x, y: y + i * lineH + lineH / 2, "font-size": size, "dominant-baseline": "central" },
      g,
    );
    for (const { text: s, cls } of tokens(line)) {
      const span = el("tspan", cls ? { class: cls } : {}, text);
      span.textContent = s;
    }
    return { g, text };
  });
  return { group, lines: out, lineH, charW };
}
