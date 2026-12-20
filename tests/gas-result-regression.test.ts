import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scoreSim3dEvents, type Sim3dEvent } from "@/lib/simulations/sim3d-scoring";

const ev = (type: Sim3dEvent["type"], atSeconds: number, extra: Partial<Sim3dEvent> = {}): Sim3dEvent => ({ type, atSeconds, ...extra });

// Correct gas sequence finishing at 200s: inside the 240s mission but
// past the old flat 180s default that scored it as a timeout / 0.
const correctGasLate: Sim3dEvent[] = [
  ev("exit_confirmed", 20, { detail: "CUSTOMERS_UPWIND" }),
  ev("alarm_raised", 40),
  ev("power_isolated", 60, { detail: "FUEL_STOP" }),
  ev("extinguisher_chosen", 90, { detail: "FOAM_AFFF" }),
  ev("extinguisher_lifted", 90, { detail: "FOAM_AFFF" }),
  ev("pin_removed", 110),
  ev("hose_grabbed", 115, { pinRemoved: true }),
  ev("squeeze_attempt", 120, { pinRemoved: true, hoseGrabbed: true }),
  ev("agent_on_fire", 121, { detail: "FOAM_AFFF" }),
  ev("fire_out", 200),
];

describe("gas station correct completion regression", () => {
  it("fire out at 200s is mission complete with a real score, not 0/still burning", () => {
    const out = scoreSim3dEvents(correctGasLate, { scenarioCode: "GASOLINE_FIRE" });
    expect(out.fireOut).toBe(true);
    expect(out.missionComplete).toBe(true);
    expect(out.timedOut).toBe(false);
    expect(out.score).toBeGreaterThan(0);
    expect(out.failReasonsAr.join(" ")).not.toContain("ما زال مشتعلًا");
    expect(out.failReasonsAr.join(" ")).not.toContain("درجة النجاح");
  });
  it("client passes the room duration and converts ended_early after fire out", () => {
    const src = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");
    expect(src).toContain("scenarioSeconds: room.scenarioSeconds");
    expect(src).toContain('rawType === "ended_early" && game.intensity <= 0.03 ? "fire_out"');
  });
  it("breakdown reconciles: 100 + deductions = score (floored at 0)", () => {
    const out = scoreSim3dEvents([ev("ended_early", 10)], { scenarioCode: "GASOLINE_FIRE" });
    const total = out.deductions.reduce((a, d) => a + d.points, 0);
    expect(out.score).toBe(Math.max(0, 100 + total));
    expect(out.deductions.length).toBeGreaterThan(0);
  });
});
