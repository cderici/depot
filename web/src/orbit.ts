// The lights around the search box frame. Each light is a stroke along the
// frame's rounded rectangle, cut out by its dash pattern, so the browser
// moves it along the frame at an even speed (pathLength makes the frame
// 100 long on any box). A light grows brighter from its tail to its
// brightest point and fades towards its head. It is drawn as n nested
// dashes that all cover that point, each a little longer than the next:
// where the m longest of them overlap, the light has m/n of its strength.

import { svgNS } from "./dom";

/** A light: its tail and head as shares of the frame (of 100), and its opacity at the brightest point. */
export type Light = { tail: number; head: number; peak: number };

// The lights of the household's homepage, where they turn around a box's
// centre: the first one rises over 30° and fades over 45°; the second one,
// half a round away, rises over 26° and fades over 34°, at 27 %. Here
// their shares of the round become shares of the frame. The first one is
// at 75 % here, not 60 %, because this frame is brighter than the
// homepage's.
export const near: Light = { tail: 30 / 3.6, head: 45 / 3.6, peak: 0.75 };
export const far: Light = { tail: 26 / 3.6, head: 34 / 3.6, peak: 0.27 };

/** A dash: its dash pattern along a frame 100 long, from the frame's start, and its opacity. */
export type Dash = { pattern: number[]; opacity: number };

/**
 * The n dashes that draw a light whose brightest point is at the light's
 * tail from the frame's start, longest first. Dash k of n reaches k/n of
 * the tail behind that point and k/n of the head ahead of it. The opacity
 * of the m-th longest makes m overlapping dashes as opaque as m/n of the
 * peak: each adds peak/n of the opacity that the ones below it leave.
 */
export function dashes(light: Light, n: number): Dash[] {
  const out: Dash[] = [];
  for (let m = 1; m <= n; m++) {
    const k = n - m + 1;
    const behind = (light.tail * k) / n;
    const ahead = (light.head * k) / n;
    out.push({
      pattern: [0, light.tail - behind, behind + ahead, 100 - light.tail - ahead],
      opacity: light.peak / n / (1 - (light.peak * (m - 1)) / n),
    });
  }
  return out;
}

/** The dashes of each light in the sharp line; the blurred glow needs fewer. */
const steps = 16;
const glowSteps = 6;

/**
 * The lights of the search box: the sharp line on the frame and its
 * blurred glow, each an SVG over the frame (see .orbit in style.css).
 */
export function orbitLights(): SVGSVGElement[] {
  const svg = (className: string, n: number) => {
    const s = document.createElementNS(svgNS, "svg");
    s.setAttribute("class", className);
    s.setAttribute("aria-hidden", "true");
    for (const [light, name] of [[near, "orbit-near"], [far, "orbit-far"]] as const) {
      const g = document.createElementNS(svgNS, "g");
      g.setAttribute("class", name);
      for (const d of dashes(light, n)) {
        const r = document.createElementNS(svgNS, "rect");
        r.setAttribute("width", "100%");
        r.setAttribute("height", "100%");
        r.setAttribute("pathLength", "100");
        r.setAttribute("stroke-dasharray", d.pattern.join(" "));
        r.setAttribute("stroke-opacity", String(d.opacity));
        g.append(r);
      }
      s.append(g);
    }
    return s;
  };
  return [svg("orbit", steps), svg("orbit bloom", glowSteps)];
}

/** Pauses the lights of the search box el while it is off screen (class "idle"). */
export function pauseOffScreen(el: HTMLElement, alive: () => boolean): void {
  const sight = new IntersectionObserver(([entry]) => {
    if (!alive()) {
      sight.disconnect();
      return;
    }
    el.classList.toggle("idle", !entry!.isIntersecting);
  });
  sight.observe(el);
}
