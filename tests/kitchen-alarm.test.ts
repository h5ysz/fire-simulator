import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Yaser 2026-12-30: kitchen alarm bell would not activate.
 * Root cause: the kitchen is not a "choice room", and every alarm
 * path was gated on isChoiceRoom — no Raise-alarm button, key 5
 * ignored, and the call point was absent from the crosshair hover
 * candidates. Its material was also null (no green confirmation)
 * and it had no sign, unlike every other room.
 */
const sim = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");

describe("kitchen alarm reachable like every other room", () => {
  it("Raise-alarm button is not gated to choice rooms", () => {
    expect(sim).not.toContain(
      "{isChoiceRoom && (\n            <button type=\"button\" className={cn(actionButton, hud.alarmRaised && doneButton)} onClick={raiseAlarm}>",
    );
    expect(sim).toContain("onClick={raiseAlarm}");
  });

  it("key 5 raises the alarm in every room", () => {
    expect(sim).toContain('else if (key === "5") raiseAlarm();');
    expect(sim).not.toContain('key === "5" && isChoiceRoom');
  });

  it("kitchen call point is a crosshair hover candidate", () => {
    const kitchenCandidates = sim.slice(sim.indexOf('{ action: "alarm", pos: refs.alarmPos'));
    expect(kitchenCandidates).toContain('{ action: "ext:lift"');
    // alarm appears in both the choice-room list and the kitchen list
    expect(sim.match(/\{ action: "alarm", pos: refs\.alarmPos/g)?.length).toBe(2);
  });

  it("alarm click is not swallowed as spray with a ready extinguisher", () => {
    expect(sim).toContain('best.action === "alarm"');
    expect(sim).toContain('game.hoverAction === "alarm"');
  });

  it("kitchen alarm has its own material and a sign", () => {
    expect(sim).not.toContain("alarmMat: null");
    expect(sim.match(/FIRE ALARM/g)?.length).toBeGreaterThanOrEqual(7);
  });
});
