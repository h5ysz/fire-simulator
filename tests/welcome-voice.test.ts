import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner requirement (2026-12-27): entry-menu welcome/briefing voice —
// «عربي انجليزي للي بيدخل عربي يكون عربي والانجليزي يكون انجليزي
// وضيف زر اقدر اوقف صوت الترحيب او شغله». Arabic entrant hears
// Arabic, English entrant hears English, with a play/stop toggle.
// Switching language while playing must not leave the wrong language
// playing, and starting the test stops the voice. Entry menu only:
// no autoplay, no voice during play, no scoring effect.
const fire = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");
const driving = readFileSync("public/driving-simulator.html", "utf8");

describe("welcome voice — fire rooms (shared component, all 7 rooms)", () => {
  it("plays the file matching the selected entry language", () => {
    expect(fire).toContain(
      'lang === "ar" ? welcomeFireAr : welcomeFireEn',
    );
  });

  it("has a bilingual play/stop toggle above Start test in the entry footer", () => {
    const introAt = fire.indexOf("{/* Intro overlay */}");
    const toggleAt = fire.indexOf("onClick={toggleWelcome}", introAt);
    const startAt = fire.indexOf('t("Start test", "بدء الاختبار")', introAt);
    expect(toggleAt).toBeGreaterThan(introAt);
    expect(toggleAt).toBeLessThan(startAt);
    expect(fire).toContain('t("Play welcome voice", "تشغيل صوت الترحيب")');
    expect(fire).toContain('t("Stop welcome voice", "إيقاف صوت الترحيب")');
    expect(fire).toContain("aria-pressed={welcomePlaying}");
  });

  it("restarts in the new language when switched while playing", () => {
    expect(fire).toContain("welcomeLangRef");
    expect(fire).toContain("if (welcomePlayingRef.current) {");
  });

  it("stops on start, exit, natural end and unmount; never autoplays", () => {
    expect(fire).toContain("const startRun = useCallback(async () => {");
    expect(fire).toContain("await onBeforeStart()"); // claim-on-Start, then stopWelcome below
    expect(fire).toContain("stopWelcomeRef.current?.();");
    expect(fire).toContain("audio.onended");
    expect(fire).toContain('document.createElement("audio")');
    expect(driving).toContain('document.createElement("audio")');
    expect(fire).not.toContain("autoPlay");
  });
});

describe("welcome voice — Defensive Driving", () => {
  it("plays the file matching the selected entry language", () => {
    expect(driving).toContain(
      'LANG==="ar"?"/api/welcome-audio/welcome-driving-ar":"/api/welcome-audio/welcome-driving-en"',
    );
  });

  it("has a bilingual play/stop toggle in the entry menu near the language switcher", () => {
    const entryAt = driving.indexOf('id="entryOverlay"');
    const switcherAt = driving.indexOf('id="langAr"', entryAt);
    const toggleAt = driving.indexOf('id="welcomeBtn"', entryAt);
    const titleAt = driving.indexOf("محاكي القيادة الوقائية", entryAt);
    expect(toggleAt).toBeGreaterThan(switcherAt);
    expect(toggleAt).toBeLessThan(titleAt);
    expect(driving).toContain("تشغيل صوت الترحيب");
    expect(driving).toContain("إيقاف صوت الترحيب");
    expect(driving).toContain("Play welcome voice");
    expect(driving).toContain("Stop welcome voice");
  });

  it("restarts in the new language when switched while playing, stops on start", () => {
    expect(driving).toContain("if(changed&&welcomePlaying)playWelcome();");
    expect(driving).toContain("function startTest(){\n  stopWelcome();");
    expect(driving).toContain("mine.onended");
  });
});

describe("scene audio silent behind welcome voice (all 8)", () => {
  it("fire beds zero until start in shared component (7 rooms)", () => {
    expect(fire).toContain("if (!game.started) {\n        setAudioLevels(false, 0, 99, 0);");
  });
  it("driving beds zero outside play phase", () => {
    expect(driving).toContain('state.phase==="play"&&state.prep.engine');
    expect(driving).toContain('state.phase==="play"&&wet');
  });
});

describe("welcome voice audio files", () => {
  it.each([
    "src/lib/welcome-audio/welcome-fire-ar.txt",
    "src/lib/welcome-audio/welcome-fire-en.txt",
    "src/lib/welcome-audio/welcome-driving-ar.txt",
    "src/lib/welcome-audio/welcome-driving-en.txt",
  ])("%s exists and is a plausible briefing size", (path) => {
    expect(existsSync(path)).toBe(true);
    const bytes = statSync(path).size;
    expect(bytes).toBeGreaterThan(100_000);
    expect(bytes).toBeLessThan(2_500_000);
  });
});

describe("welcome voice — admin settings toggle (default ON)", () => {
  const settings = readFileSync("src/lib/simulations/settings-defaults.ts", "utf8");
  const admin = readFileSync("src/app/(app)/admin/admin-client.tsx", "utf8");
  const runner = readFileSync("src/components/sim3d/sim3d-runner.tsx", "utf8");
  const service = readFileSync("src/lib/simulations/service.ts", "utf8");

  it("defaults ON and old stored settings load as ON", async () => {
    const { DEFAULT_SIMULATOR_SETTINGS, normalizeSimulatorDefaults } = await import(
      "../src/lib/simulations/settings-defaults"
    );
    expect(DEFAULT_SIMULATOR_SETTINGS.welcomeVoiceEnabled).toBe(true);
    expect(normalizeSimulatorDefaults({}).welcomeVoiceEnabled).toBe(true);
    expect(normalizeSimulatorDefaults({ welcomeVoiceEnabled: false }).welcomeVoiceEnabled).toBe(false);
    expect(settings).toContain("welcomeVoiceEnabled: true");
  });

  it("admin can switch it off like the questions toggle, in both languages", () => {
    expect(admin).toContain("checked={defaults.welcomeVoiceEnabled}");
    expect(admin).toContain("welcomeVoiceEnabled: event.target.checked");
    expect(admin).toContain('t("Welcome voice before the test", "صوت الترحيب قبل الاختبار")');
    expect(admin).toContain("مفعّل افتراضيًا");
  });

  it("off hides only the entry button in fire rooms and driving; start still stops it", () => {
    expect(fire).toContain("welcomeVoiceEnabled = true");
    expect(fire).toContain("{welcomeVoiceEnabled && (");
    expect(driving).toContain('WELCOME_VOICE_ENABLED=SITE_PARAMS.get("welcome")!=="0"');
    expect(driving).toContain('b.style.display=WELCOME_VOICE_ENABLED?"flex":"none"');
    expect(runner).toContain('welcomeVoiceEnabled ? "" : "&welcome=0"');
    expect(runner).toContain("welcomeVoiceEnabled={welcomeVoiceEnabled}");
    expect(service).toContain("welcomeVoiceEnabled: defaults.welcomeVoiceEnabled");
  });
});
