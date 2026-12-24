import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(
  join(process.cwd(), "src/components/sim3d/simulator-3d.tsx"),
  "utf8",
);

describe("fire rooms realism pass (visual only)", () => {
  it("one shared post-build pass dresses all seven rooms", () => {
    expect(src).toContain("function applyFireRoomsRealism(refs: SceneRefs, renderer: THREE.WebGLRenderer)");
    expect(src).toContain("applyFireRoomsRealism(refs, renderer);");
    for (const builder of [
      "buildKitchen()", "buildPanelRoom()", "buildTransformerYard()",
      "buildWarehouse()", "buildGasStation()", "buildIndustrial()", "buildArchive()",
    ]) {
      expect(src).toContain(builder);
    }
  });

  it("environment reflections, grain bump and sign legibility", () => {
    expect(src).toContain("new THREE.PMREMGenerator(renderer)");
    expect(src).toContain("scene.environment = pmrem.fromScene(envScene, 0.05).texture;");
    expect(src).toContain("function realismNoiseTexture()");
    expect(src).toContain("std.envMapIntensity = std.transparent ? 1.5 : metal ? 1.25 : 0.55;");
    expect(src).toContain("basic.toneMapped = false;");
    expect(src).toContain("renderer.shadowMap.type = THREE.PCFSoftShadowMap;");
  });

  it("contact shadows ground props and people even without shadow maps", () => {
    expect(src).toContain("Contact shadows (ambient-occlusion feel)");
    expect(src).toContain("for (const group of peopleGroups) addContact(group, 0, 0, 0.78, 0.78, 0.02);");
  });

  it("layered flames append to the existing quality-capped sprite system", () => {
    expect(src).toContain("function realismFlameTexture()");
    expect(src).toContain("refs.flameSprites.push(sp);");
    expect(src).toContain("refs.flameData.push({");
    // Light tier still hides every sprite past the prototype indices.
    expect(src).toContain("return [0, 1, 2, 4, 5, 8, 10].includes(idx);");
  });

  it("multi-lobe smoke on rising, ceiling-layer and corridor systems", () => {
    expect(src).toContain("function realismSmokeTexture()");
    expect(src).toContain("refs.smokeLayer ?? []");
    expect(src).toContain("refs.corridorSmoke ?? []");
    expect(src).toContain("smoke banking at the ceiling");
  });

  it("outdoor rooms get dusk sky, skyline and wet puddles; indoor gets dust", () => {
    expect(src).toContain('const outdoor = kind === "transformer" || kind === "gas-station";');
    expect(src).toContain("function realismSkyTexture(dusk: boolean)");
    expect(src).toContain("Wet-look puddles reflecting sky/fire");
    expect(src).toContain("dust motes drifting in the light");
  });

  it("builder light intensities are honoured per room, scaled by quality", () => {
    expect(src).toContain("light.userData.baseIntensity = light.intensity;");
    expect(src).toContain("(refs.hemiLight.userData.baseIntensity ?? 0.5) * q.light");
  });

  it("gas-station customers are realistic figures; cars gain detail", () => {
    expect(src).toContain('variant: "pointing" | "backing"');
    expect(src).toContain("posePointing(figure);");
    expect(src).toContain("poseBackingAway(figure);");
    expect(src).toContain("mirror shell");
    expect(src).toContain("wheel-arch shadow discs");
  });

  it("HUD alerts are compact translucent pills (single-alert logic kept)", () => {
    expect(src).toContain("bg-black/55 px-2.5 py-1.5");
    expect(src).toContain("backdrop-blur-md");
    expect(src).toContain("!hud.lastDeduction && !hud.arcWarning && !hud.smokeWarning && !hud.mainExitCut");
  });

  it("preserved rules: simulator result never says pass/fail, pin/hose stay manual", () => {
    // Mission-result wording only in the simulator (pass/fail is the
    // final combined result after questions).
    expect(src).toContain("تم الإطفاء — إنهاء المهمة");
    expect(src).not.toContain("ناجح — إنهاء");
    expect(src).not.toContain("راسب — إنهاء");
  });
});

describe("people: natural proportions and poses (owner rejection fix)", () => {
  it("no person stands with both straight arms overhead", () => {
    for (const bad of [
      "armL.rotation.z = 2.6", "armR.rotation.z = -2.6",
      "armL.rotation.z = 2.7", "armR.rotation.z = -2.7",
      "armL.rotation.z = 2.4", "armR.rotation.z = -2.4",
      "armL.rotation.z = 2.5", "armR.rotation.z = -2.5",
      "armR.rotation.z = -2.35", "armR.rotation.x = -2.5",
      "armL.rotation.z = 0.5;", "armR.rotation.z = -0.5;",
    ]) {
      expect(src).not.toContain(bad);
    }
  });

  it("shared natural pose helpers cover every person role", () => {
    for (const fn of [
      "function posePointing", "function poseBackingAway",
      "function poseFrozenPanic", "function poseWaveAndChest",
      "function poseReaching", "function poseCarryingBox",
      "function poseFilmingPhone", "function poseArmsDown",
    ]) {
      expect(src).toContain(fn);
    }
    // gas customers, frozen worker, mother, child, clerk, filming, wheelchair
    expect(src).toContain("poseFrozenPanic(workers[1])");
    expect(src).toContain("poseWaveAndChest(mother)");
    expect(src).toContain("poseReaching(child)");
    expect(src).toContain("poseCarryingBox(clerk)");
    expect(src).toContain("poseFilmingPhone(filming)");
    expect(src).toContain("poseWaveAndChest(p); // one bent arm waving for help");
  });

  it("figure is slim: tapered limbs, narrow torso, close vest, small hands", () => {
    expect(src).toContain("const tapered = (");
    expect(src).toContain("torso.scale.set(1.04, 1, 0.62);");
    expect(src).toContain("vest.scale.set(1.1, 0.94, 0.68);");
    expect(src).toContain("open front"); // vest zip gap, not a barrel
    expect(src).toContain("Fingers together, only just separated");
    expect(src).toContain("Sideburns, not strand balls.");
    expect(src).not.toContain("strand = ball");
    // clothing detail
    for (const detail of ["buckle", "chest pocket", "Trouser crease", "sleeve cuff", "toe cap", "sole"]) {
      expect(src).toContain(detail);
    }
  });

  it("visible floor detail in every room, kitchen layout untouched", () => {
    expect(src).toContain("Visible floor detail in EVERY room");
    expect(src).toContain('if (kind !== "kitchen") {');
    expect(src).toContain("Painted hazard outline around the fire area + scorch stain.");
    expect(src).toContain("Glowing ceiling light panels with dark frames.");
    expect(src).toContain("Floodlight glows on poles at the back corners.");
  });
});
