import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const driving = readFileSync("public/driving-simulator.html", "utf8");

// Mirror of the turn-gate arithmetic in step(): progress is earned only by
// holding correct steering while moving; s is capped until progress = 1.
function simulate(steer: boolean, seconds: number) {
  const TURN = 620; let s = TURN - 30, speed = 24, progress = 0, missed = false;
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (steer && speed > 3) progress = Math.min(1, progress + (1 / 60) * 0.62 * Math.min(1, speed / 22));
    const cap = progress < 1 ? TURN + 4 + progress * 30 : Infinity;
    s += (speed / 3.6) / 60;
    if (s > cap) { s = cap; speed = Math.max(0, speed - 34 / 60); if (speed < 7) speed = 7; }
    if (s >= TURN + 2 && progress < 0.35) missed = true;
  }
  return { s, progress, missed };
}

describe("manual steering at turns", () => {
  it("no steering: car runs to turn mouth, stops safely, misses route", () => {
    const r = simulate(false, 12);
    expect(r.progress).toBe(0);
    expect(r.s).toBeLessThanOrEqual(624);
    expect(r.missed).toBe(true);
  });
  it("steering in: progress completes and car passes the turn", () => {
    const r = simulate(true, 12);
    expect(r.progress).toBe(1);
    expect(r.s).toBeGreaterThan(660);
    expect(r.missed).toBe(false);
  });
  it("site file gates both turns on trainee steering, rubric + guide bilingual", () => {
    expect(driving).toContain("turnProgress:{right:0,left:0}");
    expect(driving).toContain("the route never turns the car by itself");
    expect(driving).toContain("لم توجّه السيارة يمينًا عند المنعطف");
    expect(driving).toContain("لم توجّه السيارة يسارًا عند المنعطف");
    expect(driving).toContain("السيارة لا تلف وحدها");
    expect(driving).toContain("the car does not turn by itself");
    expect(driving).toContain("عدم توجيه السيارة بنفسك عند المنعطف");
    // indicator/mirror turn scoring preserved
    expect(driving).toContain("turnRChecked");
    expect(driving).toContain("turnLChecked");
  });
});
