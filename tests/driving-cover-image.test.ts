import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("defensive driving card image", () => {
  it("has dedicated car/road art and never gets fire atmosphere", () => {
    const stage = read("src/components/scene/scene-stage.tsx");
    expect(stage).toContain("function DefensiveDriving");
    expect(stage).toContain("DEFENSIVE_DRIVING: DefensiveDriving");
    expect(stage).toContain('const kind = isDriving ? "NONE"');
  });

  it("catalog and trainee room cards use the driving scene without flame", () => {
    for (const path of [
      "src/app/(app)/simulations/catalog-client.tsx",
      "src/app/simulate/rooms/rooms-client.tsx",
      "src/app/(app)/scenario-library/library-client.tsx",
      "src/app/(app)/scenario-review/review-client.tsx",
      "src/app/t/[token]/page.tsx",
    ]) {
      expect(read(path)).toContain('scenario.code === "DEFENSIVE_DRIVING" ? "NONE"');
    }
    expect(read("src/app/simulate/rooms/rooms-client.tsx")).toContain("<Car");
  });
});
