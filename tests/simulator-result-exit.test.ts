import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 2026-12-29: pressing «خروج» on the result screen did nothing — the
// in-chat copies posted an exit message nobody listened to, driving
// trainer preview hid the button, and Exit pressed while the result
// was saving was dropped. Exit must visibly leave in every mode.
const fire = readFileSync("src/components/sim3d/simulator-3d.tsx", "utf8");
const runner = readFileSync("src/components/sim3d/sim3d-runner.tsx", "utf8");
const driving = readFileSync("public/driving-simulator.html", "utf8");
const previewFrame = readFileSync(
  "src/components/sim3d/driving-preview-frame.tsx",
  "utf8",
);
const previewPage = readFileSync(
  "src/app/(app)/simulations/3d-preview/page.tsx",
  "utf8",
);

describe("result Exit always leaves", () => {
  it("fire preview Exit resets to the entry menu before navigating", () => {
    expect(fire).toContain('if (mode === "preview") restartRef.current?.();');
    expect(fire).toContain("restartRef.current = restart;");
    // Assessment still exits only through the runner (questions/report).
    const exitAt = fire.indexOf("const handleExit");
    expect(fire.slice(exitAt, exitAt + 700)).toContain("if (onExit) onExit();");
  });

  it("driving standalone Exit returns to entry, not a dead postMessage", () => {
    expect(driving).toContain("var standalone=!mode;");
    expect(driving).toContain('document.getElementById("exitResultBtn").onclick=backToEntry;');
    expect(driving).toContain("if(exitBtn&&!standalone){");
    // Trainer preview no longer hides the Exit button.
    expect(driving).not.toContain('eb.style.display="none"');
  });

  it("driving trainer preview Exit is heard by the parent page", () => {
    expect(previewPage).toContain("DrivingPreviewFrame");
    expect(previewFrame).toContain('data?.type === "gcc-driving-exit"');
    expect(previewFrame).toContain('router.push("/simulations/3d-preview")');
  });

  it("assessment Exit during saving is remembered and honoured", () => {
    expect(runner).toContain("exitRequestedRef.current = true;");
    expect(runner).toContain("fromSimulator && exitRequestedRef.current");
    // Honouring it goes to the questions, never past them.
    const honourAt = runner.indexOf("fromSimulator && exitRequestedRef.current");
    expect(runner.slice(honourAt, honourAt + 400)).toContain(
      'setPhase("questions")',
    );
  });

  it("fire and driving assessment share one exit handler", () => {
    expect(runner).toContain("const handleExitRequest = useCallback");
    expect(runner).toContain("handleExitRequest();");
    expect(runner).toContain(": handleExitRequest");
  });
});
