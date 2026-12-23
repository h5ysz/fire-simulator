import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const covers = [
  ["KITCHEN", "kitchen.svg"],
  ["ELECTRICAL_PANEL", "electrical-panel.svg"],
  ["TRANSFORMER", "transformer.svg"],
  ["WAREHOUSE", "warehouse.svg"],
  ["GASOLINE", "gas-station.svg"],
  ["INDUSTRIAL", "industrial.svg"],
  ["WOODEN_ROOM", "archive.svg"],
] as const;

describe("realistic simulator room card covers", () => {
  it("maps every fire room to its own realistic cover asset", () => {
    const stage = read("src/components/scene/scene-stage.tsx");
    for (const [scene, file] of covers) {
      expect(stage).toContain(`${scene}: { src: "/covers/${file}"`);
      expect(existsSync(`public/covers/${file}`)).toBe(true);
      expect(statSync(`public/covers/${file}`).size).toBeGreaterThan(20_000);
    }
    expect(stage).toContain("!REALISTIC_COVERS[sceneKey]");
  });

  it("reaches every card surface through the shared scene stage", () => {
    for (const path of [
      "src/app/(app)/simulations/catalog-client.tsx",
      "src/app/simulate/rooms/rooms-client.tsx",
      "src/app/(app)/scenario-library/library-client.tsx",
      "src/app/(app)/scenario-review/review-client.tsx",
      "src/app/t/[token]/page.tsx",
    ]) {
      expect(read(path)).toContain("<SceneStage");
      expect(read(path)).toContain("scene={scenario.scene");
    }
  });
});
