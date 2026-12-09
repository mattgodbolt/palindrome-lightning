/**
 * A title and a one-line caption per beat, cross-faded as the steps advance.
 * The same idea as the PAL scene's captions, for the C++ scenes.
 */

import type { Stage } from "../anim/stage.js";
import type { Steps } from "../anim/timeline.js";

export function captions(
  stage: Stage,
  steps: Steps,
  { x, y, anchor = "start" }: { x: number; y: number; anchor?: "start" | "middle" | "end" },
) {
  const make = (text: string, yy: number, cls: string) => {
    const l = stage.label({ x, y: yy, text, anchor, className: cls });
    l.el.setAttribute("opacity", "0");
    return l.el;
  };
  let shown: SVGTextElement[] = [];
  /** Show `sub` (and a new `title`, if given; null keeps the current one). */
  return (t: number, title: string | null, sub: string, subClass = "") => {
    const next: SVGTextElement[] = [make(sub, y + 58, `side-label ${subClass}`)];
    if (title) next.unshift(make(title, y, "pal-title"));
    const keep = title ? [] : shown.filter((e) => e.classList.contains("pal-title"));
    for (const e of shown) if (!keep.includes(e)) steps.to(e, { opacity: 0, duration: 0.25 }, t);
    for (const e of next) steps.to(e, { opacity: 1, duration: 0.3 }, t + 0.2);
    shown = [...keep, ...next];
  };
}
