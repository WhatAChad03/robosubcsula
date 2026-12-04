/**
 * The pixel ratio is chosen once, while the poster still covers the canvas, and then held: changing it later (for
 * example during the water crossing) would show as a sharpness pulse.
 */
export const DPR_STEPS = [1.5, 1.25, 1] as const
/** Most device pixels a frame may have. */
export const PIXEL_BUDGET = 3.3e6
/** GPU time a representative frame may take at load (ms): the heavier water crossing needs the rest of 16.7 ms. */
export const FRAME_BUDGET_MS = 9.5

/** Pixel ratios worth trying on this screen and viewport, sharpest first (never above the screen's own ratio). */
export function dprCandidates(deviceRatio: number, w: number, h: number) {
  const max = Math.min(deviceRatio || 1, DPR_STEPS[0])
  const fit = DPR_STEPS.filter((d) => d <= max + 1e-9 && w * h * d * d <= PIXEL_BUDGET)
  return fit.length ? fit : [Math.min(1, max)]
}

/** The sharpest candidate whose measured frame cost fits the budget, else the cheapest. */
export function pickDpr(candidates: readonly number[], measure: (dpr: number) => number) {
  for (const d of candidates) if (measure(d) <= FRAME_BUDGET_MS) return d
  return candidates[candidates.length - 1]
}

/** Separate rounds each ratio's frame is measured in. */
export const COST_ROUNDS = 3

/** A frame's cost as the worst of COST_ROUNDS separate measuring rounds, so one lucky, low reading never picks a ratio. */
export function steadyCost(round: () => number) {
  let worst = 0
  for (let i = 0; i < COST_ROUNDS; i++) worst = Math.max(worst, round())
  return worst
}
