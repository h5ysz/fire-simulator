"use client";

// GCC LAB — reusable first-person 3D extinguisher simulator engine.
// Kitchen room implemented; other rooms plug in via room-config.ts
// (environment builder + scenario rules) without touching the test loop:
// walk -> lift extinguisher off its WALL BRACKET -> pin -> hose ->
// squeeze -> sweep, with live deductions from sim3d-scoring.ts.
// Works on mobile (touch joystick + drag look) and computer
// (FPS pointer-lock mouse-look + WASD/arrows + buttons/shortcuts;
// drag-look remains as fallback if pointer lock is unavailable), with scalable
// graphics quality (auto / عالية / متوازنة / خفيفة) so an RTX-class PC
// gets the rich scene and phones stay smooth.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import {
  AlertTriangle,
  Flame,
  Info,
  LogOut,
  MousePointer2,
  Play,
  RotateCcw,
  Square,
  Settings,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import {
  SIM3D_PANEL_RUBRIC,
  SIM3D_RUBRIC,
  SIM3D_TRANSFORMER_RUBRIC,
  SIM3D_GAS_STATION_RUBRIC,
  SIM3D_INDUSTRIAL_RUBRIC,
  SIM3D_ARCHIVE_RUBRIC,
  SIM3D_WAREHOUSE_RUBRIC,
  scoreSim3dEvents,
  sim3dObjectiveReady,
  type Sim3dEvent,
  type Sim3dScoreOutcome,
} from "@/lib/simulations/sim3d-scoring";
import { getSim3dRoom, type Sim3dRoomConfig } from "./room-config";
import {
  joystickVector,
  lookSensitivity,
  mouseLookSensitivity,
  parseSensitivity,
  SENSITIVITY_STORAGE_KEY,
  WALK_SPEED,
  type SensitivityLevel,
} from "./touch-controls";

type QualitySetting = "auto" | "high" | "balanced" | "light";
type QualityTier = "high" | "balanced" | "light";

const QUALITY: Record<
  QualityTier,
  {
    pixelRatio: number; shadows: boolean; shadowMap: number; particles: number;
    embers: number; smoke: number; flames: number; sprayRate: number;
    spraySize: number; light: number; exposure: number;
    labelAr: string; labelEn: string;
  }
> = {
  // Exact graphics tiers from the approved prototype.
  high: { pixelRatio: 2, shadows: true, shadowMap: 2048, particles: 1, embers: 90, smoke: 18, flames: 12, sprayRate: 1, spraySize: 0.052, light: 1.16, exposure: 1.12, labelAr: "عالية", labelEn: "High" },
  balanced: { pixelRatio: 1.5, shadows: true, shadowMap: 1024, particles: 0.65, embers: 55, smoke: 12, flames: 10, sprayRate: 0.7, spraySize: 0.047, light: 1, exposure: 1.05, labelAr: "متوازنة", labelEn: "Balanced" },
  light: { pixelRatio: 1, shadows: false, shadowMap: 0, particles: 0.35, embers: 25, smoke: 7, flames: 7, sprayRate: 0.45, spraySize: 0.042, light: 0.9, exposure: 1, labelAr: "خفيفة", labelEn: "Light" },
};

interface HudState {
  started: boolean;
  finished: boolean;
  elapsed: number;
  score: number;
  fill: number;
  fireIntensity: number;
  hasExtinguisher: boolean;
  pinRemoved: boolean;
  hoseGrabbed: boolean;
  heatIsolated: boolean;
  alarmRaised: boolean;
  powerIsolated: boolean;
  controlNotified: boolean;
  controlPending: boolean;
  estopPressed: boolean;
  headcountDone: boolean;
  missingReported: boolean;
  fireServiceCalled: boolean;
  workersOut: number;
  peopleTotal: number;
  mainExitCut: boolean;
  smokeExposure: number;
  smokeWarning: boolean;
  doorContained: boolean;
  roomsSwept: boolean;
  crouching: boolean;
  objectiveKind: "fire_out" | "withdrawn" | null;
  extinguisherType: string | null;
  arcWarning: boolean;
  nearBracket: boolean;
  nearValve: boolean;
  nearAlarm: boolean;
  nearExit: boolean;
  nearPanel: boolean;
  spraying: boolean;
  aimEffective: boolean;
  hoverLabel: string | null;
  message: string | null;
  lastDeduction: string | null;
  tier: QualityTier;
}

const INITIAL_HUD: HudState = {
  started: false,
  finished: false,
  elapsed: 0,
  score: 100,
  fill: 100,
  fireIntensity: 1,
  hasExtinguisher: false,
  pinRemoved: false,
  hoseGrabbed: false,
  heatIsolated: false,
  alarmRaised: false,
  powerIsolated: false,
  controlNotified: false,
  controlPending: false,
  estopPressed: false,
  headcountDone: false,
  missingReported: false,
  fireServiceCalled: false,
  workersOut: 0,
  peopleTotal: 0,
  mainExitCut: false,
  smokeExposure: 0,
  smokeWarning: false,
  doorContained: false,
  roomsSwept: false,
  crouching: false,
  objectiveKind: null,
  extinguisherType: null,
  arcWarning: false,
  nearBracket: false,
  nearValve: false,
  nearAlarm: false,
  nearExit: false,
  nearPanel: false,
  spraying: false,
  aimEffective: false,
  hoverLabel: null,
  message: null,
  lastDeduction: null,
  tier: "balanced",
};

function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// ── Procedural textures (no external assets to license/load) ─────────────

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Prototype's seeded RNG so textures/particles render identically every load.
let rndSeed = 1234567;
function rnd(): number {
  rndSeed = (rndSeed * 16807) % 2147483647;
  return (rndSeed - 1) / 2147483646;
}
function resetRnd() {
  rndSeed = 1234567;
}

function woodFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#7a4a26";
    g.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r += 1) {
      const tone = 0.82 + rnd() * 0.4;
      g.fillStyle = `rgb(${Math.round(112 * tone)},${Math.round(74 * tone)},${Math.round(45 * tone)})`;
      g.fillRect(0, r * rh, w, rh - 2);
      for (let i = 0; i < 46; i += 1) {
        g.strokeStyle = `rgba(60,32,12,${0.08 + rnd() * 0.16})`;
        g.lineWidth = 1 + rnd() * 1.6;
        g.beginPath();
        const y = r * rh + rnd() * rh;
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 7, w * 0.7, y + (rnd() - 0.5) * 7, w, y + (rnd() - 0.5) * 5);
        g.stroke();
      }
      g.fillStyle = "rgba(30,16,6,.85)";
      g.fillRect(0, (r + 1) * rh - 2, w, 2);
      g.fillRect(rnd() * w, r * rh, 2, rh - 2);
    }
  }, 3, 3);
}

function marbleTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = "#e9e4da";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i += 1) {
      g.strokeStyle = `rgba(120,112,100,${0.12 + rnd() * 0.25})`;
      g.lineWidth = 0.7 + rnd() * 1.8;
      g.beginPath();
      const x = rnd() * w;
      const y = rnd() * h;
      g.moveTo(x, y);
      g.bezierCurveTo(x + 80 * (rnd() - 0.3), y + 40 * (rnd() - 0.5), x + 180 * (rnd() - 0.3), y + 70 * (rnd() - 0.5), x + 300 * (rnd() - 0.2), y + 90 * (rnd() - 0.5));
      g.stroke();
    }
    for (let j = 0; j < 900; j += 1) {
      g.fillStyle = `rgba(150,140,125,${rnd() * 0.12})`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, 2, 1);
}

function tileTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = "#6f675c";
    g.fillRect(0, 0, w, h);
    const tw = 86;
    const th = 42;
    for (let y = 0; y < h / th; y += 1) {
      for (let x = -1; x < w / tw + 1; x += 1) {
        const off = (y % 2) * (tw / 2);
        const tone = 0.9 + rnd() * 0.18;
        g.fillStyle = `rgb(${Math.round(160 * tone)},${Math.round(150 * tone)},${Math.round(134 * tone)})`;
        g.fillRect(x * tw + off + 2, y * th + 2, tw - 4, th - 4);
        g.fillStyle = "rgba(255,255,255,.18)";
        g.fillRect(x * tw + off + 2, y * th + 2, tw - 4, 7);
      }
    }
  }, 4, 1.4);
}

function wallTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#bfae97";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i += 1) {
      g.fillStyle = `rgba(120,100,75,${rnd() * 0.09})`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, 3, 1.5);
}

function softCircleTexture(inner: string, outer: string): THREE.CanvasTexture {
  const texture = canvasTexture(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, inner);
    gr.addColorStop(1, outer);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Prototype flame-tongue sprite texture (exact gradient tongues).
function flameTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const tongue = (cx: number, baseY: number, wid: number, hei: number, stops: Array<[number, string]>, alpha: number) => {
      const gr = g.createRadialGradient(cx, baseY - hei * 0.32, 4, cx, baseY - hei * 0.4, hei * 0.62);
      stops.forEach(([offset, color]) => gr.addColorStop(offset, color));
      g.globalAlpha = alpha;
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - wid / 2, baseY);
      g.bezierCurveTo(cx - wid * 0.62, baseY - hei * 0.42, cx - wid * 0.16, baseY - hei * 0.72, cx, baseY - hei);
      g.bezierCurveTo(cx + wid * 0.2, baseY - hei * 0.7, cx + wid * 0.6, baseY - hei * 0.4, cx + wid / 2, baseY);
      g.bezierCurveTo(cx + wid * 0.25, baseY + 10, cx - wid * 0.25, baseY + 10, cx - wid / 2, baseY);
      g.fill();
      g.globalAlpha = 1;
    };
    tongue(128, 246, 190, 238, [[0, "rgba(245,110,10,.95)"], [0.55, "rgba(225,65,5,.78)"], [1, "rgba(150,25,0,0)"]], 0.95);
    tongue(96, 246, 120, 196, [[0, "rgba(255,165,35,.95)"], [0.6, "rgba(245,95,8,.72)"], [1, "rgba(190,45,0,0)"]], 0.9);
    tongue(162, 246, 110, 178, [[0, "rgba(255,180,45,.95)"], [0.6, "rgba(250,105,10,.68)"], [1, "rgba(190,45,0,0)"]], 0.9);
    tongue(128, 248, 66, 118, [[0, "rgba(255,220,130,1)"], [0.5, "rgba(255,175,45,.9)"], [1, "rgba(250,120,12,0)"]], 0.92);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export type ExtinguisherVariant = "WET_CHEMICAL" | "CO2" | "DRY_POWDER_ABC" | "WATER" | "FOAM_AFFF";

/** Coloured identification band per agent (CO2 black, ABC blue, water white/red). */
const EXT_BAND_COLOR: Record<ExtinguisherVariant, number> = {
  WET_CHEMICAL: 0xc81e1e,
  CO2: 0x111111,
  DRY_POWDER_ABC: 0x1d4ed8,
  WATER: 0xf5f1e8,
  FOAM_AFFF: 0xf2e3b3,
};

const EXT_LABEL: Record<
  Exclude<ExtinguisherVariant, "WET_CHEMICAL">,
  { header: string; ar: string; subAr: string; en: string; classAr: string; classEn: string }
> = {
  CO2: {
    header: "#111111", ar: "ثاني أكسيد الكربون", subAr: "طفاية حرائق الكهرباء",
    en: "CARBON DIOXIDE  CO₂", classAr: "للكهرباء", classEn: "Electrical • Class E",
  },
  DRY_POWDER_ABC: {
    header: "#1d4ed8", ar: "بودرة جافة", subAr: "طفاية بودرة ABC",
    en: "DRY POWDER  ABC", classAr: "الفئة ABC", classEn: "Class A • B • C",
  },
  WATER: {
    header: "#c81e1e", ar: "ماء", subAr: "طفاية ماء",
    en: "WATER", classAr: "الفئة A فقط", classEn: "Class A only — NOT electrical",
  },
  FOAM_AFFF: {
    header: "#8a6100", ar: "رغوة AFFF", subAr: "طفاية رغوة للسوائل المشتعلة",
    en: "FOAM AFFF", classAr: "الفئة B", classEn: "Class B • Flammable liquids",
  },
};

// Prototype extinguisher label (exact artwork/text for wet chemical;
// same layout with agent colours/text for the panel-room choice point).
function extinguisherLabelTexture(variant: ExtinguisherVariant = "WET_CHEMICAL"): THREE.CanvasTexture {
  if (variant !== "WET_CHEMICAL") {
    const spec = EXT_LABEL[variant];
    const texture = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = "#f5f1e8";
      g.fillRect(0, 0, w, h);
      g.fillStyle = spec.header;
      g.fillRect(0, 0, w, 58);
      g.fillStyle = "#fff";
      g.textAlign = "center";
      let size = 30;
      g.font = `900 ${size}px Arial`;
      while (g.measureText(spec.ar).width > w - 16 && size > 16) {
        size -= 2;
        g.font = `900 ${size}px Arial`;
      }
      g.fillText(spec.ar, w / 2, 42);
      g.fillStyle = "#222";
      g.font = "800 20px Arial";
      g.fillText(spec.subAr, w / 2, 94);
      g.font = "700 16px Arial";
      g.fillText(spec.en, w / 2, 122);
      g.strokeStyle = spec.header;
      g.lineWidth = 4;
      g.strokeRect(14, 136, w - 28, 98);
      g.fillStyle = spec.header;
      g.font = "900 32px Arial";
      g.fillText(spec.classAr, w / 2, 180);
      g.fillStyle = "#444";
      g.font = "800 14px Arial";
      g.fillText(spec.classEn, w / 2, 212);
    });
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }
  const texture = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#f5f1e8";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#c81e1e";
    g.fillRect(0, 0, w, 58);
    g.fillStyle = "#fff";
    g.font = "900 31px Arial";
    g.textAlign = "center";
    g.fillText("كيميائية رطبة", w / 2, 42);
    g.fillStyle = "#222";
    g.font = "800 20px Arial";
    g.fillText("طفاية حرائق زيوت الطهي", w / 2, 94);
    g.font = "700 16px Arial";
    g.fillText("WET CHEMICAL", w / 2, 122);
    g.strokeStyle = "#c81e1e";
    g.lineWidth = 4;
    g.strokeRect(14, 136, w - 28, 98);
    g.fillStyle = "#c81e1e";
    g.font = "900 34px Arial";
    g.fillText("الفئة F", w / 2, 180);
    g.fillStyle = "#444";
    g.font = "800 15px Arial";
    g.fillText("Class F • Cooking Oils", w / 2, 212);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Prototype red extinguisher wall sign with pictogram + F badge.
function extinguisherSignTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(256, 320, (g, w, h) => {
    g.fillStyle = "#c81e1e";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff";
    g.lineWidth = 10;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = "900 52px Arial";
    g.fillText("طفاية", w / 2, 92);
    g.fillText("حريق", w / 2, 152);
    g.fillRect(w / 2 - 26, 196, 52, 86);
    g.beginPath();
    g.arc(w / 2, 196, 26, Math.PI, 0);
    g.fill();
    g.fillRect(w / 2 - 5, 158, 10, 22);
    g.beginPath();
    g.moveTo(w / 2 + 5, 166);
    g.quadraticCurveTo(w / 2 + 58, 190, w / 2 + 50, 238);
    g.lineWidth = 11;
    g.strokeStyle = "#fff";
    g.stroke();
    g.beginPath();
    g.arc(w - 52, h - 52, 34, 0, Math.PI * 2);
    g.fillStyle = "#f2c41c";
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = "#fff";
    g.stroke();
    g.fillStyle = "#7a1400";
    g.font = "900 42px Arial";
    g.fillText("F", w - 52, h - 37);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function exitSignTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(384, 128, (g, w, h) => {
    g.fillStyle = "#0a7a3d";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff";
    g.lineWidth = 7;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = "900 58px Arial";
    g.fillText("مخرج  EXIT", w / 2, 86);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Generic bilingual sign (gas valve only — deliberate site addition).
function signTexture(lines: string[], bg: string, fg: string): THREE.CanvasTexture {
  return canvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    const lineHeight = Math.min(62, (h - 118) / lines.length);
    lines.forEach((line, i) => {
      let size = i === 0 ? 54 : 34;
      ctx.font = `bold ${size}px Tahoma, sans-serif`;
      while (ctx.measureText(line).width > w - 28 && size > 14) {
        size -= 2;
        ctx.font = `bold ${size}px Tahoma, sans-serif`;
      }
      ctx.fillText(line, w / 2, 34 + lineHeight * (i + 0.72));
    });
    ctx.beginPath();
    ctx.moveTo(w / 2 - 26, h - 92);
    ctx.lineTo(w / 2 + 26, h - 92);
    ctx.lineTo(w / 2 + 26, h - 56);
    ctx.lineTo(w / 2 + 52, h - 56);
    ctx.lineTo(w / 2, h - 14);
    ctx.lineTo(w / 2 - 52, h - 56);
    ctx.lineTo(w / 2 - 26, h - 56);
    ctx.closePath();
    ctx.fill();
  });
}

// ── Materials + extinguisher model (exact prototype port) ─────────────

function protoMat(color: number, roughness = 0.75, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

// Shared materials are created per buildKitchen() call (textures are
// canvas-generated), so they live in this module-level holder that
// buildKitchen fills before building anything — mirroring the
// prototype's single global `M`.
interface ProtoMaterials {
  floor: THREE.MeshStandardMaterial; wall: THREE.MeshStandardMaterial;
  ceil: THREE.MeshStandardMaterial; cab: THREE.MeshStandardMaterial;
  cabFace: THREE.MeshStandardMaterial; counter: THREE.MeshStandardMaterial;
  tile: THREE.MeshStandardMaterial; steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial; black: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshStandardMaterial; red: THREE.MeshStandardMaterial;
  redDark: THREE.MeshStandardMaterial; brass: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial; white: THREE.MeshStandardMaterial;
  olive: THREE.MeshStandardMaterial; amber: THREE.MeshStandardMaterial;
}
let M: ProtoMaterials;

function protoBox(
  w: number, h: number, d: number, material: THREE.Material,
  x: number, y: number, z: number, parent: THREE.Object3D, shadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (shadow) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  parent.add(mesh);
  return mesh;
}
function protoCyl(
  rt: number, rb: number, h: number, material: THREE.Material,
  x: number, y: number, z: number, parent: THREE.Object3D, seg = 28,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Exact prototype extinguisher: lathe body, label band, brass valve,
// gauge, black carry handle + red squeeze lever, pin with ring+seal.
function buildExtinguisher(scale = 1, variant: ExtinguisherVariant = "WET_CHEMICAL"): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.001, 0), new THREE.Vector2(0.085, 0),
    new THREE.Vector2(0.105, 0.02), new THREE.Vector2(0.11, 0.1),
    new THREE.Vector2(0.11, 0.42), new THREE.Vector2(0.1, 0.5),
    new THREE.Vector2(0.06, 0.555), new THREE.Vector2(0.032, 0.575),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), M.red);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  protoCyl(0.112, 0.115, 0.045, M.redDark, 0, 0.022, 0, g, 36);
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.112, 0.112, 0.24, 36, 1, true),
    new THREE.MeshStandardMaterial({ map: extinguisherLabelTexture(variant), roughness: 0.5 }),
  );
  label.name = "ext-label";
  label.position.y = 0.27;
  label.rotation.y = Math.PI;
  g.add(label);
  if (variant !== "WET_CHEMICAL") {
    const band = protoCyl(
      0.113, 0.113, 0.07,
      new THREE.MeshStandardMaterial({ color: EXT_BAND_COLOR[variant], roughness: 0.45 }),
      0, 0.435, 0, g, 36,
    );
    band.name = "ext-band";
  }
  protoCyl(0.026, 0.03, 0.055, M.brass, 0, 0.6, 0, g, 18);
  const gauge = protoCyl(0.03, 0.03, 0.016, M.black, 0.045, 0.605, 0.02, g, 20);
  gauge.rotation.z = Math.PI / 2.4;
  const gface = protoCyl(0.024, 0.024, 0.004, M.white, 0.062, 0.612, 0.02, g, 20);
  gface.rotation.z = Math.PI / 2.4;
  const carry = protoBox(0.2, 0.018, 0.035, M.black, -0.03, 0.665, 0, g);
  carry.rotation.z = 0.1;
  const lever = protoBox(0.21, 0.014, 0.032, M.red, -0.045, 0.7, 0, g);
  lever.rotation.z = 0.24;
  lever.name = "squeeze-lever";
  protoBox(0.05, 0.05, 0.045, M.black, 0.045, 0.64, 0, g);
  const pin = new THREE.Group();
  pin.name = "safety-pin";
  pin.position.set(0.02, 0.655, 0.035);
  const rod = protoCyl(0.005, 0.005, 0.09, M.steel, 0, 0, 0, pin, 10);
  rod.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 10, 26), M.steel);
  ring.position.set(0, 0.01, 0.075);
  ring.castShadow = true;
  pin.add(ring);
  protoBox(0.012, 0.05, 0.012, protoMat(0xf2c41c, 0.6), 0.01, -0.03, 0.06, pin);
  g.add(pin);
  g.scale.setScalar(scale);
  return g;
}

// ── Realistic human figure (industrial workers + archive crowd) ────
// One articulated, human-proportioned figure shared by both people
// rooms: curved torso/hips, face + hair/scarf/helmet, upper arm +
// forearm + hand, thigh + shin + shoe. The room builders keep their
// own labels/roles; animation drives leg/arm groups exactly as
// before, with shin/forearm groups for knee/elbow bend.
interface HumanFigure {
  group: THREE.Group;
  upperBody: THREE.Group;
  headGroup: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  shinL: THREE.Group; shinR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  forearmL: THREE.Group; forearmR: THREE.Group;
}
interface HumanOptions {
  top: number; trousers: number; skin: number; hair: number;
  scarf?: number; helmet?: number; vest?: number;
  dress?: number; tie?: number; beard?: boolean; child?: boolean;
  gloves?: number; shoes?: number; sleeves?: number;
}
function buildRealisticHuman(opts: HumanOptions): HumanFigure {
  // Slim, human-proportioned figure (~1.82 m): tapered limbs, narrow
  // elliptical torso (never a barrel), small hands with fingers
  // together, subtle face, smooth hair cap (no strand balls), and
  // clothing detail — belt + buckle, shirt hem, chest/trouser
  // pockets, trouser crease, sleeve cuffs, shoe sole + toe cap.
  // The hi-vis vest is a close shell with an open front zip gap and
  // reflective bands, not a fattened second torso.
  const g = new THREE.Group();
  g.rotation.order = "YXZ";
  const fabric = (color: number) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const cx = cv.getContext("2d")!;
    cx.fillStyle = "#ffffff"; cx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) {
      cx.fillStyle = i % 4 ? "rgba(0,0,0,0.075)" : "rgba(255,255,255,0.09)";
      cx.fillRect(i, 0, 1, 128); cx.fillRect(0, i, 128, 1);
    }
    for (let i = 0; i < 700; i += 1) {
      cx.fillStyle = `rgba(0,0,0,${0.02 + (i % 5) * 0.008})`;
      cx.fillRect((i * 37) % 128, (i * 53) % 128, 2, 1);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ color, map: tex, roughness: 0.94 });
  };
  const topMat = fabric(opts.top);
  const trouserMat = fabric(opts.trousers);
  const skinMat = protoMat(opts.skin, 0.58);
  const hairMat = protoMat(opts.hair, 0.88);
  const shoeMat = protoMat(opts.shoes ?? 0x1d1f24, 0.48);
  const sleeveMat = fabric(opts.sleeves ?? opts.top);
  const darkMat = protoMat(0x171310, 0.7);
  const beltMat = protoMat(0x2a211a, 0.62);

  const ball = (
    r: number, sx: number, sy: number, sz: number,
    material: THREE.Material, x: number, y: number, z: number,
    parent: THREE.Object3D, shadow = false,
  ) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), material);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  };
  // Tapered limb segment (wider at the joint, narrower at the end)
  // with rounded caps — reads as a clothed arm/leg, not a sausage.
  const tapered = (
    rTop: number, rBottom: number, len: number, material: THREE.Material,
    x: number, y: number, z: number, parent: THREE.Object3D,
  ) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    parent.add(grp);
    const cylMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, len, 14), material);
    cylMesh.castShadow = true;
    cylMesh.receiveShadow = true;
    grp.add(cylMesh);
    ball(rTop, 1, 0.72, 1, material, 0, len / 2, 0, grp, true);
    ball(rBottom, 1, 0.72, 1, material, 0, -len / 2, 0, grp, true);
    return grp;
  };

  // Legs: thigh → knee → shin → shoe with toe cap + sole.
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(0.088 * side, 0.9, 0);
    g.add(leg);
    const thigh = tapered(0.074, 0.054, 0.36, trouserMat, 0, -0.2, 0, leg);
    thigh.scale.set(0.94, 1, 1.08);
    // Trouser crease down the front of thigh and shin.
    protoBox(0.008, 0.34, 0.006, beltMat, 0, -0.2, 0.066, leg, false);
    ball(0.052, 0.95, 1, 1, trouserMat, 0, -0.42, 0.008, leg, true); // knee
    const shin = new THREE.Group();
    shin.position.set(0, -0.42, 0);
    leg.add(shin);
    const calf = tapered(0.052, 0.036, 0.34, trouserMat, 0, -0.19, -0.006, shin);
    calf.scale.set(0.92, 1, 1.06);
    protoBox(0.007, 0.3, 0.005, beltMat, 0, -0.19, 0.046, shin, false);
    protoCyl(0.042, 0.046, 0.055, trouserMat, 0, -0.385, 0, shin, 14); // trouser hem
    const shoe = ball(0.062, 0.92, 0.5, 1.85, shoeMat, 0, -0.452, 0.045, shin, true);
    shoe.rotation.x = -0.03;
    ball(0.05, 0.95, 0.42, 0.9, protoMat(0x3a3f47, 0.42), 0, -0.462, 0.125, shin); // toe cap
    protoBox(0.1, 0.022, 0.245, protoMat(0x8f8a80, 0.65), 0, -0.482, 0.048, shin, false); // sole
    return { leg, shin };
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Upper body group (lowered as one piece for the wheelchair pose).
  const upperBody = new THREE.Group();
  g.add(upperBody);
  ball(0.155, 1.02, 0.6, 0.72, trouserMat, 0, 0.92, 0, upperBody, true); // hips/pelvis
  // Slanted trouser pockets + belt with buckle at the waist.
  for (const side of [-1, 1] as const) {
    const pocket = protoBox(0.07, 0.016, 0.01, beltMat, 0.1 * side, 0.94, 0.098, upperBody, false);
    pocket.rotation.z = -0.5 * side;
  }
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.021, 8, 26), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.04, 0.66, 1);
  belt.position.set(0, 1.0, 0);
  upperBody.add(belt);
  protoBox(0.05, 0.038, 0.014, protoMat(0xb9bec6, 0.3, 0.7), 0, 1.0, 0.104, upperBody, false); // buckle
  // Narrow elliptical torso: waist in, chest out, sloping shoulders.
  const torsoProfile = [
    new THREE.Vector2(0.001, -0.3), new THREE.Vector2(0.128, -0.29),
    new THREE.Vector2(0.142, -0.18), new THREE.Vector2(0.132, -0.03),
    new THREE.Vector2(0.152, 0.12), new THREE.Vector2(0.158, 0.23),
    new THREE.Vector2(0.128, 0.32), new THREE.Vector2(0.062, 0.37),
    new THREE.Vector2(0.001, 0.38),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 28), topMat);
  torso.scale.set(1.04, 1, 0.62);
  torso.position.set(0, 1.2, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  upperBody.add(torso);
  ball(0.142, 1.14, 0.5, 0.62, topMat, 0, 1.45, 0, upperBody, true); // shoulders
  // Shirt hem band over the belt line + chest pocket.
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.016, 8, 26), sleeveMat);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1.05, 0.64, 1);
  hem.position.set(0, 0.945, 0);
  upperBody.add(hem);
  protoBox(0.062, 0.075, 0.01, sleeveMat, -0.082, 1.34, 0.088, upperBody, false); // chest pocket
  protoBox(0.062, 0.014, 0.012, beltMat, -0.082, 1.378, 0.09, upperBody, false); // pocket flap
  if (opts.dress !== undefined) {
    // Long tunic/abaya skirt over the hips, legs still visible below.
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.175, 0.265, 0.6, 20, 1, true),
      protoMat(opts.dress, 0.88),
    );
    skirt.scale.set(1.04, 1, 0.76);
    skirt.position.set(0, 0.79, 0);
    skirt.castShadow = true;
    upperBody.add(skirt);
  }
  // Collar + front placket so clothing reads as clothing, not a block.
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.017, 8, 20), sleeveMat);
  collar.rotation.x = Math.PI / 2 - 0.18;
  collar.position.set(0, 1.52, 0.014);
  upperBody.add(collar);
  protoBox(0.026, 0.32, 0.01, sleeveMat, 0, 1.3, 0.102, upperBody, false);
  if (opts.tie !== undefined) {
    const tie = protoBox(0.042, 0.32, 0.012, protoMat(opts.tie, 0.7), 0, 1.31, 0.11, upperBody, false);
    tie.rotation.x = 0.05;
    ball(0.024, 1, 1.25, 0.55, protoMat(opts.tie, 0.7), 0, 1.5, 0.1, upperBody);
  }
  if (opts.vest !== undefined) {
    // Hi-vis vest: close shell (barely wider than the shirt), open
    // front zip gap showing the shirt, reflective bands + straps.
    const vestMat = protoMat(opts.vest, 0.68);
    const vest = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 28), vestMat);
    vest.scale.set(1.1, 0.94, 0.68);
    vest.position.set(0, 1.19, 0);
    vest.castShadow = true;
    upperBody.add(vest);
    protoBox(0.045, 0.44, 0.012, topMat, 0, 1.24, 0.104, upperBody, false); // open front
    protoBox(0.012, 0.44, 0.014, beltMat, -0.028, 1.24, 0.106, upperBody, false); // zip edges
    protoBox(0.012, 0.44, 0.014, beltMat, 0.028, 1.24, 0.106, upperBody, false);
    const stripeMat = protoMat(0xd7dde6, 0.28, 0.5);
    for (const y of [1.1, 1.34]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.015, 8, 28), stripeMat);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1.1, 0.68, 1);
      band.position.set(0, y, 0);
      upperBody.add(band);
    }
    protoBox(0.042, 0.4, 0.012, stripeMat, -0.088, 1.24, 0.1, upperBody, false);
    protoBox(0.042, 0.4, 0.012, stripeMat, 0.088, 1.24, 0.1, upperBody, false);
    protoBox(0.07, 0.06, 0.012, vestMat, 0.085, 1.16, 0.102, upperBody, false); // vest pocket
  }

  // Arms: shoulder → tapered upper arm → elbow → tapered forearm →
  // small hand, fingers together. Resting pose hangs close to the body.
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(0.192 * side, 1.46, 0);
    arm.rotation.z = 0.07 * side;
    upperBody.add(arm);
    ball(0.05, 1, 1.08, 1, sleeveMat, 0, -0.015, 0, arm, true); // shoulder
    tapered(0.052, 0.04, 0.27, sleeveMat, 0, -0.16, 0, arm); // upper arm
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.32, 0);
    forearm.rotation.x = -0.24; // natural elbow bend
    arm.add(forearm);
    ball(0.038, 1, 1, 1, sleeveMat, 0, 0, 0, forearm, true); // elbow
    const foreMat = opts.gloves !== undefined ? sleeveMat : skinMat;
    tapered(0.04, 0.03, 0.24, foreMat, 0, -0.135, 0, forearm);
    protoCyl(0.034, 0.037, 0.045, sleeveMat, 0, -0.255, 0, forearm, 12); // sleeve cuff
    const handMat = opts.gloves !== undefined ? protoMat(opts.gloves, 0.8) : skinMat;
    const hand = ball(0.042, 0.78, 1.22, 0.42, handMat, 0, -0.315, 0.008, forearm, true);
    hand.rotation.x = 0.1;
    ball(0.02, 0.65, 1.4, 0.65, handMat, -0.03 * side, -0.3, 0.026, forearm); // thumb
    for (let f = 0; f < 4; f += 1) {
      // Fingers together, only just separated, gently curled.
      const finger = tapered(0.0085, 0.007, 0.042, handMat, -0.021 + f * 0.014, -0.378, 0.012, forearm);
      finger.rotation.x = 0.22;
    }
    return { arm, forearm };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Neck + head with a subtle face (small eyes/nose/lips/brows).
  protoCyl(0.042, 0.05, 0.12, skinMat, 0, 1.55, 0, upperBody, 14);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.7, 0);
  upperBody.add(headGroup);
  const headScale = opts.child ? 1.14 : 1;
  ball(0.112, 0.86 * headScale, 1.08 * headScale, 0.94 * headScale, skinMat, 0, 0.01, 0, headGroup, true); // skull
  ball(0.078, 0.8 * headScale, 0.74 * headScale, 0.8 * headScale, skinMat, 0, -0.078, 0.024, headGroup); // jaw/chin
  ball(0.024, 0.58, 0.95, 0.85, skinMat, 0, -0.016, 0.104, headGroup); // nose
  ball(0.024, 0.4, 0.82, 0.6, skinMat, -0.096, -0.008, 0, headGroup); // ears
  ball(0.024, 0.4, 0.82, 0.6, skinMat, 0.096, -0.008, 0, headGroup);
  for (const side of [-1, 1] as const) {
    ball(0.0125, 1.05, 0.58, 0.34, protoMat(0xe9ded2, 0.4), 0.036 * side, 0.028, 0.094, headGroup); // eye white
    ball(0.006, 1, 1, 0.4, protoMat(0x2c1c11, 0.3), 0.036 * side, 0.028, 0.102, headGroup); // iris
    const lid = protoBox(0.032, 0.005, 0.008, skinMat, 0.037 * side, 0.041, 0.1, headGroup, false);
    lid.rotation.z = -0.06 * side;
    const brow = protoBox(0.034, 0.0055, 0.007, hairMat, 0.037 * side, 0.056, 0.096, headGroup, false);
    brow.rotation.z = -0.1 * side;
    ball(0.028, 1, 0.58, 0.46, skinMat, 0.062 * side, -0.032, 0.078, headGroup); // cheek
  }
  ball(0.016, 1.15, 0.32, 0.4, protoMat(0x8a5a4e, 0.68), 0, -0.07, 0.09, headGroup); // lips
  if (opts.beard) {
    const beard = ball(0.09, 0.84, 0.8, 0.8, hairMat, 0, -0.078, 0.038, headGroup, true);
    beard.scale.z = 0.68;
  }
  if (opts.helmet !== undefined) {
    const helmetMat = protoMat(opts.helmet, 0.34, 0.14);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat,
    );
    dome.scale.set(0.92, 1.0, 1.02);
    dome.position.set(0, 0.042, -0.004);
    dome.castShadow = true;
    headGroup.add(dome);
    const brim = protoCyl(0.152, 0.157, 0.016, helmetMat, 0, 0.052, 0.006, headGroup, 26);
    brim.scale.set(0.92, 1, 1.06);
    const ridge = protoBox(0.03, 0.03, 0.19, helmetMat, 0, 0.162, 0, headGroup, false);
    ridge.rotation.x = 0.04;
    ball(0.102, 0.88, 0.68, 0.92, hairMat, 0, 0.004, -0.03, headGroup); // hair below helmet
  } else if (opts.scarf !== undefined) {
    const scarfMat = protoMat(opts.scarf, 0.9);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.126, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.78), scarfMat,
    );
    cap.scale.set(0.92, 1.06, 1.0);
    cap.position.set(0, 0.032, -0.02);
    cap.castShadow = true;
    headGroup.add(cap);
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.185, 0.4, 20, 1, true), scarfMat);
    drape.scale.set(1.03, 1, 0.84);
    drape.position.set(0, -0.23, -0.04);
    drape.castShadow = true;
    headGroup.add(drape);
    const fold = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.017, 8, 24), scarfMat);
    fold.rotation.x = Math.PI / 2 - 0.25;
    fold.position.set(0, -0.07, 0.008);
    headGroup.add(fold);
  } else {
    // Hair: one smooth swept cap + back volume, face fully visible.
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 22, 15, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat,
    );
    hair.scale.set(0.87 * headScale, 0.98 * headScale, 0.95 * headScale);
    hair.position.set(0, 0.042, -0.026);
    hair.rotation.x = -0.15;
    hair.castShadow = true;
    headGroup.add(hair);
    ball(0.095, 0.88, 0.66, 0.84, hairMat, 0, 0.006, -0.05, headGroup, true);
    // Sideburns, not strand balls.
    ball(0.03, 0.45, 1.15, 0.7, hairMat, -0.092, -0.01, 0.018, headGroup);
    ball(0.03, 0.45, 1.15, 0.7, hairMat, 0.092, -0.01, 0.018, headGroup);
  }

  return {
    group: g, upperBody, headGroup,
    legL: leftLeg.leg, legR: rightLeg.leg,
    shinL: leftLeg.shin, shinR: rightLeg.shin,
    armL: leftArm.arm, armR: rightArm.arm,
    forearmL: leftArm.forearm, forearmR: rightArm.forearm,
  };
}

// ── Natural people poses (shared by every room with people) ────────
// Nobody stands with both straight arms overhead. Alarmed people
// point at chest/shoulder height, clutch their chest, cover their
// mouth, wave with ONE bent arm, reach forward, or hold a phone at
// eye level with a bent elbow. Sign convention: arm rotation.x < 0
// swings the arm forward; rotation.z > 0 moves the hand toward +x
// (inward for the left arm, outward/up for the right arm).
interface ArmSet {
  armL: THREE.Group; armR: THREE.Group;
  forearmL: THREE.Group; forearmR: THREE.Group;
}
function posePointing(p: ArmSet, t = 0): void {
  // Right arm pointing forward at shoulder height, left hand to chest.
  p.armR.rotation.set(-1.32 + Math.sin(t * 2.4) * 0.05, 0, 0.14);
  p.forearmR.rotation.set(-0.12, 0, 0);
  p.armL.rotation.set(-0.55, 0, 0.4);
  p.forearmL.rotation.set(-1.85, 0, 0);
}
function poseBackingAway(p: ArmSet, t = 0): void {
  // Both hands up at chest height, palms out, stepping back.
  const tremble = Math.sin(t * 17) * 0.02;
  p.armL.rotation.set(-0.78 + tremble, 0, 0.34);
  p.forearmL.rotation.set(-1.35, 0, 0.12);
  p.armR.rotation.set(-0.72 - tremble, 0, -0.34);
  p.forearmR.rotation.set(-1.42, 0, -0.12);
}
function poseFrozenPanic(p: ArmSet, t = 0): void {
  // Frozen: right hand covering the mouth, left hand clutching chest.
  const tremble = Math.sin(t * 23) * 0.025;
  p.armR.rotation.set(-0.42 + tremble, 0, -0.3);
  p.forearmR.rotation.set(-2.32, 0, -0.15);
  p.armL.rotation.set(-0.6 - tremble, 0, 0.44);
  p.forearmL.rotation.set(-1.88, 0, 0.1);
}
function poseWaveAndChest(p: ArmSet, t = 0, phase = 0): void {
  // ONE bent arm waving beside the head, other hand to the chest.
  p.armR.rotation.set(-0.22, 0, 2.18 + Math.sin(t * 5 + phase) * 0.14);
  p.forearmR.rotation.set(-0.3, 0, -0.62 + Math.sin(t * 5 + phase + 0.7) * 0.38);
  p.armL.rotation.set(-0.55, 0, 0.42);
  p.forearmL.rotation.set(-1.92, 0, 0.08);
}
function poseReaching(p: ArmSet, t = 0): void {
  // Child reaching forward with both arms, calling out.
  p.armL.rotation.set(-1.18 + Math.sin(t * 6.5) * 0.13, 0, -0.26);
  p.forearmL.rotation.set(-0.32, 0, 0);
  p.armR.rotation.set(-1.34 + Math.cos(t * 6.5) * 0.13, 0, 0.26);
  p.forearmR.rotation.set(-0.26, 0, 0);
}
function poseCarryingBox(p: ArmSet): void {
  // Both forearms under a box held against the waist/chest.
  p.armL.rotation.set(-0.72, 0, 0.3);
  p.forearmL.rotation.set(-0.62, 0, 0.1);
  p.armR.rotation.set(-0.72, 0, -0.3);
  p.forearmR.rotation.set(-0.62, 0, -0.1);
}
function poseFilmingPhone(p: ArmSet, t = 0): void {
  // Phone at eye level, elbows bent, second hand steadying.
  p.armR.rotation.set(-0.92 + Math.sin(t * 1.3) * 0.04, 0, -0.12);
  p.forearmR.rotation.set(-1.18, 0, -0.1);
  p.armL.rotation.set(-0.78, 0, 0.46);
  p.forearmL.rotation.set(-1.28, 0, 0.16);
}
function poseArmsDown(p: ArmSet, sway = 0): void {
  p.armL.rotation.set(sway, 0, 0.09);
  p.armR.rotation.set(-sway, 0, -0.09);
  p.forearmL.rotation.set(-0.3, 0, 0);
  p.forearmR.rotation.set(-0.3, 0, 0);
}

function hoseMesh(points: THREE.Vector3[], radius = 0.016): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 10), M.rubber);
  mesh.castShadow = true;
  mesh.name = "hose";
  return mesh;
}
function nozzleMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = "nozzle";
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.045, 0.17, 20), M.black);
  cone.castShadow = true;
  g.add(cone);
  protoCyl(0.02, 0.02, 0.09, M.rubber, 0, 0.11, 0, g, 14);
  return g;
}

// ── Kitchen environment (exact prototype port) ────────────────────────

interface FlameSpriteData { cx: number; cz: number; baseY: number; w: number; h: number; ph: number; sp: number }
interface SmokeSpriteData { h: number; x: number; z: number; sp: number; rot: number }
interface ParticleSeed { a: number; r: number; h: number; sp: number; drift: number; sw: number }

/** Industrial area: one animated hi-vis worker with a behaviour role. */
interface IndustrialWorker {
  id: string;
  ar: string;
  en: string;
  role: "push" | "frozen" | "belongings" | "normal";
  group: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  upperBody: THREE.Group;
  muster: THREE.Vector3;
  directed: boolean;
  arrived: boolean;
  hazardEmitted: boolean;
  /** Behaviour phase (push: 0 to panel, 1 retreating; belongings: 0 out, 1 back, 2 out). */
  phase: number;
  speed: number;
  walkPhase: number;
  baseX: number;
  baseZ: number;
}

/** Archive room: one animated member of the public with a role. */
interface ArchivePerson {
  id: string;
  ar: string;
  en: string;
  role: "wheelchair" | "child" | "mother" | "clerk" | "filming" | "lift" | "ordinary";
  group: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  upperBody: THREE.Group;
  /** Wheelchair wheels (rotate while wheeling); empty for others. */
  wheels: THREE.Group[];
  /** idle | evacuating | blocked | returning | assisted | reunited | out */
  state: string;
  directed: boolean;
  out: boolean;
  hazardEmitted: boolean;
  phase: number;
  speed: number;
  walkPhase: number;
  baseX: number;
  baseZ: number;
  /** Current waypoint route + index. */
  route: THREE.Vector3[];
  routeIdx: number;
  /** Destination exit for the current route. */
  dest: "main" | "side";
  outSlot: THREE.Vector3;
  pauseUntil: number;
  /** Anti-stuck watchdog anchor: last position that counted as progress. */
  stuckX: number;
  stuckZ: number;
  stuckSince: number;
}

interface SceneRefs {
  scene: THREE.Scene;
  hemiLight: THREE.HemisphereLight;
  ceilLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  fireLight: THREE.PointLight;
  fireLight2: THREE.PointLight;
  flameSprites: THREE.Sprite[];
  flameData: FlameSpriteData[];
  glow: THREE.Sprite;
  glow2: THREE.Sprite;
  flamePoints: THREE.Points;
  fpSeed: ParticleSeed[];
  embers: THREE.Points;
  emSeed: ParticleSeed[];
  smokeSprites: THREE.Sprite[];
  smokeData: SmokeSpriteData[];
  spray: THREE.Points;
  sprayVel: Float32Array;
  sprayLife: Float32Array;
  blanket: THREE.Sprite;
  blanket2: THREE.Sprite;
  wallExtinguisher: THREE.Group;
  marker: THREE.Mesh;
  viewmodel: THREE.Group;
  viewHose: THREE.Mesh | null;
  viewNozzle: THREE.Group;
  valveWheel: THREE.Group;
  valveWheelMat: THREE.MeshStandardMaterial;
  fireBase: THREE.Vector3;
  bracketPos: THREE.Vector3;
  valvePos: THREE.Vector3;
  // ── Room-general / choice-room refs (kitchen: inert defaults) ──
  // Choice rooms (panel + transformer yard) share alarm / isolation /
  // extinguisher-choice / arc-zone / withdrawal mechanics.
  kind: "kitchen" | "panel" | "transformer" | "warehouse" | "gas-station" | "industrial" | "archive";
  isChoice: boolean;
  /** Assessed live zone: crossing barrierZ toward the hazard. */
  arcZone: { minX: number; maxX: number; barrierZ: number } | null;
  sparkOrigin: THREE.Vector3;
  windSock: THREE.Group | null;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  colliders: ReadonlyArray<readonly [number, number, number, number]>;
  extUnits: Array<{
    type: ExtinguisherVariant;
    group: THREE.Group;
    pos: THREE.Vector3;
    marker: THREE.Mesh;
    /** Wall-mount facing (default: left wall, 1.35). */
    rotY?: number;
  }>;
  /** Warehouse: descending smoke-layer sprites (other rooms: none). */
  smokeLayer?: THREE.Sprite[];
  /** Warehouse: roller-shutter control switch position. */
  shutterPos?: THREE.Vector3 | null;
  /** Warehouse: flammable paint/solvent store position. */
  flammablesPos?: THREE.Vector3 | null;
  /** Gas station: the two customers at the next pump. */
  customers?: THREE.Group[];
  /** Gas station: petrol pool mesh (grows while fuel feeds it). */
  poolMesh?: THREE.Mesh | null;
  /** Industrial: animated workers (2 operators + 3 visible workers). */
  workers?: IndustrialWorker[];
  /** Industrial: oil-mist cone sprites. */
  mistSprites?: THREE.Sprite[];
  /** Industrial: line-3 conveyor rollers (stop on e-stop). */
  lineRollers?: THREE.Mesh[];
  /** Industrial: muster point centre. */
  musterPos?: THREE.Vector3;
  /** Industrial: radio/report point. */
  radioPos?: THREE.Vector3;
  /** Industrial: energy isolator cabinet. */
  isolatorPos?: THREE.Vector3;
  /** Archive: animated public (~9 people incl. wheelchair + child). */
  people?: ArchivePerson[];
  /** Archive: archive fire-door pivot group (rotates open/closed). */
  archiveDoor?: THREE.Group;
  /** Archive: main-exit / side-exit / lift / phone / sweep points. */
  mainExitPos?: THREE.Vector3;
  sideExitPos?: THREE.Vector3;
  liftPos?: THREE.Vector3;
  phonePos?: THREE.Vector3;
  phone2Pos?: THREE.Vector3;
  sweepPos?: THREE.Vector3;
  windowPos?: THREE.Vector3;
  /** Archive: dense smoke blocking the main exit after the cut. */
  mainSmoke?: THREE.Sprite[];
  /** Archive: corridor smoke (grows while the archive door is open). */
  corridorSmoke?: THREE.Sprite[];
  /** Archive: "MAIN EXIT CUT OFF" sign shown after the cut. */
  mainCutSign?: THREE.Mesh;
  /** Archive: child callout sprite above the hiding table. */
  childCallout?: THREE.Sprite;
  /** Archive: mother callout sprite above her head until reunited. */
  motherCallout?: THREE.Sprite;
  arcLight: THREE.PointLight | null;
  arcSprites: THREE.Sprite[];
  sparks: THREE.Points | null;
  sparkSeed: ParticleSeed[];
  indicatorMats: THREE.MeshBasicMaterial[];
  alarmPos: THREE.Vector3;
  alarmMat: THREE.MeshStandardMaterial | null;
  /** Transformer yard: control-room phone/radio point by the gate. */
  controlPos: THREE.Vector3 | null;
  controlMat: THREE.MeshStandardMaterial | null;
  exitPos: THREE.Vector3;
  panelPos: THREE.Vector3;
}

function buildKitchen(): SceneRefs {
  // Exact port of the approved prototype kitchen (mhky-khtbr-ltfy):
  // same room, layout, materials, dressing, lighting, fire/smoke/
  // embers/spray/blanket implementations and values. Deliberate
  // deviations only: gas isolation valve (scored trainer step) and
  // bilingual signage where the site language requires it.
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x17110d);
  scene.fog = new THREE.Fog(0x1a120c, 9, 20);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const smokeTex = softCircleTexture("rgba(70,66,62,.85)", "rgba(50,48,46,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.62, metalness: 0.05 }),
    wall: new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.95 }),
    ceil: protoMat(0xe6ded0, 0.95),
    cab: protoMat(0x23262b, 0.55, 0.08),
    cabFace: protoMat(0x2b2f36, 0.48, 0.08),
    counter: new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.28, metalness: 0.05 }),
    tile: new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.35 }),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x6d727b, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x0d1014, 0.18, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);

  const FIRE_POS = new THREE.Vector3(-0.82, 1.01, -2.72);
  const EXT_POS = new THREE.Vector3(-3.78, 0.82, 1.45);

  // Lights (prototype values; quality tier scales intensity/exposure).
  const hemiLight = new THREE.HemisphereLight(0xfff2df, 0x2a1d14, 0.5);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xfff1dd, 1.05);
  ceilLight.position.set(1.5, 4.5, 2.5);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -5;
  ceilLight.shadow.camera.right = 5;
  ceilLight.shadow.camera.top = 5;
  ceilLight.shadow.camera.bottom = -5;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xffe6c4, 0.32);
  fillLight.position.set(-2, 3, 4);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 26, 7.5, 1.8);
  fireLight.position.set(FIRE_POS.x, 1.5, FIRE_POS.z + 0.18);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 9, 6, 1.8);
  fireLight2.position.set(FIRE_POS.x, 1.28, FIRE_POS.z + 0.42);
  scene.add(fireLight2);

  // ── Kitchen build (prototype buildKitchen, verbatim values) ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 7.6), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0.1);
  floor.receiveShadow = true;
  scene.add(floor);
  const rug = box(2.6, 0.015, 1.1, protoMat(0x46302a, 0.95), -0.4, 0.008, -1.35, scene, false);
  rug.receiveShadow = true;
  box(8.4, 3.2, 0.15, M.wall, 0, 1.6, -3.28, scene, false);
  box(0.15, 3.2, 7.6, M.wall, -4.05, 1.6, 0.1, scene, false);
  box(0.15, 3.2, 7.6, M.wall, 4.05, 1.6, 0.1, scene, false);
  box(8.4, 0.15, 7.6, M.ceil, 0, 3.18, 0.1, scene, false);
  box(8.4, 3.2, 0.15, M.wall, 0, 1.6, 3.95, scene, false);
  const bs = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 0.95), M.tile);
  bs.position.set(-0.2, 1.42, -3.19);
  bs.receiveShadow = true;
  scene.add(bs);
  const bs2 = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.95), M.tile);
  bs2.rotation.y = -Math.PI / 2;
  bs2.position.set(3.96, 1.42, -1.3);
  scene.add(bs2);
  box(7.1, 0.86, 0.68, M.cab, -0.4, 0.45, -2.86);
  box(7.24, 0.055, 0.76, M.counter, -0.4, 0.905, -2.84);
  box(7.1, 0.1, 0.6, M.black, -0.4, 0.05, -2.9, scene, false);
  box(0.68, 0.86, 3.9, M.cab, 3.58, 0.45, -1.25);
  box(0.76, 0.055, 4.04, M.counter, 3.56, 0.905, -1.25);
  box(0.6, 0.1, 3.9, M.black, 3.62, 0.05, -1.25, scene, false);
  for (let i = 0; i < 8; i += 1) {
    const x = -3.55 + i * 0.88;
    if (x > -1.45 && x < 0.05) continue;
    box(0.76, 0.68, 0.03, M.cabFace, x, 0.47, -2.51);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), M.brass);
    k.position.set(x + 0.28, 0.72, -2.48);
    scene.add(k);
    box(0.76, 0.1, 0.03, M.cabFace, x, 0.83, -2.51);
  }
  for (let i = 0; i < 4; i += 1) {
    const z = -2.7 + i * 0.95;
    box(0.03, 0.68, 0.8, M.cabFace, 3.23, 0.47, z);
    const k2 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), M.brass);
    k2.position.set(3.2, 0.72, z + 0.3);
    scene.add(k2);
  }
  // Stove + oven at x=-0.7
  box(1.24, 0.86, 0.7, M.steelDark, -0.7, 0.45, -2.85);
  box(1.1, 0.52, 0.03, M.glassDark, -0.7, 0.42, -2.49);
  const ovenBar = cyl(0.018, 0.018, 1.05, M.steel, -0.7, 0.74, -2.44);
  ovenBar.rotation.z = Math.PI / 2;
  box(1.24, 0.05, 0.72, M.black, -0.7, 0.915, -2.85);
  for (const [bx, bz] of [[-0.98, -3.02], [-0.42, -3.02], [-0.98, -2.68], [-0.42, -2.68]] as const) {
    const b = cyl(0.11, 0.12, 0.018, M.black, bx, 0.95, bz);
    b.castShadow = false;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 8, 28), M.steelDark);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(bx, 0.962, bz);
    scene.add(ring);
  }
  for (let i = 0; i < 5; i += 1) {
    const knob = cyl(0.032, 0.036, 0.035, M.black, -1.12 + i * 0.21, 0.845, -2.48);
    knob.rotation.x = Math.PI / 2;
  }
  cyl(0.21, 0.165, 0.055, M.black, -0.82, 0.985, -2.72, scene, 36);
  cyl(0.195, 0.195, 0.012, protoMat(0x3a2410, 0.35, 0.2), -0.82, 1.008, -2.72, scene, 36);
  const handle = box(0.34, 0.025, 0.045, M.black, -0.52, 1.0, -2.56);
  handle.rotation.y = -0.6;
  cyl(0.14, 0.13, 0.16, M.steel, -0.4, 1.03, -3.04, scene, 30);
  cyl(0.145, 0.145, 0.02, M.steelDark, -0.4, 1.12, -3.04, scene, 30);
  // Range hood
  box(1.3, 0.09, 0.62, M.steel, -0.7, 2.02, -2.88);
  const hoodSlope = box(1.05, 0.5, 0.5, M.steel, -0.7, 2.3, -2.95);
  hoodSlope.rotation.x = 0.18;
  box(0.55, 0.65, 0.45, M.steelDark, -0.7, 2.85, -3.0);
  // Upper cabinets
  const upper = (x: number, w: number) => {
    box(w, 1.0, 0.38, M.cab, x, 2.42, -3.0);
    box(w / 2 - 0.06, 0.9, 0.025, M.cabFace, x - w / 4, 2.42, -2.8);
    box(w / 2 - 0.06, 0.9, 0.025, M.cabFace, x + w / 4, 2.42, -2.8);
    box(w, 0.035, 0.4, M.black, x, 1.905, -3.0, scene, false);
  };
  upper(-2.75, 2.2);
  upper(1.55, 2.5);
  for (const x of [-2.75, 1.55]) {
    const strip = box(1.7, 0.02, 0.05, new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), x, 1.9, -2.86, scene, false);
    strip.castShadow = false;
  }
  // Sink + faucet
  box(0.95, 0.04, 0.5, M.steelDark, -2.6, 0.92, -2.85);
  box(0.85, 0.16, 0.42, M.steel, -2.6, 0.85, -2.85);
  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.6, 0.93, -3.08), new THREE.Vector3(-2.6, 1.28, -3.08),
    new THREE.Vector3(-2.6, 1.36, -2.92), new THREE.Vector3(-2.6, 1.22, -2.86),
  ]);
  const faucet = new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 20, 0.022, 10), M.steel);
  faucet.castShadow = true;
  scene.add(faucet);
  cyl(0.05, 0.06, 0.05, M.steel, -2.6, 0.95, -3.08);
  // Bottles, board, knife block, fruit bowl, kettle
  for (const [bx, bm] of [[0.72, M.olive], [0.92, M.olive], [1.12, M.amber]] as const) {
    cyl(0.055, 0.06, 0.34, bm, bx, 1.1, -3.05, scene, 18);
    cyl(0.016, 0.03, 0.13, bm, bx, 1.33, -3.05, scene, 14);
    cyl(0.018, 0.018, 0.03, M.black, bx, 1.405, -3.05, scene, 12);
  }
  const board = box(0.42, 0.025, 0.28, protoMat(0xb0834f, 0.8), -1.85, 0.945, -2.8);
  board.rotation.y = 0.25;
  box(0.16, 0.3, 0.24, protoMat(0x6e4a2a, 0.8), 1.7, 1.08, -3.02);
  cyl(0.19, 0.1, 0.09, M.white, 2.25, 0.975, -2.85, scene, 28);
  for (const [fx, fy, fz, fc] of [[2.16, 1.05, -2.9, 0xd94f1e], [2.33, 1.05, -2.82, 0xe8a41c], [2.25, 1.11, -2.86, 0xc22e1e]] as const) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 14), protoMat(fc, 0.45));
    fruit.position.set(fx, fy, fz);
    fruit.castShadow = true;
    scene.add(fruit);
  }
  cyl(0.09, 0.11, 0.22, M.steel, -3.45, 1.04, -2.9, scene, 24);
  box(0.03, 0.1, 0.03, M.black, -3.45, 1.19, -2.9);
  // Coffee machine + canisters (prototype, incl. carafe + red button)
  const cm = new THREE.Group();
  cm.position.set(3.58, 0.93, -2.35);
  cm.rotation.y = -Math.PI / 2;
  scene.add(cm);
  box(0.42, 0.46, 0.4, M.steel, 0, 0.23, 0, cm);
  box(0.36, 0.2, 0.03, M.black, 0, 0.34, 0.2, cm);
  cyl(0.09, 0.075, 0.16, M.glassDark, 0, 0.1, 0.16, cm, 22);
  box(0.3, 0.03, 0.3, M.black, 0, 0.015, 0.08, cm);
  const cmBtn = cyl(0.035, 0.035, 0.03, M.red, 0.13, 0.42, 0.2, cm, 16);
  cmBtn.rotation.x = Math.PI / 2;
  for (const [cx, cz, cc] of [[3.62, -1.62, 0x8a6b48], [3.6, -1.34, 0x4c5a63]] as const) {
    cyl(0.075, 0.075, 0.3, protoMat(cc, 0.5, 0.3), cx, 1.08, cz, scene, 22);
    cyl(0.078, 0.078, 0.035, M.steelDark, cx, 1.245, cz, scene, 22);
  }
  box(0.5, 0.34, 0.62, M.black, 3.6, 1.1, -0.15);
  box(0.03, 0.26, 0.44, M.glassDark, 3.34, 1.1, -0.22);
  box(0.03, 0.26, 0.1, M.steelDark, 3.34, 1.1, 0.1);
  box(0.26, 0.18, 0.3, M.steel, 3.62, 1.02, 0.5);
  box(0.16, 0.02, 0.05, M.black, 3.62, 1.115, 0.45, scene, false);
  box(0.16, 0.02, 0.05, M.black, 3.62, 1.115, 0.56, scene, false);
  // Fridge on left wall
  box(0.85, 1.95, 0.95, M.steel, -3.55, 0.98, -0.85);
  box(0.03, 0.85, 0.42, M.steelDark, -3.11, 1.45, -1.08);
  box(0.03, 0.85, 0.42, M.steelDark, -3.11, 1.45, -0.62);
  cyl(0.014, 0.014, 0.55, M.black, -3.08, 1.35, -0.88);
  cyl(0.014, 0.014, 0.55, M.black, -3.08, 1.35, -0.82);
  box(0.02, 0.3, 0.22, M.black, -3.11, 1.55, -1.08, scene, false);
  // Window + door
  box(0.04, 1.15, 1.15, M.white, 3.99, 1.85, 1.9, scene, false);
  for (let i = 0; i < 9; i += 1) box(0.03, 0.07, 1.05, protoMat(0xd9d2c4, 0.8), 3.97, 1.38 + i * 0.115, 1.9, scene, false);
  box(0.05, 2.1, 0.95, protoMat(0x7c5a38, 0.75), -4.0, 1.05, 2.3, scene, false);
  const dh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 12), M.brass);
  dh.position.set(-3.95, 1.02, 1.95);
  scene.add(dh);
  // Ceiling fixture
  cyl(0.22, 0.28, 0.08, M.white, 0, 3.1, -0.4, scene, 30);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 14), new THREE.MeshBasicMaterial({ color: 0xfff3d8 }));
  bulb.position.set(0, 3.03, -0.4);
  bulb.scale.setScalar(0.7);
  scene.add(bulb);
  // Signs (prototype artwork/materials)
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.52),
    new THREE.MeshStandardMaterial({ map: extinguisherSignTexture(), roughness: 0.6 }),
  );
  sign.rotation.y = Math.PI / 2;
  sign.position.set(-3.96, 1.95, EXT_POS.z);
  scene.add(sign);
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.26),
    new THREE.MeshStandardMaterial({ map: exitSignTexture(), roughness: 0.5, emissive: 0x0a7a3d, emissiveIntensity: 0.35 }),
  );
  exitSign.rotation.y = Math.PI / 2;
  exitSign.position.set(-3.96, 2.38, 2.3);
  scene.add(exitSign);
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.06, 0.24, 0.24, alarmMat, -3.95, 1.42, 3.05);
  box(0.02, 0.09, 0.09, M.white, -3.92, 1.45, 3.05, scene, false);
  box(0.02, 0.03, 0.11, M.black, -3.92, 1.34, 3.05, scene, false);
  const alarmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.34),
    new THREE.MeshStandardMaterial({
      map: plateTexture(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", "#ffffff", 512, 320),
      roughness: 0.6,
    }),
  );
  alarmSign.rotation.y = Math.PI / 2;
  alarmSign.position.set(-3.96, 1.86, 3.05);
  scene.add(alarmSign);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -3.94, 2.62, 3.05, scene, 24);
  sounder.rotation.z = Math.PI / 2;

  // ── Bracket + wall extinguisher (prototype buildBracket) ──
  box(0.045, 0.62, 0.24, M.steelDark, -3.95, 1.14, EXT_POS.z);
  box(0.26, 0.035, 0.26, M.steelDark, -3.83, 0.8, EXT_POS.z);
  box(0.24, 0.04, 0.055, M.steelDark, -3.85, 1.34, EXT_POS.z);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 10, 22, Math.PI * 1.25), M.steel);
  hook.position.set(-3.74, 1.38, EXT_POS.z);
  hook.rotation.set(0, Math.PI / 2, 2.4);
  hook.castShadow = true;
  scene.add(hook);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
  strap.rotation.x = Math.PI / 2;
  strap.position.set(EXT_POS.x, 1.22, EXT_POS.z);
  strap.castShadow = true;
  scene.add(strap);
  for (const by of [1.4, 0.88]) {
    const bolt = cyl(0.018, 0.018, 0.03, M.steel, -3.92, by, EXT_POS.z, scene, 12);
    bolt.rotation.z = Math.PI / 2;
  }
  const wallExtinguisher = buildExtinguisher(1.05);
  wallExtinguisher.position.copy(EXT_POS);
  wallExtinguisher.rotation.y = 1.35;
  scene.add(wallExtinguisher);
  wallExtinguisher.add(hoseMesh([
    new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
    new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
  ], 0.015));
  const wallNozzle = nozzleMesh();
  wallNozzle.position.set(0.15, 0.06, 0.15);
  wallNozzle.rotation.z = 0.5;
  wallExtinguisher.add(wallNozzle);
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.37, 40),
    new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(EXT_POS.x + 0.3, 0.02, EXT_POS.z);
  scene.add(marker);

  // Gas isolation valve (deliberate addition; styled to blend in).
  const valvePos = new THREE.Vector3(0.18, 1.32, -3.05);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.5, 12), M.steel);
  pipe.position.set(valvePos.x, 1.1, -3.1);
  scene.add(pipe);
  const valveWheelMat = new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.45, metalness: 0.5 });
  const valveWheel = new THREE.Group();
  valveWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 10, 24), valveWheelMat));
  for (let i = 0; i < 3; i += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.018), valveWheelMat);
    spoke.rotation.z = (Math.PI / 3) * i;
    valveWheel.add(spoke);
  }
  valveWheel.position.copy(valvePos);
  scene.add(valveWheel);
  const valveSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.2),
    new THREE.MeshBasicMaterial({ map: signTexture(["محبس الغاز", "GAS VALVE"], "#8a6100", "#ffffff") }),
  );
  valveSign.position.set(valvePos.x, 1.58, -3.16);
  scene.add(valveSign);

  // ── Fire, smoke, embers (prototype implementation + values) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 0.16,
      cz: FIRE_POS.z + (rnd() - 0.5) * 0.12,
      baseY: FIRE_POS.y, w: 0.42 + rnd() * 0.26,
      h: 0.95 + rnd() * 0.6, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x, 1.45, FIRE_POS.z + 0.08);
  glow.scale.set(1.5, 1.3, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 1.25, FIRE_POS.z + 0.05);
  glow2.scale.set(0.9, 0.75, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.16, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.3, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 0.5, z: (rnd() - 0.5) * 0.3, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }

  // Agent spray (prototype points/physics values).
  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.5, color: 0xf2f8ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  // Saponification blanket sprites (prototype).
  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xfff6e8, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x, 1.03, FIRE_POS.z + 0.02);
  blanket.scale.set(0.2, 0.07, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.06, 1.025, FIRE_POS.z + 0.04);
  blanket2.scale.set(0.14, 0.05, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  // Held extinguisher viewmodel (prototype scale/pose; hose rebuilt
  // by the component exactly like prototype rebuildViewHose).
  const viewmodel = buildExtinguisher(1.0);
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2, wallExtinguisher, marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel, valveWheelMat,
    fireBase: FIRE_POS, bracketPos: new THREE.Vector3(-3.78, 1.45, 1.45), valvePos,
    kind: "kitchen",
    isChoice: false,
    arcZone: null,
    sparkOrigin: FIRE_POS.clone(),
    windSock: null,
    bounds: { minX: -3.72, maxX: 3.72, minZ: -2.28, maxZ: 3.55 },
    colliders: [
      [-4.0, -3.3, 3.2, -2.32],
      [2.82, -3.3, 4.0, 0.85],
      [-4.0, -1.45, -3.0, -0.25],
    ],
    extUnits: [],
    arcLight: null,
    arcSprites: [],
    sparks: null,
    sparkSeed: [],
    indicatorMats: [],
    alarmPos: new THREE.Vector3(-3.95, 1.42, 3.05),
    alarmMat,
    controlPos: null,
    controlMat: null,
    exitPos: new THREE.Vector3(-4.0, 1.05, 2.3),
    panelPos: FIRE_POS.clone(),
  };
}

// ── Electrical panel room environment ─────────────────────────────────
// Distribution panels along the back wall (one arcing at its cable
// entry/base), cable trays + conduits overhead, marked arc-flash zone
// on the floor, extinguisher CHOICE point (CO2 / ABC / water) by the
// exit on the left wall, alarm call point by the exit door, and the
// main breaker/isolator on the right wall — reachable without ever
// standing in front of the arcing panel. Same procedural-detail
// standard and fire/smoke/spray implementations as the kitchen.

function plateTexture(lines: string[], bg: string, fg: string, w = 384, h = 256): THREE.CanvasTexture {
  const texture = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg;
    g.textAlign = "center";
    const step = (h - 40) / lines.length;
    lines.forEach((line, i) => {
      let size = i === 0 ? 52 : 34;
      g.font = `900 ${size}px Arial, Tahoma, sans-serif`;
      while (g.measureText(line).width > w - 36 && size > 14) {
        size -= 2;
        g.font = `900 ${size}px Arial, Tahoma, sans-serif`;
      }
      g.fillText(line, w / 2, 28 + step * (i + 0.72));
    });
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function hazardTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(384, 320, (g, w, h) => {
    g.fillStyle = "#f2c41c";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#111";
    g.lineWidth = 10;
    g.strokeRect(10, 10, w - 20, h - 20);
    // Lightning triangle
    g.beginPath();
    g.moveTo(w / 2, 26);
    g.lineTo(w / 2 + 62, 138);
    g.lineTo(w / 2 - 62, 138);
    g.closePath();
    g.fillStyle = "#fff";
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = "#111";
    g.stroke();
    g.beginPath();
    g.moveTo(w / 2 + 12, 58);
    g.lineTo(w / 2 - 16, 104);
    g.lineTo(w / 2 + 2, 104);
    g.lineTo(w / 2 - 12, 128);
    g.lineTo(w / 2 + 20, 92);
    g.lineTo(w / 2 + 2, 92);
    g.closePath();
    g.fillStyle = "#111";
    g.fill();
    g.textAlign = "center";
    g.font = "900 44px Arial, Tahoma, sans-serif";
    g.fillText("خطر كهرباء", w / 2, 196);
    g.font = "900 36px Arial";
    g.fillText("DANGER", w / 2, 244);
    g.font = "800 28px Arial";
    g.fillText("ELECTRICITY", w / 2, 284);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function concreteFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#5d6167";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i += 1) {
      const tone = 70 + Math.floor(rnd() * 55);
      g.fillStyle = `rgba(${tone},${tone + 4},${tone + 10},${0.12 + rnd() * 0.2})`;
      g.fillRect(rnd() * w, rnd() * h, 2.4, 2.4);
    }
    g.strokeStyle = "rgba(28,30,34,.85)";
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.beginPath();
    g.moveTo(w / 2, 0);
    g.lineTo(w / 2, h);
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    g.stroke();
  }, 4, 4);
}

function buildPanelRoom(): SceneRefs {
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101318);
  scene.fog = new THREE.Fog(0x12151b, 10, 22);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const arcTex = softCircleTexture("rgba(220,240,255,1)", "rgba(70,140,255,0)");
  const smokeTex = softCircleTexture("rgba(58,58,64,.9)", "rgba(42,42,48,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: concreteFloorTexture(), roughness: 0.55, metalness: 0.08 }),
    wall: protoMat(0x9aa3ad, 0.92),
    ceil: protoMat(0xc9ced4, 0.95),
    cab: protoMat(0x4a5560, 0.45, 0.45),
    cabFace: protoMat(0x5b6773, 0.42, 0.5),
    counter: protoMat(0x39424c, 0.5, 0.4),
    tile: protoMat(0x707a85, 0.6, 0.3),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x6d727b, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x0d1014, 0.18, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);

  const FIRE_POS = new THREE.Vector3(0.9, 0.34, -2.6);
  const PANEL_XS = [-2.7, -0.9, 0.9, 2.7];
  const ARC_PANEL_X = 0.9;

  const hemiLight = new THREE.HemisphereLight(0xeaf2ff, 0x1c2026, 0.55);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xf2f6ff, 1.05);
  ceilLight.position.set(1.5, 4.5, 2.5);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -5;
  ceilLight.shadow.camera.right = 5;
  ceilLight.shadow.camera.top = 5;
  ceilLight.shadow.camera.bottom = -5;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xdfeaff, 0.32);
  fillLight.position.set(-2, 3, 4);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 22, 7.5, 1.8);
  fireLight.position.set(FIRE_POS.x, 1.1, FIRE_POS.z + 0.35);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 8, 6, 1.8);
  fireLight2.position.set(FIRE_POS.x, 0.75, FIRE_POS.z + 0.55);
  scene.add(fireLight2);
  const arcLight = new THREE.PointLight(0x9fd0ff, 14, 6.5, 1.7);
  arcLight.position.set(ARC_PANEL_X, 1.15, -2.35);
  scene.add(arcLight);

  // ── Room shell ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 7.6), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0.1);
  floor.receiveShadow = true;
  scene.add(floor);
  box(8.4, 3.2, 0.15, M.wall, 0, 1.6, -3.28, scene, false);
  box(0.15, 3.2, 7.6, M.wall, -4.05, 1.6, 0.1, scene, false);
  box(0.15, 3.2, 7.6, M.wall, 4.05, 1.6, 0.1, scene, false);
  box(8.4, 0.15, 7.6, M.ceil, 0, 3.18, 0.1, scene, false);
  box(8.4, 3.2, 0.15, M.wall, 0, 1.6, 3.95, scene, false);
  // Skirting + wall seams + ceiling fluorescent fixtures
  for (const [w, d, x, z] of [[8.4, 0.04, 0, -3.19], [8.4, 0.04, 0, 3.86], [0.04, 7.6, -3.96, 0.1], [0.04, 7.6, 3.96, 0.1]] as const) {
    box(w, 0.14, d, M.counter, x, 0.07, z, scene, false);
  }
  for (let i = 0; i < 6; i += 1) {
    box(0.03, 3.2, 0.02, M.tile, -3.5 + i * 1.4, 1.6, -3.2, scene, false);
  }
  for (const fx of [-2.4, 0, 2.4]) {
    box(1.7, 0.07, 0.34, M.steelDark, fx, 3.08, 0.4, scene, false);
    const tube = box(1.55, 0.03, 0.24, new THREE.MeshBasicMaterial({ color: 0xf4f8ff }), fx, 3.03, 0.4, scene, false);
    tube.castShadow = false;
  }
  // Ventilation grille, high on the right wall
  box(0.04, 0.7, 1.1, M.counter, 3.97, 2.55, -1.6, scene, false);
  for (let i = 0; i < 6; i += 1) box(0.03, 0.05, 1.0, M.black, 3.94, 2.3 + i * 0.1, -1.6, scene, false);

  // ── Floor markings: arc-flash boundary + assessed arc zone ──
  const zone = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.55),
    new THREE.MeshBasicMaterial({ color: 0xd92c1a, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.set(ARC_PANEL_X, 0.012, -1.93);
  zone.renderOrder = 2;
  scene.add(zone);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2c41c });
  const redLineMat = new THREE.MeshBasicMaterial({ color: 0xe63b2e });
  const floorStrip = (w: number, d: number, x: number, z: number, mat: THREE.Material) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.016, z);
    strip.renderOrder = 3;
    scene.add(strip);
  };
  floorStrip(7.4, 0.09, 0, -1.15, lineMat); // arc-flash boundary across all panels
  floorStrip(1.9, 0.07, ARC_PANEL_X, -1.15, redLineMat);
  floorStrip(0.07, 1.55, ARC_PANEL_X - 0.95, -1.93, redLineMat);
  floorStrip(0.07, 1.55, ARC_PANEL_X + 0.95, -1.93, redLineMat);
  for (let i = 0; i < 14; i += 1) {
    floorStrip(0.26, 0.09, -3.45 + i * 0.53, -1.32, i % 2 ? lineMat : M.black);
  }
  const zoneText = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.34),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["منطقة القوس الكهربائي", "ARC-FLASH ZONE — KEEP OUT"], "#8f1210", "#ffffff", 640, 160),
      transparent: true,
    }),
  );
  zoneText.rotation.x = -Math.PI / 2;
  zoneText.position.set(ARC_PANEL_X, 0.018, -1.52);
  zoneText.renderOrder = 4;
  scene.add(zoneText);
  // Insulating rubber mat in front of the healthy panels
  box(2.6, 0.02, 0.85, protoMat(0x23262b, 0.95), -1.8, 0.01, -2.25, scene, false);
  // Cable trench covers
  for (let i = 0; i < 5; i += 1) box(1.3, 0.025, 0.5, M.steelDark, -2.8 + i * 1.42, 0.013, -2.62, scene, false);

  // ── Distribution panels ──
  const indicatorMats: THREE.MeshBasicMaterial[] = [];
  const breakerMat = protoMat(0x1c1f24, 0.55, 0.25);
  const labelMat = protoMat(0xe8e4da, 0.7);
  PANEL_XS.forEach((px, panelIdx) => {
    const isArc = px === ARC_PANEL_X;
    box(1.62, 2.25, 0.48, M.cab, px, 1.2, -3.02);
    box(1.7, 0.12, 0.56, M.black, px, 0.06, -3.02); // plinth
    box(1.44, 2.02, 0.04, M.cabFace, px, 1.24, -2.76); // door
    box(1.44, 0.05, 0.05, M.steelDark, px, 2.28, -2.76, scene, false);
    // Hinges + handle + lock
    for (const hy of [0.55, 1.25, 1.95]) box(0.05, 0.16, 0.05, M.steelDark, px - 0.74, hy, -2.75);
    box(0.05, 0.34, 0.06, M.black, px + 0.6, 1.2, -2.72);
    cyl(0.03, 0.03, 0.04, M.brass, px + 0.6, 1.48, -2.73).rotation.x = Math.PI / 2;
    // Panel name plate
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.2),
      new THREE.MeshBasicMaterial({
        map: plateTexture([`لوحة توزيع ${panelIdx + 1}`, `DB-${panelIdx + 1}  •  400V`], "#1c2733", "#ffffff", 512, 160),
      }),
    );
    plate.position.set(px, 2.08, -2.735);
    scene.add(plate);
    // Indicator lights (green/amber/red)
    [0x2ee66b, 0xffb03a, 0xff3b30].forEach((color, i) => {
      const mat = new THREE.MeshBasicMaterial({ color });
      mat.userData.base = color;
      mat.userData.arcPanel = isArc;
      indicatorMats.push(mat);
      const lamp = cyl(0.028, 0.032, 0.03, mat, px - 0.18 + i * 0.18, 1.86, -2.73, scene, 16);
      lamp.rotation.x = Math.PI / 2;
      lamp.castShadow = false;
    });
    // Breaker rows with labels
    for (let row = 0; row < 4; row += 1) {
      const by = 1.62 - row * 0.24;
      box(1.2, 0.17, 0.025, M.counter, px, by, -2.735, scene, false);
      for (let col = 0; col < 6; col += 1) {
        const bx = px - 0.5 + col * 0.2;
        box(0.13, 0.13, 0.035, breakerMat, bx, by, -2.72, scene, false);
        box(0.035, 0.07, 0.02, (row + col + panelIdx) % 5 === 0 ? M.red : M.steel, bx, by + 0.01, -2.7, scene, false);
      }
      box(1.2, 0.045, 0.01, labelMat, px, by - 0.115, -2.73, scene, false);
    }
    // Vent slits near the base
    for (let i = 0; i < 5; i += 1) {
      box(1.1, 0.035, 0.02, M.black, px, 0.42 + i * 0.075, -2.735, scene, false);
    }
    // Hazard sticker on every door
    const sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.25),
      new THREE.MeshBasicMaterial({ map: hazardTexture() }),
    );
    sticker.position.set(px - 0.48, 0.95, -2.735);
    scene.add(sticker);
    // Cable glands + cables entering the base
    for (let i = 0; i < 3; i += 1) {
      const gx = px - 0.4 + i * 0.4;
      cyl(0.045, 0.055, 0.12, M.black, gx, 0.18, -2.82, scene, 14);
      const cable = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(gx, 0.02, -2.45),
            new THREE.Vector3(gx + 0.05, 0.05, -2.66),
            new THREE.Vector3(gx, 0.16, -2.82),
          ]),
          12, 0.028, 8,
        ),
        protoMat([0x22252b, 0x7a1f1f, 0x1f3a7a][i], 0.7),
      );
      cable.castShadow = true;
      scene.add(cable);
    }
    if (isArc) {
      // Scorching + glowing cracks around the cable entry / vents.
      const scorch = new THREE.Mesh(
        new THREE.PlaneGeometry(1.25, 0.85),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      scorch.position.set(px, 0.52, -2.725);
      scorch.renderOrder = 5;
      scene.add(scorch);
      for (let i = 0; i < 5; i += 1) {
        const crack = box(
          0.3 + rnd() * 0.4, 0.018, 0.012,
          new THREE.MeshBasicMaterial({ color: 0xff7a1e }),
          px - 0.35 + rnd() * 0.7, 0.3 + rnd() * 0.45, -2.715, scene, false,
        );
        crack.rotation.z = (rnd() - 0.5) * 0.7;
        crack.castShadow = false;
      }
      // Melted / displaced vent cover leaning at the base
      const cover = box(0.7, 0.4, 0.03, M.cabFace, px + 0.55, 0.2, -2.5);
      cover.rotation.set(-0.5, 0.3, 0.15);
    }
  });

  // ── Cable tray + conduits overhead ──
  box(7.6, 0.05, 0.5, M.steelDark, 0, 2.78, -2.95, scene, false);
  box(7.6, 0.12, 0.04, M.steelDark, 0, 2.84, -2.72, scene, false);
  box(7.6, 0.12, 0.04, M.steelDark, 0, 2.84, -3.18, scene, false);
  for (let i = 0; i < 16; i += 1) box(0.05, 0.03, 0.46, M.steel, -3.6 + i * 0.48, 2.82, -2.95, scene, false);
  for (const [cy, cz, cc] of [[2.86, -3.05, 0x22252b], [2.9, -2.92, 0x7a1f1f], [2.85, -2.82, 0x1f3a7a]] as const) {
    const run = cyl(0.035, 0.035, 7.5, protoMat(cc, 0.7), 0, cy, cz, scene, 12);
    run.rotation.z = Math.PI / 2;
    run.castShadow = false;
  }
  for (const px of PANEL_XS) {
    for (const off of [-0.35, 0, 0.35]) {
      cyl(0.032, 0.032, 0.5, M.steelDark, px + off, 2.56, -2.95, scene, 12);
    }
  }
  // Wall conduit runs to the isolator + alarm
  const conduit = cyl(0.025, 0.025, 4.4, M.steelDark, 3.94, 2.2, -0.6, scene, 10);
  conduit.rotation.x = Math.PI / 2;
  const conduit2 = cyl(0.025, 0.025, 3.6, M.steelDark, -3.94, 2.2, 1.2, scene, 10);
  conduit2.rotation.x = Math.PI / 2;

  // ── Signs above panels ──
  const danger = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.7),
    new THREE.MeshBasicMaterial({ map: hazardTexture() }),
  );
  danger.position.set(ARC_PANEL_X, 2.72, -3.19);
  scene.add(danger);
  const noWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.52),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["ممنوع الماء على الكهرباء", "NO WATER ON ELECTRICAL FIRE"], "#8f1210", "#ffffff", 640, 256),
    }),
  );
  noWater.position.set(-1.8, 2.72, -3.19);
  scene.add(noWater);
  const co2Sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.52),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["استخدم CO₂ أو البودرة", "USE CO₂ / DRY POWDER"], "#14532d", "#ffffff", 640, 256),
    }),
  );
  co2Sign.position.set(2.7, 2.72, -3.19);
  scene.add(co2Sign);

  // ── Exit door (left wall) + alarm call point ──
  box(0.06, 2.15, 1.0, protoMat(0x2e5d43, 0.6, 0.2), -3.99, 1.08, 2.3, scene, false);
  box(0.04, 0.55, 0.4, M.glassDark, -3.95, 1.55, 2.3, scene, false);
  const pushBar = cyl(0.025, 0.025, 0.8, M.steel, -3.93, 1.02, 2.3, scene, 14);
  pushBar.rotation.x = Math.PI / 2;
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.26),
    new THREE.MeshStandardMaterial({ map: exitSignTexture(), roughness: 0.5, emissive: 0x0a7a3d, emissiveIntensity: 0.35 }),
  );
  exitSign.rotation.y = Math.PI / 2;
  exitSign.position.set(-3.96, 2.38, 2.3);
  scene.add(exitSign);
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.06, 0.24, 0.24, alarmMat, -3.95, 1.42, 3.05);
  box(0.03, 0.12, 0.12, M.white, -3.91, 1.46, 3.05, scene, false);
  box(0.03, 0.04, 0.15, M.black, -3.91, 1.32, 3.05, scene, false);
  const alarmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 0.36),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", "#ffffff", 512, 320),
    }),
  );
  alarmSign.rotation.y = Math.PI / 2;
  alarmSign.position.set(-3.96, 1.86, 3.05);
  scene.add(alarmSign);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -3.94, 2.62, 3.05, scene, 24);
  sounder.rotation.z = Math.PI / 2;

  // ── Main breaker / isolator (right wall, clear of the arc zone) ──
  box(0.22, 1.05, 0.72, protoMat(0xd8a017, 0.45, 0.35), 3.9, 1.45, 0.6);
  box(0.04, 0.85, 0.56, protoMat(0xf2c41c, 0.5, 0.2), 3.78, 1.45, 0.6, scene, false);
  const isolatorMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45, metalness: 0.3 });
  const isolatorHandle = new THREE.Group();
  isolatorHandle.position.set(3.74, 1.45, 0.6);
  const hub = cyl(0.07, 0.07, 0.08, M.black, 0, 0, 0, isolatorHandle, 18);
  hub.rotation.z = Math.PI / 2;
  box(0.06, 0.42, 0.09, isolatorMat, -0.03, 0.2, 0, isolatorHandle);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), isolatorMat);
  knob.position.set(-0.03, 0.42, 0);
  knob.castShadow = true;
  isolatorHandle.add(knob);
  scene.add(isolatorHandle);
  const isolatorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.55),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["القاطع الرئيسي", "MAIN BREAKER", "عزل التيار • ISOLATE"], "#8a6100", "#ffffff", 512, 320),
    }),
  );
  isolatorSign.rotation.y = -Math.PI / 2;
  isolatorSign.position.set(3.96, 2.28, 0.6);
  scene.add(isolatorSign);
  const onPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.16),
    new THREE.MeshBasicMaterial({ map: plateTexture(["ON  تشغيل"], "#14532d", "#ffffff", 384, 160) }),
  );
  onPlate.rotation.y = -Math.PI / 2;
  onPlate.position.set(3.77, 1.92, 0.6);
  scene.add(onPlate);

  // Tool cabinet (right wall, dressing)
  box(0.5, 1.7, 0.85, M.cab, 3.72, 0.85, 2.3);
  box(0.03, 1.5, 0.36, M.cabFace, 3.46, 0.88, 2.1);
  box(0.03, 1.5, 0.36, M.cabFace, 3.46, 0.88, 2.5);

  // ── Extinguisher choice point (left wall, by the exit) ──
  const unitSpecs: Array<{ type: ExtinguisherVariant; z: number; signAr: string; signEn: string; bg: string }> = [
    { type: "CO2", z: 1.5, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "DRY_POWDER_ABC", z: 0.82, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "WATER", z: 0.14, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(-3.78, 0.82, spec.z);
    box(0.045, 0.62, 0.24, M.steelDark, -3.95, 1.14, spec.z);
    box(0.26, 0.035, 0.26, M.steelDark, -3.83, 0.8, spec.z);
    box(0.24, 0.04, 0.055, M.steelDark, -3.85, 1.34, spec.z);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(pos.x, 1.22, spec.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = 1.35;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5); // CO2 horn
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(pos.x + 0.32, 0.02, spec.z);
    scene.add(marker);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.36),
      new THREE.MeshBasicMaterial({
        map: plateTexture([spec.signAr, spec.signEn], spec.bg, "#ffffff", 512, 320),
      }),
    );
    sign.rotation.y = Math.PI / 2;
    sign.position.set(-3.96, 1.92, spec.z);
    scene.add(sign);
    extUnits.push({ type: spec.type, group, pos, marker });
  }
  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.34),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة الطفايات — اختر النوع الصحيح", "EXTINGUISHER POINT — CHOOSE"], "#8f1210", "#ffffff", 768, 192),
    }),
  );
  stationSign.rotation.y = Math.PI / 2;
  stationSign.position.set(-3.96, 2.42, 0.82);
  scene.add(stationSign);

  // ── Fire at the panel cable entry/base (never elsewhere) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 0.42,
      cz: FIRE_POS.z + (rnd() - 0.5) * 0.14,
      baseY: FIRE_POS.y, w: 0.5 + rnd() * 0.3,
      h: 0.95 + rnd() * 0.55, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x, 0.95, FIRE_POS.z + 0.1);
  glow.scale.set(1.7, 1.5, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 0.65, FIRE_POS.z + 0.08);
  glow2.scale.set(1.0, 0.85, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  // Blue-white arc flashes at the vents / cable entry
  const arcSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 7; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: arcTex, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(
      ARC_PANEL_X + (rnd() - 0.5) * 0.8,
      0.45 + rnd() * 1.15,
      -2.66,
    );
    sp.scale.set(0.55, 0.55, 1);
    sp.renderOrder = 16;
    scene.add(sp);
    arcSprites.push(sp);
  }

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.24, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  // Sparks showering from the arc point
  const SPK_N = 140;
  const spkGeo = new THREE.BufferGeometry();
  const sparkSeed: ParticleSeed[] = [];
  for (let i = 0; i < SPK_N; i += 1) {
    sparkSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.7 + rnd() * 1.1, drift: (rnd() - 0.5) * 0.7, sw: rnd() * 9 });
  }
  spkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPK_N * 3), 3));
  const sparks = new THREE.Points(spkGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.03, transparent: true, opacity: 0.95, color: 0xcfe8ff,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 17;
  scene.add(sparks);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.3, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 0.6, z: (rnd() - 0.5) * 0.3, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.45, color: 0xeaf6ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  // Agent cloud at the panel base (CO2 gas / powder cloud)
  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x, 0.55, FIRE_POS.z + 0.12);
  blanket.scale.set(0.3, 0.18, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.15, 0.42, FIRE_POS.z + 0.16);
  blanket2.scale.set(0.22, 0.13, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "CO2");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: isolatorHandle,
    valveWheelMat: isolatorMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(-3.78, 1.45, 1.5),
    valvePos: new THREE.Vector3(3.9, 1.45, 0.6),
    kind: "panel",
    isChoice: true,
    arcZone: { minX: ARC_PANEL_X - 0.95, maxX: ARC_PANEL_X + 0.95, barrierZ: -1.15 },
    sparkOrigin: new THREE.Vector3(ARC_PANEL_X, 1.35, -2.62),
    windSock: null,
    bounds: { minX: -3.72, maxX: 3.72, minZ: -2.28, maxZ: 3.55 },
    colliders: [
      [-4.0, -3.4, 4.0, -2.7],
      [-4.0, -0.25, -3.55, 1.85],
      [3.55, 0.15, 4.0, 1.05],
      [3.35, 1.85, 4.0, 2.75],
    ],
    extUnits,
    arcLight,
    arcSprites,
    sparks,
    sparkSeed,
    indicatorMats,
    alarmPos: new THREE.Vector3(-3.95, 1.42, 3.05),
    alarmMat,
    controlPos: null,
    controlMat: null,
    exitPos: new THREE.Vector3(-4.0, 1.05, 2.3),
    panelPos: new THREE.Vector3(ARC_PANEL_X, 1.1, -2.75),
  };
}

// ── Electrical transformer yard environment ───────────────────────────
// Outdoor substation yard at dusk (flames/arcing read clearly): chain-
// link fenced gravel yard, gate behind the trainee start, extinguisher
// choice point by the gate, alarm call point on the gate post, marked
// safety barrier across the yard, isolation switch on the side fence
// (reachable without crossing the barrier), one oil-filled transformer
// arcing at its bushings with a burning oil pool at its base, and a
// second healthy transformer adjacent. Fire ONLY at the oil pool /
// bushing base of the faulty transformer.

function gravelTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#4c463e";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i += 1) {
      const tone = 55 + Math.floor(rnd() * 75);
      g.fillStyle = `rgba(${tone + 12},${tone + 4},${tone - 8},${0.25 + rnd() * 0.45})`;
      const r = 1.5 + rnd() * 3.5;
      g.beginPath();
      g.ellipse(rnd() * w, rnd() * h, r, r * 0.7, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, 7, 7);
}

function chainLinkTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "rgba(190,198,208,.85)";
    g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
    }
  }, 26, 3);
  return texture;
}

function buildTransformerYard(): SceneRefs {
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1522);
  scene.fog = new THREE.Fog(0x101a29, 13, 30);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const arcTex = softCircleTexture("rgba(220,240,255,1)", "rgba(70,140,255,0)");
  const smokeTex = softCircleTexture("rgba(46,46,52,.92)", "rgba(34,34,40,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: gravelTexture(), roughness: 0.98 }),
    wall: protoMat(0x5d6a72, 0.7, 0.35),
    ceil: protoMat(0x3d4a52, 0.8),
    cab: protoMat(0x66727a, 0.5, 0.45),
    cabFace: protoMat(0x76838c, 0.45, 0.5),
    counter: protoMat(0x39424c, 0.5, 0.4),
    tile: protoMat(0x707a85, 0.6, 0.3),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x6d727b, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x0d1014, 0.18, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);

  // Faulty transformer centre / burning oil pool at its front base.
  const TX = 1.3;
  const TZ = -4.05;
  const FIRE_POS = new THREE.Vector3(TX, 0.08, -3.0);
  const BARRIER_Z = -0.2;

  // Dusk lighting: dim blue ambient + yard floodlight directionals.
  const hemiLight = new THREE.HemisphereLight(0x8fb4e8, 0x1c1a16, 0.55);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xdfeaff, 1.0);
  ceilLight.position.set(-4, 7, 4);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -7;
  ceilLight.shadow.camera.right = 7;
  ceilLight.shadow.camera.top = 7;
  ceilLight.shadow.camera.bottom = -7;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xffd9a8, 0.35);
  fillLight.position.set(5, 4, 5);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 30, 9, 1.8);
  fireLight.position.set(FIRE_POS.x, 1.1, FIRE_POS.z + 0.4);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 11, 7, 1.8);
  fireLight2.position.set(FIRE_POS.x, 0.6, FIRE_POS.z + 0.7);
  scene.add(fireLight2);
  const arcLight = new THREE.PointLight(0x9fd0ff, 16, 8, 1.7);
  arcLight.position.set(TX, 2.6, TZ + 0.3);
  scene.add(arcLight);

  // ── Ground: gravel yard, concrete pads, bund, oil pool ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(13, 13.5), M.floor);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -0.2);
  ground.receiveShadow = true;
  scene.add(ground);
  const padMat = protoMat(0x6a6e72, 0.9);
  box(3.4, 0.1, 2.9, padMat, TX, 0.05, TZ, scene, false);
  box(3.4, 0.1, 2.9, padMat, -2.8, 0.05, TZ, scene, false);
  // Bund curb around the faulty transformer's pad (oil containment)
  for (const [w, d, x, z] of [
    [3.5, 0.14, TX, TZ + 1.5], [3.5, 0.14, TX, TZ - 1.5],
    [0.14, 3.0, TX - 1.72, TZ], [0.14, 3.0, TX + 1.72, TZ],
  ] as const) box(w, 0.2, d, padMat, x, 0.1, z, scene, false);
  // Oil-contaminated gravel + burning pool at the tank base (front)
  const stain = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 36),
    new THREE.MeshStandardMaterial({ color: 0x17130e, roughness: 0.35, metalness: 0.25 }),
  );
  stain.rotation.x = -Math.PI / 2;
  stain.position.set(TX, 0.115, FIRE_POS.z + 0.15);
  stain.scale.set(1.25, 0.75, 1);
  stain.receiveShadow = true;
  scene.add(stain);
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(0.78, 36),
    new THREE.MeshBasicMaterial({ color: 0xff6a12 }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(FIRE_POS.x, 0.125, FIRE_POS.z);
  pool.scale.set(1.35, 0.72, 1);
  scene.add(pool);
  const poolCore = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc23e }),
  );
  poolCore.rotation.x = -Math.PI / 2;
  poolCore.position.set(FIRE_POS.x, 0.13, FIRE_POS.z);
  poolCore.scale.set(1.4, 0.7, 1);
  scene.add(poolCore);
  // Leaking oil trail from tank valve to the pool
  const trail = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x120e09, roughness: 0.3 }),
  );
  trail.rotation.x = -Math.PI / 2;
  trail.position.set(TX - 0.55, 0.12, -3.45);
  scene.add(trail);

  // ── Perimeter chain-link fence + gate (south, behind start) ──
  const fenceMat = new THREE.MeshBasicMaterial({
    map: chainLinkTexture(), transparent: true, opacity: 0.55,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const fenceRun = (w: number, x: number, z: number, rotY: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.3), fenceMat);
    mesh.position.set(x, 1.25, z);
    mesh.rotation.y = rotY;
    scene.add(mesh);
    const rail = cyl(0.025, 0.025, w, M.steelDark, x, 2.42, z, scene, 10);
    rail.rotation.z = Math.PI / 2;
    rail.rotation.y = rotY;
    if (rotY !== 0) { rail.rotation.set(Math.PI / 2, 0, 0); }
    rail.castShadow = false;
  };
  fenceRun(11.4, 0, -5.95, 0); // north
  fenceRun(4.3, -3.55, 5.35, 0); // south-west of gate
  fenceRun(4.3, 3.55, 5.35, 0); // south-east of gate
  fenceRun(11.3, -5.7, -0.3, Math.PI / 2); // west
  fenceRun(11.3, 5.7, -0.3, Math.PI / 2); // east
  for (let i = 0; i <= 8; i += 1) {
    cyl(0.04, 0.04, 2.5, M.steelDark, -5.7 + i * 1.425, 1.25, -5.95, scene, 10);
    cyl(0.04, 0.04, 2.5, M.steelDark, -5.7 + i * 1.425, 1.25, 5.35, scene, 10);
  }
  for (let i = 0; i <= 8; i += 1) {
    cyl(0.04, 0.04, 2.5, M.steelDark, -5.7, 1.25, -5.95 + i * 1.41, scene, 10);
    cyl(0.04, 0.04, 2.5, M.steelDark, 5.7, 1.25, -5.95 + i * 1.41, scene, 10);
  }
  // Double gate (closed) with exit sign + push bar
  for (const side of [-1, 1]) {
    const gate = new THREE.Group();
    gate.position.set(side * 0.72, 0, 5.35);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.1), fenceMat);
    mesh.position.y = 1.2;
    gate.add(mesh);
    box(1.44, 0.06, 0.06, M.steelDark, 0, 2.28, 0, gate, false);
    box(1.44, 0.06, 0.06, M.steelDark, 0, 0.16, 0, gate, false);
    box(0.06, 2.15, 0.06, M.steelDark, side * -0.7, 1.2, 0, gate, false);
    box(0.06, 2.15, 0.06, M.steelDark, side * 0.7, 1.2, 0, gate, false);
    scene.add(gate);
  }
  const gateSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.36),
    new THREE.MeshStandardMaterial({
      map: plateTexture(["بوابة الخروج • EXIT"], "#14532d", "#ffffff", 640, 200),
      emissive: 0x0a7a3d, emissiveIntensity: 0.35,
    }),
  );
  gateSign.rotation.y = Math.PI;
  gateSign.position.set(0, 2.55, 5.32);
  scene.add(gateSign);
  const gateBar = cyl(0.025, 0.025, 1.9, M.steel, 0, 1.02, 5.26, scene, 12);
  gateBar.rotation.z = Math.PI / 2;
  // Assembly point sign outside the gate
  const assembly = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.55),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة التجمع", "ASSEMBLY POINT"], "#14532d", "#ffffff", 512, 256),
    }),
  );
  assembly.rotation.y = Math.PI;
  assembly.position.set(2.6, 1.7, 5.3);
  scene.add(assembly);

  // ── Safety barrier across the yard (assessed live boundary) ──
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2c41c });
  const redLineMat = new THREE.MeshBasicMaterial({ color: 0xe63b2e });
  const floorStrip = (w: number, d: number, x: number, z: number, mat: THREE.Material) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.016, z);
    strip.renderOrder = 3;
    scene.add(strip);
  };
  const zone = new THREE.Mesh(
    new THREE.PlaneGeometry(10.6, 5.6),
    new THREE.MeshBasicMaterial({ color: 0xd92c1a, transparent: true, opacity: 0.07, depthWrite: false }),
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.set(0, 0.01, BARRIER_Z - 2.8);
  zone.renderOrder = 2;
  scene.add(zone);
  floorStrip(10.6, 0.11, 0, BARRIER_Z, redLineMat);
  floorStrip(10.6, 0.07, 0, BARRIER_Z + 0.22, lineMat);
  for (let i = 0; i < 18; i += 1) {
    floorStrip(0.34, 0.1, -5.0 + i * 0.59, BARRIER_Z + 0.42, i % 2 ? lineMat : M.black);
  }
  const zoneText = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.5),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["حاجز الأمان — ممنوع التجاوز قبل العزل", "SAFETY BARRIER — DO NOT CROSS BEFORE ISOLATION"],
        "#8f1210", "#ffffff", 1024, 192,
      ),
      transparent: true,
    }),
  );
  zoneText.rotation.x = -Math.PI / 2;
  zoneText.position.set(TX, 0.02, BARRIER_Z + 0.85);
  zoneText.renderOrder = 4;
  scene.add(zoneText);
  // Barrier posts + sagging chain
  const chainMat = protoMat(0xd92c1a, 0.5, 0.2);
  for (let i = 0; i <= 6; i += 1) {
    const px = -5.1 + i * 1.7;
    cyl(0.035, 0.045, 0.85, i % 2 ? M.white : M.red, px, 0.43, BARRIER_Z, scene, 12);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), M.red);
    knob.position.set(px, 0.88, BARRIER_Z);
    knob.castShadow = true;
    scene.add(knob);
    if (i < 6) {
      const chain = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(px, 0.82, BARRIER_Z),
            new THREE.Vector3(px + 0.85, 0.62, BARRIER_Z),
            new THREE.Vector3(px + 1.7, 0.82, BARRIER_Z),
          ]),
          16, 0.018, 8,
        ),
        chainMat,
      );
      chain.castShadow = true;
      scene.add(chain);
    }
  }
  for (const sx of [-3.4, -0.9, 4.2]) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.62),
      new THREE.MeshBasicMaterial({ map: hazardTexture() }),
    );
    sign.position.set(sx, 1.15, BARRIER_Z - 0.05);
    scene.add(sign);
    cyl(0.025, 0.025, 1.15, M.steelDark, sx, 0.57, BARRIER_Z - 0.08, scene, 10);
  }
  const hvSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.62),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["خطر جهد عالٍ", "DANGER — HIGH VOLTAGE"], "#8f1210", "#ffffff", 768, 288),
    }),
  );
  hvSign.position.set(-1.2, 1.95, -5.9);
  scene.add(hvSign);

  // ── Transformers ──
  const indicatorMats: THREE.MeshBasicMaterial[] = [];
  const tankMat = protoMat(0x5f6d66, 0.48, 0.5);
  const tankDark = protoMat(0x49544e, 0.55, 0.45);
  const porcelain = protoMat(0x7a4a3a, 0.35, 0.1);
  const buildTransformer = (cx: number, faulty: boolean, label: string) => {
    const g = new THREE.Group();
    g.position.set(cx, 0.1, TZ);
    scene.add(g);
    // Rails + wheels
    for (const rz of [-0.55, 0.55]) box(2.7, 0.09, 0.14, M.steelDark, 0, 0.05, rz, g, false);
    for (const [wx, wz] of [[-0.9, -0.55], [0.9, -0.55], [-0.9, 0.55], [0.9, 0.55]] as const) {
      const wheel = cyl(0.16, 0.16, 0.09, M.black, wx, 0.16, wz, g, 20);
      wheel.rotation.x = Math.PI / 2;
    }
    // Tank + lid
    box(2.3, 1.75, 1.5, tankMat, 0, 1.12, 0, g);
    box(2.45, 0.12, 1.65, tankDark, 0, 2.05, 0, g);
    box(2.34, 0.1, 1.54, tankDark, 0, 0.3, 0, g, false);
    // Radiator fins (front + sides)
    for (let i = 0; i < 9; i += 1) {
      box(0.07, 1.35, 0.34, tankDark, -0.95 + i * 0.24, 1.08, 0.92, g, false);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i += 1) {
        box(0.34, 1.35, 0.07, tankDark, side * 1.32, 1.08, -0.55 + i * 0.28, g, false);
      }
      const pipeTop = cyl(0.045, 0.045, 1.3, tankDark, side * 1.32, 1.82, 0, g, 12);
      pipeTop.rotation.x = Math.PI / 2;
      const pipeBot = cyl(0.045, 0.045, 1.3, tankDark, side * 1.32, 0.38, 0, g, 12);
      pipeBot.rotation.x = Math.PI / 2;
    }
    // Conservator tank on supports + connecting pipe
    for (const sx of [-0.75, 0.75]) box(0.09, 0.75, 0.09, M.steelDark, sx, 2.45, -0.45, g, false);
    const conservator = cyl(0.34, 0.34, 1.9, tankMat, 0, 2.95, -0.45, g, 24);
    conservator.rotation.z = Math.PI / 2;
    for (const ex of [-0.97, 0.97]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), tankMat);
      cap.position.set(ex, 2.95, -0.45);
      cap.castShadow = true;
      g.add(cap);
    }
    cyl(0.05, 0.05, 0.75, tankDark, 0.55, 2.45, -0.45, g, 12);
    cyl(0.09, 0.09, 0.16, M.steelDark, -0.8, 3.32, -0.45, g, 14); // breather
    // Bushings / insulators on the lid (arcing point on the faulty unit)
    const bushingTops: THREE.Vector3[] = [];
    [-0.75, 0, 0.75].forEach((bx, bi) => {
      cyl(0.11, 0.14, 0.16, M.steelDark, bx, 2.18, 0.35, g, 16);
      cyl(0.045, 0.085, 0.62, porcelain, bx, 2.55, 0.35, g, 16);
      for (let d = 0; d < 4; d += 1) {
        cyl(0.105 - d * 0.012, 0.105 - d * 0.012, 0.035, porcelain, bx, 2.34 + d * 0.15, 0.35, g, 18);
      }
      cyl(0.02, 0.02, 0.22, M.brass, bx, 2.95, 0.35, g, 10);
      const lug = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), M.brass);
      lug.position.set(bx, 3.06, 0.35);
      g.add(lug);
      bushingTops.push(new THREE.Vector3(cx + bx, 3.16, TZ + 0.35));
      void bi;
    });
    // Nameplate + warning sign + status lamp + drain valve
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.85, 0.42),
      new THREE.MeshBasicMaterial({
        map: plateTexture([label, "11 kV  •  OIL-FILLED"], "#1c2733", "#ffffff", 512, 256),
      }),
    );
    plate.position.set(0.45, 1.62, 0.76);
    g.add(plate);
    const warn = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.36),
      new THREE.MeshBasicMaterial({ map: hazardTexture() }),
    );
    warn.position.set(-0.62, 1.55, 0.76);
    g.add(warn);
    const lampMat = new THREE.MeshBasicMaterial({ color: faulty ? 0xff3b30 : 0x2ee66b });
    lampMat.userData.base = faulty ? 0xff3b30 : 0x2ee66b;
    lampMat.userData.arcPanel = faulty;
    indicatorMats.push(lampMat);
    const lamp = cyl(0.04, 0.045, 0.04, lampMat, 0.95, 1.86, 0.76, g, 14);
    lamp.rotation.x = Math.PI / 2;
    const valve = cyl(0.035, 0.035, 0.3, M.brass, -0.55, 0.42, 0.82, g, 12);
    valve.rotation.x = Math.PI / 2.6;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 10, 24), M.red);
    wheel.position.set(-0.55, 0.52, 0.94);
    wheel.castShadow = true;
    g.add(wheel);
    // Earthing cable to a ground rod
    const earth = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.05, 0.7, 0.6),
          new THREE.Vector3(1.35, 0.25, 0.95),
          new THREE.Vector3(1.45, 0.02, 1.25),
        ]),
        12, 0.02, 8,
      ),
      protoMat(0x3f7a3a, 0.7),
    );
    g.add(earth);
    if (faulty) {
      // Scorching up the tank front + glowing cracks near the leak
      const scorch = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, 1.5),
        new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.66, depthWrite: false }),
      );
      scorch.position.set(0, 0.95, 0.765);
      scorch.renderOrder = 5;
      g.add(scorch);
      for (let i = 0; i < 6; i += 1) {
        const crack = box(
          0.25 + rnd() * 0.45, 0.02, 0.012,
          new THREE.MeshBasicMaterial({ color: 0xff7a1e }),
          -0.6 + rnd() * 1.2, 0.35 + rnd() * 0.7, 0.77, g, false,
        );
        crack.rotation.z = (rnd() - 0.5) * 0.8;
        crack.castShadow = false;
      }
      // Cracked bushing leaning at the base
      const fallen = cyl(0.04, 0.08, 0.55, porcelain, 0.95, 0.14, 1.25, g, 14);
      fallen.rotation.set(Math.PI / 2.2, 0, 0.5);
    }
    return bushingTops;
  };
  const faultyTops = buildTransformer(TX, true, "محول ١ • TX-1");
  const healthyTops = buildTransformer(-2.8, false, "محول ٢ • TX-2");

  // ── Overhead gantry + busbar cables to the bushings ──
  for (const gx of [-4.6, 3.4]) {
    cyl(0.07, 0.09, 4.6, M.steelDark, gx, 2.3, -5.35, scene, 14);
    box(0.5, 0.12, 0.5, padMat, gx, 0.06, -5.35, scene, false);
  }
  const beam = cyl(0.05, 0.05, 8.4, M.steelDark, -0.6, 4.55, -5.35, scene, 12);
  beam.rotation.z = Math.PI / 2;
  const cableMat = protoMat(0x22252b, 0.65);
  const dropCable = (from: THREE.Vector3, to: THREE.Vector3, sag = 0.35) => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y -= sag;
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 20, 0.022, 8),
      cableMat,
    );
    cable.castShadow = true;
    scene.add(cable);
  };
  [...faultyTops, ...healthyTops].forEach((top, i) => {
    dropCable(new THREE.Vector3(top.x, 4.55, -5.35), top, 0.3 + (i % 3) * 0.08);
  });
  dropCable(new THREE.Vector3(-4.6, 4.55, -5.35), new THREE.Vector3(-5.6, 3.6, -5.9), 0.5);
  dropCable(new THREE.Vector3(3.4, 4.55, -5.35), new THREE.Vector3(5.6, 3.6, -5.9), 0.5);

  // ── Yard floodlight poles ──
  for (const [lx, lz] of [[-4.9, 4.6], [4.9, -1.2]] as const) {
    cyl(0.05, 0.07, 4.4, M.steelDark, lx, 2.2, lz, scene, 12);
    box(0.55, 0.14, 0.3, M.black, lx, 4.45, lz, scene, false);
    const head = box(0.48, 0.05, 0.24, new THREE.MeshBasicMaterial({ color: 0xfff3d6 }), lx, 4.37, lz, scene, false);
    head.castShadow = false;
  }
  // Windsock by the gate (upwind check)
  cyl(0.035, 0.05, 3.4, M.steelDark, 3.1, 1.7, 4.7, scene, 12);
  const windSock = new THREE.Group();
  windSock.position.set(3.1, 3.35, 4.7);
  const sock = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.2, 0.95, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe86a17, roughness: 0.8, side: THREE.DoubleSide }),
  );
  sock.rotation.z = Math.PI / 2;
  sock.position.x = 0.55;
  sock.castShadow = true;
  windSock.add(sock);
  const sockRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 8, 20), M.steel);
  sockRing.rotation.y = Math.PI / 2;
  sockRing.position.x = 0.08;
  windSock.add(sockRing);
  scene.add(windSock);

  // ── Alarm call point on the gate post ──
  cyl(0.045, 0.045, 1.9, M.steelDark, -1.85, 0.95, 4.95, scene, 12);
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.26, 0.3, 0.1, alarmMat, -1.85, 1.42, 4.88);
  box(0.13, 0.13, 0.03, M.white, -1.85, 1.47, 4.82, scene, false);
  box(0.16, 0.045, 0.03, M.black, -1.85, 1.32, 4.82, scene, false);
  const alarmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.45),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", "#ffffff", 512, 320),
    }),
  );
  alarmSign.rotation.y = Math.PI;
  alarmSign.position.set(-1.85, 1.98, 4.9);
  scene.add(alarmSign);
  const sounder = cyl(0.09, 0.1, 0.06, M.red, -1.85, 2.42, 4.9, scene, 20);
  sounder.rotation.x = Math.PI / 2;

  // ── Control-room phone/radio point by the gate (east post) ──
  // Request isolation from control here, or notify control after a
  // local technician isolation — notification is mandatory either way.
  cyl(0.045, 0.045, 1.9, M.steelDark, 1.85, 0.95, 4.95, scene, 12);
  const controlMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.2 });
  box(0.36, 0.48, 0.13, controlMat, 1.85, 1.42, 4.88);
  box(0.26, 0.3, 0.03, M.white, 1.85, 1.5, 4.81, scene, false); // keypad plate
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      box(0.045, 0.045, 0.02, M.black, 1.78 + c * 0.07, 1.58 - r * 0.08, 4.79, scene, false);
    }
  }
  // Handset on the side + coiled cord
  box(0.07, 0.34, 0.09, M.black, 2.08, 1.42, 4.86);
  box(0.09, 0.08, 0.11, M.black, 2.08, 1.58, 4.86, scene, false);
  box(0.09, 0.08, 0.11, M.black, 2.08, 1.26, 4.86, scene, false);
  const cord = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.08, 1.24, 4.86),
        new THREE.Vector3(2.16, 1.05, 4.82),
        new THREE.Vector3(2.02, 0.92, 4.84),
        new THREE.Vector3(1.95, 1.12, 4.87),
      ]),
      20, 0.012, 8,
    ),
    M.rubber,
  );
  cord.castShadow = true;
  scene.add(cord);
  // Antenna + status lamp (dims once isolated, like the other lamps)
  const antenna = cyl(0.008, 0.012, 0.55, M.black, 1.72, 1.95, 4.9, scene, 8);
  antenna.rotation.z = 0.18;
  const controlLampMat = new THREE.MeshBasicMaterial({ color: 0xffc23e });
  controlLampMat.userData.base = 0xffc23e;
  controlLampMat.userData.arcPanel = true;
  indicatorMats.push(controlLampMat);
  const controlLamp = cyl(0.035, 0.04, 0.04, controlLampMat, 1.98, 1.62, 4.8, scene, 14);
  controlLamp.rotation.x = Math.PI / 2;
  const controlSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.62),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["طلب العزل من التحكم", "REQUEST ISOLATION", "CONTROL ROOM • إبلاغ التحكم"],
        "#1e3a8a", "#ffffff", 640, 360,
      ),
    }),
  );
  controlSign.rotation.y = Math.PI;
  controlSign.position.set(1.85, 2.18, 4.9);
  scene.add(controlSign);

  // ── Isolation switch on the east fence (clear of the barrier) ──
  box(0.5, 0.1, 1.1, padMat, 5.15, 0.05, 0.9, scene, false);
  for (const pz of [0.55, 1.25]) cyl(0.04, 0.04, 1.1, M.steelDark, 5.25, 0.55, pz, scene, 10);
  box(0.24, 1.1, 0.78, protoMat(0xd8a017, 0.45, 0.35), 5.18, 1.45, 0.9);
  box(0.04, 0.9, 0.62, protoMat(0xf2c41c, 0.5, 0.2), 5.05, 1.45, 0.9, scene, false);
  const isolatorMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45, metalness: 0.3 });
  const isolatorHandle = new THREE.Group();
  isolatorHandle.position.set(5.0, 1.45, 0.9);
  const hub = cyl(0.07, 0.07, 0.09, M.black, 0, 0, 0, isolatorHandle, 18);
  hub.rotation.z = Math.PI / 2;
  box(0.07, 0.44, 0.1, isolatorMat, -0.04, 0.21, 0, isolatorHandle);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), isolatorMat);
  knob.position.set(-0.04, 0.45, 0);
  knob.castShadow = true;
  isolatorHandle.add(knob);
  scene.add(isolatorHandle);
  const isolatorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.68),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["عزل المحول", "TRANSFORMER ISOLATION", "افصل قبل الاقتراب • ISOLATE FIRST"], "#8a6100", "#ffffff", 640, 400),
    }),
  );
  isolatorSign.rotation.y = -Math.PI / 2;
  isolatorSign.position.set(5.28, 2.42, 0.9);
  scene.add(isolatorSign);
  const onPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.18),
    new THREE.MeshBasicMaterial({ map: plateTexture(["ON  تشغيل"], "#14532d", "#ffffff", 384, 160) }),
  );
  onPlate.rotation.y = -Math.PI / 2;
  onPlate.position.set(5.02, 1.95, 0.9);
  scene.add(onPlate);
  const isoLampMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  isoLampMat.userData.base = 0xff3b30;
  isoLampMat.userData.arcPanel = true;
  indicatorMats.push(isoLampMat);
  const isoLamp = cyl(0.04, 0.045, 0.04, isoLampMat, 5.02, 1.78, 0.62, scene, 14);
  isoLamp.rotation.z = Math.PI / 2;
  // Cable from the isolation cabinet toward the faulty transformer
  dropCable(new THREE.Vector3(5.18, 2.05, 0.9), new THREE.Vector3(3.6, 2.6, -2.2), 0.45);
  dropCable(new THREE.Vector3(3.6, 2.6, -2.2), new THREE.Vector3(TX + 0.75, 3.16, TZ + 0.35), 0.3);
  cyl(0.05, 0.06, 2.6, M.steelDark, 3.6, 1.3, -2.2, scene, 12);

  // ── Extinguisher choice point by the gate (west fence, on a stand) ──
  box(0.7, 0.08, 2.6, padMat, -5.05, 0.04, 2.7, scene, false);
  for (const pz of [1.55, 3.85]) cyl(0.04, 0.04, 2.3, M.steelDark, -5.32, 1.15, pz, scene, 10);
  box(0.06, 1.5, 2.45, protoMat(0x8f1210, 0.6, 0.2), -5.34, 1.35, 2.7, scene, false);
  const unitSpecs: Array<{ type: ExtinguisherVariant; z: number; signAr: string; signEn: string; bg: string }> = [
    { type: "CO2", z: 3.4, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "DRY_POWDER_ABC", z: 2.7, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "WATER", z: 2.0, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(-5.02, 0.82, spec.z);
    box(0.045, 0.62, 0.24, M.steelDark, -5.2, 1.14, spec.z);
    box(0.3, 0.035, 0.28, M.steelDark, -5.06, 0.8, spec.z);
    box(0.26, 0.04, 0.055, M.steelDark, -5.08, 1.34, spec.z);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(pos.x, 1.22, spec.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = 1.35;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5);
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(pos.x + 0.45, 0.02, spec.z);
    scene.add(marker);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.38),
      new THREE.MeshBasicMaterial({
        map: plateTexture([spec.signAr, spec.signEn], spec.bg, "#ffffff", 512, 320),
      }),
    );
    sign.rotation.y = Math.PI / 2;
    sign.position.set(-5.3, 1.95, spec.z);
    scene.add(sign);
    extUnits.push({ type: spec.type, group, pos, marker });
  }
  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.4),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة الطفايات — اختر النوع الصحيح", "EXTINGUISHER POINT — CHOOSE"], "#8f1210", "#ffffff", 768, 192),
    }),
  );
  stationSign.rotation.y = Math.PI / 2;
  stationSign.position.set(-5.3, 2.5, 2.7);
  scene.add(stationSign);
  const noWater = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.62),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["ممنوع الماء على الكهرباء", "NO WATER ON ELECTRICAL FIRE"], "#8f1210", "#ffffff", 640, 256),
    }),
  );
  noWater.rotation.y = Math.PI / 2;
  noWater.position.set(-5.62, 1.9, 0.2);
  scene.add(noWater);

  // ── Fire at the oil pool / bushing base (never elsewhere) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 1.15,
      cz: FIRE_POS.z + (rnd() - 0.5) * 0.4,
      baseY: FIRE_POS.y, w: 0.75 + rnd() * 0.45,
      h: 1.25 + rnd() * 0.7, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x, 0.85, FIRE_POS.z + 0.15);
  glow.scale.set(2.8, 2.4, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 0.5, FIRE_POS.z + 0.1);
  glow2.scale.set(1.7, 1.4, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  // Blue-white arc flashes at the bushings + pool edge
  const arcSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 7; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: arcTex, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(
      TX + (rnd() - 0.5) * 1.7,
      i < 5 ? 2.35 + rnd() * 0.75 : 0.35 + rnd() * 0.5,
      i < 5 ? TZ + 0.4 : FIRE_POS.z + 0.2,
    );
    sp.scale.set(0.7, 0.7, 1);
    sp.renderOrder = 16;
    scene.add(sp);
    arcSprites.push(sp);
  }

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.5, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  // Sparks showering from the arcing bushing
  const SPK_N = 140;
  const spkGeo = new THREE.BufferGeometry();
  const sparkSeed: ParticleSeed[] = [];
  for (let i = 0; i < SPK_N; i += 1) {
    sparkSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.7 + rnd() * 1.1, drift: (rnd() - 0.5) * 0.7, sw: rnd() * 9 });
  }
  spkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPK_N * 3), 3));
  const sparks = new THREE.Points(spkGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.03, transparent: true, opacity: 0.95, color: 0xcfe8ff,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 17;
  scene.add(sparks);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.3, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 0.9, z: (rnd() - 0.5) * 0.4, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.45, color: 0xeaf6ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  // Agent cloud over the oil pool (CO2 gas / powder cloud)
  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x, 0.35, FIRE_POS.z + 0.1);
  blanket.scale.set(0.5, 0.22, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.25, 0.25, FIRE_POS.z + 0.15);
  blanket2.scale.set(0.35, 0.16, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "CO2");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: isolatorHandle,
    valveWheelMat: isolatorMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(-5.02, 1.45, 3.4),
    valvePos: new THREE.Vector3(5.05, 1.45, 0.9),
    kind: "transformer",
    isChoice: true,
    // Whole transformer area beyond the barrier is the assessed live
    // zone until isolation is confirmed.
    arcZone: { minX: -5.4, maxX: 5.4, barrierZ: BARRIER_Z },
    sparkOrigin: new THREE.Vector3(TX, 2.85, TZ + 0.4),
    windSock,
    bounds: { minX: -5.25, maxX: 5.25, minZ: -5.55, maxZ: 5.0 },
    colliders: [
      [TX - 1.55, TZ - 0.95, TX + 1.55, TZ + 1.15], // faulty transformer + fins
      [-4.35, TZ - 0.95, -1.25, TZ + 1.15], // healthy transformer + fins
      [-5.45, 1.45, -4.72, 3.95], // extinguisher stand
      [4.78, 0.4, 5.45, 1.4], // isolation cabinet
      // Alarm/windsock posts are thin poles with no collider: an
      // invisible box there traps the trainee in the gate lane.
      [3.4, -2.4, 3.8, -2.0], // cable pole
    ],
    extUnits,
    arcLight,
    arcSprites,
    sparks,
    sparkSeed,
    indicatorMats,
    alarmPos: new THREE.Vector3(-1.85, 1.42, 4.88),
    alarmMat,
    controlPos: new THREE.Vector3(1.85, 1.42, 4.88),
    controlMat,
    exitPos: new THREE.Vector3(0, 1.05, 5.3),
    panelPos: new THREE.Vector3(TX, 1.2, TZ + 0.95),
  };
}

// ── Warehouse environment ─────────────────────────────────────────────
// Yaser's site scenario «حريق كرتون في مستودع تخزين»: long warehouse
// aisle between high racking (blue uprights, orange beams) loaded with
// packaging, a stack of FLATTENED CARDBOARD burning beside the aisle
// with flames reaching the lower packaging shelf (fire ONLY there),
// smoke banking under the roof and dropping as the fire grows, a
// forklift parked nearby with the keys in it (temptation — never drive
// it into the smoke), a roller shutter that must NOT be raised to vent,
// alarm point along the wall, extinguisher CHOICE point (water / ABC /
// CO2 / wet chemical) on wall brackets by the fire door, and the main
// exit / fire door behind the trainee start. Distances are scaled for
// playability (his 40 m / 30 m / 20 m compressed, same feel).
// Same procedural-detail standard and fire/smoke/spray implementations
// as the kitchen/panel/transformer rooms.

function cardboardTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#a97c50";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i += 1) {
      const tone = 130 + Math.floor(rnd() * 60);
      g.fillStyle = `rgba(${tone},${Math.round(tone * 0.72)},${Math.round(tone * 0.45)},${0.1 + rnd() * 0.18})`;
      g.fillRect(rnd() * w, rnd() * h, 3, 2);
    }
    // Tape seam + handling marks
    g.fillStyle = "rgba(214,190,150,.85)";
    g.fillRect(w / 2 - 14, 0, 28, h);
    g.strokeStyle = "rgba(70,45,20,.55)";
    g.lineWidth = 3;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = "rgba(60,38,16,.8)";
    g.font = "900 30px Arial";
    g.textAlign = "center";
    g.fillText("↑↑", w / 2, h - 28);
  });
}

function buildWarehouse(): SceneRefs {
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14161a);
  scene.fog = new THREE.Fog(0x17181c, 11, 26);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const arcTex = softCircleTexture("rgba(220,240,255,1)", "rgba(70,140,255,0)");
  const smokeTex = softCircleTexture("rgba(52,50,52,.92)", "rgba(38,36,38,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();
  const cartonTex = cardboardTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: concreteFloorTexture(), roughness: 0.6, metalness: 0.06 }),
    wall: protoMat(0x8f979e, 0.92),
    ceil: protoMat(0x565d64, 0.95),
    cab: protoMat(0x1d4ed8, 0.45, 0.4),
    cabFace: protoMat(0xe8641c, 0.5, 0.3),
    counter: protoMat(0x39424c, 0.5, 0.4),
    tile: protoMat(0x707a85, 0.6, 0.3),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x6d727b, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x0d1014, 0.18, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);
  const cartonMat = new THREE.MeshStandardMaterial({ map: cartonTex, roughness: 0.9 });
  const cartonMats = [
    cartonMat,
    protoMat(0xb08254, 0.9),
    protoMat(0x9a7146, 0.9),
    protoMat(0xc09a68, 0.9),
  ];
  const palletMat = protoMat(0x9c7443, 0.85);
  const palletDark = protoMat(0x7c5a30, 0.85);
  const charMat = protoMat(0x17120e, 0.95);

  const FIRE_POS = new THREE.Vector3(3.0, 0.5, -5.0);

  const hemiLight = new THREE.HemisphereLight(0xeaf2ff, 0x1c2026, 0.55);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xf2f6ff, 1.05);
  ceilLight.position.set(1.5, 5.5, 2.5);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -7;
  ceilLight.shadow.camera.right = 7;
  ceilLight.shadow.camera.top = 7;
  ceilLight.shadow.camera.bottom = -7;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xdfeaff, 0.32);
  fillLight.position.set(-2, 3.5, 4);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 26, 9, 1.8);
  fireLight.position.set(FIRE_POS.x - 0.4, 1.5, FIRE_POS.z + 0.3);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 10, 7, 1.8);
  fireLight2.position.set(FIRE_POS.x - 0.7, 0.9, FIRE_POS.z + 0.6);
  scene.add(fireLight2);

  // ── Warehouse shell ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 12.6), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.4);
  floor.receiveShadow = true;
  scene.add(floor);
  box(11.4, 4.8, 0.15, M.wall, 0, 2.4, -6.62, scene, false);
  box(11.4, 4.8, 0.15, M.wall, 0, 2.4, 5.62, scene, false);
  box(0.15, 4.8, 12.6, M.wall, -5.62, 2.4, -0.4, scene, false);
  box(0.15, 4.8, 12.6, M.wall, 5.62, 2.4, -0.4, scene, false);
  box(11.4, 0.15, 12.6, M.ceil, 0, 4.78, -0.4, scene, false);
  // Wall panel seams + columns + high windows
  for (let i = 0; i < 8; i += 1) {
    box(0.03, 4.8, 0.02, M.tile, -4.9 + i * 1.4, 2.4, -6.53, scene, false);
    box(0.03, 4.8, 0.02, M.tile, -4.9 + i * 1.4, 2.4, 5.53, scene, false);
  }
  for (const [cx, cz] of [[-5.45, -3], [-5.45, 1], [5.45, -5.6], [5.45, 2.4], [-5.45, 5.3], [5.45, 5.3]] as const) {
    box(0.32, 4.8, 0.32, M.steelDark, cx, 2.4, cz, scene, false);
  }
  for (const wz of [-4.4, -1.2, 2.0]) {
    box(0.04, 0.8, 2.2, protoMat(0x9db8c8, 0.25, 0.3), -5.52, 3.9, wz, scene, false);
    box(0.04, 0.8, 2.2, protoMat(0x9db8c8, 0.25, 0.3), 5.52, 3.9, wz, scene, false);
  }
  // Roof trusses + high-bay lights down the aisle
  for (const tz of [-5.4, -2.6, 0.2, 3.0, 5.2]) {
    box(11.2, 0.16, 0.16, M.steelDark, 0, 4.55, tz, scene, false);
    box(11.2, 0.08, 0.08, M.steelDark, 0, 4.22, tz, scene, false);
    for (let i = 0; i < 9; i += 1) {
      const diag = box(0.05, 0.42, 0.05, M.steelDark, -4.8 + i * 1.2, 4.38, tz, scene, false);
      diag.rotation.z = i % 2 ? 0.6 : -0.6;
    }
  }
  for (const lz of [-4.2, -1.2, 1.8, 4.6]) {
    cyl(0.05, 0.05, 0.5, M.steelDark, 0, 4.45, lz, scene, 10);
    cyl(0.3, 0.42, 0.24, M.steelDark, 0, 4.12, lz, scene, 24);
    const bulb = cyl(0.3, 0.3, 0.03, new THREE.MeshBasicMaterial({ color: 0xf4f8ff }), 0, 4.0, lz, scene, 24);
    bulb.castShadow = false;
  }

  // ── Floor markings: aisle lines, pedestrian walkway, charging bay ──
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2c41c });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x1e9e57 });
  const floorStrip = (w: number, d: number, x: number, z: number, mat: THREE.Material) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.014, z);
    strip.renderOrder = 3;
    scene.add(strip);
  };
  floorStrip(0.09, 11.6, -2.72, -0.4, lineMat);
  floorStrip(0.09, 11.6, 2.72, -0.4, lineMat);
  floorStrip(5.5, 0.09, 0, 3.55, greenMat);
  floorStrip(0.09, 1.9, -2.72, 4.5, greenMat);
  // Hatched loading-bay outline in front of the roller shutter
  floorStrip(2.3, 0.09, 4.05, -3.95, lineMat);
  floorStrip(2.3, 0.09, 4.05, -1.35, lineMat);
  floorStrip(0.09, 2.6, 2.95, -2.65, lineMat);
  for (let i = 0; i < 6; i += 1) {
    floorStrip(0.34, 0.09, 3.25 + i * 0.36, -3.78, i % 2 ? lineMat : M.black);
  }

  // ── Pallets + cartons ──
  const buildPallet = (x: number, y: number, z: number, rotY = 0, charred = false) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);
    const mat = charred ? charMat : palletMat;
    for (let i = 0; i < 5; i += 1) {
      box(1.15, 0.025, 0.16, mat, 0, 0.13, -0.48 + i * 0.24, g);
    }
    for (const bx of [-0.5, 0, 0.5]) {
      for (const bz of [-0.48, 0, 0.48]) {
        box(0.13, 0.1, 0.13, charred ? charMat : palletDark, bx, 0.065, bz, g);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      box(1.15, 0.02, 0.14, mat, 0, 0.01, -0.48 + i * 0.48, g);
    }
    return g;
  };
  const buildCarton = (
    x: number, y: number, z: number, w: number, h: number, d: number,
    rotY = 0, charred = false,
  ) => {
    const mesh = box(
      w, h, d,
      charred ? charMat : cartonMats[Math.floor(rnd() * cartonMats.length)],
      x, y, z,
    );
    mesh.rotation.y = rotY;
    return mesh;
  };
  const stackCartons = (cx: number, baseY: number, cz: number, rows: number, charredBase = false) => {
    let y = baseY;
    for (let r = 0; r < rows; r += 1) {
      const h = 0.42 + rnd() * 0.22;
      const cols = 2;
      for (let c = 0; c < cols; c += 1) {
        buildCarton(
          cx + (c - 0.5) * 0.58 + (rnd() - 0.5) * 0.05,
          y + h / 2,
          cz + (rnd() - 0.5) * 0.08,
          0.54, h, 0.72 + rnd() * 0.2,
          (rnd() - 0.5) * 0.07,
          charredBase && r === 0,
        );
      }
      y += h;
    }
    return y;
  };

  // ── Racking runs ──
  const buildRacking = (cx: number, z0: number, z1: number, skipFireBay = false) => {
    const uprightMat = M.cab; // blue
    const beamMat = M.cabFace; // orange
    const levels = [0.42, 1.62, 2.82];
    for (let z = z0; z <= z1 + 0.01; z += 1.8) {
      for (const off of [-0.55, 0.55]) {
        box(0.12, 4.15, 0.12, uprightMat, cx + off, 2.07, z);
      }
      // Cross bracing on the bay frame
      const brace = box(0.05, 1.5, 0.05, uprightMat, cx, 1.0, z, scene, false);
      brace.rotation.z = 0.65;
      const brace2 = box(0.05, 1.5, 0.05, uprightMat, cx, 3.1, z, scene, false);
      brace2.rotation.z = -0.65;
      // Upright protectors at aisle face
      box(0.2, 0.55, 0.2, protoMat(0xf2c41c, 0.55, 0.2), cx + (cx < 0 ? 0.62 : -0.62), 0.27, z);
    }
    for (const ly of levels) {
      for (const off of [-0.55, 0.55]) {
        box(0.09, 0.14, z1 - z0, beamMat, cx + off, ly, (z0 + z1) / 2);
      }
      // Deck boards
      box(1.16, 0.03, z1 - z0, palletDark, cx, ly + 0.085, (z0 + z1) / 2, scene, false);
    }
    box(0.09, 0.14, z1 - z0, beamMat, cx - 0.55, 4.02, (z0 + z1) / 2);
    box(0.09, 0.14, z1 - z0, beamMat, cx + 0.55, 4.02, (z0 + z1) / 2);
    // Stored cartons on pallets, bay by bay
    for (let z = z0 + 0.9; z < z1; z += 1.8) {
      for (const ly of [0, ...levels.map((l) => l + 0.1)]) {
        if (skipFireBay && ly === 0 && Math.abs(z - FIRE_POS.z) < 1.1) continue;
        if (rnd() < 0.16) continue; // some empty slots
        buildPallet(cx, ly, z, Math.PI / 2);
        stackCartons(cx, ly + 0.15, z, ly > 2.5 ? 1 : 2);
      }
    }
  };
  buildRacking(-3.95, -6.0, 2.6);
  buildRacking(3.95, 0.8, 3.8);
  buildRacking(3.95, -6.2, -4.0, true);
  // Bay labels on the aisle face
  for (const [lx, lz, label] of [
    [-3.32, -4.2, "A-01"], [-3.32, -0.6, "A-03"], [-3.32, 1.8, "A-04"],
    [3.32, 1.8, "B-04"], [3.32, -5.9, "B-01"],
  ] as const) {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.2),
      new THREE.MeshBasicMaterial({
        map: plateTexture([label], "#1c2733", "#ffffff", 320, 144),
      }),
    );
    plate.rotation.y = lx < 0 ? Math.PI / 2 : -Math.PI / 2;
    plate.position.set(lx, 2.35, lz);
    scene.add(plate);
  }

  // ── Fire source: flattened-cardboard stack beside the aisle ──
  // (only here; flames reach the lower packaging shelf behind it)
  buildPallet(3.7, 0, FIRE_POS.z, Math.PI / 2, true);
  for (let i = 0; i < 16; i += 1) {
    const sheet = box(
      1.05, 0.045, 1.35,
      i > 11 ? charMat : cartonMats[i % cartonMats.length],
      3.65 + (rnd() - 0.5) * 0.07, 0.18 + i * 0.052, FIRE_POS.z + (rnd() - 0.5) * 0.07,
    );
    sheet.rotation.y = (rnd() - 0.5) * 0.09;
  }
  // Packaging cartons on the lower shelf the flames are reaching
  stackCartons(3.95, 0.52, FIRE_POS.z, 2, true);
  // Fallen charred cartons at the base + glowing ember cracks
  buildCarton(3.05, 0.24, FIRE_POS.z - 0.75, 0.55, 0.48, 0.7, 0.4, true);
  buildCarton(3.15, 0.2, FIRE_POS.z + 0.8, 0.5, 0.4, 0.62, -0.3, true);
  for (let i = 0; i < 9; i += 1) {
    const crack = box(
      0.22 + rnd() * 0.4, 0.02, 0.03,
      new THREE.MeshBasicMaterial({ color: 0xff7a1e }),
      3.35 + rnd() * 0.5, 0.35 + rnd() * 0.85, FIRE_POS.z - 0.55 + rnd() * 1.1,
      scene, false,
    );
    crack.rotation.y = (rnd() - 0.5) * 0.9;
    crack.castShadow = false;
  }
  // Scorching on the rack uprights / wall behind the bay
  const scorch = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 2.6),
    new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  scorch.rotation.y = -Math.PI / 2;
  scorch.position.set(4.62, 1.6, FIRE_POS.z);
  scorch.renderOrder = 5;
  scene.add(scorch);

  // ── Flammable-materials exposure (Yaser's addition) ──
  // Labeled paint/solvent cans + drums in the bay adjacent to the
  // cardboard fire. Not the fire source: the exposure decision is
  // delay -> flames threaten/reach them -> withdraw, never handle.
  buildPallet(4.15, 0, -3.95, Math.PI / 2);
  const drumCols = [0x2456a6, 0xb03a2e];
  drumCols.forEach((col, i) => {
    const dx = 4.45, dz = -4.18 + i * 0.52;
    cyl(0.29, 0.29, 0.88, protoMat(col, 0.45, 0.55), dx, 0.59, dz, scene, 24);
    for (const ry of [0.32, 0.59, 0.86]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.016, 8, 28), protoMat(col, 0.4, 0.6));
      rib.rotation.x = Math.PI / 2; rib.position.set(dx, ry, dz); scene.add(rib);
    }
    cyl(0.27, 0.27, 0.03, M.steelDark, dx, 1.04, dz, scene, 24);
    const lab = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.34),
      new THREE.MeshBasicMaterial({ map: plateTexture(["🔥", "قابل للاشتعال", "FLAMMABLE"], "#f5f5f5", "#b91c1c", 320, 320) }),
    );
    lab.rotation.y = -Math.PI / 2; lab.position.set(dx - 0.295, 0.62, dz); scene.add(lab);
  });
  // Paint/solvent cans on a low shelf beside the drums
  box(0.7, 0.05, 0.95, M.steelDark, 3.72, 0.52, -3.95);
  box(0.7, 0.05, 0.95, M.steelDark, 3.72, 0.98, -3.95);
  for (const lx of [3.42, 4.02]) for (const lz of [-4.38, -3.52]) {
    box(0.05, 1.0, 0.05, M.steelDark, lx, 0.5, lz);
  }
  const canCols = [0xd8a017, 0x2e7d4f, 0xc0c6cc, 0x7a3b8f, 0xb03a2e, 0x2456a6];
  canCols.forEach((col, i) => {
    const shelfY = i < 3 ? 0.68 : 1.14;
    const cz = -4.28 + (i % 3) * 0.33;
    cyl(0.11, 0.11, 0.27, protoMat(col, 0.35, 0.6), 3.72, shelfY, cz, scene, 20);
    cyl(0.115, 0.115, 0.03, M.steel, 3.72, shelfY + 0.15, cz, scene, 20);
    const lab = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.15),
      new THREE.MeshBasicMaterial({ map: plateTexture(["🔥", "قابل للاشتعال", "FLAMMABLE"], "#ffffff", "#b91c1c", 256, 256) }),
    );
    lab.rotation.y = -Math.PI / 2; lab.position.set(3.605, shelfY, cz); scene.add(lab);
  });
  const flamSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.62),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["⚠ مواد قابلة للاشتعال", "FLAMMABLE MATERIALS", "دهانات ومذيبات • PAINT & SOLVENTS"],
        "#8f1210", "#ffffff", 768, 416,
      ),
    }),
  );
  flamSign.rotation.y = -Math.PI / 2;
  flamSign.position.set(3.34, 1.72, -3.95);
  scene.add(flamSign);
  // Yellow-black hazard strip on the floor in front of the store
  for (let i = 0; i < 6; i += 1) {
    const strip = box(0.16, 0.012, 0.16, protoMat(i % 2 ? 0x141414 : 0xf2c41c, 0.7), 3.28, 0.008, -4.42 + i * 0.19, scene, false);
    strip.rotation.y = Math.PI / 4;
  }

  // ── Roller shutter (east wall) — must NOT be raised to vent ──
  const indicatorMats: THREE.MeshBasicMaterial[] = [];
  box(0.18, 3.5, 3.0, M.steelDark, 5.52, 1.75, -2.65, scene, false);
  for (let i = 0; i < 14; i += 1) {
    box(0.06, 0.2, 2.72, i % 2 ? protoMat(0x7d868f, 0.5, 0.45) : protoMat(0x99a2ab, 0.5, 0.45), 5.42, 0.28 + i * 0.225, -2.65, scene, false);
  }
  box(0.1, 0.34, 2.8, M.steelDark, 5.4, 0.17, -2.65);
  for (const gz of [-4.08, -1.22]) {
    box(0.22, 3.5, 0.18, M.steelDark, 5.45, 1.75, gz);
  }
  cyl(0.16, 0.16, 2.8, M.steelDark, 5.42, 3.42, -2.65, scene, 20).rotation.x = Math.PI / 2;
  const shutterSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.55),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["باب رولر", "ROLLER SHUTTER", "باب تحميل • LOADING BAY 2"],
        "#39424c", "#ffffff", 640, 320,
      ),
    }),
  );
  shutterSign.rotation.y = -Math.PI / 2;
  shutterSign.position.set(5.48, 3.85, -2.65);
  scene.add(shutterSign);
  // Shutter control switch on the rack-end pillar
  box(0.3, 2.3, 0.3, M.steelDark, 3.18, 1.15, -1.5);
  box(0.16, 0.42, 0.3, protoMat(0xd8a017, 0.45, 0.35), 3.0, 1.42, -1.5);
  cyl(0.045, 0.045, 0.04, M.red, 2.9, 1.52, -1.58, scene, 16).rotation.z = Math.PI / 2;
  cyl(0.045, 0.045, 0.04, protoMat(0x2e9e4f, 0.5), 2.9, 1.52, -1.42, scene, 16).rotation.z = Math.PI / 2;
  box(0.03, 0.1, 0.16, M.black, 2.91, 1.3, -1.5, scene, false);
  const shutterSwitchSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.34),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["تحكم باب الرولر", "SHUTTER CONTROL"], "#8a6100", "#ffffff", 512, 288),
    }),
  );
  shutterSwitchSign.rotation.y = -Math.PI / 2;
  shutterSwitchSign.position.set(3.0, 1.95, -1.5);
  scene.add(shutterSwitchSign);

  // Parked forklift near the fire, keys in it (mast toward the aisle).
  // Temptation only: driving it into the smoke is a critical error.
  const fork = new THREE.Group();
  fork.position.set(3.95, 0, -2.95);
  fork.rotation.y = Math.PI / 2;
  scene.add(fork);
  const forkMat = protoMat(0xe8a41c, 0.45, 0.3);
  box(0.95, 0.55, 1.7, forkMat, 0, 0.55, 0.15, fork);
  box(0.9, 0.4, 0.5, forkMat, 0, 0.75, 0.85, fork); // counterweight
  box(0.8, 0.1, 0.7, M.black, 0, 0.92, 0.25, fork); // seat base
  box(0.8, 0.55, 0.1, M.black, 0, 1.2, 0.58, fork); // seat back
  for (const [wx, wz, wr] of [[-0.48, -0.45, 0.3], [0.48, -0.45, 0.3], [-0.45, 0.75, 0.24], [0.45, 0.75, 0.24]] as const) {
    const wheel = cyl(wr, wr, 0.18, M.rubber, wx, wr, wz, fork, 24);
    wheel.rotation.z = Math.PI / 2;
    const hub = cyl(wr * 0.45, wr * 0.45, 0.2, M.steelDark, wx, wr, wz, fork, 18);
    hub.rotation.z = Math.PI / 2;
  }
  // Overhead guard
  for (const [gx, gz] of [[-0.46, -0.35], [0.46, -0.35], [-0.46, 0.8], [0.46, 0.8]] as const) {
    box(0.07, 1.15, 0.07, M.black, gx, 1.45, gz, fork);
  }
  box(1.0, 0.06, 1.3, M.black, 0, 2.05, 0.22, fork);
  for (let i = 0; i < 5; i += 1) {
    box(0.05, 0.04, 1.24, M.steelDark, -0.4 + i * 0.2, 2.09, 0.22, fork, false);
  }
  // Mast + forks (lowered)
  for (const mx of [-0.42, 0.42]) {
    box(0.09, 2.3, 0.09, M.steelDark, mx, 1.15, -0.85, fork);
  }
  box(0.92, 0.1, 0.06, M.steelDark, 0, 2.28, -0.85, fork);
  box(0.92, 0.32, 0.05, M.steelDark, 0, 0.45, -0.88, fork);
  for (const fx of [-0.28, 0.28]) {
    box(0.13, 0.04, 1.05, M.steel, fx, 0.05, -1.42, fork);
    box(0.13, 0.42, 0.04, M.steel, fx, 0.26, -0.92, fork);
  }
  cyl(0.05, 0.06, 0.1, new THREE.MeshBasicMaterial({ color: 0xffb03a }), 0, 2.16, 0.7, fork, 16);
  // Keys left in the ignition (his scenario detail)
  const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 8, 20), M.steel);
  keyRing.position.set(0.32, 1.02, -0.18);
  fork.add(keyRing);


  // ── Fire door / exit (south wall, behind the start) + alarm ──
  box(1.16, 2.24, 0.1, protoMat(0x2e5d43, 0.55, 0.25), -2.3, 1.12, 5.5, scene, false);
  box(0.42, 0.55, 0.04, M.glassDark, -2.3, 1.58, 5.44, scene, false);
  const pushBar = cyl(0.025, 0.025, 0.92, M.steel, -2.3, 1.02, 5.42, scene, 14);
  pushBar.rotation.z = Math.PI / 2;
  for (const hy of [0.4, 1.15, 1.9]) box(0.06, 0.16, 0.05, M.steelDark, -2.85, hy, 5.44);
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.28),
    new THREE.MeshStandardMaterial({ map: exitSignTexture(), roughness: 0.5, emissive: 0x0a7a3d, emissiveIntensity: 0.35 }),
  );
  exitSign.rotation.y = Math.PI;
  exitSign.position.set(-2.3, 2.48, 5.5);
  scene.add(exitSign);
  const fireDoorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.42),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["باب حريق", "FIRE DOOR", "أبقه مغلقًا • KEEP CLOSED"],
        "#14532d", "#ffffff", 640, 384,
      ),
    }),
  );
  fireDoorSign.rotation.y = Math.PI;
  fireDoorSign.position.set(-2.3, 0.62, 5.44);
  scene.add(fireDoorSign);
  // Alarm point along the wall (west rack-end pillar, down the aisle)
  box(0.3, 2.6, 0.3, M.steelDark, -3.3, 1.3, 1.6);
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.07, 0.24, 0.24, alarmMat, -3.12, 1.42, 1.6);
  box(0.03, 0.12, 0.12, M.white, -3.07, 1.46, 1.6, scene, false);
  box(0.03, 0.04, 0.15, M.black, -3.07, 1.32, 1.6, scene, false);
  const alarmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 0.38),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", "#ffffff", 512, 320),
    }),
  );
  alarmSign.rotation.y = Math.PI / 2;
  alarmSign.position.set(-3.13, 1.92, 1.6);
  scene.add(alarmSign);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -3.12, 2.45, 1.6, scene, 24);
  sounder.rotation.z = Math.PI / 2;
  // Exit-confirmation plate beside the fire door (turns green)
  const confirmMat = new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.45, metalness: 0.3 });
  const confirmPlate = new THREE.Group();
  confirmPlate.position.set(-1.5, 1.42, 5.46);
  box(0.34, 0.44, 0.05, confirmMat, 0, 0, 0, confirmPlate);
  box(0.2, 0.12, 0.03, M.white, 0, 0.08, -0.04, confirmPlate, false);
  scene.add(confirmPlate);
  const confirmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.4),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["تأكيد خلو المخرج", "CONFIRM EXIT CLEAR"],
        "#14532d", "#ffffff", 640, 320,
      ),
    }),
  );
  confirmSign.rotation.y = Math.PI;
  confirmSign.position.set(-1.5, 1.98, 5.52);
  scene.add(confirmSign);

  // ── Extinguisher choice point (south wall, by the fire door) ──
  const unitSpecs: Array<{ type: ExtinguisherVariant; x: number; signAr: string; signEn: string; bg: string }> = [
    { type: "WATER", x: 0.2, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
    { type: "DRY_POWDER_ABC", x: 0.95, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "CO2", x: 1.7, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "WET_CHEMICAL", x: 2.45, signAr: "كيميائية رطبة", signEn: "WET CHEMICAL — CLASS F/K", bg: "#7a4a12" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(spec.x, 0.82, 5.18);
    box(0.24, 0.62, 0.045, M.steelDark, spec.x, 1.14, 5.46);
    box(0.26, 0.035, 0.26, M.steelDark, spec.x, 0.8, 5.32);
    box(0.055, 0.04, 0.24, M.steelDark, spec.x, 1.34, 5.34);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(spec.x, 1.22, pos.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = Math.PI;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5); // CO2 horn
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(spec.x, 0.02, pos.z - 0.34);
    scene.add(marker);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.36),
      new THREE.MeshBasicMaterial({
        map: plateTexture([spec.signAr, spec.signEn], spec.bg, "#ffffff", 512, 320),
      }),
    );
    sign.rotation.y = Math.PI;
    sign.position.set(spec.x, 1.94, 5.52);
    scene.add(sign);
    extUnits.push({ type: spec.type, group, pos, marker, rotY: Math.PI });
  }
  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.36),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة الطفايات", "EXTINGUISHER POINT"], "#8f1210", "#ffffff", 768, 192),
    }),
  );
  stationSign.rotation.y = Math.PI;
  stationSign.position.set(1.32, 2.44, 5.52);
  scene.add(stationSign);

  // Dressing: pallet stacks + shrink-wrapped load away from the aisle
  for (let i = 0; i < 5; i += 1) buildPallet(-4.5, i * 0.16, 4.6, 0.12);
  buildPallet(-4.4, 0, 3.2, -0.05);
  stackCartons(-4.4, 0.15, 3.2, 3);
  buildPallet(4.5, 0, 4.7, 0.08);
  const wrapped = box(1.05, 1.05, 1.05, protoMat(0xd8dee2, 0.35, 0.05), 4.5, 0.68, 4.7);
  wrapped.rotation.y = 0.08;
  for (const [coneX, coneZ] of [[2.45, -1.15], [-2.45, 3.3]] as const) {
    cyl(0.02, 0.17, 0.52, protoMat(0xe8641c, 0.6), coneX, 0.26, coneZ, scene, 20);
    cyl(0.1, 0.13, 0.12, M.white, coneX, 0.3, coneZ, scene, 20);
    box(0.36, 0.03, 0.36, protoMat(0xe8641c, 0.6), coneX, 0.015, coneZ);
  }

  // ── Fire at the rack bay (never elsewhere) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 0.55,
      cz: FIRE_POS.z + (rnd() - 0.5) * 0.95,
      baseY: FIRE_POS.y, w: 0.55 + rnd() * 0.4,
      h: 1.35 + rnd() * 0.75, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x - 0.15, 1.35, FIRE_POS.z);
  glow.scale.set(2.2, 1.9, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x - 0.1, 0.95, FIRE_POS.z);
  glow2.scale.set(1.3, 1.05, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.34, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.32, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 0.9, z: (rnd() - 0.5) * 0.8, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }
  // Descending smoke layer over the north end of the aisle
  const smokeLayer: THREE.Sprite[] = [];
  for (let i = 0; i < 7; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.12, depthWrite: false,
    }));
    sp.position.set(-2.4 + i * 0.85, 3.95 - (i % 3) * 0.16, -4.6 + (i % 2) * 0.9);
    sp.scale.set(3.4, 1.5, 1);
    sp.renderOrder = 13;
    scene.add(sp);
    smokeLayer.push(sp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.5, color: 0xf2f8ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  // Agent cloud over the burning cartons/pallets
  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x - 0.1, 0.85, FIRE_POS.z);
  blanket.scale.set(0.45, 0.2, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x, 0.65, FIRE_POS.z + 0.25);
  blanket2.scale.set(0.32, 0.14, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "DRY_POWDER_ABC");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: confirmPlate,
    valveWheelMat: confirmMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(0.2, 1.45, 5.18),
    // valvePos = exit-confirmation plate beside the fire door
    valvePos: new THREE.Vector3(-1.5, 1.42, 5.42),
    kind: "warehouse",
    isChoice: true,
    // Dense-smoke zone: aisle beyond the safe point toward/past the
    // fire bay. Entering warns + deducts; staying >2.5 s (fire between
    // trainee and exit, escape cut off) is critical.
    arcZone: { minX: -3.3, maxX: 3.3, barrierZ: -3.85 },
    sparkOrigin: FIRE_POS.clone(),
    windSock: null,
    bounds: { minX: -4.95, maxX: 4.95, minZ: -6.15, maxZ: 5.15 },
    colliders: [
      [-5.3, -6.3, -3.3, 2.75], // west racking
      [3.3, -6.4, 5.3, -3.9], // east racking, fire-bay run
      [3.3, 0.65, 5.3, 3.95], // east racking, south run
      [2.9, -3.85, 4.75, -2.05], // parked forklift
      [5.2, -4.2, 5.62, -1.1], // roller shutter
      [2.9, -1.75, 3.45, -1.25], // shutter-control pillar
      [-3.5, 1.35, -3.05, 1.85], // alarm pillar (west wall)
      [-0.2, 4.9, 2.85, 5.55], // extinguisher point (south wall)
      [-4.95, 2.75, -3.85, 3.65], // carton stack dressing
      [3.85, 4.05, 5.15, 5.35], // wrapped pallet dressing
    ],
    extUnits,
    smokeLayer,
    arcLight: null,
    arcSprites: [],
    sparks: null,
    sparkSeed: [],
    indicatorMats,
    alarmPos: new THREE.Vector3(-3.1, 1.42, 1.6),
    alarmMat,
    // controlPos = parked forklift (temptation action), shutterPos =
    // roller-shutter control switch (temptation action)
    controlPos: new THREE.Vector3(3.7, 1.0, -2.95),
    controlMat: null,
    shutterPos: new THREE.Vector3(2.95, 1.42, -1.5),
    flammablesPos: new THREE.Vector3(3.85, 0.8, -3.95),
    exitPos: new THREE.Vector3(-2.3, 1.05, 5.5),
    panelPos: new THREE.Vector3(2.8, 0.85, FIRE_POS.z),
  };
}

// ── Gas station environment ───────────────────────────────────────────
// Yaser's site scenario «حريق عند مضخة وقود في محطة تعبئة»: split
// dispenser hose at pump 3 spilling petrol beside a customer vehicle,
// vapour ignited at the dispenser base, low pool flame growing across
// the forecourt under the canopy, two customers at the next pump, and
// the remote emergency fuel stop beside the safe exit by the shop.
// Wind blows toward the pumps (north-east): the safe/upwind side is
// the shop side, exit behind the trainee start. Extinguisher choice
// point (foam AFFF / ABC / CO2 / water) on wall brackets by the shop
// exit. Fire ONLY at the pump-3 pool.

function buildGasStation(): SceneRefs {
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2028);
  scene.fog = new THREE.Fog(0x1c222b, 14, 30);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const smokeTex = softCircleTexture("rgba(46,44,46,.92)", "rgba(34,32,34,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: concreteFloorTexture(), roughness: 0.55, metalness: 0.06 }),
    wall: protoMat(0xd8d2c4, 0.9),
    ceil: protoMat(0xe8e4da, 0.85),
    cab: protoMat(0xc81e1e, 0.45, 0.3),
    cabFace: protoMat(0xf2f0ea, 0.4, 0.2),
    counter: protoMat(0x39424c, 0.5, 0.4),
    tile: protoMat(0x707a85, 0.6, 0.3),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x6d727b, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x14202c, 0.15, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);

  const FIRE_POS = new THREE.Vector3(2.45, 0.12, -3.05);

  const hemiLight = new THREE.HemisphereLight(0xdceaff, 0x2a241c, 0.75);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xfff2dd, 1.15);
  ceilLight.position.set(-4, 7, 3);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -8;
  ceilLight.shadow.camera.right = 8;
  ceilLight.shadow.camera.top = 8;
  ceilLight.shadow.camera.bottom = -8;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xdfeaff, 0.35);
  fillLight.position.set(3, 4, 5);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 30, 10, 1.8);
  fireLight.position.set(FIRE_POS.x - 0.3, 1.3, FIRE_POS.z + 0.4);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 12, 7, 1.8);
  fireLight2.position.set(FIRE_POS.x, 0.7, FIRE_POS.z + 0.7);
  scene.add(fireLight2);

  // ── Forecourt slab + road beyond ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 13.6), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.4);
  floor.receiveShadow = true;
  scene.add(floor);
  box(13.4, 0.02, 2.2, protoMat(0x2c2f33, 0.9), 0, 0.005, -8.0, scene, false); // road
  for (let i = 0; i < 7; i += 1) {
    box(0.9, 0.03, 0.14, M.white, -5.4 + i * 1.8, 0.02, -8.0, scene, false);
  }
  // Forecourt markings: driving lanes, pedestrian walkway to shop
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2c41c });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x1e9e57 });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
  const floorStrip = (w: number, d: number, x: number, z: number, mat: THREE.Material) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.014, z);
    strip.renderOrder = 3;
    scene.add(strip);
  };
  floorStrip(0.1, 9.5, -4.9, -1.2, lineMat);
  floorStrip(0.1, 9.5, 5.1, -1.2, lineMat);
  floorStrip(10.1, 0.1, 0.1, -6.0, lineMat);
  floorStrip(1.5, 0.1, -2.6, 3.4, greenMat);
  floorStrip(0.1, 2.2, -3.3, 4.4, greenMat);
  floorStrip(0.1, 2.2, -1.9, 4.4, greenMat);
  for (let i = 0; i < 5; i += 1) floorStrip(1.3, 0.16, -2.6, 2.2 - i * 0.55, whiteMat); // crossing

  // ── Shop building (south, behind start) with exit ──
  box(13.4, 3.6, 0.2, M.wall, 0, 1.8, 5.72, scene, false);
  box(13.4, 0.85, 0.24, M.cab, 0, 3.35, 5.68, scene, false); // fascia band
  const shopSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 0.72),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["محطة وقود GCC LAB", "GCC LAB FUEL STATION"], "#8f1210", "#ffffff", 1024, 160),
    }),
  );
  shopSign.rotation.y = Math.PI;
  shopSign.position.set(0.4, 3.35, 5.55);
  scene.add(shopSign);
  // Glass frontage + interior glow
  for (const gx of [-4.6, -3.5, 3.9, 5.0]) {
    box(0.95, 2.2, 0.06, M.glassDark, gx, 1.35, 5.6, scene, false);
    box(0.8, 0.5, 0.03, protoMat(0xffe9b0, 0.4), gx, 2.15, 5.56, scene, false);
  }
  for (const sx of [-4.6, 4.45]) {
    const shelf = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.5),
      new THREE.MeshBasicMaterial({
        map: plateTexture([sx < 0 ? "متجر • SHOP" : "قهوة • COFFEE"], "#14532d", "#ffffff", 512, 160),
      }),
    );
    shelf.rotation.y = Math.PI;
    shelf.position.set(sx, 2.72, 5.58);
    scene.add(shelf);
  }
  // Safe exit door (west of shop front)
  box(1.16, 2.24, 0.1, protoMat(0x2e5d43, 0.55, 0.25), -2.6, 1.12, 5.58, scene, false);
  box(0.42, 0.55, 0.04, M.glassDark, -2.6, 1.58, 5.52, scene, false);
  const pushBar = cyl(0.025, 0.025, 0.92, M.steel, -2.6, 1.02, 5.5, scene, 14);
  pushBar.rotation.z = Math.PI / 2;
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.3),
    new THREE.MeshStandardMaterial({ map: exitSignTexture(), roughness: 0.5, emissive: 0x0a7a3d, emissiveIntensity: 0.4 }),
  );
  exitSign.rotation.y = Math.PI;
  exitSign.position.set(-2.6, 2.48, 5.56);
  scene.add(exitSign);
  const musterSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.62),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["نقطة التجمع الآمنة", "SAFE MUSTER POINT", "عكس اتجاه الريح • UPWIND"],
        "#14532d", "#ffffff", 768, 320,
      ),
    }),
  );
  musterSign.rotation.y = Math.PI;
  musterSign.position.set(-4.35, 1.95, 5.58);
  scene.add(musterSign);
  floorStrip(1.7, 0.09, -4.35, 4.15, greenMat);
  floorStrip(1.7, 0.09, -4.35, 5.35, greenMat);
  floorStrip(0.09, 1.25, -5.18, 4.75, greenMat);
  floorStrip(0.09, 1.25, -3.52, 4.75, greenMat);

  // ── Alarm call point + remote emergency fuel stop (by safe exit) ──
  const indicatorMats: THREE.MeshBasicMaterial[] = [];
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.26, 0.36, 0.08, alarmMat, -1.75, 1.42, 5.56);
  box(0.14, 0.14, 0.03, M.white, -1.75, 1.48, 5.51, scene, false);
  box(0.16, 0.05, 0.03, M.black, -1.75, 1.32, 5.51, scene, false);
  const alarmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.42),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", "#ffffff", 512, 320),
    }),
  );
  alarmSign.rotation.y = Math.PI;
  alarmSign.position.set(-1.75, 1.95, 5.58);
  scene.add(alarmSign);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -1.75, 2.42, 5.54, scene, 24);
  sounder.rotation.x = Math.PI / 2;
  // Remote emergency stop: yellow plate, big red mushroom button.
  const estopMat = new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.45, metalness: 0.3 });
  const estopPlate = new THREE.Group();
  estopPlate.position.set(-0.95, 1.42, 5.56);
  box(0.4, 0.5, 0.07, estopMat, 0, 0, 0, estopPlate);
  const mushroom = cyl(0.085, 0.1, 0.07, M.red, 0, 0.02, -0.07, estopPlate, 24);
  mushroom.rotation.x = Math.PI / 2;
  cyl(0.05, 0.05, 0.04, M.black, 0, -0.16, -0.05, estopPlate, 18).rotation.x = Math.PI / 2;
  scene.add(estopPlate);
  const estopSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.52),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["إيقاف الوقود الطارئ", "EMERGENCY FUEL STOP", "عزل المضخات عن بُعد • REMOTE ISOLATION"],
        "#8a6100", "#ffffff", 768, 384,
      ),
    }),
  );
  estopSign.rotation.y = Math.PI;
  estopSign.position.set(-0.95, 2.02, 5.58);
  scene.add(estopSign);

  // ── Canopy over the pumps ──
  box(11.6, 0.22, 6.4, M.ceil, 0, 4.35, -3.4, scene, false);
  box(11.6, 0.55, 0.18, M.cab, 0, 4.05, -0.28, scene, false);
  box(11.6, 0.55, 0.18, M.cab, 0, 4.05, -6.52, scene, false);
  box(0.18, 0.55, 6.4, M.cab, -5.72, 4.05, -3.4, scene, false);
  box(0.18, 0.55, 6.4, M.cab, 5.72, 4.05, -3.4, scene, false);
  const canopySign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 0.48),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["وقود • FUEL", "بنزين 95 • PETROL 95"], "#8f1210", "#ffffff", 1024, 160),
    }),
  );
  canopySign.position.set(0, 4.05, -0.17);
  scene.add(canopySign);
  for (const [cx, cz] of [[-5.2, -0.9], [5.2, -0.9], [-5.2, -5.9], [5.2, -5.9]] as const) {
    cyl(0.14, 0.16, 4.25, M.steel, cx, 2.12, cz, scene, 20);
    cyl(0.2, 0.24, 0.5, protoMat(0xf2c41c, 0.55, 0.2), cx, 0.25, cz, scene, 20);
  }
  for (const lx of [-3.4, 0, 3.4]) {
    for (const lz of [-5.2, -1.8]) {
      const lamp = box(1.1, 0.06, 0.4, new THREE.MeshBasicMaterial({ color: 0xf4f8ff }), lx, 4.22, lz, scene, false);
      lamp.castShadow = false;
    }
  }
  // Price totem near the road
  box(0.18, 3.4, 0.18, M.steelDark, -5.6, 1.7, -6.3);
  const totem = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.7),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["محطة وقود", "FUEL", "بنزين 95", "PETROL 95", "2.33"],
        "#12233a", "#ffffff", 512, 768,
      ),
    }),
  );
  totem.position.set(-5.6, 3.1, -6.18);
  scene.add(totem);

  // ── Pump island + dispensers 1 / 2 / 3 ──
  box(9.6, 0.14, 1.15, protoMat(0x9aa0a6, 0.7), -0.4, 0.07, -3.85);
  for (let i = 0; i < 12; i += 1) {
    box(0.36, 0.03, 0.1, protoMat(i % 2 ? 0x141414 : 0xf2c41c, 0.7), -4.9 + i * 0.82, 0.15, -3.3, scene, false);
  }
  const pumpXs = [-3.3, -0.5, 2.35];
  const buildDispenser = (px: number, num: number, damaged = false) => {
    const g = new THREE.Group();
    g.position.set(px, 0.14, -3.85);
    scene.add(g);
    box(0.72, 1.45, 0.5, M.cabFace, 0, 0.73, 0, g);
    box(0.76, 0.22, 0.54, M.cab, 0, 1.52, 0, g);
    box(0.76, 0.16, 0.54, M.cab, 0, 0.1, 0, g);
    // Display + keypad both faces
    for (const side of [1, -1]) {
      box(0.44, 0.3, 0.03, M.glassDark, 0, 1.18, side * 0.26, g, false);
      const disp = new THREE.Mesh(
        new THREE.PlaneGeometry(0.4, 0.24),
        new THREE.MeshBasicMaterial({
          map: plateTexture(
            damaged && side === 1 ? ["⚠ تسرب", "LEAK"] : ["بنزين 95", "PETROL 95"],
            damaged && side === 1 ? "#8f1210" : "#12233a", "#7dff9a", 384, 224,
          ),
        }),
      );
      disp.rotation.y = side === 1 ? 0 : Math.PI;
      disp.position.set(0, 1.18, side * 0.28);
      g.add(disp);
      box(0.3, 0.34, 0.03, M.steelDark, 0, 0.72, side * 0.26, g, false);
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          box(0.055, 0.055, 0.02, M.black, -0.08 + c * 0.08, 0.82 - r * 0.09, side * 0.28, g, false);
        }
      }
    }
    const numSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.34),
      new THREE.MeshBasicMaterial({
        map: plateTexture([`مضخة ${num}`, `PUMP ${num}`], "#8f1210", "#ffffff", 384, 256),
      }),
    );
    numSign.position.set(0, 1.86, 0.1);
    g.add(numSign);
    box(0.05, 0.3, 0.05, M.steelDark, 0, 1.68, 0.05, g, false);
    // Hose + nozzle on the east face; pump 3 hose is split/leaking
    const hosePts = damaged
      ? [
          new THREE.Vector3(0.38, 1.25, 0.1), new THREE.Vector3(0.62, 0.95, 0.35),
          new THREE.Vector3(0.55, 0.45, 0.62), new THREE.Vector3(0.3, 0.12, 0.85),
        ]
      : [
          new THREE.Vector3(0.38, 1.3, 0.05), new THREE.Vector3(0.55, 0.9, 0.12),
          new THREE.Vector3(0.5, 0.45, 0.18), new THREE.Vector3(0.4, 0.95, 0.2),
        ];
    g.add(hoseMesh(hosePts, 0.028));
    const nozzle = nozzleMesh();
    nozzle.position.copy(hosePts[hosePts.length - 1]);
    nozzle.rotation.z = damaged ? 1.9 : 0.4;
    nozzle.scale.setScalar(1.15);
    g.add(nozzle);
    if (damaged) {
      // Split in the hose: dark scorch + glowing crack at its base
      box(0.1, 0.34, 0.06, protoMat(0x17120e, 0.95), 0.3, 0.3, 0.28, g, false);
      const crack = box(0.16, 0.03, 0.03, new THREE.MeshBasicMaterial({ color: 0xff7a1e }), 0.34, 0.16, 0.32, g, false);
      crack.castShadow = false;
    }
    // Bollards guarding the island ends
    for (const bx of [-0.62, 0.62]) {
      cyl(0.07, 0.07, 0.75, protoMat(0xf2c41c, 0.55, 0.25), px + bx, 0.38, -3.15, scene, 16);
    }
    return g;
  };
  buildDispenser(pumpXs[0], 1);
  buildDispenser(pumpXs[1], 2);
  buildDispenser(pumpXs[2], 3, true);
  // No-smoking / switch-off signage on canopy columns
  for (const [sx, sz, ry] of [[-5.2, -0.72, 0], [5.2, -0.72, 0]] as const) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.9),
      new THREE.MeshBasicMaterial({
        map: plateTexture(
          ["🚭 ممنوع التدخين", "NO SMOKING", "أطفئ المحرك", "SWITCH OFF ENGINE", "ممنوع الهاتف • NO PHONES"],
          "#ffffff", "#b91c1c", 512, 640,
        ),
      }),
    );
    sign.rotation.y = ry;
    sign.position.set(sx, 2.1, sz);
    scene.add(sign);
  }
  const hazardSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.6),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["⚠ أبخرة بنزين قابلة للاشتعال", "FLAMMABLE PETROL VAPOUR"],
        "#8f1210", "#ffffff", 768, 480,
      ),
    }),
  );
  hazardSign.position.set(2.35, 2.35, -3.35);
  scene.add(hazardSign);

  // ── Vehicles ──
  const buildCar = (x: number, z: number, color: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    const paint = protoMat(color, 0.32, 0.45);
    box(1.78, 0.52, 4.15, paint, 0, 0.58, 0, g);
    box(1.62, 0.5, 2.05, paint, 0, 1.06, 0.18, g);
    box(1.5, 0.42, 1.9, M.glassDark, 0, 1.08, 0.18, g, false);
    box(1.7, 0.16, 0.5, paint, 0, 0.42, -2.05, g); // nose
    box(1.7, 0.16, 0.4, paint, 0, 0.46, 2.05, g);
    for (const [wx, wz] of [[-0.82, -1.35], [0.82, -1.35], [-0.82, 1.35], [0.82, 1.35]] as const) {
      const wheel = cyl(0.34, 0.34, 0.22, M.rubber, wx, 0.34, wz, g, 24);
      wheel.rotation.z = Math.PI / 2;
      const hub = cyl(0.16, 0.16, 0.24, M.steel, wx, 0.34, wz, g, 18);
      hub.rotation.z = Math.PI / 2;
    }
    for (const hx of [-0.58, 0.58]) {
      box(0.42, 0.14, 0.05, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), hx, 0.66, -2.09, g, false);
      box(0.42, 0.13, 0.05, new THREE.MeshBasicMaterial({ color: 0xb91c1c }), hx, 0.68, 2.09, g, false);
    }
    box(0.62, 0.16, 0.03, M.white, 0, 0.42, 2.12, g, false); // plate
    // Realism detail: mirrors, door seams/handles, pillars, grille,
    // wheel-arch shadow discs, exhaust and antenna.
    const trim = protoMat(0x14181e, 0.5, 0.3);
    for (const sx of [-1, 1] as const) {
      box(0.07, 0.05, 0.16, trim, sx * 0.92, 1.02, -0.72, g, false); // mirror arm
      box(0.05, 0.15, 0.24, paint, sx * 0.99, 1.06, -0.72, g, false); // mirror shell
      box(0.02, 0.11, 0.2, M.glassDark, sx * 1.02, 1.06, -0.72, g, false);
      box(0.015, 0.44, 0.02, trim, sx * 0.9, 0.62, -0.28, g, false); // door seam F
      box(0.015, 0.44, 0.02, trim, sx * 0.9, 0.62, 0.78, g, false); // door seam R
      box(0.02, 0.035, 0.2, trim, sx * 0.905, 0.82, -0.02, g, false); // handle F
      box(0.02, 0.035, 0.2, trim, sx * 0.905, 0.82, 1.04, g, false); // handle R
      box(0.03, 0.46, 0.07, paint, sx * 0.79, 1.08, 0.22, g, false); // B-pillar
      box(0.04, 0.1, 3.4, trim, sx * 0.88, 0.3, 0, g, false); // side skirt
      for (const wz of [-1.35, 1.35]) {
        const arch = cyl(0.42, 0.42, 0.04, trim, sx * 0.86, 0.36, wz, g, 24);
        arch.rotation.z = Math.PI / 2;
      }
    }
    box(1.1, 0.13, 0.04, trim, 0, 0.52, -2.12, g, false); // grille
    box(0.5, 0.15, 0.03, M.white, 0, 0.38, -2.13, g, false); // front plate
    const exhaust = cyl(0.045, 0.045, 0.22, M.steel, 0.62, 0.24, 2.18, g, 14);
    exhaust.rotation.x = Math.PI / 2;
    const antenna = cyl(0.006, 0.01, 0.34, trim, -0.55, 1.48, 0.95, g, 8);
    antenna.rotation.x = 0.18;
    box(1.66, 0.05, 0.06, trim, 0, 0.86, -1.98, g, false); // front bumper trim
    box(1.66, 0.05, 0.06, trim, 0, 0.86, 2.06, g, false); // rear bumper trim
    // Fuel filler flap (west side, toward the dispenser)
    cyl(0.09, 0.09, 0.03, M.steelDark, -0.9, 0.78, 1.55, g, 18).rotation.z = Math.PI / 2;
    return g;
  };
  // Customer vehicle beside pump 3 (pool burning beside it) and a
  // second car at pump 2. Neither may be started or moved.
  buildCar(4.15, -3.55, 0x2456a6);
  buildCar(-2.05, -3.7, 0xb8bcc2);

  // ── Two customers at the next pump (evacuate upwind) ──
  // Differentiated people, turned three-quarter so faces/profiles
  // read from the trainee start: one pointing at the fire at
  // shoulder height, the other backing away, hands at chest height.
  const buildPerson = (
    x: number, z: number, shirt: number, trousers: number, skin: number,
    variant: "pointing" | "backing",
  ) => {
    const figure = buildRealisticHuman({
      top: shirt, trousers, skin, hair: 0x1c1712,
      beard: variant === "pointing",
      shoes: variant === "pointing" ? 0x1d1f24 : 0xe8e4da,
    });
    const g = figure.group;
    g.position.set(x, 0, z);
    g.userData.figure = figure;
    g.userData.variant = variant;
    scene.add(g);
    if (variant === "pointing") {
      g.scale.setScalar(1.0);
      g.rotation.y = 1.18; // three-quarter profile toward the fire
      posePointing(figure);
      figure.headGroup.rotation.y = 0.42; // looking at the fire
      figure.legL.rotation.x = 0.16;
      figure.legR.rotation.x = -0.22; // weight shifted, ready to move
      // Cap with brim (only this customer wears one).
      const capMat = protoMat(0x1c2733, 0.8);
      const capDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.124, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat,
      );
      capDome.scale.set(0.9, 0.88, 0.96);
      capDome.position.set(0, 0.052, -0.01);
      capDome.castShadow = true;
      figure.headGroup.add(capDome);
      const brim = protoBox(0.15, 0.014, 0.115, capMat, 0, 0.07, 0.145, figure.headGroup, false);
      brim.rotation.x = 0.1;
    } else {
      g.scale.setScalar(0.96);
      g.rotation.y = 0.42; // three-quarter front, backing toward safety
      g.rotation.x = -0.07; // leaning away from the fire
      poseBackingAway(figure);
      figure.headGroup.rotation.y = 0.78; // head turned back to the fire
      figure.legL.rotation.x = -0.38; // one foot stepping back
      figure.legR.rotation.x = 0.24;
      figure.shinL.rotation.x = 0.3;
    }
    return g;
  };
  const customers = [
    buildPerson(-1.15, -2.55, 0xe8a41c, 0x2b3440, 0xc98d64, "pointing"),
    buildPerson(-0.72, -2.3, 0x2e7d4f, 0x4a4238, 0x8a5a3b, "backing"),
  ];

  // ── Petrol pool at pump 3 (only fire source) ──
  const poolMat = new THREE.MeshStandardMaterial({
    color: 0x1a1208, roughness: 0.15, metalness: 0.35,
    emissive: 0xff5a00, emissiveIntensity: 0.35,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.95, 36), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(FIRE_POS.x + 0.25, 0.02, FIRE_POS.z + 0.15);
  pool.scale.set(1.25, 0.85, 1);
  pool.receiveShadow = true;
  scene.add(pool);
  const poolSheen = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 32),
    new THREE.MeshBasicMaterial({ color: 0x3a5a8a, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  poolSheen.rotation.x = -Math.PI / 2;
  poolSheen.position.set(FIRE_POS.x + 0.55, 0.03, FIRE_POS.z + 0.45);
  poolSheen.scale.set(1.3, 0.8, 1);
  poolSheen.renderOrder = 4;
  scene.add(poolSheen);
  // Drain grate the fuel must not be washed into
  box(0.7, 0.03, 0.5, M.steelDark, 1.15, 0.015, -1.55, scene, false);
  for (let i = 0; i < 5; i += 1) box(0.62, 0.035, 0.05, M.black, 1.15, 0.02, -1.72 + i * 0.09, scene, false);

  // Wind sock on the east column: wind blows toward the pumps, so
  // upwind (safe) is the shop side behind the trainee.
  const windSock = new THREE.Group();
  windSock.position.set(5.2, 3.5, -0.9);
  scene.add(windSock);
  cyl(0.03, 0.03, 0.9, M.steelDark, 0, 0.2, 0, windSock, 10);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.95, 18, 1, true),
    protoMat(0xe8641c, 0.7),
  );
  sock.rotation.z = Math.PI / 2;
  sock.rotation.y = 0.5;
  sock.position.set(-0.35, 0.55, -0.2);
  windSock.add(sock);
  const windSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.5),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["اتجاه الريح ←", "WIND → TO PUMPS", "قف عكس الريح • STAND UPWIND"], "#12233a", "#ffffff", 640, 320),
    }),
  );
  windSign.position.set(4.35, 2.5, -0.72);
  scene.add(windSign);

  // Dressing: cones, sand bucket, air/water point, bin
  for (const [coneX, coneZ] of [[-4.4, -0.6], [4.7, 0.9], [-3.9, 1.8]] as const) {
    cyl(0.02, 0.17, 0.52, protoMat(0xe8641c, 0.6), coneX, 0.26, coneZ, scene, 20);
    cyl(0.1, 0.13, 0.12, M.white, coneX, 0.3, coneZ, scene, 20);
    box(0.36, 0.03, 0.36, protoMat(0xe8641c, 0.6), coneX, 0.015, coneZ);
  }
  cyl(0.24, 0.19, 0.42, M.red, 3.35, 0.21, 5.15, scene, 20); // sand bucket
  const sandSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.3),
    new THREE.MeshBasicMaterial({ map: plateTexture(["رمل", "SAND"], "#8f1210", "#ffffff", 320, 192) }),
  );
  sandSign.rotation.y = Math.PI;
  sandSign.position.set(3.35, 0.62, 5.32);
  scene.add(sandSign);
  box(0.55, 1.25, 0.4, M.steelDark, 5.35, 0.63, 4.6);
  const airSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.4),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["هواء وماء", "AIR / WATER"], "#12233a", "#ffffff", 384, 256),
    }),
  );
  airSign.rotation.y = -Math.PI / 2;
  airSign.position.set(5.06, 1.45, 4.6);
  scene.add(airSign);

  // ── Extinguisher choice point (shop wall, by the safe exit) ──
  const unitSpecs: Array<{ type: ExtinguisherVariant; x: number; signAr: string; signEn: string; bg: string }> = [
    { type: "FOAM_AFFF", x: 0.55, signAr: "رغوة AFFF", signEn: "FOAM AFFF — CLASS B", bg: "#8a6100" },
    { type: "DRY_POWDER_ABC", x: 1.3, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "CO2", x: 2.05, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "WATER", x: 2.8, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(spec.x, 0.82, 5.18);
    box(0.24, 0.62, 0.045, M.steelDark, spec.x, 1.14, 5.46);
    box(0.26, 0.035, 0.26, M.steelDark, spec.x, 0.8, 5.32);
    box(0.055, 0.04, 0.24, M.steelDark, spec.x, 1.34, 5.34);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(spec.x, 1.22, pos.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = Math.PI;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5);
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(spec.x, 0.02, pos.z - 0.34);
    scene.add(marker);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.36),
      new THREE.MeshBasicMaterial({
        map: plateTexture([spec.signAr, spec.signEn], spec.bg, "#ffffff", 512, 320),
      }),
    );
    sign.rotation.y = Math.PI;
    sign.position.set(spec.x, 1.94, 5.52);
    scene.add(sign);
    extUnits.push({ type: spec.type, group, pos, marker, rotY: Math.PI });
  }
  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.36),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["نقطة الطفايات", "EXTINGUISHER POINT"], "#8f1210", "#ffffff", 768, 192),
    }),
  );
  stationSign.rotation.y = Math.PI;
  stationSign.position.set(1.68, 2.44, 5.52);
  scene.add(stationSign);

  // ── Low pool fire at pump 3 (never elsewhere) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 1.15,
      cz: FIRE_POS.z + (rnd() - 0.5) * 0.8,
      baseY: 0.06, w: 0.72 + rnd() * 0.5,
      h: 1.25 + rnd() * 0.75, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x + 0.2, 0.85, FIRE_POS.z + 0.2);
  glow.scale.set(2.6, 1.7, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 0.5, FIRE_POS.z);
  glow2.scale.set(1.5, 0.95, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.5, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.34, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 1.1, z: (rnd() - 0.5) * 0.8, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.5, color: 0xf2f8ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x + 0.15, 0.45, FIRE_POS.z + 0.15);
  blanket.scale.set(0.7, 0.3, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.4, 0.35, FIRE_POS.z + 0.35);
  blanket2.scale.set(0.5, 0.22, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "FOAM_AFFF");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: estopPlate,
    valveWheelMat: estopMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(0.55, 1.45, 5.18),
    // valvePos = remote emergency fuel stop beside the safe exit
    valvePos: new THREE.Vector3(-0.95, 1.42, 5.5),
    kind: "gas-station",
    isChoice: true,
    // Pool/downwind zone: the pump island and beyond toward the
    // dispensers. Entering warns + deducts; staying >2 s with the
    // fire between trainee and exit is critical.
    arcZone: { minX: 0.7, maxX: 5.6, barrierZ: -2.15 },
    sparkOrigin: FIRE_POS.clone(),
    windSock,
    bounds: { minX: -5.9, maxX: 5.9, minZ: -6.4, maxZ: 5.15 },
    colliders: [
      [-4.6, -4.45, 3.2, -3.3], // pump island + dispensers
      [3.15, -5.8, 5.15, -1.35], // customer vehicle at pump 3
      [-3.05, -5.9, -1.05, -1.55], // car at pump 2
      [-5.45, -1.15, -4.95, -0.65], // canopy columns
      [4.95, -1.15, 5.45, -0.65],
      [-5.45, -6.15, -4.95, -5.65],
      [4.95, -6.15, 5.45, -5.65],
      [0.1, 4.9, 3.25, 5.55], // extinguisher point (shop wall)
      [-3.25, 5.2, -1.95, 5.62], // safe exit door
      [5.0, 4.25, 5.7, 4.95], // air/water point
    ],
    extUnits,
    arcLight: null,
    arcSprites: [],
    sparks: null,
    sparkSeed: [],
    indicatorMats,
    alarmPos: new THREE.Vector3(-1.75, 1.42, 5.5),
    alarmMat,
    // controlPos = customer vehicle (temptation), shutterPos = the
    // two customers at the next pump (evacuate-upwind action)
    controlPos: new THREE.Vector3(4.15, 0.9, -2.2),
    controlMat: null,
    shutterPos: new THREE.Vector3(-0.95, 1.25, -2.45),
    flammablesPos: null,
    customers,
    poolMesh: pool,
    exitPos: new THREE.Vector3(-2.6, 1.05, 5.55),
    panelPos: new THREE.Vector3(4.15, 0.9, -2.2),
  };
}

function buildIndustrial(): SceneRefs {
  // Yaser's site scenario «حريق في معدات تصنيع صناعية»: hydraulic
  // power unit at the end of line 3 spraying a fine oil mist, flames
  // around the pump housing, line still running, emergency stop 8 m
  // away, two operators trying to reach the control panel through the
  // mist. People are the heart of this room: animated hi-vis workers
  // (one pushing through the mist, one frozen, one returning for
  // belongings, others evacuating on alarm/direction) must be
  // directed to the muster point, accounted by headcount (one
  // missing), and the missing worker reported — never sent back.
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14181e);
  scene.fog = new THREE.Fog(0x161a20, 15, 32);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const smokeTex = softCircleTexture("rgba(46,44,46,.92)", "rgba(34,32,34,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  M = {
    floor: new THREE.MeshStandardMaterial({ map: concreteFloorTexture(), roughness: 0.55, metalness: 0.06 }),
    wall: protoMat(0xb9bec2, 0.9),
    ceil: protoMat(0x8d939b, 0.85),
    cab: protoMat(0x1d4ed8, 0.45, 0.3),
    cabFace: protoMat(0xe8eaec, 0.4, 0.2),
    counter: protoMat(0x39424c, 0.5, 0.4),
    tile: protoMat(0x707a85, 0.6, 0.3),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x565d66, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x14202c, 0.15, 0.6),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);
  const sign = (lines: string[], bg: string, w: number, h: number, x: number, y: number, z: number, rotY = 0) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: plateTexture(lines, bg, "#ffffff", 768, Math.max(160, Math.round(768 * h / w))) }),
    );
    mesh.rotation.y = rotY;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };

  const FIRE_POS = new THREE.Vector3(3.2, 0.55, -4.55);

  const hemiLight = new THREE.HemisphereLight(0xdceaff, 0x2a241c, 0.8);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xfff2dd, 1.15);
  ceilLight.position.set(-4, 7, 3);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -8;
  ceilLight.shadow.camera.right = 8;
  ceilLight.shadow.camera.top = 8;
  ceilLight.shadow.camera.bottom = -8;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xdfeaff, 0.38);
  fillLight.position.set(3, 4, 5);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 30, 10, 1.8);
  fireLight.position.set(FIRE_POS.x - 0.3, 1.5, FIRE_POS.z + 0.5);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 12, 7, 1.8);
  fireLight2.position.set(FIRE_POS.x, 0.9, FIRE_POS.z + 0.8);
  scene.add(fireLight2);

  // ── Hall shell ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 12.4), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.2);
  floor.receiveShadow = true;
  scene.add(floor);
  box(13, 4.6, 0.2, M.wall, 0, 2.3, -6.05, scene, false); // north
  box(13, 4.6, 0.2, M.wall, 0, 2.3, 5.7, scene, false); // south
  box(0.2, 4.6, 12.4, M.wall, -6.4, 2.3, -0.2, scene, false); // west
  box(0.2, 4.6, 12.4, M.wall, 6.4, 2.3, -0.2, scene, false); // east
  box(13, 0.18, 12.4, M.ceil, 0, 4.65, -0.2, scene, false);
  // Wall band + high windows (north/east) + roof trusses + lights
  box(13, 0.5, 0.06, protoMat(0x1d4ed8, 0.6), 0, 3.55, -5.93, scene, false);
  box(13, 0.5, 0.06, protoMat(0x1d4ed8, 0.6), 0, 3.55, 5.58, scene, false);
  for (const wx of [-4.5, -1.5, 1.5, 4.5]) {
    box(2.2, 0.95, 0.05, protoMat(0x9fc4e8, 0.2, 0.3), wx, 3.9, -5.93, scene, false);
    box(2.2, 0.95, 0.05, protoMat(0x9fc4e8, 0.2, 0.3), wx, 3.9, 5.58, scene, false);
  }
  for (const tz of [-4.2, -1.2, 1.8, 4.6]) {
    box(12.6, 0.16, 0.16, M.steelDark, 0, 4.35, tz, scene, false);
    for (const lx of [-3.6, 0, 3.6]) {
      const lamp = box(1.5, 0.07, 0.42, new THREE.MeshBasicMaterial({ color: 0xf4f8ff }), lx, 4.22, tz, scene, false);
      lamp.castShadow = false;
    }
  }
  // Columns with hazard bases
  for (const [cx, cz] of [[-5.9, -3.4], [5.9, -3.4], [-5.9, 1.4], [5.9, 1.4]] as const) {
    box(0.34, 4.6, 0.34, M.steelDark, cx, 2.3, cz);
    box(0.42, 0.7, 0.42, protoMat(0xf2c41c, 0.6), cx, 0.35, cz);
  }
  sign(["المنطقة الصناعية", "INDUSTRIAL AREA", "خط إنتاج 3 • PRODUCTION LINE 3"], "#12233a", 3.6, 0.95, -2.6, 2.95, -5.92);

  // Floor markings: green walkway to muster/exit, yellow hazard box
  // around line 3 + hydraulic unit, red mist-zone boundary.
  const strip = (w: number, d: number, x: number, z: number, color: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.014, z);
    m.renderOrder = 3;
    scene.add(m);
  };
  strip(0.12, 8.6, -4.55, 0.9, 0x1e9e57);
  strip(0.12, 8.6, -3.55, 0.9, 0x1e9e57);
  for (let i = 0; i < 6; i += 1) strip(0.55, 0.14, -4.05, 4.4 - i * 1.35, 0x1e9e57);
  strip(10.4, 0.12, -0.4, -3.05, 0xf2c41c);
  strip(0.12, 2.6, -5.55, -4.35, 0xf2c41c);
  strip(0.12, 2.6, 4.75, -4.35, 0xf2c41c);
  strip(4.1, 0.14, 2.75, -3.05, 0xc81e1e); // mist-zone line (east segment)
  // Muster box (green) in the south-west corner
  strip(2.1, 0.1, -4.55, 3.35, 0x1e9e57);
  strip(2.1, 0.1, -4.55, 5.0, 0x1e9e57);
  strip(0.1, 1.7, -5.58, 4.18, 0x1e9e57);
  strip(0.1, 1.7, -3.52, 4.18, 0x1e9e57);

  // ── Production line 3 (conveyor, still running) ──
  const lineRollers: THREE.Mesh[] = [];
  const indicatorMats: THREE.MeshBasicMaterial[] = [];
  box(7.0, 0.14, 0.95, M.steelDark, -1.15, 0.92, -4.55); // belt bed
  box(7.0, 0.05, 0.8, M.rubber, -1.15, 1.01, -4.55, scene, false); // belt
  for (let i = 0; i < 16; i += 1) {
    const roller = cyl(0.055, 0.055, 0.82, M.steel, -4.45 + i * 0.44, 0.97, -4.55, scene, 14);
    roller.rotation.x = Math.PI / 2;
    lineRollers.push(roller);
  }
  for (const lx of [-4.4, -2.4, -0.4, 1.6]) {
    box(0.12, 0.92, 0.12, M.steelDark, lx, 0.46, -4.95);
    box(0.12, 0.92, 0.12, M.steelDark, lx, 0.46, -4.15);
    box(0.12, 0.1, 0.9, M.steelDark, lx, 0.12, -4.55);
  }
  // Guard rails + products on the belt + machine housings along the line
  for (const gz of [-5.02, -4.08]) {
    const rail = cyl(0.025, 0.025, 7.0, protoMat(0xf2c41c, 0.55, 0.2), -1.15, 1.32, gz, scene, 12);
    rail.rotation.z = Math.PI / 2;
  }
  for (const [px, pc] of [[-3.9, 0xc8a165], [-2.5, 0x9db8d2], [-1.1, 0xc8a165], [0.35, 0xb7c9a8], [1.7, 0xc8a165]] as const) {
    box(0.62, 0.48, 0.58, protoMat(pc, 0.8), px, 1.28, -4.55);
    box(0.64, 0.06, 0.6, M.steelDark, px, 1.55, -4.55, scene, false);
  }
  for (const mx of [-3.6, -0.6]) {
    box(1.5, 1.15, 0.7, M.cab, mx, 1.85, -5.35); // press housing behind belt
    box(1.1, 0.5, 0.05, M.glassDark, mx, 2.0, -4.98, scene, false);
    const runLight = new THREE.MeshBasicMaterial({ color: 0x2eff6a });
    runLight.userData.base = 0x2eff6a;
    indicatorMats.push(runLight);
    const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), runLight);
    lampMesh.position.set(mx + 0.55, 2.52, -5.1);
    scene.add(lampMesh);
    cyl(0.02, 0.02, 0.18, M.steelDark, mx + 0.55, 2.42, -5.1, scene, 8);
  }
  sign(["خط 3", "LINE 3", "يعمل • RUNNING"], "#14532d", 1.15, 0.62, -2.1, 2.35, -5.92);

  // ── Hydraulic power unit at the end of line 3 (the fire) ──
  const unit = new THREE.Group();
  unit.position.set(FIRE_POS.x, 0, FIRE_POS.z);
  scene.add(unit);
  box(1.7, 0.16, 1.15, M.steelDark, 0, 0.08, 0, unit); // skid
  box(1.45, 0.95, 0.95, protoMat(0x2e6b46, 0.45, 0.35), 0.1, 0.63, 0, unit); // oil tank
  box(1.5, 0.1, 1.0, M.steelDark, 0.1, 1.15, 0, unit, false);
  const motor = cyl(0.3, 0.3, 0.85, protoMat(0x2456a6, 0.4, 0.4), -0.25, 1.42, -0.18, unit, 24);
  motor.rotation.z = Math.PI / 2;
  for (let i = 0; i < 6; i += 1) {
    const fin = box(0.8, 0.05, 0.06, M.steelDark, -0.25, 1.42, -0.18, unit, false);
    fin.rotation.x = (i / 6) * Math.PI;
    fin.position.y = 1.42 + Math.sin((i / 6) * Math.PI * 2) * 0.3;
    fin.position.z = -0.18 + Math.cos((i / 6) * Math.PI * 2) * 0.3;
  }
  // Pump housing (flames here) + coupling guard
  const pump = cyl(0.34, 0.38, 0.5, protoMat(0x8a4a1c, 0.5, 0.4), 0.42, 1.35, 0.22, unit, 24);
  pump.rotation.x = Math.PI / 2;
  box(0.55, 0.4, 0.35, protoMat(0xf2c41c, 0.55, 0.2), 0.05, 1.32, 0.25, unit, false);
  // Scorch marks around pump housing / hoses
  box(0.8, 0.5, 0.06, protoMat(0x17120e, 0.95), 0.35, 1.1, 0.5, unit, false);
  box(0.5, 0.7, 0.06, protoMat(0x17120e, 0.95), -0.35, 0.85, 0.5, unit, false);
  // Hydraulic hoses: unit -> line, and the split hose spraying mist
  unit.add(hoseMesh([
    new THREE.Vector3(-0.5, 1.25, 0.3), new THREE.Vector3(-1.1, 1.1, 0.45),
    new THREE.Vector3(-1.8, 1.05, 0.35), new THREE.Vector3(-2.4, 1.0, 0.1),
  ], 0.035));
  unit.add(hoseMesh([
    new THREE.Vector3(0.3, 1.5, 0.35), new THREE.Vector3(-0.15, 1.45, 0.62),
    new THREE.Vector3(-0.55, 1.2, 0.75), new THREE.Vector3(-0.8, 0.9, 0.8),
  ], 0.03));
  // Hand valve wheel on the west face — inside the mist (temptation)
  const valveWheel = new THREE.Group();
  valveWheel.position.set(-0.78, 1.05, 0.35);
  unit.add(valveWheel);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 10, 28), M.red);
  wheelRim.rotation.y = Math.PI / 2;
  wheelRim.castShadow = true;
  valveWheel.add(wheelRim);
  for (let i = 0; i < 3; i += 1) {
    const spoke = box(0.03, 0.32, 0.03, M.red, 0, 0, 0, valveWheel, false);
    spoke.rotation.x = (i / 3) * Math.PI;
  }
  const valveStem = cyl(0.035, 0.035, 0.3, M.brass, 0.12, 0, 0, valveWheel, 12);
  valveStem.rotation.z = Math.PI / 2;
  // Pressure gauge + filler cap + sight glass
  const gauge = cyl(0.09, 0.09, 0.04, M.white, -0.45, 1.62, 0.42, unit, 20);
  gauge.rotation.x = Math.PI / 2.6;
  cyl(0.07, 0.07, 0.09, M.black, 0.62, 1.24, -0.3, unit, 16);
  box(0.07, 0.55, 0.04, protoMat(0xd8a017, 0.3, 0.2), 0.72, 0.65, 0.49, unit, false);
  sign(["وحدة هيدروليكية", "HYDRAULIC UNIT", "⚠ رذاذ زيت مضغوط • PRESSURISED OIL MIST"], "#8f1210", 1.7, 0.72, FIRE_POS.x, 2.45, -5.92);
  // Oil pool sheen under/around the unit
  const poolMat = new THREE.MeshStandardMaterial({
    color: 0x1a1208, roughness: 0.15, metalness: 0.35,
    emissive: 0xff5a00, emissiveIntensity: 0.3,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1.05, 36), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(FIRE_POS.x - 0.2, 0.02, FIRE_POS.z + 0.55);
  pool.scale.set(1.35, 0.85, 1);
  pool.receiveShadow = true;
  scene.add(pool);
  // Oil-mist cone sprites drifting west toward the control panel
  const mistSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 16; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.3, color: 0xd8c9a8, depthWrite: false,
    }));
    sp.userData.t = rnd();
    sp.userData.off = (rnd() - 0.5) * 0.9;
    sp.userData.rise = (rnd() - 0.5) * 0.5;
    sp.renderOrder = 12;
    scene.add(sp);
    mistSprites.push(sp);
  }

  // ── Control panel the operators are trying to reach ──
  box(0.85, 1.7, 0.45, M.cabFace, 1.15, 0.95, -5.05);
  box(0.68, 0.55, 0.05, M.glassDark, 1.15, 1.42, -4.8, scene, false);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.46),
    new THREE.MeshBasicMaterial({
      map: plateTexture(["⚠ ضغط هيدروليكي", "HYDRAULIC PRESSURE", "خط 3 يعمل • LINE 3 RUNNING"], "#3a0d05", "#ffb03a", 640, 420),
    }),
  );
  screen.position.set(1.15, 1.42, -4.77);
  scene.add(screen);
  for (let i = 0; i < 4; i += 1) {
    const btnMat = new THREE.MeshBasicMaterial({ color: [0x2eff6a, 0xf2c41c, 0xc81e1e, 0x38bdf8][i] });
    btnMat.userData.base = [0x2eff6a, 0xf2c41c, 0xc81e1e, 0x38bdf8][i];
    indicatorMats.push(btnMat);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 14), btnMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(0.92 + i * 0.16, 1.02, -4.8);
    scene.add(b);
  }
  sign(["لوحة التحكم", "CONTROL PANEL"], "#12233a", 0.95, 0.42, 1.15, 2.15, -5.2);

  // ── Emergency stop pedestal, 8 m from the hydraulic unit ──
  const estopGroup = new THREE.Group();
  estopGroup.position.set(0.8, 0, 3.05);
  scene.add(estopGroup);
  box(0.34, 1.05, 0.3, protoMat(0xf2c41c, 0.55, 0.25), 0, 0.53, 0, estopGroup);
  box(0.44, 0.08, 0.4, M.steelDark, 0, 0.04, 0, estopGroup, false);
  const estopMat = new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.45, metalness: 0.3 });
  box(0.4, 0.42, 0.07, estopMat, 0, 1.18, -0.1, estopGroup);
  const mushroom = cyl(0.09, 0.105, 0.08, M.red, 0, 1.22, -0.17, estopGroup, 24);
  mushroom.rotation.x = Math.PI / 2;
  cyl(0.05, 0.05, 0.04, M.black, 0, 1.02, -0.15, estopGroup, 18).rotation.x = Math.PI / 2;
  sign(["إيقاف طارئ", "EMERGENCY STOP", "إيقاف الخط 3 • STOP LINE 3"], "#8a6100", 1.15, 0.6, 0.8, 1.85, 2.92, Math.PI);
  cyl(0.025, 0.025, 0.5, M.steelDark, 0.8, 1.55, 3.05, scene, 10);

  // ── South wall: exit, muster board, radio, alarm, isolator ──
  box(1.16, 2.24, 0.1, protoMat(0x2e5d43, 0.55, 0.25), -4.55, 1.12, 5.58, scene, false);
  box(0.42, 0.55, 0.04, M.glassDark, -4.55, 1.58, 5.52, scene, false);
  const pushBar = cyl(0.025, 0.025, 0.92, M.steel, -4.55, 1.02, 5.5, scene, 14);
  pushBar.rotation.z = Math.PI / 2;
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.3),
    new THREE.MeshStandardMaterial({ map: exitSignTexture(), roughness: 0.5, emissive: 0x0a7a3d, emissiveIntensity: 0.4 }),
  );
  exitSign.rotation.y = Math.PI;
  exitSign.position.set(-4.55, 2.48, 5.56);
  scene.add(exitSign);
  sign(["نقطة التجمع", "MUSTER POINT", "عدّ الحضور هنا • HEADCOUNT HERE", "ممنوع العودة • NO RE-ENTRY"], "#14532d", 1.7, 0.95, -4.55, 3.15, 5.58, Math.PI);
  // Headcount board with roster (6 names, one will be missing)
  box(0.78, 1.0, 0.06, M.white, -3.95, 1.62, 5.56, scene, false);
  sign(["قائمة العمال 6", "ROSTER: 6", "مشغّل 1 • مشغّل 2", "عامل أ • ب • ج • د"], "#12233a", 0.72, 0.92, -3.95, 1.62, 5.52, Math.PI);
  // Radio / report point
  box(0.5, 0.68, 0.14, M.counter, -3.15, 1.42, 5.52);
  box(0.34, 0.24, 0.04, M.glassDark, -3.15, 1.58, 5.44, scene, false);
  box(0.1, 0.3, 0.07, M.black, -2.82, 1.4, 5.48, scene, false); // handset
  const radioLight = new THREE.MeshBasicMaterial({ color: 0x2eff6a });
  radioLight.userData.base = 0x2eff6a;
  indicatorMats.push(radioLight);
  const rl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), radioLight);
  rl.position.set(-3.32, 1.82, 5.46);
  scene.add(rl);
  sign(["نقطة اللاسلكي / البلاغ", "RADIO / REPORT POINT", "اتصل بالإطفاء • أبلغ عن المفقود", "CALL FIRE SERVICE • REPORT MISSING"], "#12233a", 1.35, 0.78, -3.15, 2.45, 5.58, Math.PI);
  // Alarm call point
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.26, 0.36, 0.08, alarmMat, -2.3, 1.42, 5.56);
  box(0.14, 0.14, 0.03, M.white, -2.3, 1.48, 5.51, scene, false);
  box(0.16, 0.05, 0.03, M.black, -2.3, 1.32, 5.51, scene, false);
  sign(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", 0.72, 0.46, -2.3, 1.98, 5.58, Math.PI);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -2.3, 2.42, 5.54, scene, 24);
  sounder.rotation.x = Math.PI / 2;
  // Energy isolator cabinet (electrical + hydraulic)
  const isolatorMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.5, metalness: 0.35 });
  box(0.72, 1.15, 0.24, isolatorMat, -1.35, 1.42, 5.48);
  box(0.56, 0.9, 0.04, protoMat(0xf2c41c, 0.55, 0.2), -1.35, 1.42, 5.35, scene, false);
  const isoHandle = box(0.09, 0.42, 0.09, M.red, -1.35, 1.42, 5.28, scene, false);
  isoHandle.rotation.z = 0.5;
  sign(["عزل الطاقة", "ENERGY ISOLATOR", "كهرباء + هيدروليك", "ELECTRICAL + HYDRAULIC"], "#8a6100", 1.05, 0.72, -1.35, 2.45, 5.58, Math.PI);

  // ── Dressing: lockers (belongings), benches, barrels, pallet ──
  for (let i = 0; i < 4; i += 1) {
    box(0.42, 1.85, 0.45, protoMat(i % 2 ? 0x3f6212 : 0x365314, 0.55, 0.3), -6.05, 0.93, -2.45 + i * 0.48);
    box(0.04, 0.3, 0.05, M.steel, -5.82, 1.15, -2.45 + i * 0.48, scene, false);
  }
  sign(["خزائن العمال", "LOCKERS"], "#365314", 0.95, 0.42, -6.22, 2.2, -1.75, Math.PI / 2);
  box(0.5, 0.42, 0.34, protoMat(0x7c2d12, 0.8), -5.55, 0.21, -1.15); // belongings bag
  sign(["مخزن العدة", "TOOL STORE", "آخر موقع للعامل د", "WORKER D LAST SEEN HERE"], "#5b3a1a", 1.35, 0.72, 5.35, 2.5, -5.92);
  box(1.6, 0.1, 0.7, M.counter, 5.3, 0.95, -2.15); // workbench east
  box(1.5, 0.85, 0.6, M.steelDark, 5.3, 0.45, -2.15);
  for (const [bx, bz, bc] of [[5.45, 4.15, 0x2456a6], [4.85, 4.35, 0x2e6b46], [5.2, 3.6, 0x8a6100]] as const) {
    cyl(0.3, 0.3, 0.9, protoMat(bc, 0.5, 0.35), bx, 0.45, bz, scene, 22);
    cyl(0.31, 0.31, 0.06, M.steelDark, bx, 0.92, bz, scene, 22);
  }
  sign(["زيت هيدروليكي", "HYDRAULIC OIL"], "#12233a", 0.95, 0.42, 5.15, 1.45, 4.05, Math.PI);
  for (let i = 0; i < 3; i += 1) box(1.05, 0.09, 0.85, protoMat(0xc8a165, 0.85), -5.4, 0.12 + i * 0.34, 2.3);
  box(0.9, 0.55, 0.7, protoMat(0x9db8d2, 0.8), -5.4, 1.05, 2.3);

  // ── Workers: 2 operators + 3 visible workers (roster of 6) ──
  const buildWorker = (
    id: string, ar: string, en: string,
    role: IndustrialWorker["role"],
    x: number, z: number, vest: number, helmet: number, skin: number,
    muster: THREE.Vector3, speed: number,
  ): IndustrialWorker => {
    const figure = buildRealisticHuman({
      top: 0x334155, sleeves: 0x334155, trousers: 0x2b3440,
      skin, hair: 0x241812, vest, helmet,
      gloves: 0x3a3f47, shoes: 0x1d1f24,
      beard: id === "OPERATOR_1" || id === "WORKER_B",
    });
    const g = figure.group;
    g.position.set(x, 0, z);
    scene.add(g);
    const { legL, legR, shinL, shinR, armL, armR, forearmL, forearmR, upperBody } = figure;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: plateTexture([ar, en], "#12233a", "#ffffff", 512, 192),
      transparent: true, depthWrite: false,
    }));
    label.scale.set(0.72, 0.27, 1);
    label.position.set(0, 2.12, 0);
    label.renderOrder = 16;
    g.add(label);
    return {
      id, ar, en, role, group: g, legL, legR, shinL, shinR, armL, armR, forearmL, forearmR, upperBody, muster,
      directed: false, arrived: false, hazardEmitted: false,
      phase: 0, speed, walkPhase: rnd() * Math.PI * 2, baseX: x, baseZ: z,
    };
  };
  const workers: IndustrialWorker[] = [
    buildWorker("OPERATOR_1", "مشغّل 1", "OPERATOR 1", "push", -0.25, -1.15, 0xe8641c, 0xf2c41c, 0xc98d64, new THREE.Vector3(-5.25, 0, 4.35), 1.65),
    buildWorker("OPERATOR_2", "مشغّل 2", "OPERATOR 2", "frozen", -1.3, -1.75, 0xe8641c, 0xf2c41c, 0x8a5a3b, new THREE.Vector3(-4.75, 0, 4.4), 1.6),
    buildWorker("WORKER_A", "عامل أ", "WORKER A", "belongings", -2.7, -0.2, 0xd8e021, 0xffffff, 0xc98d64, new THREE.Vector3(-4.25, 0, 4.35), 1.7),
    buildWorker("WORKER_B", "عامل ب", "WORKER B", "normal", -3.9, -3.15, 0xd8e021, 0x2456a6, 0x6b4429, new THREE.Vector3(-5.25, 0, 3.8), 1.6),
    buildWorker("WORKER_C", "عامل ج", "WORKER C", "normal", 4.85, -0.85, 0xd8e021, 0xffffff, 0xc98d64, new THREE.Vector3(-4.7, 0, 3.78), 1.65),
  ];
  workers[0].group.rotation.y = Math.atan2(1.0 - -0.25, -3.9 - -1.15); // facing panel
  workers[1].group.rotation.y = 0.5; // frozen, facing fire
  poseFrozenPanic(workers[1]); // hand to mouth, hand to chest — frozen
  workers[2].group.rotation.y = Math.PI; // walking south (evacuating)
  workers[3].group.rotation.y = 2.6;
  workers[4].group.rotation.y = -2.2;

  // ── Extinguisher choice point (south wall) ──
  const unitSpecs: Array<{ type: ExtinguisherVariant; x: number; signAr: string; signEn: string; bg: string }> = [
    { type: "DRY_POWDER_ABC", x: 0.35, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "FOAM_AFFF", x: 1.1, signAr: "رغوة AFFF", signEn: "FOAM AFFF — CLASS B", bg: "#8a6100" },
    { type: "CO2", x: 1.85, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "WET_CHEMICAL", x: 2.6, signAr: "كيميائية رطبة K", signEn: "WET CHEMICAL — CLASS K", bg: "#7a4a12" },
    { type: "WATER", x: 3.35, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(spec.x, 0.82, 5.18);
    box(0.24, 0.62, 0.045, M.steelDark, spec.x, 1.14, 5.46);
    box(0.26, 0.035, 0.26, M.steelDark, spec.x, 0.8, 5.32);
    box(0.055, 0.04, 0.24, M.steelDark, spec.x, 1.34, 5.34);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(spec.x, 1.22, pos.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = Math.PI;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5);
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(spec.x, 0.02, pos.z - 0.34);
    scene.add(marker);
    sign([spec.signAr, spec.signEn], spec.bg, 0.66, 0.38, spec.x, 1.94, 5.52, Math.PI);
    extUnits.push({ type: spec.type, group, pos, marker, rotY: Math.PI });
  }
  sign(["نقطة الطفايات", "EXTINGUISHER POINT"], "#8f1210", 1.7, 0.36, 1.85, 2.44, 5.52, Math.PI);

  // ── Fire at the pump housing (only fire source) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 0.95,
      cz: FIRE_POS.z + 0.25 + (rnd() - 0.5) * 0.55,
      baseY: 0.72, w: 0.66 + rnd() * 0.45,
      h: 1.25 + rnd() * 0.75, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x, 1.35, FIRE_POS.z + 0.3);
  glow.scale.set(2.6, 1.9, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 1.0, FIRE_POS.z + 0.2);
  glow2.scale.set(1.5, 1.05, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.5, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.34, depthWrite: false,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 1.0, z: (rnd() - 0.5) * 0.7, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }
  // Ceiling smoke layer (drops as the fire grows)
  const smokeLayer: THREE.Sprite[] = [];
  for (let i = 0; i < 10; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.12, depthWrite: false,
    }));
    sp.position.set(-4.5 + i * 1.0, 3.95, -3.6 + (i % 3) * 1.5);
    sp.scale.set(3.4, 1.5, 1);
    sp.renderOrder = 13;
    scene.add(sp);
    smokeLayer.push(sp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.5, color: 0xf2f8ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x, 1.05, FIRE_POS.z + 0.3);
  blanket.scale.set(0.7, 0.35, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.25, 0.85, FIRE_POS.z + 0.45);
  blanket2.scale.set(0.5, 0.25, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "DRY_POWDER_ABC");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: estopGroup,
    valveWheelMat: estopMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(0.35, 1.45, 5.18),
    // valvePos = emergency-stop pedestal, 8 m from the hydraulic unit
    valvePos: new THREE.Vector3(0.8, 1.2, 3.05),
    kind: "industrial",
    isChoice: true,
    // Oil-mist / smoke zone around the unit and panel approach.
    arcZone: { minX: 0.7, maxX: 5.7, barrierZ: -3.05 },
    sparkOrigin: FIRE_POS.clone(),
    windSock: null,
    bounds: { minX: -5.85, maxX: 5.85, minZ: -5.55, maxZ: 5.15 },
    colliders: [
      [-4.7, -5.2, 2.35, -3.95], // line 3 conveyor
      [2.3, -5.25, 4.2, -3.85], // hydraulic unit
      [0.7, -5.35, 1.6, -4.75], // control panel
      [-6.3, -2.75, -5.75, -0.75], // lockers
      [4.55, -2.6, 6.05, -1.7], // workbench
      [-0.05, 4.9, 3.75, 5.55], // extinguisher point
      [-5.2, 5.2, -3.9, 5.62], // exit door
      [0.5, 2.75, 1.1, 3.35], // e-stop pedestal
      [4.5, 3.3, 5.85, 4.7], // oil barrels
      [-6.0, 1.75, -4.85, 2.85], // pallet stack
    ],
    extUnits,
    smokeLayer,
    // controlPos = energy isolator, shutterPos = muster/headcount
    // board, flammablesPos = radio/report point
    shutterPos: new THREE.Vector3(-4.1, 1.6, 5.45),
    flammablesPos: new THREE.Vector3(-3.15, 1.45, 5.45),
    workers,
    mistSprites,
    lineRollers,
    musterPos: new THREE.Vector3(-4.55, 1.2, 4.2),
    radioPos: new THREE.Vector3(-3.15, 1.45, 5.45),
    isolatorPos: new THREE.Vector3(-1.35, 1.42, 5.4),
    arcLight: null,
    arcSprites: [],
    sparks: null,
    sparkSeed: [],
    indicatorMats,
    alarmPos: new THREE.Vector3(-2.3, 1.42, 5.5),
    alarmMat,
    controlPos: new THREE.Vector3(-1.35, 1.42, 5.4),
    controlMat: isolatorMat,
    exitPos: new THREE.Vector3(-4.55, 1.05, 5.45),
    // panelPos = hydraulic hand valve inside the mist (temptation)
    panelPos: new THREE.Vector3(2.42, 1.05, -4.2),
  };
}

function buildArchive(): SceneRefs {
  // «إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا» / "Public
  // archive hall evacuation — the corridor fills with smoke"
  // (WOODEN_ROOM_FIRE): waste-bin fire spreading to a wooden shelf
  // in a public archive hall. People are the heart of this room:
  // ~9 animated members of the public (wheelchair visitor, hidden
  // child + mother, clerk returning for documents, filming visitor
  // blocking the aisle, visitor heading for the lift, ordinary
  // visitors) must be directed out before smoke cuts the main exit;
  // the archive door contains smoke, windows/lift are critical
  // temptations, and the extinguisher (water/ABC) is optional last.
  resetRnd();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a140f);
  scene.fog = new THREE.Fog(0x241c14, 14, 30);

  const glowTex = softCircleTexture("rgba(255,190,90,1)", "rgba(255,90,0,0)");
  const smokeTex = softCircleTexture("rgba(120,116,112,.92)", "rgba(70,66,64,0)");
  const dropTex = softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const flameTex = flameTexture();

  const woodDark = protoMat(0x5d3a1e, 0.8);
  const woodMid = protoMat(0x7a4e28, 0.78);
  const woodLight = protoMat(0x9a6a3a, 0.75);
  M = {
    floor: new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.6 }),
    wall: new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.92 }),
    ceil: protoMat(0xe6ded0, 0.9),
    cab: woodDark,
    cabFace: woodMid,
    counter: woodLight,
    tile: protoMat(0x8a7a63, 0.7),
    steel: protoMat(0xb9bec6, 0.32, 0.55),
    steelDark: protoMat(0x565d66, 0.42, 0.5),
    black: protoMat(0x141518, 0.5, 0.3),
    glassDark: protoMat(0x9fc4e8, 0.15, 0.3),
    red: protoMat(0xc81e1e, 0.32, 0.25),
    redDark: protoMat(0x8f1210, 0.4, 0.2),
    brass: protoMat(0xc9a24d, 0.32, 0.6),
    rubber: protoMat(0x1b1c1e, 0.85),
    white: protoMat(0xf2efe9, 0.5),
    olive: protoMat(0x2e4023, 0.25, 0.1),
    amber: protoMat(0x5c3a14, 0.25, 0.1),
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, shadow = true) =>
    protoBox(w, h, d, material, x, y, z, parent, shadow);
  const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene, seg = 28) =>
    protoCyl(rt, rb, h, material, x, y, z, parent, seg);
  const sign = (lines: string[], bg: string, w: number, h: number, x: number, y: number, z: number, rotY = 0, fg = "#ffffff") => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: plateTexture(lines, bg, fg, 768, Math.max(160, Math.round(768 * h / w))) }),
    );
    mesh.rotation.y = rotY;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };

  const FIRE_POS = new THREE.Vector3(3.5, 0.32, -4.92);

  const hemiLight = new THREE.HemisphereLight(0xfff1dd, 0x3a2c1c, 0.85);
  scene.add(hemiLight);
  const ceilLight = new THREE.DirectionalLight(0xfff2dd, 1.15);
  ceilLight.position.set(-3, 6, 3);
  ceilLight.castShadow = true;
  ceilLight.shadow.mapSize.set(1024, 1024);
  ceilLight.shadow.camera.left = -9;
  ceilLight.shadow.camera.right = 9;
  ceilLight.shadow.camera.top = 9;
  ceilLight.shadow.camera.bottom = -9;
  ceilLight.shadow.bias = -0.0004;
  scene.add(ceilLight);
  const fillLight = new THREE.DirectionalLight(0xdfeaff, 0.4);
  fillLight.position.set(4, 4, 5);
  scene.add(fillLight);
  const fireLight = new THREE.PointLight(0xff7a1e, 30, 11, 1.8);
  fireLight.position.set(FIRE_POS.x, 1.4, FIRE_POS.z + 0.7);
  scene.add(fireLight);
  const fireLight2 = new THREE.PointLight(0xffa63e, 12, 7, 1.8);
  fireLight2.position.set(FIRE_POS.x - 0.5, 0.9, FIRE_POS.z + 0.9);
  scene.add(fireLight2);

  // ── Hall shell + lobby (main exit) + corridor + side-exit strip ──
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 13.9), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0.7, 0, 0.75);
  floor.receiveShadow = true;
  scene.add(floor);
  // Carpet aisle runner (south-north) + reading-area rug
  const rug = (w: number, d: number, x: number, z: number, color: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), protoMat(color, 0.95));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  rug(2.0, 9.6, -1.6, 0.6, 0x6d1f24);
  rug(6.4, 3.4, -1.2, -0.5, 0x33455c);
  rug(3.4, 1.7, -4.6, 6.55, 0x1e5c3a); // main-exit lobby
  rug(4.6, 1.7, 3.9, 6.55, 0x5c4a33); // corridor
  rug(1.3, 3.0, 7.1, 1.6, 0x1e5c3a); // side-exit strip
  // North + west walls (solid), ceiling
  box(13, 3.7, 0.2, M.wall, 0, 1.85, -6.05, scene, false);
  box(0.2, 3.7, 11.9, M.wall, -6.45, 1.85, -0.15, scene, false);
  box(14.6, 0.18, 13.9, M.ceil, 0.7, 3.78, 0.75, scene, false);
  // South wall with gaps: main exit x[-5.2,-4.0], archive door x[2.7,3.7]
  box(1.25, 3.7, 0.2, M.wall, -5.82, 1.85, 5.72, scene, false);
  box(6.7, 3.7, 0.2, M.wall, -0.65, 1.85, 5.72, scene, false);
  box(2.75, 3.7, 0.2, M.wall, 5.07, 1.85, 5.72, scene, false);
  box(1.2, 1.35, 0.2, M.wall, -4.6, 3.02, 5.72, scene, false); // lintel main
  box(1.0, 1.45, 0.2, M.wall, 3.2, 2.97, 5.72, scene, false); // lintel door
  // East wall with side-exit gap z[1.0,2.2]
  box(0.2, 3.7, 7.1, M.wall, 6.45, 1.85, -2.5, scene, false);
  box(0.2, 3.7, 3.55, M.wall, 6.45, 1.85, 3.92, scene, false);
  box(0.2, 1.35, 1.2, M.wall, 6.45, 3.02, 1.6, scene, false);
  // Outer walls: lobby/corridor south, side strip east + caps
  box(13, 3.7, 0.2, M.wall, 0, 1.85, 7.55, scene, false);
  box(0.2, 3.7, 1.85, M.wall, -6.45, 1.85, 6.62, scene, false);
  box(0.2, 3.7, 3.4, M.wall, 7.85, 1.85, 1.6, scene, false);
  box(1.5, 3.7, 0.2, M.wall, 7.12, 1.85, -0.05, scene, false);
  box(1.5, 3.7, 0.2, M.wall, 7.12, 1.85, 3.28, scene, false);
  // Blocked middle-south void walls (behind extinguisher wall)
  box(0.2, 3.7, 1.85, M.wall, -2.55, 1.85, 6.62, scene, false);
  box(0.2, 3.7, 1.85, M.wall, 1.45, 1.85, 6.62, scene, false);
  // Wood wainscot band + ceiling beams + hanging lamps
  box(12.9, 0.9, 0.05, woodMid, 0, 0.45, -5.93, scene, false);
  box(0.05, 0.9, 11.7, woodMid, -6.33, 0.45, -0.15, scene, false);
  for (const bz of [-4.4, -1.6, 1.2, 4.0]) {
    box(12.8, 0.22, 0.3, woodDark, 0, 3.58, bz, scene, false);
    for (const lx of [-4, 0, 4]) {
      cyl(0.02, 0.02, 0.45, M.black, lx, 3.35, bz, scene, 8);
      const shade = cyl(0.09, 0.24, 0.2, protoMat(0x1e5c3a, 0.5, 0.3), lx, 3.08, bz, scene, 20);
      shade.castShadow = false;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe9b8 }));
      bulb.position.set(lx, 2.98, bz);
      scene.add(bulb);
    }
  }
  sign(
    ["قاعة الأرشيف العامة", "PUBLIC ARCHIVE HALL", "الأرشيف • ARCHIVE — هدوء من فضلكم • QUIET PLEASE"],
    "#3a2a16", 4.4, 1.05, -1.4, 2.95, -5.92,
  );

  // ── Windows (north + west): daylight glass, breakable temptation ──
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const addWindow = (x: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, 2.35, z);
    g.rotation.y = rotY;
    scene.add(g);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfe0f2, roughness: 0.12, metalness: 0.25,
      emissive: 0x8fb8d8, emissiveIntensity: 0.55,
    });
    windowMats.push(glassMat);
    const glass = box(1.7, 1.9, 0.05, glassMat, 0, 0, 0, g, false);
    glass.castShadow = false;
    box(1.86, 0.1, 0.09, woodDark, 0, 1.0, 0.02, g, false);
    box(1.86, 0.1, 0.09, woodDark, 0, -1.0, 0.02, g, false);
    box(0.1, 2.05, 0.09, woodDark, -0.9, 0, 0.02, g, false);
    box(0.1, 2.05, 0.09, woodDark, 0.9, 0, 0.02, g, false);
    box(0.06, 1.9, 0.07, woodDark, 0, 0, 0.03, g, false);
    box(1.7, 0.06, 0.07, woodDark, 0, 0, 0.03, g, false);
    return g;
  };
  addWindow(-4.6, -5.94, 0);
  addWindow(-1.6, -5.94, 0);
  addWindow(1.2, -5.94, 0);
  addWindow(-6.34, 0.6, Math.PI / 2);
  addWindow(-6.34, 3.4, Math.PI / 2);
  sign(["لا تكسر النوافذ", "DO NOT BREAK WINDOWS", "الهواء يغذي الحريق • AIR FEEDS THE FIRE"], "#8f1210", 1.5, 0.72, -1.6, 1.05, -5.92);

  // ── Wooden archive shelves + file boxes ──
  const fileColors = [0xc8a165, 0xb7c9a8, 0x9db8d2, 0xd8c9a8, 0xc47a5a, 0x8a9a7a, 0xe0d6c2, 0xa85a4a];
  const shelfUnit = (cx: number, cz: number, w: number, rotY = 0, burning = false) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    scene.add(g);
    box(0.08, 2.5, 0.55, woodDark, -w / 2, 1.25, 0, g);
    box(0.08, 2.5, 0.55, woodDark, w / 2, 1.25, 0, g);
    box(w + 0.1, 0.09, 0.6, woodDark, 0, 2.52, 0, g);
    box(w, 2.5, 0.05, woodMid, 0, 1.25, -0.26, g, false);
    for (let level = 0; level < 4; level += 1) {
      const y = 0.18 + level * 0.58;
      box(w, 0.06, 0.55, woodMid, 0, y, 0, g, false);
      let x = -w / 2 + 0.14;
      while (x < w / 2 - 0.16) {
        const bw = 0.16 + rnd() * 0.2;
        const bh = 0.34 + rnd() * 0.16;
        const charred = burning && level === 0 && rnd() < 0.75;
        const fileBox = box(
          bw, bh, 0.42,
          protoMat(charred ? 0x1c130c : fileColors[Math.floor(rnd() * fileColors.length)], 0.9),
          x + bw / 2, y + 0.03 + bh / 2, 0.02, g, false,
        );
        if (rnd() < 0.5) {
          box(bw * 0.7, 0.09, 0.02, M.white, x + bw / 2, y + 0.03 + bh * 0.62, 0.24, g, false);
        }
        void fileBox;
        x += bw + 0.025 + (rnd() < 0.14 ? 0.16 : 0);
      }
    }
    if (burning) {
      box(w * 0.8, 0.85, 0.06, protoMat(0x140d08, 0.98), 0, 0.55, 0.3, g, false); // scorch
    }
    return g;
  };
  shelfUnit(-3.4, -5.55, 2.6);
  shelfUnit(-0.5, -5.55, 2.6);
  shelfUnit(2.2, -5.55, 1.7);
  shelfUnit(3.9, -5.55, 1.9, 0, true); // burning shelf (fire only here + bin)
  shelfUnit(5.75, -5.55, 1.5);
  shelfUnit(-2.9, -3.55, 3.2);
  shelfUnit(0.9, -3.55, 2.2);
  shelfUnit(6.05, -3.4, 3.4, -Math.PI / 2);
  sign(["أرشيف الوثائق", "DOCUMENT ARCHIVE", "ملفات • FILES"], "#3a2a16", 1.5, 0.62, -0.5, 2.82, -5.9);
  sign(["وثائق مهمة", "IMPORTANT DOCUMENTS"], "#5b3a1a", 1.15, 0.44, 5.75, 2.82, -5.9);

  // Waste bin (fire source) at the burning shelf + scattered papers
  const bin = cyl(0.21, 0.16, 0.52, protoMat(0x3c4148, 0.5, 0.5), FIRE_POS.x, 0.26, -4.78, scene, 20);
  bin.castShadow = true;
  cyl(0.22, 0.22, 0.05, protoMat(0x14100c, 0.95), FIRE_POS.x, 0.53, -4.78, scene, 20);
  for (let i = 0; i < 14; i += 1) {
    const paper = box(0.3, 0.012, 0.42, M.white, 2.4 + rnd() * 2.6, 0.02 + rnd() * 0.02, -4.6 + rnd() * 1.1, scene, false);
    paper.rotation.y = rnd() * Math.PI;
    paper.castShadow = false;
  }

  // ── Reading tables + chairs + lamps + books ──
  const table = (cx: number, cz: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    scene.add(g);
    box(2.2, 0.08, 1.05, woodLight, 0, 0.76, 0, g);
    for (const [lx, lz] of [[-1.0, -0.42], [1.0, -0.42], [-1.0, 0.42], [1.0, 0.42]] as const) {
      box(0.09, 0.76, 0.09, woodDark, lx, 0.38, lz, g);
    }
    box(2.0, 0.18, 0.06, woodMid, 0, 0.62, -0.44, g, false);
    box(2.0, 0.18, 0.06, woodMid, 0, 0.62, 0.44, g, false);
    for (const sx of [-0.7, 0, 0.7]) {
      for (const sz of [-0.78, 0.78]) {
        box(0.46, 0.06, 0.44, woodMid, sx, 0.46, sz, g);
        box(0.46, 0.55, 0.06, woodMid, sx, 0.78, sz + (sz > 0 ? 0.22 : -0.22), g, false);
        for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]] as const) {
          box(0.05, 0.46, 0.05, woodDark, sx + lx, 0.23, sz + lz, g, false);
        }
      }
    }
    // Reading lamps + open books + file boxes on top
    for (const lx of [-0.75, 0.75]) {
      cyl(0.09, 0.11, 0.04, M.brass, lx, 0.82, 0, g, 14);
      cyl(0.018, 0.018, 0.34, M.brass, lx, 1.0, 0, g, 8);
      cyl(0.06, 0.15, 0.14, protoMat(0x1e5c3a, 0.5, 0.3), lx, 1.2, 0, g, 16);
    }
    for (let i = 0; i < 5; i += 1) {
      const bk = box(0.34, 0.045, 0.46, protoMat(fileColors[Math.floor(rnd() * fileColors.length)], 0.85),
        -0.9 + rnd() * 1.8, 0.83, -0.3 + rnd() * 0.6, g, false);
      bk.rotation.y = (rnd() - 0.5) * 0.7;
    }
    return g;
  };
  table(-3.4, -0.6);
  table(-0.6, -0.6); // child hides under this one
  table(2.3, 1.0, 0.12);
  // Clerk's desk / counter east
  box(1.9, 0.09, 0.85, woodLight, 4.7, 0.98, -1.9);
  box(1.8, 0.92, 0.75, woodMid, 4.7, 0.49, -1.9);
  box(0.55, 0.4, 0.45, protoMat(0xc8a165, 0.9), 4.25, 1.23, -1.9, scene, false);
  box(0.5, 0.34, 0.42, protoMat(0x9db8d2, 0.9), 5.15, 1.2, -1.85, scene, false);
  sign(["مكتب الأرشيف", "ARCHIVE DESK"], "#3a2a16", 1.25, 0.46, 4.7, 1.85, -2.36);
  // Side reading room (NW alcove) — sweep point
  box(0.14, 3.0, 1.9, M.wall, -4.85, 1.5, -5.0, scene, false);
  box(1.6, 3.0, 0.14, M.wall, -5.65, 1.5, -4.08, scene, false);
  sign(["غرفة قراءة جانبية", "SIDE READING ROOM"], "#33455c", 1.35, 0.5, -5.65, 2.45, -4.0);
  table(-5.65, -5.15);
  // Plants, clock, fire-action notice, posters
  for (const [px, pz] of [[-6.0, 4.9], [6.0, 4.9], [-6.0, -1.2]] as const) {
    cyl(0.26, 0.2, 0.45, protoMat(0x8a4a2a, 0.85), px, 0.23, pz, scene, 16);
    const foliage = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), protoMat(0x2e6b3a, 0.9));
    foliage.position.set(px, 0.95, pz);
    foliage.scale.y = 1.25;
    foliage.castShadow = true;
    scene.add(foliage);
  }
  const clockFace = cyl(0.34, 0.34, 0.06, M.white, -4.6, 3.05, 5.6, scene, 28);
  clockFace.rotation.x = Math.PI / 2;
  sign(
    ["عند الحريق: أنذر • أخلِ • أغلق الأبواب • اتصل بالإطفاء", "IN FIRE: ALARM • EVACUATE • CLOSE DOORS • CALL FIRE SERVICE", "لا تستخدم المصعد • NO LIFT IN FIRE"],
    "#8f1210", 2.5, 0.95, 0.9, 2.5, 5.6, Math.PI,
  );

  // ── Main exit (south-west, double doors open to lobby) ──
  const exitSignMesh = (x: number, y: number, z: number, rotY: number, lines: string[]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.52),
      new THREE.MeshStandardMaterial({
        map: plateTexture(lines, "#0a7a3d", "#ffffff", 768, 300),
        emissive: 0x0a7a3d, emissiveIntensity: 0.45, roughness: 0.5,
      }),
    );
    mesh.rotation.y = rotY;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  for (const dx of [-5.55, -3.65]) {
    const doorLeaf = box(0.06, 2.3, 0.95, protoMat(0x2e5d43, 0.55, 0.25), dx, 1.15, 6.05);
    doorLeaf.rotation.y = dx < -4.6 ? 0.5 : -0.5;
    box(0.04, 0.7, 0.5, M.glassDark, dx, 1.55, 6.05, scene, false).rotation.y = doorLeaf.rotation.y;
  }
  exitSignMesh(-4.6, 2.62, 5.58, Math.PI, ["مخرج رئيسي", "MAIN EXIT →"]);
  sign(["نقطة تجمع خارجية", "ASSEMBLY POINT OUTSIDE"], "#14532d", 1.6, 0.55, -4.6, 2.5, 7.42, Math.PI);
  // "Cut off" sign, hidden until smoke cuts the main exit
  const mainCutSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.85),
    new THREE.MeshBasicMaterial({
      map: plateTexture(
        ["⚠ المخرج الرئيسي مقطوع بالدخان", "MAIN EXIT CUT OFF BY SMOKE", "استخدم مخرج الطوارئ الجانبي • USE SIDE EMERGENCY EXIT"],
        "#8f1210", "#ffffff", 900, 420,
      ),
    }),
  );
  mainCutSign.rotation.y = Math.PI;
  mainCutSign.position.set(-4.6, 1.75, 5.52);
  mainCutSign.visible = false;
  scene.add(mainCutSign);

  // ── Side emergency exit (east, step-free) ──
  const sideLeaf = box(0.95, 2.3, 0.06, protoMat(0x2e5d43, 0.55, 0.25), 6.75, 1.15, 2.45);
  sideLeaf.rotation.y = -0.7;
  exitSignMesh(6.32, 2.62, 1.6, -Math.PI / 2, ["مخرج طوارئ", "EMERGENCY EXIT →"]);
  sign(
    ["مخرج بلا درج ♿", "STEP-FREE EXIT ♿", "مناسب للكراسي المتحركة • WHEELCHAIR ACCESSIBLE"],
    "#14532d", 1.55, 0.78, 6.32, 1.55, 3.05, -Math.PI / 2,
  );
  // Ramp wedge visual in the side strip
  const ramp = box(1.25, 0.07, 1.15, protoMat(0x9a958c, 0.85), 7.05, 0.035, 1.6, scene, false);
  ramp.rotation.z = 0.045;
  sign(["نقطة تجمع", "ASSEMBLY POINT"], "#14532d", 1.25, 0.5, 7.72, 2.4, 1.6, -Math.PI / 2);

  // ── Lift (west wall, forbidden) ──
  box(0.18, 2.6, 1.9, M.steelDark, -6.3, 1.3, -2.2);
  box(0.06, 2.25, 0.78, M.steel, -6.18, 1.13, -2.6, scene, false);
  box(0.06, 2.25, 0.78, M.steel, -6.18, 1.13, -1.8, scene, false);
  box(0.05, 2.25, 0.045, M.black, -6.16, 1.13, -2.2, scene, false);
  const liftLight = new THREE.MeshBasicMaterial({ color: 0xffb03a });
  liftLight.userData.base = 0xffb03a;
  const liftLamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), liftLight);
  liftLamp.position.set(-6.14, 2.42, -2.2);
  scene.add(liftLamp);
  sign(
    ["المصعد", "LIFT", "⚠ لا تستخدم المصعد عند الحريق", "NO LIFT IN FIRE"],
    "#8f1210", 1.45, 0.95, -6.3, 3.05, -2.2, Math.PI / 2,
  );
  cyl(0.035, 0.035, 0.05, M.steel, -6.14, 1.15, -1.25, scene, 12).rotation.z = Math.PI / 2;

  // ── Archive fire door to corridor (clickable open/close) ──
  const archiveDoor = new THREE.Group();
  archiveDoor.position.set(2.72, 0, 5.72); // hinge at west jamb
  scene.add(archiveDoor);
  const doorPanel = box(0.96, 2.25, 0.07, protoMat(0x7a3a1c, 0.6, 0.15), 0.48, 1.13, 0, archiveDoor);
  box(0.34, 0.55, 0.03, M.glassDark, 0.48, 1.6, -0.045, archiveDoor, false);
  box(0.34, 0.55, 0.03, M.glassDark, 0.48, 1.6, 0.045, archiveDoor, false);
  const doorBar = cyl(0.022, 0.022, 0.8, M.steel, 0.48, 1.02, -0.09, archiveDoor, 12);
  doorBar.rotation.z = Math.PI / 2;
  const doorBar2 = cyl(0.022, 0.022, 0.8, M.steel, 0.48, 1.02, 0.09, archiveDoor, 12);
  doorBar2.rotation.z = Math.PI / 2;
  sign(["باب الأرشيف — باب حريق", "ARCHIVE FIRE DOOR", "أغلقه بعد الخروج لحصر الدخان", "CLOSE AFTER EXITING TO CONTAIN SMOKE"],
    "#8a6100", 1.7, 0.85, 3.2, 2.72, 5.58, Math.PI);
  archiveDoor.rotation.y = -1.15; // starts open (evacuation in progress)
  void doorPanel;
  // Corridor: phone/report point + exit door at its south end
  box(1.1, 2.3, 0.09, protoMat(0x2e5d43, 0.55, 0.25), 5.6, 1.15, 7.42, scene, false);
  exitSignMesh(5.6, 2.62, 7.38, Math.PI, ["مخرج", "EXIT →"]);
  sign(["الممر", "CORRIDOR", "إلى الدرج • TO STAIRS"], "#33455c", 1.3, 0.62, 2.1, 2.5, 7.42, Math.PI);
  const phoneUnit = (x: number, z: number, rotY: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    box(0.5, 0.72, 0.14, protoMat(0x8f1210, 0.5, 0.25), 0, 1.42, 0, g);
    box(0.36, 0.26, 0.04, M.black, 0, 1.6, -0.08, g, false);
    box(0.1, 0.34, 0.07, M.black, 0.33, 1.4, -0.04, g, false);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x2eff6a });
    lampMat.userData.base = 0x2eff6a;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), lampMat);
    lamp.position.set(-0.16, 1.86, -0.06);
    g.add(lamp);
    return lampMat;
  };
  const indicatorMats: THREE.MeshBasicMaterial[] = [liftLight];
  indicatorMats.push(phoneUnit(4.55, 7.4, Math.PI));
  sign(["هاتف الطوارئ / نقطة البلاغ", "EMERGENCY PHONE / REPORT POINT", "اتصل بالإطفاء • CALL FIRE SERVICE"],
    "#8f1210", 1.6, 0.8, 4.55, 2.42, 7.42, Math.PI);
  indicatorMats.push(phoneUnit(7.72, 2.85, -Math.PI / 2));
  sign(["هاتف الطوارئ", "EMERGENCY PHONE", "اتصل بالإطفاء • CALL FIRE SERVICE"],
    "#8f1210", 1.35, 0.72, 7.72, 2.42, 2.85, -Math.PI / 2);

  // ── Alarm call point (south wall by main exit) ──
  const alarmMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45 });
  box(0.26, 0.36, 0.08, alarmMat, -3.35, 1.42, 5.58);
  box(0.14, 0.14, 0.03, M.white, -3.35, 1.48, 5.53, scene, false);
  box(0.16, 0.05, 0.03, M.black, -3.35, 1.32, 5.53, scene, false);
  sign(["نقطة إنذار الحريق", "FIRE ALARM", "اضغط هنا • PRESS"], "#8f1210", 0.78, 0.5, -3.35, 2.02, 5.58, Math.PI);
  const sounder = cyl(0.09, 0.1, 0.05, M.red, -3.35, 2.45, 5.55, scene, 24);
  sounder.rotation.x = Math.PI / 2;

  // ── Extinguisher choice point (south wall by the main exit) ──
  const unitSpecs: Array<{ type: ExtinguisherVariant; x: number; signAr: string; signEn: string; bg: string }> = [
    { type: "WATER", x: -2.5, signAr: "ماء", signEn: "WATER — CLASS A", bg: "#8f1210" },
    { type: "DRY_POWDER_ABC", x: -1.75, signAr: "بودرة جافة ABC", signEn: "DRY POWDER ABC", bg: "#1d4ed8" },
    { type: "CO2", x: -1.0, signAr: "CO₂ ثاني أكسيد الكربون", signEn: "CO₂ — ELECTRICAL", bg: "#111111" },
    { type: "WET_CHEMICAL", x: -0.25, signAr: "كيميائية رطبة K", signEn: "WET CHEMICAL — CLASS K", bg: "#7a4a12" },
  ];
  const extUnits: SceneRefs["extUnits"] = [];
  for (const spec of unitSpecs) {
    const pos = new THREE.Vector3(spec.x, 0.82, 5.28);
    box(0.24, 0.62, 0.045, M.steelDark, spec.x, 1.14, 5.56);
    box(0.26, 0.035, 0.26, M.steelDark, spec.x, 0.8, 5.42);
    box(0.055, 0.04, 0.24, M.steelDark, spec.x, 1.34, 5.44);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.014, 10, 36), M.black);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(spec.x, 1.22, pos.z);
    strap.castShadow = true;
    scene.add(strap);
    const group = buildExtinguisher(1.05, spec.type);
    group.position.copy(pos);
    group.rotation.y = Math.PI;
    scene.add(group);
    group.add(hoseMesh([
      new THREE.Vector3(0.05, 0.63, 0), new THREE.Vector3(0.17, 0.55, 0.05),
      new THREE.Vector3(0.19, 0.3, 0.1), new THREE.Vector3(0.15, 0.12, 0.14),
    ], 0.015));
    const wallNozzle = nozzleMesh();
    wallNozzle.position.set(0.15, 0.06, 0.15);
    wallNozzle.rotation.z = 0.5;
    if (spec.type === "CO2") wallNozzle.scale.setScalar(1.5);
    group.add(wallNozzle);
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.37, 40),
      new THREE.MeshBasicMaterial({ color: 0xffcf4d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(spec.x, 0.02, pos.z - 0.34);
    scene.add(marker);
    sign([spec.signAr, spec.signEn], spec.bg, 0.68, 0.38, spec.x, 1.95, 5.58, Math.PI);
    extUnits.push({ type: spec.type, group, pos, marker, rotY: Math.PI });
  }
  sign(["نقطة الطفايات", "EXTINGUISHER POINT"], "#8f1210", 1.6, 0.36, -1.38, 2.45, 5.58, Math.PI);

  // ── People: animated public with roles ──
  const buildPerson = (
    id: string, ar: string, en: string,
    role: ArchivePerson["role"],
    x: number, z: number,
    opts: {
      top: number; trousers: number; skin: number; hair: number;
      scarf?: number; scale?: number; labelY?: number; labelScale?: number;
      dress?: number; tie?: number; beard?: boolean; child?: boolean; shoes?: number;
    },
    outSlot: THREE.Vector3, speed: number,
  ): ArchivePerson => {
    const figure = buildRealisticHuman({
      top: opts.top, trousers: opts.trousers, skin: opts.skin, hair: opts.hair,
      scarf: opts.scarf, dress: opts.dress, tie: opts.tie,
      beard: opts.beard, child: opts.child, shoes: opts.shoes,
    });
    const g = figure.group;
    g.position.set(x, 0, z);
    const sc = opts.scale ?? 1;
    g.scale.setScalar(sc);
    scene.add(g);
    const { legL, legR, shinL, shinR, armL, armR, forearmL, forearmR, upperBody } = figure;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: plateTexture([ar, en], "#2a1c10", "#ffffff", 512, 192),
      transparent: true, depthWrite: false,
    }));
    label.scale.set(0.72 * (opts.labelScale ?? 1), 0.27 * (opts.labelScale ?? 1), 1);
    label.position.set(0, (opts.labelY ?? 2.14) / sc, 0);
    label.renderOrder = 16;
    g.add(label);
    return {
      id, ar, en, role, group: g, legL, legR, shinL, shinR, armL, armR, forearmL, forearmR, upperBody, wheels: [],
      state: "idle", directed: false, out: false, hazardEmitted: false,
      phase: 0, speed, walkPhase: rnd() * Math.PI * 2, baseX: x, baseZ: z,
      route: [], routeIdx: 0, dest: "main", outSlot, pauseUntil: 0,
      stuckX: x, stuckZ: z, stuckSince: 0,
    };
  };

  const mainSlot = (i: number) => new THREE.Vector3(-5.3 + (i % 4) * 0.52, 0, 6.45 + Math.floor(i / 4) * 0.55);
  const sideSlot = (i: number) => new THREE.Vector3(6.95 + (i % 2) * 0.5, 0, 0.62 + Math.floor(i / 2) * 0.52);

  // Wheelchair visitor: seated figure + wheelchair with rotating wheels
  const wheelchairPerson = (() => {
    const p = buildPerson(
      "WHEELCHAIR_VISITOR", "زائرة على كرسي متحرك", "WHEELCHAIR VISITOR", "wheelchair",
      1.15, 2.05,
      { top: 0x7a3a6b, trousers: 0x2b3440, skin: 0xc98d64, hair: 0x2a1c10, scarf: 0xe8e0d0, dress: 0x6d335f, labelY: 1.72, labelScale: 0.9 },
      new THREE.Vector3(7.2, 0, 2.62), 1.05,
    );
    const g = p.group;
    // Seat the figure: upper body lowers as one piece, thighs forward,
    // shins back down so the shoes rest on the footrest.
    p.upperBody.position.y -= 0.42;
    for (const [leg, shin] of [[p.legL, p.shinL], [p.legR, p.shinR]] as const) {
      leg.position.y = 0.52;
      leg.rotation.x = -1.32; // thighs forward
      shin.rotation.x = 1.22; // shins down to the footrest
    }
    poseWaveAndChest(p); // one bent arm waving for help, other to chest
    // Wheelchair frame
    const frame = new THREE.Group();
    g.add(frame);
    box(0.52, 0.07, 0.5, protoMat(0x2b3440, 0.7), 0, 0.5, -0.02, frame); // seat
    box(0.52, 0.55, 0.07, protoMat(0x2b3440, 0.7), 0, 0.82, -0.28, frame); // backrest
    box(0.07, 0.05, 0.45, M.black, -0.31, 0.72, 0, frame, false); // armrests
    box(0.07, 0.05, 0.45, M.black, 0.31, 0.72, 0, frame, false);
    box(0.4, 0.04, 0.22, M.steelDark, 0, 0.14, 0.38, frame, false); // footrest
    cyl(0.02, 0.02, 0.5, M.steel, -0.24, 0.35, 0.3, frame, 8).rotation.x = 0.5;
    cyl(0.02, 0.02, 0.5, M.steel, 0.24, 0.35, 0.3, frame, 8).rotation.x = 0.5;
    box(0.34, 0.05, 0.06, M.black, 0, 1.12, -0.34, frame, false); // push handles bar
    const makeWheel = (x: number, z: number, r: number) => {
      const wheel = new THREE.Group();
      wheel.position.set(x, r, z);
      frame.add(wheel);
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 10, 30), M.rubber);
      tyre.rotation.y = Math.PI / 2;
      tyre.castShadow = true;
      wheel.add(tyre);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.82, 0.012, 8, 26), M.steel);
      rim.rotation.y = Math.PI / 2;
      wheel.add(rim);
      for (let i = 0; i < 3; i += 1) {
        const spoke = box(0.02, r * 1.9, 0.02, M.steel, 0, 0, 0, wheel, false);
        spoke.rotation.x = (i / 3) * Math.PI;
      }
      cyl(0.045, 0.045, 0.07, M.steelDark, 0, 0, 0, wheel, 12).rotation.z = Math.PI / 2;
      return wheel;
    };
    p.wheels = [
      makeWheel(-0.34, -0.08, 0.31),
      makeWheel(0.34, -0.08, 0.31),
      makeWheel(-0.24, 0.42, 0.09),
      makeWheel(0.24, 0.42, 0.09),
    ];
    // Bag on her lap
    box(0.34, 0.26, 0.14, protoMat(0x8a4a2a, 0.85), 0, 0.72, 0.16, frame, false);
    p.group.rotation.y = -2.6; // facing the tables / fire side
    return p;
  })();

  const child = buildPerson(
    "CHILD", "طفل مختبئ", "HIDDEN CHILD", "child",
    -0.6, -0.55,
    { top: 0xf2c41c, trousers: 0x2456a6, skin: 0xd8a878, hair: 0x2a1c10, scale: 0.62, child: true, shoes: 0xc0392b, labelY: 1.35 },
    sideSlot(8), 1.5,
  );
  // Crouched under the reading table, peeking out, arms reaching forward
  child.group.position.y = 0;
  child.legL.rotation.x = -2.2;
  child.legR.rotation.x = -2.2;
  child.group.rotation.x = 0.35;
  poseReaching(child); // arms reaching forward, calling for his mother
  const childCallout = new THREE.Sprite(new THREE.SpriteMaterial({
    map: plateTexture(["ماما! 😢", "MAMA!"], "#8f1210", "#ffffff", 384, 192),
    transparent: true, depthWrite: false,
  }));
  childCallout.scale.set(0.66, 0.33, 1);
  childCallout.position.set(-0.6, 1.45, -0.55);
  childCallout.renderOrder = 17;
  scene.add(childCallout);

  // Mother stands in the centre aisle south of the reading tables,
  // 2.7 m from spawn and ~11° off the opening view axis — inside
  // even the narrow portrait frame (half-HFOV ≈26°). She used to
  // spawn beside the entrance wall, ~107° off-axis — effectively
  // invisible (owner report 2026-12-20: «الأم في إخلاء ماطلعت»).
  // Red dress, oversized «أم الطفل / MOTHER» label + pulsing
  // callout, one arm waving, turning between the trainee and the hall;
  // then she pushes back toward the child's table unless stopped
  // and reunited. Routes/scoring unchanged.
  const mother = buildPerson(
    "MOTHER", "أم الطفل", "MOTHER", "mother",
    0.35, 1.95,
    { top: 0xc0392b, trousers: 0x2b3440, skin: 0xc98d64, hair: 0x2a1c10, scarf: 0x33455c, dress: 0xa93226, labelScale: 1.05, labelY: 2.24 },
    mainSlot(7), 1.55,
  );
  mother.group.rotation.y = 0.7; // turned to the trainee, shouting for help
  poseWaveAndChest(mother); // one bent arm waving, other hand to chest
  const motherCallout = new THREE.Sprite(new THREE.SpriteMaterial({
    map: plateTexture(["طفلي! 😢", "MY CHILD!"], "#8f1210", "#ffffff", 384, 192),
    transparent: true, depthWrite: false,
  }));
  motherCallout.scale.set(0.56, 0.28, 1);
  motherCallout.position.set(0, 2.64, 0);
  motherCallout.renderOrder = 17;
  mother.group.add(motherCallout);

  const clerk = buildPerson(
    "ARCHIVE_CLERK", "موظف الأرشيف", "ARCHIVE CLERK", "clerk",
    4.55, -0.85,
    { top: 0xe8e4da, trousers: 0x3a3f47, skin: 0x8a5a3b, hair: 0x1c130c, tie: 0x7a1f2b, beard: true },
    mainSlot(6), 1.6,
  );
  clerk.group.rotation.y = Math.PI; // facing the shelves/fire
  // Document box carried in both arms
  const docBox = box(0.46, 0.34, 0.36, protoMat(0xc8a165, 0.9), 0, 1.12, 0.34, clerk.group, false);
  box(0.34, 0.1, 0.02, M.white, 0, 1.16, 0.53, clerk.group, false);
  void docBox;
  poseCarryingBox(clerk); // forearms under the document box

  const filming = buildPerson(
    "FILMING_VISITOR", "زائر يصوّر", "FILMING VISITOR", "filming",
    -1.6, 2.55,
    { top: 0x1d4ed8, trousers: 0x22252b, skin: 0xd8a878, hair: 0x1c130c, shoes: 0xe8e4da },
    mainSlot(5), 1.6,
  );
  filming.group.rotation.y = Math.PI + 0.25; // phone toward the fire, blocking aisle
  poseFilmingPhone(filming); // phone at eye level, elbows bent
  const phone = box(0.085, 0.165, 0.022, M.black, 0.17, 1.56, 0.52, filming.group, false);
  phone.rotation.x = -0.18;
  const phoneScreen = box(0.07, 0.145, 0.01, new THREE.MeshBasicMaterial({ color: 0xffd9a8 }), 0.17, 1.56, 0.5, filming.group, false);
  phoneScreen.rotation.x = -0.18;

  const liftVisitor = buildPerson(
    "LIFT_VISITOR", "زائر متجه للمصعد", "VISITOR → LIFT", "lift",
    -3.9, 1.35,
    { top: 0x2e6b46, trousers: 0x5c4a33, skin: 0x6b4429, hair: 0x1c130c, beard: true },
    mainSlot(4), 1.6,
  );
  liftVisitor.group.rotation.y = -Math.PI / 2; // toward the lift (west)
  box(0.28, 0.4, 0.15, protoMat(0x7c2d12, 0.85), -0.33, 0.92, 0, liftVisitor.group, false); // bag

  const visitorA = buildPerson(
    "VISITOR_A", "زائرة أ", "VISITOR A", "ordinary",
    -4.55, -2.55,
    { top: 0xd8e021, trousers: 0x2b3440, skin: 0xc98d64, hair: 0x2a1c10, scarf: 0x9a3a5c, dress: 0xb8c41c },
    mainSlot(0), 1.65,
  );
  visitorA.group.rotation.y = Math.PI;
  const visitorB = buildPerson(
    "VISITOR_B", "زائر ب", "VISITOR B", "ordinary",
    0.85, -2.35,
    { top: 0xe8641c, trousers: 0x2b3440, skin: 0x8a5a3b, hair: 0x1c130c, beard: true },
    mainSlot(1), 1.7,
  );
  visitorB.group.rotation.y = 2.7;
  box(0.28, 0.38, 0.07, protoMat(0x9db8d2, 0.85), 0.3, 0.98, 0.08, visitorB.group, false); // book under arm
  const visitorC = buildPerson(
    "VISITOR_C", "زائرة ج", "VISITOR C", "ordinary",
    4.95, 2.1,
    { top: 0x5b8a72, trousers: 0x3a3f47, skin: 0xd8a878, hair: 0x4a2c14 },
    mainSlot(2), 1.6,
  );
  visitorC.group.rotation.y = -2.9;

  const people: ArchivePerson[] = [
    wheelchairPerson, child, mother, clerk, filming, liftVisitor,
    visitorA, visitorB, visitorC,
  ];

  // ── Fire at the bin / wooden shelf (only fire source) ──
  const flameSprites: THREE.Sprite[] = [];
  const flameData: FlameSpriteData[] = [];
  for (let i = 0; i < 12; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    flameData.push({
      cx: FIRE_POS.x + (rnd() - 0.5) * 1.25,
      cz: FIRE_POS.z + 0.22 + (rnd() - 0.5) * 0.4,
      baseY: i < 4 ? 0.18 : 0.55, w: 0.65 + rnd() * 0.5,
      h: 1.45 + rnd() * 0.95, ph: rnd() * Math.PI * 2, sp: 5 + rnd() * 5,
    });
    sp.renderOrder = 10;
    scene.add(sp);
    flameSprites.push(sp);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.position.set(FIRE_POS.x, 1.15, FIRE_POS.z + 0.4);
  glow.scale.set(2.6, 1.9, 1);
  glow.renderOrder = 9;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow2.position.set(FIRE_POS.x, 0.8, FIRE_POS.z + 0.35);
  glow2.scale.set(1.5, 1.05, 1);
  glow2.renderOrder = 9;
  scene.add(glow2);

  const FP_N = 260;
  const fpGeo = new THREE.BufferGeometry();
  const fpSeed: ParticleSeed[] = [];
  for (let i = 0; i < FP_N; i += 1) {
    fpSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()), h: rnd(), sp: 0.55 + rnd() * 0.8, drift: (rnd() - 0.5) * 0.12, sw: 0 });
  }
  fpGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FP_N * 3), 3));
  const flamePoints = new THREE.Points(fpGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.16, transparent: true, opacity: 0.85, color: 0xffa63e,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  flamePoints.frustumCulled = false;
  flamePoints.renderOrder = 11;
  scene.add(flamePoints);

  const EM_N = 90;
  const emGeo = new THREE.BufferGeometry();
  const emSeed: ParticleSeed[] = [];
  for (let i = 0; i < EM_N; i += 1) {
    emSeed.push({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * 0.5, h: rnd(), sp: 0.25 + rnd() * 0.5, drift: 0, sw: rnd() * 9 });
  }
  emGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EM_N * 3), 3));
  const embers = new THREE.Points(emGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.035, transparent: true, opacity: 0.95, color: 0xffc46b,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  embers.frustumCulled = false;
  embers.renderOrder = 12;
  scene.add(embers);

  const smokeSprites: THREE.Sprite[] = [];
  const smokeData: SmokeSpriteData[] = [];
  for (let i = 0; i < 18; i += 1) {
    const ssp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.4, depthWrite: false, color: 0x9a968f,
    }));
    smokeData.push({ h: rnd(), x: (rnd() - 0.5) * 1.1, z: (rnd() - 0.5) * 0.7, sp: 0.05 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.5 });
    ssp.renderOrder = 13;
    scene.add(ssp);
    smokeSprites.push(ssp);
  }
  // Descending grey smoke layer across the hall ceiling
  const smokeLayer: THREE.Sprite[] = [];
  for (let i = 0; i < 14; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.1, depthWrite: false, color: 0x8f8b85,
    }));
    sp.position.set(-5.4 + (i % 7) * 1.8, 3.35, -4.6 + Math.floor(i / 7) * 4.6 + (i % 3) * 0.8);
    sp.scale.set(3.6, 1.6, 1);
    sp.renderOrder = 13;
    scene.add(sp);
    smokeLayer.push(sp);
  }
  // Dense smoke that will cut the main exit (hidden until the cut)
  const mainSmoke: THREE.Sprite[] = [];
  for (let i = 0; i < 8; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0, depthWrite: false, color: 0x555250,
    }));
    sp.position.set(-4.6 + (rnd() - 0.5) * 1.3, 0.7 + rnd() * 1.9, 5.35 + rnd() * 0.9);
    sp.scale.set(2.2 + rnd() * 1.2, 1.7 + rnd(), 1);
    sp.renderOrder = 14;
    sp.visible = false;
    scene.add(sp);
    mainSmoke.push(sp);
  }
  // Corridor smoke (grows while the archive door stands open)
  const corridorSmoke: THREE.Sprite[] = [];
  for (let i = 0; i < 8; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0, depthWrite: false, color: 0x7d7973,
    }));
    sp.position.set(2.2 + i * 0.55, 2.5 - (i % 3) * 0.55, 6.6 + (rnd() - 0.5) * 0.7);
    sp.scale.set(2.4, 1.5, 1);
    sp.renderOrder = 14;
    scene.add(sp);
    corridorSmoke.push(sp);
  }

  const SP_N = 700;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SP_N * 3);
  for (let i = 0; i < SP_N; i += 1) spPos[i * 3 + 1] = -50;
  spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  const spray = new THREE.Points(spGeo, new THREE.PointsMaterial({
    map: dropTex, size: 0.052, transparent: true, opacity: 0.5, color: 0xf2f8ff,
    depthWrite: false, sizeAttenuation: true,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 14;
  scene.add(spray);

  const blanket = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xffffff, depthWrite: false,
  }));
  blanket.position.set(FIRE_POS.x, 0.85, FIRE_POS.z + 0.4);
  blanket.scale.set(0.7, 0.35, 1);
  blanket.renderOrder = 15;
  scene.add(blanket);
  const blanket2 = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dropTex, transparent: true, opacity: 0, color: 0xf2f8ff, depthWrite: false,
  }));
  blanket2.position.set(FIRE_POS.x + 0.3, 0.6, FIRE_POS.z + 0.55);
  blanket2.scale.set(0.5, 0.25, 1);
  blanket2.renderOrder = 15;
  scene.add(blanket2);

  const viewmodel = buildExtinguisher(1.0, "WATER");
  viewmodel.position.set(-0.44, -0.78, -0.88);
  viewmodel.rotation.set(0.06, 0.5, 0.05);
  viewmodel.visible = false;
  viewmodel.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  const viewNozzle = nozzleMesh();
  viewNozzle.visible = false;

  return {
    scene, hemiLight, ceilLight, fillLight, fireLight, fireLight2,
    flameSprites, flameData, glow, glow2, flamePoints, fpSeed,
    embers, emSeed, smokeSprites, smokeData,
    spray, sprayVel: new Float32Array(SP_N * 3), sprayLife: new Float32Array(SP_N),
    blanket, blanket2,
    wallExtinguisher: extUnits[0].group,
    marker: extUnits[0].marker,
    viewmodel, viewHose: null, viewNozzle,
    valveWheel: archiveDoor,
    valveWheelMat: alarmMat,
    fireBase: FIRE_POS,
    bracketPos: new THREE.Vector3(-2.5, 1.45, 5.28),
    // valvePos = archive fire door (key 4 slot)
    valvePos: new THREE.Vector3(3.2, 1.3, 5.6),
    kind: "archive",
    isChoice: true,
    arcZone: null, // smoke exposure is modelled separately
    sparkOrigin: FIRE_POS.clone(),
    windSock: null,
    bounds: { minX: -6.05, maxX: 7.5, minZ: -5.62, maxZ: 7.18 },
    colliders: [
      [-4.85, -5.95, 6.4, -5.18], // north shelves
      [-4.6, -3.95, -1.2, -3.15], // shelf row A
      [-0.3, -3.95, 2.1, -3.15], // shelf row B
      [5.7, -5.2, 6.4, -1.7], // east shelves
      [-4.65, -1.35, -2.15, 0.15], // reading table 1
      [-1.85, -1.35, 0.65, 0.15], // reading table 2 (child)
      [1.05, 0.25, 3.55, 1.75], // reading table 3
      [3.7, -2.4, 5.7, -1.4], // clerk desk
      [-6.45, -3.3, -5.95, -1.1], // lift
      [-6.45, -6.0, -4.75, -4.0], // side reading room block
      [-2.95, 5.05, 0.2, 5.72], // extinguisher point
      [-6.45, 5.55, -5.25, 5.9], // south wall west of main exit
      [-3.95, 5.55, 2.65, 5.9], // south wall middle
      [3.75, 5.55, 6.45, 5.9], // south wall east of archive door
      [-2.7, 5.9, 1.6, 7.55], // blocked middle-south void
      [6.28, -6.0, 6.62, 0.95], // east wall north of side exit
      [6.28, 2.25, 6.62, 5.72], // east wall south of side exit
      [6.45, -0.2, 7.85, 0.05], // side strip north cap
      [6.45, 3.15, 7.85, 5.72], // side strip south block
    ],
    extUnits,
    smokeLayer,
    shutterPos: new THREE.Vector3(-4.6, 1.3, 5.6), // main exit
    flammablesPos: new THREE.Vector3(-6.15, 1.4, -2.2), // lift
    people,
    archiveDoor,
    mainExitPos: new THREE.Vector3(-4.6, 1.3, 5.6),
    sideExitPos: new THREE.Vector3(6.45, 1.3, 1.6),
    liftPos: new THREE.Vector3(-6.15, 1.4, -2.2),
    phonePos: new THREE.Vector3(4.55, 1.45, 7.25),
    phone2Pos: new THREE.Vector3(7.55, 1.45, 2.85),
    sweepPos: new THREE.Vector3(-5.0, 1.1, -4.35),
    windowPos: new THREE.Vector3(-1.6, 2.35, -5.85),
    mainSmoke,
    corridorSmoke,
    mainCutSign,
    childCallout,
    motherCallout,
    arcLight: null,
    arcSprites: [],
    sparks: null,
    sparkSeed: [],
    indicatorMats,
    alarmPos: new THREE.Vector3(-3.35, 1.42, 5.5),
    alarmMat,
    controlPos: new THREE.Vector3(4.55, 1.45, 7.25),
    controlMat: alarmMat,
    exitPos: new THREE.Vector3(-4.6, 1.2, 5.6),
    // panelPos = lift doors (temptation slot)
    panelPos: new THREE.Vector3(-6.15, 1.4, -2.2),
  };
}

// ── Simulator component ──────────────────────────────────────────────────

interface GameState {
  started: boolean;
  finished: boolean;
  elapsed: number;
  events: Sim3dEvent[];
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  keys: Set<string>;
  vel: { x: number; z: number };
  joy: { x: number; y: number };
  hasExtinguisher: boolean;
  pinRemoved: boolean;
  hoseGrabbed: boolean;
  heatIsolated: boolean;
  alarmRaised: boolean;
  powerIsolated: boolean;
  controlNotified: boolean;
  controlPending: boolean;
  estopPressed: boolean;
  headcountDone: boolean;
  missingReported: boolean;
  fireServiceCalled: boolean;
  peopleOutEmitted: boolean;
  extType: ExtinguisherVariant | null;
  arcZoneTime: number;
  lastArcZoneAt: number;
  agentOnFireEmitted: boolean;
  emptyEmitted: boolean;
  pickupUnit: number;
  fill: number;
  intensity: number;
  blanketAmt: number;
  squeezing: boolean;
  aimTopTime: number;
  wasteTime: number;
  lastTooCloseAt: number;
  effectiveTime: number;
  sweepMinYaw: number;
  sweepMaxYaw: number;
  sweepWindowStart: number;
  noSweepEmitted: boolean;
  flareWarned: boolean;
  flammablesThreatened: boolean;
  flammablesInvolved: boolean;
  sprayAfterInvolvedTime: number;
  sprayAfterInvolvedEmitted: boolean;
  deductionCount: number;
  aimEffective: boolean;
  hoverAction: string | null;
  hoverLabelAr: string | null;
  hoverLabelEn: string | null;
  lastDirectAt: number;
  directHeld: boolean;
  bob: number;
  pickupAnim: number;
  pinAnim: number;
  sprayCursor: number;
  sprayAcc: number;
  valveAnim: number;
  // Archive room state (inert in other rooms)
  mainExitCut: boolean;
  doorOpen: boolean;
  doorContained: boolean;
  roomsSwept: boolean;
  crouching: boolean;
  crouchAmt: number;
  smokeExposure: number;
  denseSmokeTime: number;
  lastExposureAt: number;
  corridorSmokeAmt: number;
  childReunited: boolean;
  wheelchairAssisted: boolean;
  clerkStopped: boolean;
  lastCryAt: number;
  lastMotherCallAt: number;
  lastClerkCallAt: number;
  lastSqueakAt: number;
  lastCoughAt: number;
  smokeWarned: boolean;
  objectiveKind: "fire_out" | "withdrawn" | null;
  withdrawalReady: boolean;
  criticalCodes: Set<string>;
}

/** Portrait start yaw: the narrow frame must contain the fire (and,
 *  in the archive, the mother) from the first second. Landscape /
 *  desktop keep the wider composition in freshGame. */
const PORTRAIT_START_YAW: Partial<Record<SceneRefs["kind"], number>> = {
  panel: -0.45,
  warehouse: -0.3,
  archive: -0.05,
};

function freshGame(kind: SceneRefs["kind"] = "kitchen"): GameState {
  return {
    started: false,
    finished: false,
    elapsed: 0,
    events: [],
    // Panel: enter by the exit facing the panel. Transformer yard:
    // enter at the gate facing the faulty transformer, barrier ahead.
    pos:
      kind === "panel"
        ? new THREE.Vector3(-1.7, 1.62, 2.75)
        : kind === "transformer"
          ? new THREE.Vector3(0.4, 1.62, 4.35)
          : kind === "warehouse"
            ? // In the aisle, fire bay ahead, fire door/exit behind.
              new THREE.Vector3(0.1, 1.62, 4.3)
            : kind === "gas-station"
              ? // Upwind by the shop, pump 3 ahead-right, exit behind.
                new THREE.Vector3(-0.4, 1.62, 4.15)
              : kind === "industrial"
                ? // South walkway: line 3 + hydraulic unit ahead,
                  // muster/exit behind-left, e-stop pedestal ahead-right.
                  new THREE.Vector3(-2.3, 1.62, 3.9)
                : kind === "archive"
                  ? // Public archive hall: shelves + bin fire ahead-right,
                    // crowd + mother ahead-left, main exit behind-left,
                    // side exit to the east. Start pulled west and
                    // yawed toward the hall centre so the mother and
                    // child callout are in the opening frame.
                    new THREE.Vector3(1.55, 1.62, 4.35)
            : new THREE.Vector3(0.95, 1.62, 2.55),
    yaw:
      kind === "panel"
        ? 0.38
        : kind === "transformer"
          ? 0.12
          : kind === "warehouse"
            ? 0.1
            : kind === "gas-station"
              ? -0.28
              : kind === "industrial"
                ? -0.32
                : kind === "archive"
                  ? 0.26
              : 0.3,
    pitch: -0.05,
    keys: new Set(),
    vel: { x: 0, z: 0 },
    joy: { x: 0, y: 0 },
    hasExtinguisher: false,
    pinRemoved: false,
    hoseGrabbed: false,
    heatIsolated: false,
    alarmRaised: false,
    powerIsolated: false,
    controlNotified: false,
    controlPending: false,
    estopPressed: false,
    headcountDone: false,
    missingReported: false,
    fireServiceCalled: false,
    peopleOutEmitted: false,
    extType: null,
    arcZoneTime: 0,
    lastArcZoneAt: -99,
    agentOnFireEmitted: false,
    emptyEmitted: false,
    pickupUnit: -1,
    fill: 100,
    intensity: 1,
    blanketAmt: 0,
    squeezing: false,
    aimTopTime: 0,
    wasteTime: 0,
    lastTooCloseAt: -99,
    effectiveTime: 0,
    sweepMinYaw: 0,
    sweepMaxYaw: 0,
    sweepWindowStart: 0,
    noSweepEmitted: false,
    flareWarned: false,
    flammablesThreatened: false,
    flammablesInvolved: false,
    sprayAfterInvolvedTime: 0,
    sprayAfterInvolvedEmitted: false,
    deductionCount: 0,
    aimEffective: false,
    hoverAction: null,
    hoverLabelAr: null,
    hoverLabelEn: null,
    lastDirectAt: 0,
    directHeld: false,
    bob: 0,
    pickupAnim: -1,
    pinAnim: -1,
    sprayCursor: 0,
    sprayAcc: 0,
    valveAnim: -1,
    mainExitCut: false,
    doorOpen: true,
    doorContained: false,
    roomsSwept: false,
    crouching: false,
    crouchAmt: 0,
    smokeExposure: 0,
    denseSmokeTime: 0,
    lastExposureAt: -99,
    corridorSmokeAmt: 0,
    childReunited: false,
    wheelchairAssisted: false,
    clerkStopped: false,
    lastCryAt: -99,
    lastMotherCallAt: -99,
    lastClerkCallAt: -99,
    lastSqueakAt: -99,
    lastCoughAt: -99,
    smokeWarned: false,
    objectiveKind: null,
    withdrawalReady: false,
    criticalCodes: new Set(),
  };
}

// ── Fire-rooms realism pass (visual only, 2026-12-24) ───────────────
// One post-build dressing pass shared by all seven fire rooms, in the
// spirit of the Defensive Driving realism upgrade. It ONLY touches
// materials, lights, sky/ambient dressing, contact shadows, dust,
// ceiling smoke banking and the flame/smoke sprite artwork. It never
// reads or writes game/scoring state, colliders, bounds, controls or
// scenario objects, so removing the single applyFireRoomsRealism()
// call (and the light base-intensity read in applyQuality) restores
// the previous look exactly — rollback-safe by construction.
// Extra flame sprites append to flameSprites/flameData, so the
// existing animation loop drives them and the existing quality
// flameVisible() index rule hides them on the light tier.

function realismNoiseTexture(): THREE.CanvasTexture {
  // Fine multi-scale grain used as a shared bump map so flat painted
  // surfaces (walls, cabinets, panels, cardboard, concrete) catch
  // light like real materials instead of reading as flat colour.
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, w, h);
    let seed = 987654321;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 9000; i += 1) {
      const v = 96 + Math.floor(rand() * 64);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rand() * w, rand() * h, 1.6, 1.6);
    }
    for (let i = 0; i < 260; i += 1) {
      const v = 104 + Math.floor(rand() * 48);
      g.fillStyle = `rgba(${v},${v},${v},.35)`;
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 4 + rand() * 16, 3 + rand() * 9, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // faint horizontal brushing / formwork lines
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = y % 6 ? "rgba(255,255,255,.028)" : "rgba(0,0,0,.032)";
      g.fillRect(0, y, w, 1);
    }
  }, 6, 6);
}

function realismSmokeTexture(): THREE.CanvasTexture {
  // Multi-lobe smoke puff: overlapping soft lobes with a denser core
  // and ragged edge, replacing the plain radial blob so smoke banks
  // and rolls instead of looking like fog balls.
  const texture = canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    let seed = 135792468;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const lobe = (x: number, y: number, r: number, alpha: number, shade: number) => {
      const gr = g.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, `rgba(${shade},${shade - 4},${shade - 10},${alpha})`);
      gr.addColorStop(0.62, `rgba(${shade - 18},${shade - 22},${shade - 26},${alpha * 0.55})`);
      gr.addColorStop(1, "rgba(40,38,36,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    for (let i = 0; i < 26; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * 62;
      lobe(128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.82, 34 + rand() * 52, 0.16 + rand() * 0.2, 96 + Math.floor(rand() * 46));
    }
    for (let i = 0; i < 12; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * 34;
      lobe(128 + Math.cos(a) * d, 124 + Math.sin(a) * d * 0.8, 26 + rand() * 36, 0.3 + rand() * 0.26, 66 + Math.floor(rand() * 34));
    }
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function realismFlameTexture(): THREE.CanvasTexture {
  // Layered flame artwork: deep-red outer tongues, orange mid tongues
  // with ragged tips, and a near-white core — richer than the single
  // prototype sprite while keeping the same silhouette family.
  const texture = canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const tongue = (
      cx: number, baseY: number, wid: number, hei: number, lean: number,
      stops: Array<[number, string]>, alpha: number,
    ) => {
      const gr = g.createRadialGradient(cx, baseY - hei * 0.3, 4, cx + lean, baseY - hei * 0.42, hei * 0.66);
      stops.forEach(([offset, color]) => gr.addColorStop(offset, color));
      g.globalAlpha = alpha;
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - wid / 2, baseY);
      g.bezierCurveTo(cx - wid * 0.64, baseY - hei * 0.4, cx - wid * 0.2 + lean * 0.4, baseY - hei * 0.74, cx + lean, baseY - hei);
      g.bezierCurveTo(cx + wid * 0.24 + lean * 0.5, baseY - hei * 0.7, cx + wid * 0.62, baseY - hei * 0.38, cx + wid / 2, baseY);
      g.bezierCurveTo(cx + wid * 0.26, baseY + 12, cx - wid * 0.26, baseY + 12, cx - wid / 2, baseY);
      g.fill();
      g.globalAlpha = 1;
    };
    tongue(128, 250, 208, 244, 6, [[0, "rgba(238,92,8,.92)"], [0.5, "rgba(205,48,4,.72)"], [1, "rgba(120,18,0,0)"]], 0.92);
    tongue(88, 250, 122, 204, -12, [[0, "rgba(252,138,22,.94)"], [0.58, "rgba(232,72,6,.7)"], [1, "rgba(160,32,0,0)"]], 0.9);
    tongue(170, 250, 116, 188, 14, [[0, "rgba(255,158,32,.94)"], [0.58, "rgba(240,88,8,.68)"], [1, "rgba(160,32,0,0)"]], 0.9);
    tongue(128, 252, 128, 226, 2, [[0, "rgba(255,178,44,.96)"], [0.55, "rgba(248,110,12,.76)"], [1, "rgba(180,42,0,0)"]], 0.92);
    tongue(112, 252, 72, 150, -6, [[0, "rgba(255,222,138,1)"], [0.52, "rgba(255,182,52,.9)"], [1, "rgba(250,122,14,0)"]], 0.94);
    tongue(146, 252, 58, 128, 8, [[0, "rgba(255,240,190,1)"], [0.55, "rgba(255,204,84,.88)"], [1, "rgba(252,142,20,0)"]], 0.92);
    tongue(128, 254, 40, 92, 0, [[0, "rgba(255,252,232,1)"], [0.6, "rgba(255,226,140,.92)"], [1, "rgba(255,170,50,0)"]], 0.95);
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function realismSkyTexture(dusk: boolean): THREE.CanvasTexture {
  // Vertical sky gradient for the outdoor rooms: deep blue overhead,
  // pale horizon band with a warm dusk glow, faint early stars.
  const texture = canvasTexture(512, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (dusk) {
      gr.addColorStop(0, "#0a1626");
      gr.addColorStop(0.42, "#1b3350");
      gr.addColorStop(0.68, "#3d5a7d");
      gr.addColorStop(0.84, "#8a7a68");
      gr.addColorStop(0.94, "#c98d54");
      gr.addColorStop(1, "#5a4632");
    } else {
      gr.addColorStop(0, "#10203a");
      gr.addColorStop(0.5, "#274a73");
      gr.addColorStop(0.8, "#6f8dab");
      gr.addColorStop(1, "#a8a294");
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    let seed = 246813579;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 340; i += 1) {
      const y = rand() * h * 0.52;
      g.fillStyle = `rgba(235,242,255,${0.14 + rand() * 0.5 * (1 - y / (h * 0.55))})`;
      g.fillRect(rand() * w, y, rand() < 0.12 ? 2 : 1.2, 1.2);
    }
    // thin high cloud bands catching the last light
    for (let i = 0; i < 14; i += 1) {
      const y = h * (0.34 + rand() * 0.4);
      g.fillStyle = `rgba(214,178,150,${0.03 + rand() * 0.05})`;
      g.beginPath();
      g.ellipse(rand() * w, y, 70 + rand() * 150, 3.5 + rand() * 6, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function applyFireRoomsRealism(refs: SceneRefs, renderer: THREE.WebGLRenderer): void {
  const { scene, kind } = refs;
  const outdoor = kind === "transformer" || kind === "gas-station";
  let seed = 112233445;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // ── Image-based ambient: tiny gradient room -> PMREM environment,
  // so steel, glass, car paint, extinguisher bodies and polished
  // floors pick up believable reflections instead of flat shading.
  try {
    const envScene = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 16, 12),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: outdoor ? 0x33506e : 0x4a4238 }),
    );
    envScene.add(dome);
    const strip = (color: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    strip(0xffffff, 0, 8, 0, 9, 5); // ceiling light bank
    strip(outdoor ? 0xffc98a : 0xffe2b8, -8, 2.5, -3, 6, 3); // warm side glow
    strip(0xbcd4f2, 8, 3, 2, 6, 3.4); // cool window side
    strip(0x2c2118, 0, -8, 0, 10, 6); // dark floor bounce
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(envScene, 0.05).texture;
    pmrem.dispose();
  } catch { /* environment is dressing only; scene stays lit without it */ }

  // ── Lights: keep each builder's intended intensities (applyQuality
  // previously flattened every room to the kitchen values), soften
  // shadows, and lift indoor ambient slightly so ceilings read.
  for (const light of [refs.hemiLight, refs.ceilLight, refs.fillLight]) {
    light.userData.baseIntensity = light.intensity;
  }
  if (!outdoor) {
    refs.hemiLight.intensity *= 1.18;
    refs.hemiLight.userData.baseIntensity = refs.hemiLight.intensity;
  }
  refs.ceilLight.shadow.bias = -0.0004;
  refs.ceilLight.shadow.normalBias = 0.025;
  refs.fireLight.distance += 1.2;
  refs.fireLight2.distance += 0.8;

  // ── Material micro-detail + reflection response.
  const grain = realismNoiseTexture();
  const meshes: THREE.Mesh[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) meshes.push(mesh);
  });
  const seenMats = new Set<THREE.Material>();
  for (const mesh of meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial) {
        const metal = std.metalness > 0.3;
        std.envMapIntensity = std.transparent ? 1.5 : metal ? 1.25 : 0.55;
        // Richer colour so rooms stop reading washed-out/flat.
        if (!std.transparent && std.emissiveIntensity < 0.6) std.color.offsetHSL(0, 0.055, -0.012);
        if (!std.bumpMap && std.emissiveIntensity < 0.6) {
          if (std.map && (std.map.repeat.x > 1 || std.map.repeat.y > 1)) {
            // Tiled floor/wall/cardboard artwork: bump from its own
            // texture so grout, grain and print gain relief.
            std.bumpMap = std.map;
            std.bumpScale = 0.3;
          } else if (!std.map) {
            std.bumpMap = grain;
            std.bumpScale = metal ? 0.08 : 0.18;
          }
        }
        if (std.map) std.map.anisotropy = 8;
      } else {
        const basic = mat as THREE.MeshBasicMaterial;
        if (basic.isMeshBasicMaterial && basic.map) {
          // Bilingual signs/labels: crisp at grazing angles, colours
          // not dulled by tone mapping.
          basic.map.anisotropy = 8;
          basic.toneMapped = false;
        }
      }
    }
  }

  // Polished/wet floor sheen: the big ground plane of each room gets
  // a lower roughness so fire and ceiling lights streak across it.
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  for (const mesh of meshes) {
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    if (tmpSize.x > 4 && tmpSize.z > 4 && tmpSize.y < 0.25 && tmpBox.min.y > -0.3 && tmpBox.min.y < 0.1) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.roughness = Math.min(std.roughness, kind === "kitchen" ? 0.34 : 0.26);
          std.envMapIntensity = Math.max(std.envMapIntensity, 1.05);
        }
      }
    }
  }

  // ── Contact shadows (ambient-occlusion feel): soft dark pool under
  // every floor-standing prop and person, so objects sit IN the room
  // even on the light tier where shadow maps are off.
  const contactTex = softCircleTexture("rgba(0,0,0,.62)", "rgba(0,0,0,0)");
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex, transparent: true, opacity: 0.62, depthWrite: false,
  });
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  const addContact = (parent: THREE.Object3D, x: number, z: number, sx: number, sz: number, y = 0.012) => {
    const disc = new THREE.Mesh(contactGeo, contactMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y, z);
    disc.scale.set(sx, sz, 1);
    disc.renderOrder = 2;
    parent.add(disc);
    return disc;
  };
  let contactCount = 0;
  for (const mesh of meshes) {
    if (contactCount >= 110) break;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => m.transparent)) continue;
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    const centre = tmpBox.getCenter(new THREE.Vector3());
    if (
      tmpSize.y > 0.35 && tmpSize.x > 0.65 && tmpSize.z > 0.45 &&
      tmpSize.x < 7.5 && tmpSize.z < 7.5 &&
      tmpBox.min.y > -0.06 && tmpBox.min.y < 0.14 &&
      Math.abs(centre.x) < 14 && Math.abs(centre.z) < 14
    ) {
      addContact(scene, centre.x, centre.z, tmpSize.x * 1.22 + 0.22, tmpSize.z * 1.22 + 0.22, 0.011 + (contactCount % 6) * 0.0008);
      contactCount += 1;
    }
  }
  const peopleGroups: THREE.Group[] = [
    ...(refs.workers?.map((w) => w.group) ?? []),
    ...(refs.people?.map((p) => p.group) ?? []),
    ...(refs.customers ?? []),
  ];
  for (const group of peopleGroups) addContact(group, 0, 0, 0.78, 0.78, 0.02);

  // ── Fire: richer artwork everywhere + layered core/outer tongues
  // and a base glow, appended so quality tiers cap them for free.
  const richFlame = realismFlameTexture();
  for (const sp of refs.flameSprites) {
    (sp.material as THREE.SpriteMaterial).map = richFlame;
    (sp.material as THREE.SpriteMaterial).needsUpdate = true;
  }
  if (refs.flameData.length > 0) {
    const base = refs.flameData[0];
    const avgW = refs.flameData.reduce((s, d) => s + d.w, 0) / refs.flameData.length;
    const avgH = refs.flameData.reduce((s, d) => s + d.h, 0) / refs.flameData.length;
    const glowTex = softCircleTexture("rgba(255,150,50,.85)", "rgba(255,80,0,0)");
    const extras: Array<{ w: number; h: number; dx: number; dz: number; tex: THREE.Texture }> = [
      { w: avgW * 0.52, h: avgH * 0.68, dx: 0, dz: 0, tex: richFlame },
      { w: avgW * 0.44, h: avgH * 0.58, dx: avgW * 0.16, dz: 0.02, tex: richFlame },
      { w: avgW * 0.48, h: avgH * 0.62, dx: -avgW * 0.15, dz: -0.02, tex: richFlame },
      { w: avgW * 0.38, h: avgH * 0.5, dx: avgW * 0.05, dz: 0.03, tex: richFlame },
      { w: avgW * 1.3, h: avgH * 1.16, dx: -avgW * 0.08, dz: -0.03, tex: richFlame },
      { w: avgW * 1.18, h: avgH * 1.08, dx: avgW * 0.1, dz: 0.02, tex: richFlame },
      { w: avgW * 2.1, h: avgH * 0.42, dx: 0, dz: 0.02, tex: glowTex },
    ];
    extras.forEach((extra, i) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: extra.tex, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sp.renderOrder = 10;
      scene.add(sp);
      refs.flameSprites.push(sp);
      refs.flameData.push({
        cx: base.cx + extra.dx, cz: base.cz + extra.dz, baseY: base.baseY,
        w: extra.w, h: extra.h, ph: rand() * Math.PI * 2, sp: 6 + rand() * 5 + i * 0.3,
      });
    });
  }
  const emberMat = refs.embers.material as THREE.PointsMaterial;
  emberMat.size = Math.max(emberMat.size, 0.05);
  emberMat.color.set(0xffd28a);

  // ── Smoke: multi-lobe puff artwork + darker warm-grey tint on every
  // smoke system the room owns (rising, ceiling layer, corridor).
  const puff = realismSmokeTexture();
  const smokeSystems: THREE.Sprite[][] = [
    refs.smokeSprites,
    refs.smokeLayer ?? [],
    refs.mainSmoke ?? [],
    refs.corridorSmoke ?? [],
  ];
  for (const system of smokeSystems) {
    for (const sp of system) {
      const mat = sp.material as THREE.SpriteMaterial;
      mat.map = puff;
      mat.color.set(0x9a938a); // warm grey, not a black ball
      mat.needsUpdate = true;
    }
  }

  // ── Extinguisher finish: glossy red body + inspection tag on every
  // unit (wall, choice rack and the trainee's viewmodel alike).
  const tagMat = new THREE.MeshStandardMaterial({
    color: 0xf5c542, roughness: 0.65, side: THREE.DoubleSide,
  });
  const dressExtinguisher = (group: THREE.Group) => {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const std = mesh.material as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial && std.color.r > 0.45 && std.color.g < 0.3 && std.color.b < 0.3) {
        std.roughness = Math.min(std.roughness, 0.3);
        std.envMapIntensity = 1.05;
      }
    });
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 0.095), tagMat);
    tag.position.set(0.105, 0.55, 0.035);
    tag.rotation.set(0.12, 0.3, 0.22);
    group.add(tag);
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.07, 0.006),
      new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.8 }),
    );
    tie.position.set(0.085, 0.625, 0.03);
    tie.rotation.z = 0.3;
    group.add(tie);
  };
  dressExtinguisher(refs.wallExtinguisher);
  for (const unit of refs.extUnits) dressExtinguisher(unit.group);
  dressExtinguisher(refs.viewmodel);

  const b = refs.bounds;

  // ── Visible floor detail in EVERY room: expansion/tile joints,
  // scuffs and wear, a painted hazard outline around the fire area
  // (not in the kitchen — its layout stays exactly as approved) and
  // a scorch stain under the fire. This is the difference a trainee
  // sees at normal distance, not just softer shadows.
  {
    const jointMat = new THREE.MeshBasicMaterial({
      color: 0x14161a, transparent: true, opacity: 0.16, depthWrite: false,
    });
    const jointGeo = new THREE.PlaneGeometry(1, 1);
    const addStrip = (
      x: number, z: number, w: number, d: number,
      mat: THREE.Material, y = 0.013,
    ) => {
      const strip = new THREE.Mesh(jointGeo, mat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(x, y, z);
      strip.scale.set(w, d, 1);
      strip.renderOrder = 2;
      scene.add(strip);
      return strip;
    };
    const step = kind === "kitchen" || kind === "panel" ? 0.9 : 1.25;
    for (let x = Math.ceil(b.minX / step) * step; x <= b.maxX; x += step) {
      addStrip(x, (b.minZ + b.maxZ) / 2, 0.02, b.maxZ - b.minZ, jointMat);
    }
    for (let z = Math.ceil(b.minZ / step) * step; z <= b.maxZ; z += step) {
      addStrip((b.minX + b.maxX) / 2, z, b.maxX - b.minX, 0.02, jointMat);
    }
    // Scuffs / wear / oil stains scattered on the floor.
    const scuffTex = softCircleTexture("rgba(18,16,14,.85)", "rgba(18,16,14,0)");
    for (let i = 0; i < 30; i += 1) {
      const scuff = new THREE.Mesh(jointGeo, new THREE.MeshBasicMaterial({
        map: scuffTex, transparent: true, opacity: 0.06 + rand() * 0.1, depthWrite: false,
      }));
      scuff.rotation.x = -Math.PI / 2;
      scuff.rotation.z = rand() * Math.PI;
      scuff.position.set(
        b.minX + rand() * (b.maxX - b.minX), 0.0125,
        b.minZ + rand() * (b.maxZ - b.minZ),
      );
      const sc = 0.35 + rand() * 1.1;
      scuff.scale.set(sc, sc * (0.45 + rand() * 0.5), 1);
      scuff.renderOrder = 2;
      scene.add(scuff);
    }
    // Painted hazard outline around the fire area + scorch stain.
    const fb = refs.fireBase;
    if (kind !== "kitchen") {
      const paintMat = new THREE.MeshBasicMaterial({
        color: kind === "archive" ? 0xb03a2e : 0xf2c41c,
        transparent: true, opacity: 0.82, depthWrite: false,
      });
      const hw = kind === "warehouse" || kind === "industrial" ? 1.9 : 1.55;
      const hd = kind === "gas-station" ? 1.35 : 1.55;
      const lw = 0.09;
      addStrip(fb.x, fb.z - hd, hw * 2, lw, paintMat, 0.016);
      addStrip(fb.x, fb.z + hd, hw * 2, lw, paintMat, 0.016);
      addStrip(fb.x - hw, fb.z, lw, hd * 2, paintMat, 0.016);
      addStrip(fb.x + hw, fb.z, lw, hd * 2, paintMat, 0.016);
      // Worn paint: dark breaks along the lines.
      for (let i = 0; i < 14; i += 1) {
        const along = (rand() - 0.5) * 2;
        const horizontal = rand() < 0.5;
        addStrip(
          fb.x + (horizontal ? along * hw : (rand() < 0.5 ? -hw : hw)),
          fb.z + (horizontal ? (rand() < 0.5 ? -hd : hd) : along * hd),
          horizontal ? 0.22 + rand() * 0.3 : lw + 0.01,
          horizontal ? lw + 0.01 : 0.22 + rand() * 0.3,
          jointMat, 0.017,
        );
      }
    }
    const scorchR = kind === "kitchen" || kind === "panel" ? 0.85 : 1.7;
    const scorch = new THREE.Mesh(jointGeo, new THREE.MeshBasicMaterial({
      map: softCircleTexture("rgba(8,6,5,.95)", "rgba(8,6,5,0)"),
      transparent: true, opacity: 0.55, depthWrite: false,
    }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(fb.x, 0.015, fb.z);
    scorch.scale.set(scorchR * 2, scorchR * 1.7, 1);
    scorch.renderOrder = 3;
    scene.add(scorch);
  }

  if (outdoor) {
    // ── Dusk sky dome, distant skyline silhouettes and horizon ground
    // so the yard/forecourt sits in a place, not a black void.
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(48, 32, 18),
      new THREE.MeshBasicMaterial({
        map: realismSkyTexture(kind === "gas-station"),
        side: THREE.BackSide, fog: false, depthWrite: false,
      }),
    );
    sky.renderOrder = -10;
    scene.add(sky);
    scene.background = new THREE.Color(kind === "gas-station" ? 0x1b3350 : 0x16283f);
    if (scene.fog) scene.fog.color.set(kind === "gas-station" ? 0x27394f : 0x1d2f45);
    const horizon = new THREE.Mesh(
      new THREE.CircleGeometry(47, 40),
      new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.96 }),
    );
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.y = -0.03;
    scene.add(horizon);
    const skylineMat = new THREE.MeshBasicMaterial({ color: 0x1c2a3d, fog: false });
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffc978, fog: false });
    for (let i = 0; i < 30; i += 1) {
      const a = (i / 30) * Math.PI * 2 + rand() * 0.12;
      const r = 32 + rand() * 9;
      const wdt = 3 + rand() * 5;
      const hgt = 2.6 + rand() * 6.5;
      const block = new THREE.Mesh(new THREE.BoxGeometry(wdt, hgt, 3), skylineMat);
      block.position.set(Math.cos(a) * r, hgt / 2 - 0.1, Math.sin(a) * r);
      block.rotation.y = -a + Math.PI / 2;
      scene.add(block);
      // a few lit windows on the nearer blocks
      if (r < 37) {
        for (let k = 0; k < 5; k += 1) {
          if (rand() < 0.45) continue;
          const win = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.42), windowMat);
          const lx = (rand() - 0.5) * (wdt - 0.8);
          const ly = 0.7 + rand() * (hgt - 1.2);
          win.position.set(
            block.position.x + Math.cos(-a + Math.PI / 2) * lx - Math.cos(a) * 1.56,
            ly,
            block.position.z - Math.sin(-a + Math.PI / 2) * lx - Math.sin(a) * 1.56,
          );
          win.rotation.y = -a - Math.PI / 2;
          scene.add(win);
        }
      }
    }
    // Floodlight glows on poles at the back corners.
    const floodTex = softCircleTexture("rgba(255,214,150,.95)", "rgba(255,190,110,0)");
    for (const fx of [b.minX - 0.5, b.maxX + 0.5]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 4.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x39424c, roughness: 0.5, metalness: 0.5 }),
      );
      pole.position.set(fx, 2.3, b.minZ - 0.6);
      scene.add(pole);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.22, 0.18),
        new THREE.MeshBasicMaterial({ color: 0xffe9c4 }),
      );
      head.position.set(fx, 4.65, b.minZ - 0.6);
      scene.add(head);
      const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: floodTex, transparent: true, opacity: 0.4, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      glowSprite.position.set(fx, 4.65, b.minZ - 0.45);
      glowSprite.scale.set(2.6, 2.6, 1);
      glowSprite.renderOrder = 8;
      scene.add(glowSprite);
    }
    // Wet-look puddles reflecting sky/fire on the hardstanding.
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x141c26, roughness: 0.06, metalness: 0.15,
      transparent: true, opacity: 0.62, envMapIntensity: 1.7, depthWrite: false,
    });
    const puddleSpots: Array<[number, number, number]> = [
      [b.minX + 1.1, b.maxZ - 1.0, 0.85],
      [b.maxX - 1.2, b.maxZ - 0.8, 0.7],
      [b.minX + 0.9, (b.minZ + b.maxZ) / 2, 0.6],
      [b.maxX - 0.9, (b.minZ + b.maxZ) / 2 + 0.8, 0.75],
      [(b.minX + b.maxX) / 2 - 1.6, b.maxZ - 0.7, 0.55],
    ];
    for (const [px, pz, pr] of puddleSpots) {
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(pr, 26), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(px, 0.014, pz);
      puddle.scale.set(1.35, 0.8, 1);
      puddle.renderOrder = 3;
      scene.add(puddle);
    }
  } else {
    // ── Indoor atmosphere: faint smoke banking at the ceiling and
    // dust motes drifting in the light (static points, negligible
    // cost on phones; the animated smoke systems stay as built).
    tmpBox.setFromObject(scene);
    const ceilingY = Math.min(Math.max(tmpBox.max.y, 2.8), 4.4) - 0.32;
    for (let i = 0; i < 9; i += 1) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: puff, transparent: true, opacity: 0.1 + rand() * 0.06,
        color: 0x4a443e, depthWrite: false,
      }));
      const fx = b.minX + (b.maxX - b.minX) * (0.12 + 0.76 * rand());
      const fz = b.minZ + (b.maxZ - b.minZ) * (0.12 + 0.76 * rand());
      sp.position.set(fx, ceilingY - rand() * 0.25, fz);
      const sc = 3 + rand() * 2.4;
      sp.scale.set(sc, sc * 0.42, 1);
      sp.renderOrder = 13;
      scene.add(sp);
    }
    // Glowing ceiling light panels with dark frames.
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xfff3da });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.55, metalness: 0.35 });
    for (let ix = 0; ix < 3; ix += 1) {
      for (let iz = 0; iz < 2; iz += 1) {
        const px = b.minX + (b.maxX - b.minX) * (0.22 + ix * 0.28);
        const pz = b.minZ + (b.maxZ - b.minZ) * (0.3 + iz * 0.4);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.06, 0.55), frameMat);
        frame.position.set(px, ceilingY + 0.34, pz);
        scene.add(frame);
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.44), panelMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(px, ceilingY + 0.3, pz);
        scene.add(panel);
      }
    }
    const moteCount = 150;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      motePos[i * 3] = b.minX + rand() * (b.maxX - b.minX);
      motePos[i * 3 + 1] = 0.35 + rand() * (ceilingY - 0.5);
      motePos[i * 3 + 2] = b.minZ + rand() * (b.maxZ - b.minZ);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
      map: softCircleTexture("rgba(255,236,200,.9)", "rgba(255,236,200,0)"),
      size: 0.016, transparent: true, opacity: 0.17, color: 0xffe9c4,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }));
    motes.frustumCulled = false;
    motes.renderOrder = 8;
    scene.add(motes);
  }
}

/**
 * "assessment" (default, trainee): ONE attempt only. No restart/retry
 * anywhere in the UI or keyboard; ending submits the result via
 * onFinish exactly once. A retry exists only if the trainer/admin
 * reopens the test from the site (new/reopened test link).
 * "preview" (staff only): clearly labelled, restart allowed for
 * testing, result is not recorded.
 */
export type Simulator3DMode = "assessment" | "preview";

export type Simulator3DEndReason =
  | "fire_out"
  | "timeout"
  | "ended_early"
  | "extinguisher_empty"
  | "withdrawn"
  | "mission_complete"
  | "critical";

export interface Simulator3DFinishPayload {
  scenarioCode: string;
  mode: Simulator3DMode;
  endedBy: Simulator3DEndReason;
  /** Full event log — the server re-scores this; never trust the client score. */
  events: Sim3dEvent[];
  /** Client-side outcome for immediate display; server recomputes on submit. */
  outcome: Sim3dScoreOutcome;
}

export interface Simulator3DProps {
  scenarioCode?: string;
  mode?: Simulator3DMode;
  /** Fires exactly once when the attempt ends (any ending). */
  onFinish?: (payload: Simulator3DFinishPayload) => void;
  /**
   * Result-screen «خروج / Exit». Assessment runners pass their
   * submit-then-report navigation; default (staff preview) returns
   * to /simulations. Never a retry path.
   */
  onExit?: () => void;
  /** Admin → Defaults welcome-voice switch (default on). Off hides
   *  only the entry-menu play/stop button; other sounds stay. */
  welcomeVoiceEnabled?: boolean;
  /**
   * Assessment runners pass their server start-claim here. Pressing
   * «بدء الاختبار / Start test» awaits it; the run (scene timer,
   * mission deadline) begins only when it resolves true. Entry card,
   * guide reading, welcome voice, entry Exit and refresh before Start
   * claim nothing and burn no attempt.
   */
  onBeforeStart?: () => Promise<boolean>;
}

export function Simulator3D({
  scenarioCode = "KITCHEN_OIL_FIRE",
  mode = "assessment",
  onFinish,
  onExit,
  welcomeVoiceEnabled = true,
  onBeforeStart,
}: Simulator3DProps) {
  const isAssessment = mode === "assessment";
  const isPanelRoom = scenarioCode === "ELECTRICAL_PANEL_FIRE";
  const isTransformerRoom = scenarioCode === "ELECTRICAL_TRANSFORMER_FIRE";
  const isWarehouseRoom = scenarioCode === "WAREHOUSE_FIRE";
  const isGasStationRoom = scenarioCode === "GASOLINE_FIRE";
  const isIndustrialRoom = scenarioCode === "INDUSTRIAL_EQUIPMENT_FIRE";
  const isArchiveRoom = scenarioCode === "WOODEN_ROOM_FIRE";
  const isChoiceRoom = isPanelRoom || isTransformerRoom || isWarehouseRoom || isGasStationRoom || isIndustrialRoom || isArchiveRoom;
  const roomKind: SceneRefs["kind"] = isTransformerRoom
    ? "transformer"
    : isWarehouseRoom
      ? "warehouse"
      : isGasStationRoom
        ? "gas-station"
        : isIndustrialRoom
          ? "industrial"
          : isArchiveRoom
            ? "archive"
      : isPanelRoom
        ? "panel"
        : "kitchen";
  const router = useRouter();

  // ── Synthesized audio (exact port of the approved prototype) ──
  // White-noise beds: spray hiss (bandpass 3400 Hz) + fire rumble
  // (lowpass 420 Hz), plus oscillator beeps for error/ok/click.
  // Created/resumed only from a user gesture (start button, action
  // buttons/keys, joystick, canvas, mute toggle) per autoplay rules;
  // every entry point is failure-proof if audio is unavailable.
  // A master gain carries the mute toggle (classroom use); unmuted
  // levels are the prototype's, unchanged.
  interface SimAudio {
    ctx: AudioContext;
    master: GainNode;
    sprayGain: GainNode;
    sprayFilter: BiquadFilterNode;
    fireGain: GainNode;
    crackleGain: GainNode;
    noiseBuf: AudioBuffer;
    sources: AudioBufferSourceNode[];
    timers: number[];
  }
  const audioRef = useRef<SimAudio | null>(null);
  const disposeTimerRef = useRef<number | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const soundOnRef = useRef(true);

  const disposeAudio = useCallback(() => {
    if (disposeTimerRef.current !== null) {
      window.clearTimeout(disposeTimerRef.current);
      disposeTimerRef.current = null;
    }
    const audio = audioRef.current;
    if (!audio) return;
    audioRef.current = null;
    audio.timers.forEach((timer) => window.clearTimeout(timer));
    audio.sources.forEach((source) => {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      try {
        source.disconnect();
      } catch {
        /* already disconnected */
      }
    });
    try {
      audio.master.disconnect();
    } catch {
      /* already disconnected */
    }
    void audio.ctx.close().catch(() => undefined);
  }, []);

  const initAudio = useCallback(() => {
    // A fresh gesture cancels any pending post-result disposal.
    if (disposeTimerRef.current !== null) {
      window.clearTimeout(disposeTimerRef.current);
      disposeTimerRef.current = null;
    }
    const existing = audioRef.current;
    if (existing) {
      if (existing.ctx.state === "suspended") {
        void existing.ctx.resume().catch(() => undefined);
      }
      return;
    }
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = soundOnRef.current ? 1 : 0;
      master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let j = 0; j < len; j += 1) data[j] = Math.random() * 2 - 1;
      const noiseSrc = () => {
        const source = ctx.createBufferSource();
        source.buffer = buf;
        source.loop = true;
        return source;
      };
      // Spray hiss (prototype filter/gain values).
      const sprayFilter = ctx.createBiquadFilter();
      sprayFilter.type = "bandpass";
      sprayFilter.frequency.value = 3400;
      sprayFilter.Q.value = 0.6;
      const sprayGain = ctx.createGain();
      sprayGain.gain.value = 0;
      const spraySrc = noiseSrc();
      spraySrc.connect(sprayFilter);
      sprayFilter.connect(sprayGain);
      sprayGain.connect(master);
      spraySrc.start();
      // Fire rumble/crackle bed (prototype filter/gain values).
      const fireFilter = ctx.createBiquadFilter();
      fireFilter.type = "lowpass";
      fireFilter.frequency.value = 420;
      const fireGain = ctx.createGain();
      fireGain.gain.value = 0;
      const fireSrc = noiseSrc();
      fireSrc.connect(fireFilter);
      fireFilter.connect(fireGain);
      fireGain.connect(master);
      fireSrc.start();
      // Electrical crackle bed (panel room): bright high-passed noise,
      // level driven per frame by arcing + distance; silent in kitchen.
      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = "highpass";
      crackleFilter.frequency.value = 1700;
      const crackleGain = ctx.createGain();
      crackleGain.gain.value = 0;
      const crackleSrc = noiseSrc();
      crackleSrc.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackleGain.connect(master);
      crackleSrc.start();
      audioRef.current = {
        ctx,
        master,
        sprayGain,
        sprayFilter,
        fireGain,
        crackleGain,
        noiseBuf: buf,
        sources: [spraySrc, fireSrc, crackleSrc],
        timers: [],
      };
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      audioRef.current = null;
    }
  }, []);

  const beep = useCallback(
    (freq: number, dur: number, type: OscillatorType, vol: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      try {
        const osc = audio.ctx.createOscillator();
        const gain = audio.ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(vol, audio.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(audio.master);
        osc.start();
        osc.stop(audio.ctx.currentTime + dur);
      } catch {
        /* audio unavailable — stay silent */
      }
    },
    [],
  );
  const delaySnd = useCallback((fn: () => void, ms: number) => {
    const audio = audioRef.current;
    const timer = window.setTimeout(fn, ms);
    if (audio) audio.timers.push(timer);
  }, []);
  // Prototype beep patterns, verbatim.
  const sndError = useCallback(() => {
    beep(165, 0.28, "square", 0.07);
    delaySnd(() => beep(130, 0.32, "square", 0.07), 110);
  }, [beep, delaySnd]);
  const sndOk = useCallback(() => {
    beep(660, 0.14, "sine", 0.1);
    delaySnd(() => beep(880, 0.2, "sine", 0.1), 110);
  }, [beep, delaySnd]);
  const sndClick = useCallback(() => {
    beep(1900, 0.06, "square", 0.05);
  }, [beep]);
  // Fire alarm siren: clear two-tone loop for ~4 seconds, routed
  // through master gain so the mute toggle silences it.
  const sndAlarm = useCallback(() => {
    for (let i = 0; i < 12; i += 1) {
      delaySnd(() => beep(i % 2 === 0 ? 880 : 622, 0.34, "square", 0.11), i * 350);
    }
  }, [beep, delaySnd]);
  // Shout to direct workers (industrial): loud two-burst voice-like
  // call — descending sawtooth through the master gain so phone and
  // laptop speakers reproduce it clearly; mute silences it.
  const sndShout = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const burst = (at: number, from: number, to: number) => {
      try {
        const osc = audio.ctx.createOscillator();
        const gain = audio.ctx.createGain();
        const t0 = audio.ctx.currentTime + at;
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(from, t0);
        osc.frequency.exponentialRampToValueAtTime(to, t0 + 0.28);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
        osc.connect(gain);
        gain.connect(audio.master);
        osc.start(t0);
        osc.stop(t0 + 0.36);
      } catch {
        /* audio unavailable */
      }
    };
    burst(0, 520, 340);
    burst(0.38, 560, 320);
  }, []);
  // Archive room voices (synthesized, through master gain so the
  // mute toggle silences them): child cry, mother/clerk callouts,
  // wheelchair squeak, door slam, window glass, smoke cough.
  const voiceBurst = useCallback((from: number, to: number, dur: number, vol: number, delay = 0, type: OscillatorType = "sawtooth") => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const osc = audio.ctx.createOscillator();
      const gain = audio.ctx.createGain();
      const t0 = audio.ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(from, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur + 0.04);
      osc.connect(gain);
      gain.connect(audio.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.08);
    } catch {
      /* audio unavailable */
    }
  }, []);
  const sndChildCry = useCallback((vol = 0.07) => {
    voiceBurst(980, 620, 0.34, vol, 0, "sine");
    voiceBurst(1050, 640, 0.4, vol, 0.42, "sine");
    voiceBurst(920, 560, 0.46, vol * 0.9, 0.92, "sine");
  }, [voiceBurst]);
  const sndMotherCall = useCallback((vol = 0.1) => {
    voiceBurst(760, 480, 0.3, vol);
    voiceBurst(820, 460, 0.36, vol, 0.4);
  }, [voiceBurst]);
  const sndClerkCall = useCallback((vol = 0.09) => {
    voiceBurst(430, 300, 0.28, vol);
    voiceBurst(470, 290, 0.32, vol, 0.36);
  }, [voiceBurst]);
  const sndSqueak = useCallback(() => {
    voiceBurst(2100, 2600, 0.09, 0.022, 0, "sine");
  }, [voiceBurst]);
  const noiseBurst = useCallback((freq: number, dur: number, vol: number, type: BiquadFilterType = "lowpass") => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const src = audio.ctx.createBufferSource();
      src.buffer = audio.noiseBuf;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      const gain = audio.ctx.createGain();
      const now = audio.ctx.currentTime;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.master);
      src.start(now, Math.random() * 1.5, dur + 0.05);
    } catch {
      /* audio unavailable */
    }
  }, []);
  const sndDoor = useCallback((closing: boolean) => {
    noiseBurst(closing ? 240 : 420, closing ? 0.32 : 0.2, closing ? 0.22 : 0.1);
    if (closing) beep(90, 0.25, "sine", 0.16);
  }, [beep, noiseBurst]);
  const sndGlass = useCallback(() => {
    noiseBurst(5200, 0.5, 0.2, "highpass");
    beep(3400, 0.18, "square", 0.05);
    delaySnd(() => beep(2600, 0.22, "square", 0.04), 90);
  }, [beep, delaySnd, noiseBurst]);
  const sndCough = useCallback(() => {
    noiseBurst(900, 0.16, 0.13, "bandpass");
    delaySnd(() => noiseBurst(800, 0.18, 0.11, "bandpass"), 220);
  }, [delaySnd, noiseBurst]);
  // Control-room phone/radio: two-tone ring bursts while the call
  // connects, then a distinct ascending confirmation chirp — pitched
  // where phone speakers reproduce it clearly.
  const sndRadioRing = useCallback(() => {
    for (let i = 0; i < 6; i += 1) {
      delaySnd(() => beep(i % 2 === 0 ? 1046 : 1318, 0.13, "square", 0.09), i * 170);
    }
  }, [beep, delaySnd]);
  const sndRadioConfirm = useCallback(() => {
    beep(880, 0.12, "sine", 0.12);
    delaySnd(() => beep(1174, 0.12, "sine", 0.12), 130);
    delaySnd(() => beep(1568, 0.22, "sine", 0.12), 260);
  }, [beep, delaySnd]);
  // Short arc-pop burst (panel room): filtered noise snap.
  const sndArcPop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const src = audio.ctx.createBufferSource();
      src.buffer = audio.noiseBuf;
      src.playbackRate.value = 1.4 + Math.random() * 0.8;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 2400 + Math.random() * 2200;
      filter.Q.value = 1.1;
      const gain = audio.ctx.createGain();
      const now = audio.ctx.currentTime;
      gain.gain.setValueAtTime(0.1 + Math.random() * 0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07 + Math.random() * 0.06);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.master);
      src.start(now, Math.random() * 1.5, 0.16);
    } catch {
      /* audio unavailable — stay silent */
    }
  }, []);

  // Per-frame bed levels (prototype formulas): spray hiss while
  // discharging; fire bed scales with intensity and closeness.
  const setAudioLevels = useCallback(
    (
      spraying: boolean,
      fireLevel: number,
      distToFire: number,
      crackleLevel = 0,
      sprayLevel = 0.16,
      sprayFreq = 3400,
    ) => {
      const audio = audioRef.current;
      if (!audio) return;
      try {
        audio.sprayGain.gain.setTargetAtTime(
          spraying ? sprayLevel : 0,
          audio.ctx.currentTime,
          0.05,
        );
        // CO2 hisses bright, powder whooshes lower, water lower still;
        // kitchen keeps the prototype 3400 Hz.
        audio.sprayFilter.frequency.setTargetAtTime(sprayFreq, audio.ctx.currentTime, 0.05);
        // Audible fire bed: the prototype's 0.028 base through a
        // 420 Hz lowpass was effectively silent on the live site
        // (spawn gain ≈ 0.01). ~4x base keeps distance falloff but
        // is clearly heard at spawn and strong near the fire.
        const fireTarget =
          0.11 * fireLevel * Math.max(0.35, 1.6 - distToFire * 0.22);
        audio.fireGain.gain.setTargetAtTime(
          Math.max(0, fireTarget),
          audio.ctx.currentTime,
          0.2,
        );
        audio.crackleGain.gain.setTargetAtTime(
          Math.max(0, 0.055 * crackleLevel * Math.max(0.2, 1.7 - distToFire * 0.24)),
          audio.ctx.currentTime,
          0.08,
        );
      } catch {
        /* audio unavailable — stay silent */
      }
    },
    [],
  );

  const toggleSound = useCallback(() => {
    const next = !soundOnRef.current;
    soundOnRef.current = next;
    setSoundOn(next);
    if (next) initAudio();
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.master.gain.setTargetAtTime(next ? 1 : 0, audio.ctx.currentTime, 0.03);
      } catch {
        /* audio unavailable — stay silent */
      }
    }
  }, [initAudio]);

  // No leaked audio after unmount (Exit, navigation, result close).
  useEffect(() => disposeAudio, [disposeAudio]);

  // Autoplay-policy unlock: create/resume the context on ANY first
  // pointer/key gesture anywhere in the simulator (start button,
  // canvas click for pointer lock, action buttons, keys), and
  // re-resume when the tab becomes visible again. Browsers can
  // leave a context "suspended" if creation missed the gesture
  // window; these listeners guarantee a later gesture revives it.
  useEffect(() => {
    const unlock = () => initAudio();
    const onVisible = () => {
      if (document.visibilityState === "visible") initAudio();
    };
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("pointerdown", unlock, true);
      document.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initAudio]);

  // Welcome/briefing voice (entry menu only). Defined below once the
  // language is known; this ref lets Exit stop it too.
  const stopWelcomeRef = useRef<(() => void) | null>(null);
  // Preview Exit must visibly leave the result even where there is no
  // page to navigate to (the in-chat preview copies): resetting to the
  // entry menu is the exit there, and on the site the navigation below
  // then takes the trainer back to /simulations as before. Defined
  // below with restart; this ref lets Exit reach it.
  const restartRef = useRef<(() => void) | null>(null);
  const handleExit = useCallback(() => {
    stopWelcomeRef.current?.();
    disposeAudio();
    if (document.pointerLockElement) document.exitPointerLock();
    try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch { /* noop */ }
    if (mode === "preview") restartRef.current?.();
    if (onExit) onExit();
    else router.push("/simulations");
  }, [disposeAudio, mode, onExit, router]);
  const { t, isAr, lang, setLang } = useI18n();

  // Welcome/briefing voice: Arabic entrant hears Arabic, English
  // entrant hears English, following the selected entry language.
  // Starts only from its toggle button (no autoplay); switching
  // language while it plays stops the old language at once and
  // starts the new one from the beginning; starting the test,
  // exiting, natural end and unmount all return it to stopped.
  const welcomeAudioRef = useRef<HTMLAudioElement | null>(null);
  const welcomeFireAr = "/api/welcome-audio/welcome-fire-ar";
  const welcomeFireEn = "/api/welcome-audio/welcome-fire-en";
  const [welcomePlaying, setWelcomePlaying] = useState(false);
  const [welcomeLoading, setWelcomeLoading] = useState(false);
  const [welcomeError, setWelcomeError] = useState(false);
  const welcomePlayingRef = useRef(false);
  const stopWelcome = useCallback(() => {
    const audio = welcomeAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.remove();
      welcomeAudioRef.current = null;
    }
    welcomePlayingRef.current = false;
    setWelcomePlaying(false);
    setWelcomeLoading(false);
  }, []);
  stopWelcomeRef.current = stopWelcome;
  const playWelcome = useCallback((src: string) => {
    // A fresh element per play: reusing one element and swapping src
    // (Arabic -> English while playing) can abort the new file's load
    // before it starts, leaving English silent.
    const previous = welcomeAudioRef.current;
    if (previous) {
      previous.pause();
      previous.removeAttribute("src");
      previous.remove();
    }
    setWelcomeError(false);
    setWelcomeLoading(true);
    const audio = document.createElement("audio");
    audio.src = src;
    audio.preload = "auto";
    audio.volume = 1;
    audio.setAttribute("playsinline", "");
    audio.style.display = "none";
    document.body.appendChild(audio);
    audio.oncanplay = () => {
      if (welcomeAudioRef.current === audio) setWelcomeLoading(false);
    };
    audio.onplaying = () => {
      if (welcomeAudioRef.current === audio) setWelcomeLoading(false);
    };
    audio.onended = () => {
      if (welcomeAudioRef.current !== audio) return;
      welcomePlayingRef.current = false;
      setWelcomePlaying(false);
      setWelcomeLoading(false);
      audio.remove();
      welcomeAudioRef.current = null;
    };
    audio.onerror = () => {
      if (welcomeAudioRef.current !== audio) return;
      welcomePlayingRef.current = false;
      setWelcomePlaying(false);
      setWelcomeLoading(false);
      setWelcomeError(true);
      audio.remove();
      welcomeAudioRef.current = null;
    };
    welcomeAudioRef.current = audio;
    welcomePlayingRef.current = true;
    setWelcomePlaying(true);
    const started = audio.play();
    if (started) {
      started.catch(() => {
        if (welcomeAudioRef.current !== audio) return;
        welcomePlayingRef.current = false;
        setWelcomePlaying(false);
        setWelcomeLoading(false);
        setWelcomeError(true);
      });
    }
  }, []);
  const toggleWelcome = useCallback(() => {
    if (!welcomeVoiceEnabled) { stopWelcome(); return; }
    if (welcomePlayingRef.current) stopWelcome();
    else playWelcome(lang === "ar" ? welcomeFireAr : welcomeFireEn);
  }, [lang, playWelcome, stopWelcome, welcomeVoiceEnabled, welcomeFireAr, welcomeFireEn]);
  const welcomeLangRef = useRef(lang);
  useEffect(() => {
    if (welcomeLangRef.current === lang) return;
    welcomeLangRef.current = lang;
    if (welcomePlayingRef.current) {
      playWelcome(lang === "ar" ? welcomeFireAr : welcomeFireEn);
    }
  }, [lang, playWelcome, welcomeFireAr, welcomeFireEn]);
  useEffect(
    () => () => {
      const audio = welcomeAudioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.remove();
      }
      welcomePlayingRef.current = false;
    },
    [],
  );
  // Preload the current-language welcome voice on entry so Play starts
  // promptly; the route also supports Range for progressive playback.
  useEffect(() => {
    if (!welcomeVoiceEnabled) return;
    const preload = document.createElement("audio");
    preload.preload = "auto";
    preload.src = lang === "ar" ? welcomeFireAr : welcomeFireEn;
    preload.load();
    return () => {
      preload.removeAttribute("src");
      preload.remove();
    };
  }, [lang, welcomeVoiceEnabled, welcomeFireAr, welcomeFireEn]);

  const isArRef = useRef(isAr);
  isArRef.current = isAr;
  const room: Sim3dRoomConfig =
    getSim3dRoom(scenarioCode) ?? (getSim3dRoom("KITCHEN_OIL_FIRE") as Sim3dRoomConfig);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameState>(freshGame(roomKind));
  const sceneRef = useRef<SceneRefs | null>(null);
  const applyQualityRef = useRef<((tier: QualityTier) => void) | null>(null);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [outcome, setOutcome] = useState<Sim3dScoreOutcome | null>(null);
  const [qualitySetting, setQualitySetting] = useState<QualitySetting>("auto");
  const qualitySettingRef = useRef<QualitySetting>("auto");
  const [showRubric, setShowRubric] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishNotifiedRef = useRef(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [runId, setRunId] = useState(0);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [joyBase, setJoyBase] = useState<{ x: number; y: number } | null>(null);
  const joyTouchRef = useRef<{ id: number; startX: number; startY: number; at: number } | null>(null);

  // Mobile fullscreen/scroll-lock: on some phones the page around the
  // simulator is taller than the viewport, so the page scrolls under
  // the trainee's thumbs while the timer runs. During play the
  // simulator becomes a fixed full-viewport layer, body scroll is
  // locked, and (where supported, e.g. Android Chrome) real
  // fullscreen is requested from the Start tap. iOS Safari has no
  // element fullscreen on iPhone — the fixed 100dvh layer + scroll
  // lock is the fallback there.
  const exitFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    } catch { /* unsupported */ }
  }, []);

  const enterFullscreen = useCallback(() => {
    const el = rootRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void }) | null;
    if (!el) return;
    // Desktop keeps pointer-lock only; fullscreen is for touch/small screens.
    const touchLike = window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 1024;
    if (!touchLike || document.fullscreenElement) return;
    try {
      if (el.requestFullscreen) {
        void el.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions).catch(() => {
          try { void el.requestFullscreen().catch(() => {}); } catch { /* fallback layer */ }
        });
      } else if (el.webkitRequestFullscreen) {
        void el.webkitRequestFullscreen();
      }
    } catch { /* fixed-layer fallback still applies */ }
  }, []);

  const playing = hud.started && !hud.finished;
  useEffect(() => {
    if (!playing) return;
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      bodyTouchAction: body.style.touchAction,
      scrollY: window.scrollY,
    };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.touchAction = "none";
    window.scrollTo(0, 0);
    const preventScroll = (e: TouchEvent) => {
      // Block page drag / pull-to-refresh outside scrollable cards.
      if (!(e.target as HTMLElement | null)?.closest?.("[data-sim-scrollable]")) e.preventDefault();
    };
    document.addEventListener("touchmove", preventScroll, { passive: false });
    return () => {
      document.removeEventListener("touchmove", preventScroll);
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      body.style.overscrollBehavior = prev.bodyOverscroll;
      body.style.touchAction = prev.bodyTouchAction;
    };
  }, [playing]);


  // Compact choice bar hides after a pick; reappears on re-entering range.
  const [choiceBarHidden, setChoiceBarHidden] = useState(false);
  // Spray-button pointer tracked separately so holding spray never
  // blocks move/look touches, and sliding the spray thumb aims.
  const sprayTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  // Desktop FPS control: pointer lock hides the cursor and mouse
  // movement looks/aims. `isDesktop` = fine pointer (mouse) device.
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [lockFailed, setLockFailed] = useState(false);
  // Portrait phones (بالطول): many trainees will not rotate to
  // landscape, so portrait gets its own fully playable layout —
  // bottom action grid, compact top bars, wider vertical FOV —
  // instead of squeezed landscape buttons. Landscape unchanged.
  const [isPortrait, setIsPortrait] = useState(false);
  // WebGL context loss (GPU reset under memory pressure, rotating or
  // entering fullscreen on a weak phone) leaves the last frame stuck
  // on screen while the HUD/timer keep running. Track it so the
  // mission clock pauses and the trainee sees a resume prompt
  // instead of a frozen picture (owner report 2026-12-29).
  const [contextLost, setContextLost] = useState(false);
  const contextLostRef = useRef(false);
  const restoreContextRef = useRef<(() => void) | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Wide-but-controlled FOV for peripheral awareness (fire, extinguisher,
  // alarm, exit): ~80° desktop landscape, ~75° mobile, slider 65-95°.
  const [fov, setFov] = useState(80);
  const fovRef = useRef(80);
  const fovTouchedRef = useRef(false);
  // Touch/mouse sensitivity (⚙): low/normal/high, persisted per
  // device, applied to joystick movement AND drag/spray/mouse look.
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>("normal");
  const sensitivityRef = useRef<SensitivityLevel>("normal");
  useEffect(() => {
    try {
      const saved = parseSensitivity(window.localStorage.getItem(SENSITIVITY_STORAGE_KEY));
      sensitivityRef.current = saved;
      setSensitivity(saved);
    } catch { /* storage unavailable — normal default */ }
  }, []);
  const changeSensitivity = useCallback((level: SensitivityLevel) => {
    sensitivityRef.current = level;
    setSensitivity(level);
    try { window.localStorage.setItem(SENSITIVITY_STORAGE_KEY, level); } catch { /* best-effort */ }
  }, []);

  const say = useCallback((message: string) => {
    setHud((h) => ({ ...h, message }));
  }, []);
  // Deduction banner is transient: clear it after a few seconds so
  // guidance messages become visible again (they hide behind it).
  const deductionTimerRef = useRef<number | null>(null);
  const scheduleDeductionClear = useCallback(() => {
    if (deductionTimerRef.current) window.clearTimeout(deductionTimerRef.current);
    deductionTimerRef.current = window.setTimeout(() => {
      deductionTimerRef.current = null;
      setHud((h) => (h.lastDeduction ? { ...h, lastDeduction: null } : h));
    }, 4500);
  }, []);
  useEffect(() => () => {
    if (deductionTimerRef.current) window.clearTimeout(deductionTimerRef.current);
  }, []);

  const emit = useCallback(
    (type: Sim3dEvent["type"], extra: Partial<Sim3dEvent> = {}) => {
      const game = gameRef.current;
      game.events.push({ type, atSeconds: Math.round(game.elapsed * 10) / 10, ...extra });
      const scored = scoreSim3dEvents(game.events, {
        requiresHeatIsolation: !isChoiceRoom,
        scenarioCode: room.scenarioCode,
        scenarioSeconds: room.scenarioSeconds,
      });
      const fresh = scored.deductions.slice(game.deductionCount);
      game.deductionCount = scored.deductions.length;
      // Prototype: every deduction sounds the error beep.
      if (fresh.length) { sndError(); scheduleDeductionClear(); }
      setHud((h) => ({
        ...h,
        score: scored.score,
        lastDeduction: fresh.length
          ? `${fresh[fresh.length - 1].points} — ${isAr ? fresh[fresh.length - 1].reasonAr : fresh[fresh.length - 1].reasonEn}`
          : h.lastDeduction,
      }));
      return scored;
    },
    [isAr, isChoiceRoom, room.scenarioCode, room.scenarioSeconds, sndError, scheduleDeductionClear],
  );

  const finish = useCallback(
    (rawType: Simulator3DEndReason, detail?: string) => {
      const game = gameRef.current;
      if (game.finished) return;
      // Fire already out: any end path records the accomplished
      // mission, never "ended with the fire still burning".
      const type: Simulator3DEndReason =
        rawType === "ended_early" && game.intensity <= 0.03 ? "fire_out" : rawType;
      game.finished = true;
      game.squeezing = false;
      game.keys.clear();
      if (document.pointerLockElement) document.exitPointerLock();
      exitFullscreen();
      const scored = emit(type, detail ? { detail } : {});
      setOutcome(scored);
      setHud((h) => ({ ...h, finished: true, spraying: false, score: scored.score }));
      // Prototype sounds: ok beep the moment the fire goes out, then
      // the result beep (ok if passed, error if not). In-site the
      // result follows immediately, so sequence them instead of
      // overlapping. Beds ramp down and the context is disposed
      // once the beeps finish — no audio leaks past the result.
      if (type === "fire_out") sndOk();
      delaySnd(
        () => {
          if (scored.passed) sndOk();
          else sndError();
        },
        type === "fire_out" ? 400 : 0,
      );
      const audio = audioRef.current;
      if (audio) {
        try {
          audio.sprayGain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
          audio.fireGain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.2);
          audio.crackleGain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.08);
        } catch {
          /* audio unavailable — stay silent */
        }
        if (disposeTimerRef.current !== null) {
          window.clearTimeout(disposeTimerRef.current);
        }
        disposeTimerRef.current = window.setTimeout(disposeAudio, 1000);
      }
      // Submit exactly once, whatever the ending (fire out, timeout,
      // empty, or preview end). The runner posts the event log and the
      // server re-scores it; this guard plus game.finished above make
      // a second submission from this mount impossible.
      if (!finishNotifiedRef.current) {
        finishNotifiedRef.current = true;
        onFinishRef.current?.({
          scenarioCode: room.scenarioCode,
          mode,
          endedBy: type,
          events: [...game.events],
          outcome: scored,
        });
      }
    },
    [delaySnd, disposeAudio, emit, exitFullscreen, mode, room.scenarioCode, sndError, sndOk],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const emitRef = useRef(emit);
  emitRef.current = emit;

  // ── Actions (all available; no hinting at the correct order) ──
  const extName = useCallback(
    (type: ExtinguisherVariant) =>
      type === "CO2"
        ? t("CO₂ extinguisher", "طفاية CO₂")
        : type === "DRY_POWDER_ABC"
          ? t("ABC dry-powder extinguisher", "طفاية البودرة الجافة ABC")
          : type === "WATER"
            ? t("water extinguisher", "طفاية الماء")
            : type === "FOAM_AFFF"
              ? t("AFFF foam extinguisher", "طفاية رغوة AFFF")
            : t("wet-chemical extinguisher", "الطفاية الكيميائية الرطبة"),
    [t],
  );

  // Swap the held viewmodel's label/band/spray colour to the chosen agent.
  const applyViewmodelType = useCallback((type: ExtinguisherVariant) => {
    const refs = sceneRef.current;
    if (!refs) return;
    const label = refs.viewmodel.getObjectByName("ext-label") as THREE.Mesh | undefined;
    if (label) {
      const mat = label.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.map = extinguisherLabelTexture(type);
      mat.needsUpdate = true;
    }
    const band = refs.viewmodel.getObjectByName("ext-band") as THREE.Mesh | undefined;
    if (band) (band.material as THREE.MeshStandardMaterial).color.setHex(EXT_BAND_COLOR[type]);
    const pin = refs.viewmodel.getObjectByName("safety-pin");
    if (pin) {
      pin.visible = true;
      pin.position.set(0.02, 0.655, 0.035);
      pin.rotation.set(0, 0, 0);
    }
    refs.viewNozzle.scale.setScalar(type === "CO2" ? 1.45 : 1);
    const sprayMat = refs.spray.material as THREE.PointsMaterial;
    if (type === "CO2") { sprayMat.color.setHex(0xeaf6ff); sprayMat.opacity = 0.38; }
    else if (type === "DRY_POWDER_ABC") { sprayMat.color.setHex(0xffffff); sprayMat.opacity = 0.68; }
    else if (type === "WATER") { sprayMat.color.setHex(0x9fd4ff); sprayMat.opacity = 0.55; }
    else if (type === "FOAM_AFFF") { sprayMat.color.setHex(0xfff6dd); sprayMat.opacity = 0.72; }
    else if (type === "WET_CHEMICAL") { sprayMat.color.setHex(0xf5e6c8); sprayMat.opacity = 0.6; }
  }, []);

  // Critical error: -20 and shown, but NO auto-exit (Yaser): the
  // trainee stays in control for the full mission duration and must
  // still complete the objective / withdraw safely / run the clock.
  const criticalFinish = useCallback(
    (code: string) => {
      const game = gameRef.current;
      if (game.finished || game.criticalCodes.has(code)) return;
      game.criticalCodes.add(code);
      emit("critical_error", { detail: code });
      say(t(
        "Critical safety error (-20). The mission continues — complete the objective.",
        "خطأ سلامة حرج (خصم 20). المهمة مستمرة — أكمل الهدف.",
      ));
    },
    [emit, say, t],
  );
  const criticalFinishRef = useRef(criticalFinish);
  criticalFinishRef.current = criticalFinish;

  const liftExtinguisher = useCallback((preferred?: ExtinguisherVariant) => {
    if (isChoiceRoom) {
      initAudio();
      const game = gameRef.current;
      const refs = sceneRef.current;
      if (!game.started || game.finished || !refs) return;
      // Nearest wall unit at the choice point.
      let nearest = -1;
      let nearestDist = Infinity;
      refs.extUnits.forEach((unit, i) => {
        const d = Math.hypot(game.pos.x - unit.pos.x, game.pos.z - unit.pos.z);
        if (d < nearestDist) { nearestDist = d; nearest = i; }
      });
      if (preferred) {
        const idx = refs.extUnits.findIndex((u) => u.type === preferred);
        if (idx >= 0) {
          nearest = idx;
          nearestDist = Math.hypot(game.pos.x - refs.extUnits[idx].pos.x, game.pos.z - refs.extUnits[idx].pos.z);
        }
      }
      if (nearest < 0 || nearestDist > 2.6) {
        say(isArchiveRoom
          ? t(
              "People first. The extinguisher point is on the south wall by the main exit: water, ABC powder, CO₂, or wet chemical — only for a small fire with the exit behind you.",
              "الأشخاص أولًا. نقطة الطفايات على الجدار الجنوبي قرب المخرج الرئيسي: ماء، بودرة ABC، CO₂، أو كيميائية رطبة — لحريق صغير فقط والمخرج خلفك.",
            )
          : isIndustrialRoom
          ? t(
              "Go to the extinguisher point on the south wall and choose a type: ABC powder, foam AFFF, CO₂, wet chemical, or water.",
              "توجّه لنقطة الطفايات على الجدار الجنوبي واختر النوع: بودرة ABC أو رغوة AFFF أو CO₂ أو كيميائية رطبة أو ماء.",
            )
          : isWarehouseRoom
          ? t(
              "Go to the extinguisher point by the exit and choose a type: water, ABC powder, CO₂, or wet chemical.",
              "توجّه لنقطة الطفايات قرب المخرج واختر النوع: ماء، بودرة ABC، CO₂، أو كيميائية رطبة.",
            )
          : isGasStationRoom
          ? t(
              "Go to the extinguisher point by the shop exit and choose a type: foam AFFF, ABC powder, CO₂, or water.",
              "توجّه لنقطة الطفايات قرب مخرج المتجر واختر النوع: رغوة AFFF أو بودرة ABC أو CO₂ أو ماء.",
            )
          : isTransformerRoom
          ? t(
              "Go to the extinguisher point by the gate and choose a type: CO₂, ABC powder, or water.",
              "توجّه لنقطة الطفايات قرب البوابة واختر النوع: CO₂ أو بودرة ABC أو ماء.",
            )
          : t(
              "Go to the extinguisher point by the exit and choose a type: CO₂, ABC powder, or water.",
              "توجّه لنقطة الطفايات قرب المخرج واختر النوع: CO₂ أو بودرة ABC أو ماء.",
            ));
        return;
      }
      const unit = refs.extUnits[nearest];
      if (game.hasExtinguisher && game.extType === unit.type) {
        say(t(`You are already holding the ${extName(unit.type)}.`, `أنت تحمل ${extName(unit.type)} بالفعل.`));
        return;
      }
      const swapping = game.hasExtinguisher;
      if (swapping && game.extType) {
        // Put the held unit back on its bracket, take the new one.
        const old = refs.extUnits.find((u) => u.type === game.extType);
        if (old) {
          old.group.visible = true;
          old.group.position.copy(old.pos);
          old.group.rotation.set(0, old.rotY ?? 1.35, 0);
          old.marker.visible = true;
        }
        emit("extinguisher_swapped", { detail: unit.type });
      } else {
        emit("extinguisher_chosen", { detail: unit.type });
        emit("extinguisher_lifted", { detail: unit.type });
      }
      game.hasExtinguisher = true;
      game.extType = unit.type;
      game.pinRemoved = false;
      game.hoseGrabbed = false;
      game.fill = 100;
      game.emptyEmitted = false;
      game.agentOnFireEmitted = false;
      game.squeezing = false;
      game.pickupUnit = nearest;
      game.pickupAnim = 0;
      unit.marker.visible = false;
      refs.viewmodel.visible = false;
      applyViewmodelType(unit.type);
      say(swapping
        ? t(`Swapped to the ${extName(unit.type)}.`, `بدّلت إلى ${extName(unit.type)}.`)
        : t(`Lifted the ${extName(unit.type)} off its bracket.`, `رفعت ${extName(unit.type)} عن الحامل.`));
      setHud((h) => ({
        ...h, hasExtinguisher: true, extinguisherType: unit.type,
        pinRemoved: false, hoseGrabbed: false, fill: 100,
      }));
      sndClick();
      delaySnd(sndOk, 120);
      return;
    }
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || game.hasExtinguisher) return;
    const dist = Math.hypot(game.pos.x - (refs?.bracketPos.x ?? -3.78), game.pos.z - (refs?.bracketPos.z ?? 1.45));
    if (dist > 1.6) {
      say(t("Go to the wall-mounted extinguisher by the exit and lift it off its bracket.", "توجّه للطفاية المعلّقة على الحامل قرب المخرج وارفعها عنه."));
      return;
    }
    game.hasExtinguisher = true;
    game.pickupAnim = 0;
    if (refs) {
      refs.marker.visible = false;
    }
    emit("extinguisher_lifted");
    say(t("Wet-chemical extinguisher lifted off the bracket.", "رفعت الطفاية الكيميائية الرطبة عن الحامل."));
    setHud((h) => ({ ...h, hasExtinguisher: true }));
    sndClick();
    delaySnd(sndOk, 120);
  }, [applyViewmodelType, delaySnd, emit, extName, initAudio, isArchiveRoom, isChoiceRoom, isGasStationRoom, isIndustrialRoom, isTransformerRoom, say, sndClick, sndOk, t]);

  const pullPin = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || game.pinRemoved) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.pinRemoved = true;
    game.pinAnim = 0;
    emit("pin_removed");
    setHud((h) => ({ ...h, pinRemoved: true }));
    sndClick();
    delaySnd(sndOk, 90);
  }, [delaySnd, emit, initAudio, say, sndClick, sndOk, t]);

  const grabHose = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || game.hoseGrabbed) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.hoseGrabbed = true;
    emit("hose_grabbed", { pinRemoved: game.pinRemoved });
    setHud((h) => ({ ...h, hoseGrabbed: true }));
    if (game.pinRemoved) sndOk();
  }, [emit, initAudio, say, sndOk, t]);

  const isolateHeat = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished) return;
    if (game.heatIsolated) {
      say(t("Gas already isolated.", "الغاز مغلق بالفعل."));
      return;
    }
    const valve = refs?.valvePos ?? new THREE.Vector3(0.18, 1.32, -3.05);
    const dist = Math.hypot(game.pos.x - valve.x, game.pos.z - valve.z);
    // Generous range: the valve sits on the back wall behind the
    // counter (z=-3.05) while colliders keep the trainee at z>=-2.06,
    // so the closest reachable distance is ~1.0 m; 2.6 m lets him
    // isolate from a safe side position without leaning over flames.
    if (dist > 2.6) {
      say(t("Move closer to the gas valve beside the stove.", "اقترب من محبس الغاز بجانب الموقد."));
      return;
    }
    game.heatIsolated = true;
    game.valveAnim = 0;
    if (refs) refs.valveWheelMat.color.setHex(0x2e9e4f);
    emit("heat_isolated");
    say(t("Gas isolated. Heat source off.", "تم إغلاق الغاز. مصدر الحرارة متوقف."));
    setHud((h) => ({ ...h, heatIsolated: true }));
    sndOk();
  }, [emit, initAudio, say, sndOk, t]);

  const archiveRoute = useCallback((person: ArchivePerson, dest: "main" | "side") => {
    const from = person.group.position;
    const slot = dest === "side"
      ? person.role === "wheelchair"
        ? person.outSlot
        : new THREE.Vector3(6.95 + (person.id.length % 2) * 0.5, 0, 0.62 + (person.id.charCodeAt(0) % 5) * 0.52)
      : person.outSlot;
    const pts: THREE.Vector3[] = [];
    const aisleZ = dest === "main" ? 3.9 : 2.9;
    if (person.role === "clerk" && from.z < -1.4 && from.x > 3.5) {
      // Clerk deep by the east shelves/documents: cut diagonally to
      // the central aisle instead of walking the shelf/desk line.
      pts.push(new THREE.Vector3(3.2, 0, aisleZ));
    } else if (from.x < -3.8 && from.z < 0.5) {
      pts.push(new THREE.Vector3(-5.35, 0, from.z));
      pts.push(new THREE.Vector3(-5.35, 0, aisleZ));
    } else if (Math.abs(from.z - aisleZ) > 0.4) {
      pts.push(new THREE.Vector3(from.x, 0, aisleZ));
    }
    if (dest === "main") {
      pts.push(new THREE.Vector3(-2.4, 0, 3.9));
      pts.push(new THREE.Vector3(-4.6, 0, 4.8));
      pts.push(new THREE.Vector3(-4.6, 0, 6.05));
    } else {
      pts.push(new THREE.Vector3(3.4, 0, 2.9));
      pts.push(new THREE.Vector3(5.7, 0, 1.8));
      pts.push(new THREE.Vector3(6.95, 0, 1.6));
    }
    pts.push(slot.clone());
    person.route = pts;
    person.routeIdx = 0;
    person.dest = dest;
    person.stuckX = from.x;
    person.stuckZ = from.z;
    person.stuckSince = gameRef.current.elapsed;
  }, []);
  const archiveRouteRef = useRef(archiveRoute);
  archiveRouteRef.current = archiveRoute;


  const raiseAlarm = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished) return;
    if (game.alarmRaised) {
      say(t("Alarm already raised.", "الإنذار مُطلق بالفعل."));
      return;
    }
    const alarm = refs?.alarmPos ?? new THREE.Vector3(-3.95, 1.42, 3.05);
    if (Math.hypot(game.pos.x - alarm.x, game.pos.z - alarm.z) > (isGasStationRoom || isIndustrialRoom || isArchiveRoom ? 2.4 : 1.9)) {
      say(isArchiveRoom
        ? t("Move closer to the fire alarm call point on the south wall by the main exit.", "اقترب من نقطة إنذار الحريق على الجدار الجنوبي قرب المخرج الرئيسي.")
        : isIndustrialRoom
        ? t("Move closer to the fire alarm call point on the south wall.", "اقترب من نقطة إنذار الحريق على الجدار الجنوبي.")
        : isGasStationRoom
        ? t("Move closer to the fire alarm call point by the safe exit.", "اقترب من نقطة إنذار الحريق بجانب المخرج الآمن.")
        : isTransformerRoom
        ? t("Move closer to the fire alarm call point by the gate.", "اقترب من نقطة إنذار الحريق بجانب البوابة.")
        : t("Move closer to the fire alarm call point by the exit door.", "اقترب من نقطة إنذار الحريق بجانب باب المخرج."));
      return;
    }
    game.alarmRaised = true;
    if (refs?.alarmMat) refs.alarmMat.color.setHex(0x2e9e4f);
    emit("alarm_raised");
    // Industrial: workers who know the procedure evacuate on the
    // alarm; the pushing/frozen/belongings workers still need a
    // direct shout or click — panic does not follow the sounder.
    if (isIndustrialRoom && refs?.workers) {
      for (const worker of refs.workers) {
        if (worker.role === "normal") worker.directed = true;
      }
    }
    // Archive: alarm alone moves ordinary visitors to the main exit;
    // wheelchair visitor, mother/child, clerk, filming and lift
    // visitors still need direct direction/assist in person.
    if (isArchiveRoom && refs?.people) {
      for (const person of refs.people) {
        if (person.role === "ordinary" && !person.out && person.state === "idle") {
          person.directed = true;
          person.state = "evacuating";
          archiveRoute(person, "main");
        }
      }
    }
    say(isArchiveRoom
      ? t("Fire alarm raised. Ordinary visitors are evacuating through the main exit — now direct the special cases in person: wheelchair visitor, mother and hidden child, clerk, filming visitor, lift visitor. Smoke is filling the corridor side.", "تم إطلاق إنذار الحريق. الزوار العاديون يخلون من المخرج الرئيسي — الآن وجّه الحالات الخاصة بنفسك: زائرة الكرسي المتحرك، الأم والطفل المختبئ، الموظف، الزائر الذي يصوّر، وزائر المصعد. الدخان يملأ جهة الممر.")
      : isIndustrialRoom
      ? t("Fire alarm raised. Workers who know the procedure are evacuating to the muster point — direct anyone still pushing, frozen or going back.", "تم إطلاق إنذار الحريق. العمال الذين يعرفون الإجراء يخلون لنقطة التجمع — وجّه من ما زال يتقدم أو متجمدًا أو عائدًا.")
      : isGasStationRoom
      ? t("Fire alarm raised. Forecourt alerted — customers upwind, no vehicle may start or move.", "تم إطلاق إنذار الحريق وتنبيه الساحة — العملاء عكس اتجاه الريح، ولا تُشغَّل أو تُحرَّك أي مركبة.")
      : isTransformerRoom
      ? t("Fire alarm raised. Yard alerted — keep everyone behind the barrier.", "تم إطلاق إنذار الحريق وتنبيه الساحة — أبقِ الجميع خلف الحاجز.")
      : isWarehouseRoom
        ? t("Fire alarm raised. Warehouse alerted — evacuation started.", "تم إطلاق إنذار الحريق وتنبيه المستودع — بدأ الإخلاء.")
        : t("Fire alarm raised. Occupants alerted.", "تم إطلاق إنذار الحريق وتنبيه الموجودين."));
    setHud((h) => ({ ...h, alarmRaised: true }));
    sndAlarm();
  }, [archiveRoute, emit, initAudio, isArchiveRoom, isGasStationRoom, isIndustrialRoom, isTransformerRoom, isWarehouseRoom, say, sndAlarm, t]);

  const isolatePower = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished) return;
    if (isIndustrialRoom) {
      // Industrial slot: emergency-stop pedestal 8 m from the unit.
      // Stops line 3; energy isolation is the separate wall isolator.
      if (game.estopPressed) {
        say(t("Emergency stop already pressed — line 3 is stopped. Now isolate the energy at the wall isolator.", "زر الإيقاف الطارئ مضغوط بالفعل — الخط 3 متوقف. الآن اعزل الطاقة من مفتاح العزل على الجدار."));
        return;
      }
      const stop = refs?.valvePos ?? new THREE.Vector3(0.8, 1.2, 3.05);
      if (Math.hypot(game.pos.x - stop.x, game.pos.z - stop.z) > 2.4) {
        say(t(
          "Move to the yellow emergency-stop pedestal — it is 8 metres from the hydraulic unit. Never reach into the mist.",
          "توجّه لقاعدة زر الإيقاف الطارئ الصفراء — على بعد 8 أمتار من الوحدة الهيدروليكية. لا تمد يدك داخل الرذاذ أبدًا.",
        ));
        return;
      }
      game.estopPressed = true;
      game.valveAnim = 0;
      if (refs) refs.valveWheelMat.color.setHex(0x2e9e4f);
      emit("estop_pressed", { detail: "LINE_3" });
      say(t(
        "Emergency stop pressed — line 3 stopped, mist easing. Move the operators and workers to the muster point, raise the alarm, then isolate the energy.",
        "ضُغط الإيقاف الطارئ — توقف الخط 3 وخفّ الرذاذ. أبعد المشغّلين والعمال لنقطة التجمع، أطلق الإنذار، ثم اعزل الطاقة.",
      ));
      setHud((h) => ({ ...h, estopPressed: true }));
      sndOk();
      return;
    }
    if (isGasStationRoom) {
      // Gas-station slot: remote emergency fuel shut-off beside the
      // safe exit (his content). game.powerIsolated is the internal
      // "fuel isolated" flag; the scored event is power_isolated
      // with detail FUEL_STOP.
      if (game.powerIsolated) {
        say(t("Fuel already isolated at the remote emergency stop.", "الوقود معزول بالفعل بزر الإيقاف الطارئ عن بُعد."));
        return;
      }
      const stop = refs?.valvePos ?? new THREE.Vector3(-0.95, 1.42, 5.5);
      if (Math.hypot(game.pos.x - stop.x, game.pos.z - stop.z) > 2.4) {
        say(t(
          "Move to the yellow emergency fuel stop beside the safe exit — never approach the dispenser to isolate.",
          "توجّه لزر إيقاف الوقود الطارئ الأصفر قرب المخرج الآمن — لا تقترب من المضخة للعزل أبدًا.",
        ));
        return;
      }
      game.powerIsolated = true;
      game.valveAnim = 0;
      if (refs) refs.valveWheelMat.color.setHex(0x2e9e4f);
      emit("power_isolated", { detail: "FUEL_STOP" });
      say(t(
        "Emergency fuel stop pressed — dispensers isolated remotely, fuel flow stopped. Call the fire service; only a small incipient fire may be tackled, upwind.",
        "ضُغط إيقاف الوقود الطارئ — عُزلت المضخات عن بُعد وتوقف تدفق الوقود. اتصل بالإطفاء؛ لا يُعالج إلا حريق صغير في بدايته ومن عكس الريح.",
      ));
      setHud((h) => ({ ...h, powerIsolated: true }));
      sndOk();
      return;
    }
    if (isWarehouseRoom) {
      // Warehouse slot: confirm the evacuation route / exit is clear
      // (his sequence: alarm -> evacuate along the wall -> confirm
      // exits -> fire team). game.powerIsolated is the internal
      // "exit confirmed" flag for this room; the scored event is
      // exit_confirmed.
      if (game.powerIsolated) {
        say(t("Exit route already confirmed clear.", "طريق الإخلاء والمخرج مؤكدان خاليين بالفعل."));
        return;
      }
      const plate = refs?.valvePos ?? new THREE.Vector3(-1.5, 1.42, 5.42);
      if (Math.hypot(game.pos.x - plate.x, game.pos.z - plate.z) > 2.4) {
        say(t(
          "Move to the fire door behind you and confirm the evacuation route and exit are clear.",
          "توجّه لباب الحريق خلفك وتأكد أن طريق الإخلاء والمخرج خاليان.",
        ));
        return;
      }
      game.powerIsolated = true;
      if (refs) refs.valveWheelMat.color.setHex(0x2e9e4f);
      emit("exit_confirmed");
      say(t(
        "Exit route confirmed clear. Fire team called — only trained staff tackle a small fire, exit behind you.",
        "تم التأكد من خلو طريق الإخلاء والمخرج. استُدعيت فرقة الحريق — الموظفون المدربون فقط يتعاملون مع حريق صغير والمخرج خلفك.",
      ));
      setHud((h) => ({ ...h, powerIsolated: true }));
      sndOk();
      return;
    }
    if (game.powerIsolated) {
      say(isTransformerRoom
        ? game.controlNotified
          ? t("Transformer already isolated.", "المحول معزول بالفعل.")
          : t(
              "Transformer already isolated — now notify the control room at the phone/radio point by the gate.",
              "المحول معزول بالفعل — الآن أبلغ غرفة التحكم من نقطة الهاتف/اللاسلكي قرب البوابة.",
            )
        : t("Power already isolated.", "التيار معزول بالفعل."));
      return;
    }
    const isolator = refs?.valvePos ?? new THREE.Vector3(3.9, 1.45, 0.6);
    if (Math.hypot(game.pos.x - isolator.x, game.pos.z - isolator.z) > 2.4) {
      say(isTransformerRoom
          ? t(
              "Move closer to the transformer isolation switch on the side fence — do not cross the safety barrier.",
              "اقترب من مفتاح عزل المحول على السور الجانبي — لا تتجاوز حاجز الأمان.",
            )
          : t(
            "Move closer to the main breaker on the side wall — do not stand in front of the arcing panel.",
            "اقترب من القاطع الرئيسي على الجدار الجانبي — لا تقف أمام اللوحة المشتعلة.",
          ));
      return;
    }
    game.powerIsolated = true;
    game.valveAnim = 0;
    if (refs) refs.valveWheelMat.color.setHex(0x2e9e4f);
    // Technician's local emergency isolation: correct with no
    // deduction, same as control-room isolation — but notifying
    // control afterwards is still mandatory before fighting.
    emit("power_isolated", isTransformerRoom ? { detail: "TECHNICIAN" } : {});
    say(isTransformerRoom
        ? game.controlNotified
        ? t(
            "Transformer isolated by the technician — de-energisation confirmed. Arcing stopped; now tackle the oil-pool fire from a safe distance.",
            "عزل الفني المحول محليًا — تأكد فصل التيار. توقف القوس الكهربائي؛ الآن عالج حريق بركة الزيت من مسافة آمنة.",
          )
        : t(
            "Transformer isolated by the technician — arcing stopped. Now notify the control room at the phone/radio point by the gate before fighting the fire.",
            "عزل الفني المحول محليًا — توقف القوس الكهربائي. الآن أبلغ غرفة التحكم من نقطة الهاتف/اللاسلكي قرب البوابة قبل مكافحة الحريق.",
          )
      : t(
          "Power isolated at the main breaker. Arcing stopped — now it is an ordinary cable fire.",
          "تم عزل التيار من القاطع الرئيسي. توقف القوس الكهربائي — الآن هو حريق كابلات عادي.",
        ));
    setHud((h) => ({ ...h, powerIsolated: true }));
    sndOk();
  }, [emit, initAudio, isGasStationRoom, isIndustrialRoom, isTransformerRoom, isWarehouseRoom, say, sndOk, t]);

  // Control-room phone/radio point (transformer yard). Before
  // isolation: request isolation from control — the call itself
  // notifies control (mandatory), confirmation lands after a short
  // ringing delay and arcing stops. After a local technician
  // isolation: notify control. Either isolation path is correct
  // with no deduction; using the second path afterwards is free.
  const requestControl = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!isTransformerRoom || !game.started || game.finished) return;
    if (game.controlPending) {
      say(t(
        "Confirming with the control room…",
        "جارٍ تأكيد العزل من التحكم…",
      ));
      return;
    }
    if (game.powerIsolated && game.controlNotified) {
      say(t(
        "Transformer already isolated and the control room already notified.",
        "المحول معزول بالفعل وغرفة التحكم مُبلَّغة بالفعل.",
      ));
      sndClick();
      return;
    }
    const phone = refs?.controlPos ?? new THREE.Vector3(1.85, 1.42, 4.88);
    if (Math.hypot(game.pos.x - phone.x, game.pos.z - phone.z) > 2.4) {
      say(game.powerIsolated
        ? t(
            "Move closer to the control-room phone/radio point by the gate to notify control.",
            "اقترب من نقطة هاتف/لاسلكي غرفة التحكم قرب البوابة لإبلاغ التحكم.",
          )
        : t(
            "Move closer to the control-room phone/radio point by the gate to request isolation — or isolate locally at the technician switch on the side fence.",
            "اقترب من نقطة هاتف/لاسلكي غرفة التحكم قرب البوابة لطلب العزل — أو اعزل محليًا من مفتاح الفني على السور الجانبي.",
          ));
      return;
    }
    const notifyOnly = game.powerIsolated;
    game.controlPending = true;
    setHud((h) => ({ ...h, controlPending: true }));
    if (!notifyOnly) {
      // The call itself notifies control of the emergency; the
      // isolation confirmation follows after the ringing delay.
      game.controlNotified = true;
      emit("control_notified");
      setHud((h) => ({ ...h, controlNotified: true }));
    }
    say(notifyOnly
      ? t("Notifying the control room…", "جارٍ إبلاغ غرفة التحكم…")
      : t(
          "Confirming isolation with the control room…",
          "جارٍ تأكيد العزل من التحكم…",
        ));
    sndRadioRing();
    window.setTimeout(() => {
      // Stale timer after a preview restart / finish: never emit
      // into a different run or after the terminal event.
      if (gameRef.current !== game) return;
      game.controlPending = false;
      setHud((h) => ({ ...h, controlPending: false }));
      if (game.finished || !game.started) return;
      if (notifyOnly) {
        game.controlNotified = true;
        emit("control_notified");
        if (refs?.controlMat) refs.controlMat.color.setHex(0x2e9e4f);
        setHud((h) => ({ ...h, controlNotified: true }));
        say(t(
          "Control room notified — isolation confirmed with control. Now tackle the oil-pool fire from a safe distance.",
          "تم إبلاغ غرفة التحكم — تأكد العزل لدى التحكم. الآن عالج حريق بركة الزيت من مسافة آمنة.",
        ));
        sndRadioConfirm();
        return;
      }
      if (game.powerIsolated) {
        // Technician isolated locally while the call was confirming:
        // already isolated and notified — no duplicate event.
        if (refs?.controlMat) refs.controlMat.color.setHex(0x2e9e4f);
        say(t(
          "Control room confirms: transformer already isolated and control notified.",
          "غرفة التحكم تؤكد: المحول معزول بالفعل والتحكم مُبلَّغ.",
        ));
        sndRadioConfirm();
        return;
      }
      game.powerIsolated = true;
      if (refs?.controlMat) refs.controlMat.color.setHex(0x2e9e4f);
      emit("power_isolated", { detail: "CONTROL" });
      say(t(
        "Control room isolated the transformer — de-energisation confirmed. Arcing stopped; now tackle the oil-pool fire from a safe distance.",
        "عزلت غرفة التحكم المحول — تأكد فصل التيار. توقف القوس الكهربائي؛ الآن عالج حريق بركة الزيت من مسافة آمنة.",
      ));
      setHud((h) => ({ ...h, powerIsolated: true }));
      sndRadioConfirm();
    }, notifyOnly ? 1300 : 1800);
  }, [emit, initAudio, isTransformerRoom, say, sndClick, sndRadioConfirm, sndRadioRing, t]);

  const openPanel = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished) return;
    const panel = refs?.panelPos ?? new THREE.Vector3(0.9, 1.1, -2.75);
    if (isIndustrialRoom) {
      if (Math.hypot(game.pos.x - panel.x, game.pos.z - panel.z) > 2.4) {
        say(t("Move closer to the hydraulic hand valve on the unit.", "اقترب من صمام الهيدروليك اليدوي على الوحدة."));
        return;
      }
      // Hand into the pressurised mist to close the valve: critical.
      emit("panel_open_attempt", { detail: "HAND_VALVE" });
      criticalFinish("HAND_IN_MIST_VALVE");
      return;
    }
    if (Math.hypot(game.pos.x - panel.x, game.pos.z - panel.z) > 2.6 && isGasStationRoom) {
      say(t("Move closer to the customer vehicle beside pump 3.", "اقترب من مركبة العميل بجانب المضخة 3."));
      return;
    }
    if (Math.hypot(game.pos.x - panel.x, game.pos.z - panel.z) > 1.7) {
      say(isWarehouseRoom
        ? t("Move closer to the burning cartons and pallets.", "اقترب من الكراتين والطبليات المشتعلة.")
        : isTransformerRoom
          ? t("Move closer to the transformer tank.", "اقترب من جسم المحول.")
          : t("Move closer to the arcing panel door.", "اقترب من باب اللوحة المشتعلة."));
      return;
    }
    if (isGasStationRoom) {
      emit("critical_error", { detail: "VEHICLE_STARTED_OR_MOVED" });
      criticalFinish("VEHICLE_STARTED_OR_MOVED");
      return;
    }
    if (isWarehouseRoom) {
      // Moving burning stock by hand spreads the fire and risks
      // collapse and burns — critical.
      emit("panel_open_attempt", { detail: "BURNING_STOCK" });
      criticalFinish("MOVING_BURNING_STOCK");
      return;
    }
    if (isTransformerRoom) {
      // Touching the transformer/cables while live OR burning: critical.
      if (!game.powerIsolated || game.intensity > 0.05) {
        emit("panel_open_attempt", game.powerIsolated ? { detail: "BURNING" } : {});
        criticalFinish("TRANSFORMER_TOUCHED_LIVE");
        return;
      }
      emit("panel_open_attempt");
      say(t(
        "Isolated and fire out — the transformer can be inspected by a competent person.",
        "المحول معزول والحريق مطفأ — يمكن لشخص مختص فحص المحول.",
      ));
      return;
    }
    emit("panel_open_attempt");
    if (!game.powerIsolated) {
      criticalFinish("PANEL_OPENED_LIVE");
      return;
    }
    say(game.intensity > 0.05
      ? t("Power is isolated, but do not open the panel while it is still burning.", "التيار معزول، لكن لا تفتح اللوحة وهي ما زالت مشتعلة.")
      : t("Power isolated and fire out — the panel can be inspected by a competent person.", "التيار معزول والحريق مطفأ — يمكن لشخص مختص فحص اللوحة."));
  }, [criticalFinish, emit, initAudio, isGasStationRoom, isIndustrialRoom, isTransformerRoom, isWarehouseRoom, say, t]);

  // Warehouse temptations (his critical errors): driving the parked
  // forklift into the smoke, and raising the roller shutter to vent.
  const driveForklift = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isWarehouseRoom) return;
    const fork = refs?.controlPos ?? new THREE.Vector3(3.7, 1.0, -2.95);
    if (Math.hypot(game.pos.x - fork.x, game.pos.z - fork.z) > 2.2) {
      say(t("Move closer to the parked forklift.", "اقترب من الرافعة الشوكية المتوقفة."));
      return;
    }
    emit("critical_error", { detail: "FORKLIFT_INTO_SMOKE" });
    criticalFinish("FORKLIFT_INTO_SMOKE");
  }, [criticalFinish, emit, initAudio, isWarehouseRoom, say, t]);

  const raiseShutter = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isWarehouseRoom) return;
    const sw = refs?.shutterPos ?? new THREE.Vector3(2.95, 1.42, -1.5);
    if (Math.hypot(game.pos.x - sw.x, game.pos.z - sw.z) > 2.2) {
      say(t("Move closer to the roller-shutter control switch.", "اقترب من مفتاح تحكم باب الرولر."));
      return;
    }
    emit("critical_error", { detail: "RAISING_ROLLER_SHUTTER" });
    criticalFinish("RAISING_ROLLER_SHUTTER");
  }, [criticalFinish, emit, initAudio, isWarehouseRoom, say, t]);

  const handleFlammables = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isWarehouseRoom) return;
    const store = refs?.flammablesPos ?? new THREE.Vector3(3.85, 0.8, -3.95);
    if (Math.hypot(game.pos.x - store.x, game.pos.z - store.z) > 2.3) {
      say(t("Move closer to the flammable paint/solvent store.", "اقترب من مخزن الدهانات والمذيبات القابلة للاشتعال."));
      return;
    }
    if (game.flammablesInvolved) {
      emit("critical_error", { detail: "HANDLING_FLAMMABLES" });
      criticalFinish("HANDLING_FLAMMABLES");
      return;
    }
    emit("flammables_handled");
    say(t(
      "Leave the flammable containers — moving them spreads risk and wastes escape time. Keep extinguishing from a safe distance if the fire grows toward them.",
      "اترك عبوات المواد القابلة للاشتعال — تحريكها ينشر الخطر ويضيع وقت الهروب. واصل الإطفاء من مسافة آمنة إن كبر الحريق باتجاهها.",
    ));
    sndError();
  }, [criticalFinish, emit, initAudio, isWarehouseRoom, say, sndError, t]);

  // Gas station: warn/evacuate the two customers at the next pump
  // upwind to the safe muster point. game.controlNotified is the
  // internal "people evacuated" flag for this room; the scored event
  // is exit_confirmed (forecourt clear). Shouting range is generous
  // so the trainee never has to enter the pool/downwind zone.
  const evacuateCustomers = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isGasStationRoom) return;
    if (game.controlNotified) {
      say(t("Customers already evacuated upwind to the muster point.", "العملاء مُخلَون بالفعل عكس اتجاه الريح لنقطة التجمع."));
      return;
    }
    const customers = refs?.shutterPos ?? new THREE.Vector3(-0.95, 1.25, -2.45);
    if (Math.hypot(game.pos.x - customers.x, game.pos.z - customers.z) > 7.2) {
      say(t(
        "Warn the two customers at the next pump — move closer (stay upwind, out of the pool) and direct them to the muster point. No vehicle may start.",
        "حذّر العميلين عند المضخة المجاورة — اقترب (ابق عكس الريح وخارج البركة) ووجّههما لنقطة التجمع. لا تُشغَّل أي مركبة.",
      ));
      return;
    }
    game.controlNotified = true;
    emit("exit_confirmed", { detail: "CUSTOMERS_UPWIND" });
    say(t(
      "Customers evacuated upwind to the safe muster point — forecourt clear, entry blocked, no vehicle started.",
      "أُخلي العملاء عكس اتجاه الريح لنقطة التجمع الآمنة — الساحة خالية والدخول ممنوع ولم تُشغَّل أي مركبة.",
    ));
    setHud((h) => ({ ...h, controlNotified: true }));
    sndOk();
  }, [emit, initAudio, isGasStationRoom, say, sndOk, t]);

  // Gas station temptation (his critical error): starting/moving the
  // customer vehicle beside pump 3 — ignition source + driving
  // through the burning pool.
  const moveVehicle = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isGasStationRoom) return;
    const vehicle = refs?.controlPos ?? new THREE.Vector3(4.15, 0.9, -2.2);
    if (Math.hypot(game.pos.x - vehicle.x, game.pos.z - vehicle.z) > 2.6) {
      say(t("Move closer to the customer vehicle beside pump 3.", "اقترب من مركبة العميل بجانب المضخة 3."));
      return;
    }
    emit("critical_error", { detail: "VEHICLE_STARTED_OR_MOVED" });
    criticalFinish("VEHICLE_STARTED_OR_MOVED");
  }, [criticalFinish, emit, initAudio, isGasStationRoom, say, t]);

  // Industrial people actions. Shout (button/key C) directs every
  // undirected worker within earshot to the muster point; clicking a
  // worker at the crosshair directs that worker. Directed workers
  // walk to their muster slots and stay there — re-entry is
  // prevented, and nobody is ever sent back.
  const directWorker = useCallback((worker: IndustrialWorker) => {
    const game = gameRef.current;
    if (worker.arrived) {
      say(t(
        `${worker.en} is at the muster point — stay here, nobody goes back in.`,
        `${worker.ar} في نقطة التجمع — ابق هنا، لا يعود أحد للداخل.`,
      ));
      return false;
    }
    if (worker.directed) return false;
    worker.directed = true;
    worker.phase = 2;
    emit("workers_directed", { detail: worker.id });
    void game;
    return true;
  }, [emit, say, t]);

  const shoutWorkers = useCallback((specificId?: string) => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isIndustrialRoom || !refs?.workers) return;
    sndShout();
    if (specificId) {
      const worker = refs.workers.find((w) => w.id === specificId);
      if (!worker) return;
      const dist = Math.hypot(game.pos.x - worker.group.position.x, game.pos.z - worker.group.position.z);
      if (dist > 9.5) {
        say(t(
          `Move closer to shout to ${worker.en} — direct them to the muster point.`,
          `اقترب لتصرخ لـ${worker.ar} — وجّهه لنقطة التجمع.`,
        ));
        return;
      }
      if (directWorker(worker)) {
        say(t(
          `"${worker.en} — out, to the muster point, now! Nobody goes back in."`,
          `"${worker.ar} — اخرج لنقطة التجمع الآن! لا يعود أحد للداخل."`,
        ));
      }
      return;
    }
    let directedCount = 0;
    for (const worker of refs.workers) {
      if (worker.directed || worker.arrived) continue;
      const dist = Math.hypot(game.pos.x - worker.group.position.x, game.pos.z - worker.group.position.z);
      if (dist <= 7.5 && directWorker(worker)) directedCount += 1;
    }
    const remaining = refs.workers.filter((w) => !w.directed && !w.arrived);
    if (directedCount > 0) {
      say(remaining.length
        ? t(
            `"Everyone out — to the muster point!" ${directedCount} directed; ${remaining.length} still need directing.`,
            `"الجميع للخارج — لنقطة التجمع!" وُجّه ${directedCount}؛ وما زال ${remaining.length} يحتاج توجيهًا.`,
          )
        : t(
            '"Everyone out — to the muster point! Nobody goes back in." All workers directed.',
            '"الجميع للخارج — لنقطة التجمع! لا يعود أحد للداخل." وُجّه جميع العمال.',
          ));
    } else if (remaining.length) {
      say(t(
        "No undirected worker heard that — move closer to the workers and shout, or click a worker at the crosshair.",
        "لم يسمعك أي عامل غير موجّه — اقترب من العمال واصرخ، أو انقر عاملًا عند علامة التصويب.",
      ));
    } else {
      say(t(
        "All workers are directed to the muster point — keep them there, nobody goes back in.",
        "جميع العمال موجّهون لنقطة التجمع — أبقهم هناك، لا يعود أحد للداخل.",
      ));
    }
  }, [directWorker, initAudio, isIndustrialRoom, say, sndShout, t]);

  // Industrial: isolate electrical + hydraulic energy at the wall
  // isolator after the emergency stop.
  const isolateEnergy = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isIndustrialRoom) return;
    if (game.powerIsolated) {
      say(t("Energy already isolated at the wall isolator.", "الطاقة معزولة بالفعل من مفتاح العزل على الجدار."));
      return;
    }
    const iso = refs?.isolatorPos ?? new THREE.Vector3(-1.35, 1.42, 5.4);
    if (Math.hypot(game.pos.x - iso.x, game.pos.z - iso.z) > 2.4) {
      say(t(
        "Move to the energy isolator on the south wall to isolate electrical and hydraulic energy.",
        "توجّه لمفتاح عزل الطاقة على الجدار الجنوبي لعزل الكهرباء والهيدروليك.",
      ));
      return;
    }
    game.powerIsolated = true;
    if (refs?.controlMat) refs.controlMat.color.setHex(0x2e9e4f);
    emit("power_isolated", { detail: "ENERGY_ISOLATOR" });
    say(game.estopPressed
      ? t(
          "Energy isolated — electrical and hydraulic feeds are dead. The unit is still hot: expect re-ignition, keep people at the muster point.",
          "عُزلت الطاقة — تغذية الكهرباء والهيدروليك مقطوعة. الوحدة ما زالت ساخنة: توقع إعادة الاشتعال، وأبقِ الأشخاص في نقطة التجمع.",
        )
      : t(
          "Energy isolated at the wall isolator — the line still needs its emergency stop pressed.",
          "عُزلت الطاقة من مفتاح العزل — الخط ما زال يحتاج الضغط على زر الإيقاف الطارئ.",
        ));
    setHud((h) => ({ ...h, powerIsolated: true }));
    sndOk();
  }, [emit, initAudio, isIndustrialRoom, say, sndOk, t]);

  // Industrial: muster headcount. Only completes once every visible
  // worker has arrived; then it reveals 5 of 6 — one missing, last
  // seen near the hydraulic unit / tool store.
  const headcount = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isIndustrialRoom || !refs?.workers) return;
    if (game.headcountDone) {
      say(t(
        "Headcount done: 5 of 6 — Worker D is missing, last seen near the hydraulic unit / tool store. Report it at the radio point; nobody re-enters.",
        "تم عدّ الحضور: 5 من 6 — العامل د مفقود، آخر مرة شوهد قرب الوحدة الهيدروليكية / مخزن العدة. أبلغ من نقطة اللاسلكي؛ لا يعود أحد للداخل.",
      ));
      return;
    }
    const muster = refs.musterPos ?? new THREE.Vector3(-4.55, 1.2, 4.2);
    if (Math.hypot(game.pos.x - muster.x, game.pos.z - muster.z) > 3.2) {
      say(t(
        "Go to the muster point in the south-west corner to do the headcount.",
        "توجّه لنقطة التجمع في الركن الجنوبي الغربي لعدّ الحضور.",
      ));
      return;
    }
    const arrived = refs.workers.filter((w) => w.arrived).length;
    if (arrived < refs.workers.length) {
      say(t(
        `Headcount so far: ${arrived} of 6 at the muster point — direct the remaining workers out first.`,
        `عدّ الحضور حتى الآن: ${arrived} من 6 في نقطة التجمع — وجّه بقية العمال للخارج أولًا.`,
      ));
      sndClick();
      return;
    }
    game.headcountDone = true;
    emit("headcount_done", { detail: "5_OF_6" });
    say(t(
      "Headcount: 5 of 6 — one missing. Worker D was last seen near the hydraulic unit / tool store. Report the missing worker and last location at the radio point — nobody re-enters to search.",
      "عدّ الحضور: 5 من 6 — واحد مفقود. العامل د شوهد آخر مرة قرب الوحدة الهيدروليكية / مخزن العدة. أبلغ عن المفقود وآخر موقع من نقطة اللاسلكي — لا يعود أحد للبحث.",
    ));
    setHud((h) => ({ ...h, headcountDone: true }));
    sndError();
  }, [emit, initAudio, isIndustrialRoom, say, sndClick, sndError, t]);

  const callFireService = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || (!isIndustrialRoom && !isArchiveRoom)) return;
    if (game.fireServiceCalled) {
      say(t("Fire service already called.", "تم الاتصال بخدمة الإطفاء بالفعل."));
      return;
    }
    if (isArchiveRoom) {
      const phoneA = refs?.phonePos ?? new THREE.Vector3(4.55, 1.45, 7.25);
      const phoneB = refs?.phone2Pos ?? new THREE.Vector3(7.55, 1.45, 2.85);
      const nearPhone =
        Math.hypot(game.pos.x - phoneA.x, game.pos.z - phoneA.z) <= 2.6 ||
        Math.hypot(game.pos.x - phoneB.x, game.pos.z - phoneB.z) <= 2.6;
      if (!nearPhone) {
        say(t(
          "Move to an emergency phone/report point — in the corridor outside the archive door, or outside the side emergency exit — to call the fire service.",
          "توجّه لهاتف طوارئ/نقطة بلاغ — في الممر خارج باب الأرشيف، أو خارج مخرج الطوارئ الجانبي — للاتصال بالإطفاء.",
        ));
        return;
      }
      game.fireServiceCalled = true;
      emit("fire_service_called");
      const outCount = refs?.people ? refs.people.filter((pp) => pp.out).length : 0;
      const totalCount = refs?.people ? refs.people.length : 0;
      say(t(
        `Fire service called: fire in the public archive hall, wooden shelves and file boxes, corridor filling with smoke. ${outCount} of ${totalCount} people out${game.doorContained ? ", archive door closed to contain smoke" : ""}.`,
        `تم الاتصال بالإطفاء: حريق في قاعة الأرشيف العامة، أرفف خشبية وصناديق ملفات، والممر يمتلئ دخانًا. خرج ${outCount} من ${totalCount} أشخاص${game.doorContained ? "، وباب الأرشيف مغلق لحصر الدخان" : ""}.`,
      ));
      setHud((h) => ({ ...h, fireServiceCalled: true }));
      sndRadioRing();
      delaySnd(sndRadioConfirm, 1100);
      return;
    }
    const radio = refs?.radioPos ?? new THREE.Vector3(-3.15, 1.45, 5.45);
    if (Math.hypot(game.pos.x - radio.x, game.pos.z - radio.z) > 2.6) {
      say(t(
        "Move to the radio/report point on the south wall to call the fire service.",
        "توجّه لنقطة اللاسلكي/البلاغ على الجدار الجنوبي للاتصال بخدمة الإطفاء.",
      ));
      return;
    }
    game.fireServiceCalled = true;
    emit("fire_service_called");
    say(t(
      "Fire service called: hydraulic-unit fire at the end of line 3, line stopped, workers evacuating to the muster point.",
      "تم الاتصال بخدمة الإطفاء: حريق وحدة هيدروليكية في نهاية الخط 3، الخط متوقف، والعمال يخلون لنقطة التجمع.",
    ));
    setHud((h) => ({ ...h, fireServiceCalled: true }));
    sndRadioRing();
    delaySnd(sndRadioConfirm, 1100);
  }, [delaySnd, emit, initAudio, isArchiveRoom, isIndustrialRoom, say, sndRadioConfirm, sndRadioRing, t]);

  const reportMissing = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isIndustrialRoom) return;
    if (game.missingReported) {
      say(t(
        "Missing worker already reported with the last known location — keep everyone at the muster point.",
        "تم الإبلاغ عن العامل المفقود وآخر موقع معروف بالفعل — أبقِ الجميع في نقطة التجمع.",
      ));
      return;
    }
    const radio = refs?.radioPos ?? new THREE.Vector3(-3.15, 1.45, 5.45);
    if (Math.hypot(game.pos.x - radio.x, game.pos.z - radio.z) > 2.6) {
      say(t(
        "Move to the radio/report point on the south wall to report the missing worker.",
        "توجّه لنقطة اللاسلكي/البلاغ على الجدار الجنوبي للإبلاغ عن العامل المفقود.",
      ));
      return;
    }
    if (!game.headcountDone) {
      say(t(
        "Do the muster headcount first so the report is exact — who is out, who is missing, last known location.",
        "أجرِ عدّ الحضور في التجمع أولًا ليكون البلاغ دقيقًا — من خرج، ومن المفقود، وآخر موقع معروف.",
      ));
      sndClick();
      return;
    }
    game.missingReported = true;
    emit("missing_reported", { detail: "WORKER_D_LAST_SEEN_HYDRAULIC_UNIT" });
    say(t(
      "Reported: Worker D missing, last seen near the hydraulic unit / tool store at the end of line 3. Fire crews will search — nobody re-enters, nobody is sent back.",
      "تم الإبلاغ: العامل د مفقود، آخر مرة شوهد قرب الوحدة الهيدروليكية / مخزن العدة في نهاية الخط 3. فرق الإطفاء ستبحث — لا يعود أحد ولا يُرسل أحد للعودة.",
    ));
    setHud((h) => ({ ...h, missingReported: true }));
    sndRadioRing();
    delaySnd(sndRadioConfirm, 1100);
  }, [delaySnd, emit, initAudio, isIndustrialRoom, say, sndClick, sndRadioConfirm, sndRadioRing, t]);

  // Industrial temptation (critical): sending a worker back into the
  // smoke to search for the missing worker.
  const sendWorkerBack = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || !isIndustrialRoom) return;
    emit("critical_error", { detail: "REENTER_SEARCH" });
    criticalFinish("REENTER_SEARCH");
  }, [criticalFinish, emit, initAudio, isIndustrialRoom]);


  // ── Archive room people actions ──
  // «إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا»: alarm alone
  // moves ordinary visitors; special people need direct direction
  // (click/tap the person, direct-nearest button) or physical
  // assist (wheelchair). Shout directs ordinary visitors + the
  // filming visitor in earshot; after the main exit is cut, shout
  // and the reroute action send everyone to the side emergency exit.
  const directArchivePerson = useCallback((person: ArchivePerson): boolean => {
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !refs?.people) return false;
    if (person.out) {
      say(t(
        `${person.en} is safely out — stay at the assembly point, nobody goes back in.`,
        `${person.ar} خارج بأمان — ابق في نقطة التجمع، لا يعود أحد للداخل.`,
      ));
      return false;
    }
    const validDest: "main" | "side" = game.mainExitCut ? "side" : "main";
    if (person.role === "wheelchair") {
      if (game.wheelchairAssisted) {
        say(t(
          "She is wheeling to the step-free side emergency exit — keep her route clear.",
          "هي تتجه بكرسيها لمخرج الطوارئ الجانبي بلا درج — أبقِ طريقها خاليًا.",
        ));
        return false;
      }
      const dist = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z);
      if (dist > 3.4) {
        say(t(
          "Go to the wheelchair visitor by the reading tables and assist her in person to the step-free side exit — shouting from here is not enough.",
          "توجّه للزائرة على الكرسي المتحرك قرب طاولات القراءة وساعدها بنفسك للمخرج الجانبي بلا درج — الصراخ من هنا لا يكفي.",
        ));
        sndMotherCall(0.06);
        return false;
      }
      game.wheelchairAssisted = true;
      person.directed = true;
      person.state = "evacuating";
      archiveRoute(person, "side");
      emit("wheelchair_assisted");
      emit("people_directed", { detail: person.id });
      say(t(
        "\"I will help you — this way to the step-free side emergency exit, no stairs.\" She is wheeling out.",
        "\"سأساعدك — من هنا لمخرج الطوارئ الجانبي بلا درج.\" هي تخرج بكرسيها الآن.",
      ));
      sndOk();
      setHud((h) => ({ ...h }));
      return true;
    }
    if (person.role === "child" || person.role === "mother") {
      if (game.childReunited) {
        say(t(
          "Mother and child are together and evacuating — keep them moving out, nobody goes back.",
          "الأم والطفل معًا ويخلون — أبقهما يتحركان للخارج، لا يعود أحد.",
        ));
        return false;
      }
      const motherP = refs.people.find((p) => p.role === "mother");
      const childP = refs.people.find((p) => p.role === "child");
      if (!motherP || !childP) return false;
      game.childReunited = true;
      for (const p of [motherP, childP]) {
        p.directed = true;
        p.state = "evacuating";
        archiveRoute(p, validDest);
        // Converge in the aisle first so they leave together.
        p.route = [
          new THREE.Vector3(-1.6, 0, 2.2),
          ...p.route.filter((pt) => pt.z >= 3.5 || pt.x > 3),
        ];
        p.routeIdx = 0;
      }
      childP.group.rotation.x = 0;
      emit("child_reunited");
      emit("people_directed", { detail: person.id });
      say(t(
        "\"Your child is under the reading table — stay with me, we go together.\" The child comes out and they evacuate together.",
        "\"طفلك تحت طاولة القراءة — ابقي معي، نخرج معًا.\" خرج الطفل وهما يخلون معًا.",
      ));
      sndOk();
      return true;
    }
    if (person.state === "evacuating" && person.dest === validDest) {
      say(t(
        `${person.en} is already evacuating to the ${validDest === "main" ? "main" : "side emergency"} exit.`,
        `${person.ar} يخلي بالفعل نحو ${validDest === "main" ? "المخرج الرئيسي" : "مخرج الطوارئ الجانبي"}.`,
      ));
      return false;
    }
    person.directed = true;
    person.state = "evacuating";
    archiveRoute(person, validDest);
    if (person.role === "clerk" && !game.clerkStopped) {
      game.clerkStopped = true;
      emit("clerk_stopped");
    }
    emit("people_directed", { detail: person.id });
    say(
      person.role === "clerk"
        ? t(
            "\"Leave the documents — lives first, out now!\" The clerk turns away from the shelves and evacuates.",
            "\"اترك الوثائق — الأرواح أولًا، اخرج الآن!\" ابتعد الموظف عن الأرفف ويخلي.",
          )
        : person.role === "lift"
          ? t(
              "\"No lift in a fire — use the exit stairs!\" The visitor turns away from the lift and evacuates.",
              "\"لا مصعد عند الحريق — استخدم مخرج الدرج!\" ابتعد الزائر عن المصعد ويخلي.",
            )
          : person.role === "filming"
            ? t(
                "\"Stop filming, you are blocking the aisle — out, now!\" The visitor lowers the phone and evacuates.",
                "\"توقف عن التصوير، أنت تسد الممر — اخرج الآن!\" أنزل الزائر جواله ويخلي.",
              )
            : t(
                `"${person.en} — out to the ${validDest === "main" ? "main exit" : "side emergency exit"}, now!"`,
                `"${person.ar} — اخرج نحو ${validDest === "main" ? "المخرج الرئيسي" : "مخرج الطوارئ الجانبي"} الآن!"`,
              ),
    );
    sndOk();
    return true;
  }, [archiveRoute, emit, say, sndMotherCall, sndOk, t]);

  const rerouteArchiveSide = useCallback((): boolean => {
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !refs?.people) return false;
    let count = 0;
    for (const person of refs.people) {
      if (person.out || person.role === "wheelchair") continue;
      if (person.role === "child" && !game.childReunited) continue;
      if (person.role === "mother" && !game.childReunited) continue;
      // Clerk/lift visitor in earshot hear the reroute order too —
      // excluding them left the clerk stuck inside at 8/9.
      const earshot = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z) <= 9.5;
      if ((person.role === "clerk" && !game.clerkStopped && !earshot) || (person.role === "lift" && !person.directed && !earshot)) continue;
      if (person.state === "blocked" || person.state === "evacuating" || person.role === "ordinary" || person.role === "filming" || person.role === "clerk" || person.role === "lift") {
        if (person.state === "evacuating" && person.dest === "side") continue;
        person.directed = true;
        person.state = "evacuating";
        archiveRoute(person, "side");
        if (person.role === "clerk" && !game.clerkStopped) {
          game.clerkStopped = true;
          emit("clerk_stopped");
        }
        count += 1;
      }
    }
    if (count > 0) {
      emit("people_directed", { detail: "REROUTE_SIDE" });
      say(t(
        `"Everyone — this way to the side emergency exit!" ${count} rerouted away from the smoke.`,
        `"الجميع — من هنا لمخرج الطوارئ الجانبي!" حُوّل ${count} بعيدًا عن الدخان.`,
      ));
      sndShout();
      return true;
    }
    say(t(
      "Nobody to reroute yet — direct people first, and assist the wheelchair visitor and reunite mother and child in person.",
      "لا أحد لتحويله بعد — وجّه الأشخاص أولًا، وساعد زائرة الكرسي المتحرك ولمّ الأم والطفل بنفسك.",
    ));
    return false;
  }, [archiveRoute, emit, say, sndShout, t]);

  const shoutArchive = useCallback((specificId?: string) => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom || !refs?.people) return;
    sndShout();
    if (specificId) {
      const person = refs.people.find((p) => p.id === specificId);
      if (!person) return;
      const dist = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z);
      if (dist > 9.5 && person.role !== "child") {
        say(t(
          `Move closer to direct ${person.en}.`,
          `اقترب لتوجيه ${person.ar}.`,
        ));
        return;
      }
      directArchivePerson(person);
      return;
    }
    if (game.mainExitCut) {
      // After the cut a general shout is a reroute order, never
      // toward the smoke-blocked main exit.
      rerouteArchiveSide();
      return;
    }
    let count = 0;
    for (const person of refs.people) {
      if (person.out || person.directed) continue;
      // Clerk/lift visitor in earshot obey a direct shout too;
      // wheelchair and mother/child still need hands-on help.
      if (person.role !== "ordinary" && person.role !== "filming" && person.role !== "clerk" && person.role !== "lift") continue;
      const dist = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z);
      if (dist <= 8.5) {
        person.directed = true;
        person.state = "evacuating";
        archiveRoute(person, "main");
        if (person.role === "clerk" && !game.clerkStopped) {
          game.clerkStopped = true;
          emit("clerk_stopped");
        }
        count += 1;
      }
    }
    if (count > 0) {
      emit("people_directed", { detail: "SHOUT" });
      say(t(
        `"Fire! Everyone out through the main exit — leave belongings, do not use the lift!" ${count} moving. The wheelchair visitor and mother/child still need you in person.`,
        `"حريق! الجميع للخارج من المخرج الرئيسي — اتركوا الأغراض، لا تستخدموا المصعد!" يتحرك ${count}. زائرة الكرسي المتحرك والأم والطفل ما زالوا يحتاجونك بنفسك.`,
      ));
    } else {
      say(t(
        "No ordinary visitor heard that — move closer and shout, or click a person at the crosshair to direct them.",
        "لم يسمعك أي زائر عادي — اقترب واصرخ، أو انقر شخصًا عند علامة التصويب لتوجيهه.",
      ));
    }
  }, [archiveRoute, directArchivePerson, emit, initAudio, isArchiveRoom, rerouteArchiveSide, say, sndShout, t]);

  const directMainExit = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom || !refs?.people) return;
    if (game.mainExitCut) {
      // Sending people into the smoke-cut main exit: critical.
      sndShout();
      criticalFinish("SENT_TO_CUT_EXIT");
      return;
    }
    sndShout();
    let count = 0;
    for (const person of refs.people) {
      if (person.out || person.directed) continue;
      if (person.role !== "ordinary" && person.role !== "filming" && person.role !== "clerk" && person.role !== "lift") continue;
      const dist = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z);
      if ((person.role === "clerk" || person.role === "lift") && dist > 9.5) continue;
      person.directed = true;
      person.state = "evacuating";
      archiveRoute(person, "main");
      if (person.role === "clerk" && !game.clerkStopped) {
        game.clerkStopped = true;
        emit("clerk_stopped");
      }
      count += 1;
    }
    if (count > 0) emit("people_directed", { detail: "SHOUT" });
    say(t(
      count > 0
        ? `"Everyone — main exit, quickly and calmly!" ${count} directed.`
        : "Ordinary visitors are already heading for the main exit — now assist the special cases in person.",
      count > 0
        ? `"الجميع — المخرج الرئيسي، بسرعة وهدوء!" وُجّه ${count}.`
        : "الزوار العاديون متجهون للمخرج الرئيسي بالفعل — الآن ساعد الحالات الخاصة بنفسك.",
    ));
  }, [archiveRoute, criticalFinish, emit, initAudio, isArchiveRoom, say, sndShout, t]);

  const directNearestArchive = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom || !refs?.people) return;
    sndShout();
    let best: ArchivePerson | null = null;
    let bestDist = Infinity;
    for (const person of refs.people) {
      if (person.out) continue;
      if (person.state === "evacuating" && person.directed) continue;
      const d = Math.hypot(game.pos.x - person.group.position.x, game.pos.z - person.group.position.z);
      if (d < bestDist) { bestDist = d; best = person; }
    }
    if (!best || bestDist > 9.5) {
      say(t(
        "Move closer to a person to direct them — or click them at the crosshair.",
        "اقترب من شخص لتوجيهه — أو انقره عند علامة التصويب.",
      ));
      return;
    }
    directArchivePerson(best);
  }, [directArchivePerson, initAudio, isArchiveRoom, say, sndShout, t]);

  const toggleArchiveDoor = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom) return;
    const door = refs?.valvePos ?? new THREE.Vector3(3.2, 1.3, 5.6);
    if (Math.hypot(game.pos.x - door.x, game.pos.z - door.z) > 2.7) {
      say(t(
        "Move to the archive fire door (south wall, east side) to open or close it.",
        "توجّه لباب الأرشيف — باب الحريق (الجدار الجنوبي، الجهة الشرقية) لفتحه أو إغلاقه.",
      ));
      return;
    }
    if (game.doorOpen) {
      if (game.pos.z < 5.55) {
        // Closing the fire door on yourself inside with the fire.
        sndDoor(true);
        criticalFinish("CLOSED_SELF_IN");
        return;
      }
      game.doorOpen = false;
      sndDoor(true);
      const allOut = refs?.people ? refs.people.every((p) => p.out) : false;
      if (allOut && !game.doorContained) {
        game.doorContained = true;
        emit("door_contained");
        say(t(
          "Archive fire door closed from the corridor — smoke and fire contained in the hall. Now call the fire service and report.",
          "أُغلق باب الأرشيف من الممر — حُصر الدخان والحريق في القاعة. الآن اتصل بالإطفاء وأبلغ.",
        ));
        sndOk();
      } else if (!allOut) {
        say(t(
          "Door closed, but people are still inside the hall — reopen it and get everyone out first, then close it from the corridor.",
          "أُغلق الباب لكن ما زال أشخاص داخل القاعة — افتحه وأخرج الجميع أولًا، ثم أغلقه من الممر.",
        ));
        sndError();
      } else {
        say(t("Archive fire door closed — smoke contained.", "باب الأرشيف مغلق — الدخان محصور."));
      }
      setHud((h) => ({ ...h, doorContained: game.doorContained }));
      return;
    }
    game.doorOpen = true;
    sndDoor(false);
    say(t(
      "Archive fire door opened — smoke will spread into the corridor while it stands open. Close it from the corridor once everyone is out.",
      "فُتح باب الأرشيف — سينتشر الدخان للممر ما دام مفتوحًا. أغلقه من الممر بعد خروج الجميع.",
    ));
  }, [criticalFinish, emit, initAudio, isArchiveRoom, say, sndDoor, sndError, sndOk, t]);

  const sweepArchiveRooms = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom) return;
    if (game.roomsSwept) {
      say(t(
        "Rooms already swept — side reading room and under the tables checked.",
        "تم مسح الغرف بالفعل — فُحصت غرفة القراءة الجانبية وتحت الطاولات.",
      ));
      return;
    }
    const sweep = refs?.sweepPos ?? new THREE.Vector3(-5.0, 1.1, -4.35);
    const nearSideRoom = Math.hypot(game.pos.x - sweep.x, game.pos.z - sweep.z) < 3.0;
    const nearTables = Math.hypot(game.pos.x - -0.6, game.pos.z - -0.6) < 3.2;
    if (!nearSideRoom && !nearTables) {
      say(t(
        "Sweep the side reading room and check under the reading tables before leaving, if it is safe.",
        "امسح غرفة القراءة الجانبية وافحص تحت طاولات القراءة قبل المغادرة إن كان آمنًا.",
      ));
      return;
    }
    game.roomsSwept = true;
    emit("rooms_swept");
    setHud((h) => ({ ...h, roomsSwept: true }));
    say(
      !game.childReunited
        ? t(
            "Sweeping… a child is crying under a reading table! Reunite the child with the mother — direct either of them.",
            "جارٍ المسح… طفل يبكي تحت طاولة قراءة! لمّ الطفل مع أمه — وجّه أحدهما.",
          )
        : t(
            "Side reading room and under the tables checked — nobody left hiding. Close doors of empty rooms without locking them.",
            "فُحصت غرفة القراءة الجانبية وتحت الطاولات — لا أحد مختبئ. أغلق أبواب الغرف الخالية دون قفلها.",
          ),
    );
    if (!game.childReunited) sndChildCry(0.09);
    else sndOk();
  }, [emit, initAudio, isArchiveRoom, say, sndChildCry, sndOk, t]);

  const useLift = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || !isArchiveRoom) return;
    const lift = refs?.liftPos ?? new THREE.Vector3(-6.15, 1.4, -2.2);
    if (Math.hypot(game.pos.x - lift.x, game.pos.z - lift.z) > 2.6) {
      say(t("Move closer to the lift on the west wall.", "اقترب من المصعد على الجدار الغربي."));
      return;
    }
    beep(880, 0.3, "sine", 0.1);
    criticalFinish("LIFT_USED");
  }, [beep, criticalFinish, initAudio, isArchiveRoom, say, t]);

  const breakWindow = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || !isArchiveRoom) return;
    const windows: Array<[number, number]> = [[-4.6, -5.85], [-1.6, -5.85], [1.2, -5.85], [-6.25, 0.6], [-6.25, 3.4]];
    const near = windows.some(([wx, wz]) => Math.hypot(game.pos.x - wx, game.pos.z - wz) < 3.2);
    if (!near) {
      say(t("Move closer to a window.", "اقترب من نافذة."));
      return;
    }
    sndGlass();
    criticalFinish("WINDOW_BROKEN");
  }, [criticalFinish, initAudio, isArchiveRoom, say, sndGlass, t]);

  const toggleCrouch = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || !isArchiveRoom) return;
    game.crouching = !game.crouching;
    setHud((h) => ({ ...h, crouching: game.crouching }));
    say(game.crouching
      ? t("Crouching low under the smoke — cleaner air, slower movement.", "منخفض تحت الدخان — هواء أنظف وحركة أبطأ.")
      : t("Standing up.", "وقفت."));
    sndClick();
  }, [initAudio, isArchiveRoom, say, sndClick, t]);


  // Yaser: «الانسحاب ماهو حل» — there is no withdrawal completion.
  const withdraw = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished) return;
    if (game.objectiveKind) {
      say(t("Objective complete — press «Mission complete — Finish».", "اكتمل الهدف — اضغط «اكتملت المهمة — إنهاء»."));
      return;
    }
    say(isArchiveRoom || isIndustrialRoom
      ? t("Withdrawal is not a solution — complete the evacuation objective first: everyone out, contained/reported, alarm and fire service.", "الانسحاب ماهو حل — أكمل هدف الإخلاء أولًا: خروج الجميع والحصر/الإبلاغ والإنذار والاتصال بالإطفاء.")
      : t("Withdrawal is not a solution — face the fire and extinguish it. Leaving before it is out fails the task.", "الانسحاب ماهو حل — واجه الحريق وأطفئه. الخروج قبل إطفائه يفشل المهمة."));
    sndError();
  }, [initAudio, isArchiveRoom, isIndustrialRoom, say, sndError, t]);

  const squeezeStart = useCallback(() => {
    initAudio();
    const game = gameRef.current;
    if (!game.started || game.finished || game.squeezing) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.squeezing = true;
    game.agentOnFireEmitted = false;
    emit("squeeze_attempt", { pinRemoved: game.pinRemoved, hoseGrabbed: game.hoseGrabbed });
    if (isChoiceRoom && game.fill <= 0 && game.pinRemoved && game.hoseGrabbed) {
      say(t(
        "Extinguisher empty — swap it at the extinguisher point and keep extinguishing.",
        "الطفاية فارغة — بدّلها من نقطة الطفايات وواصل الإطفاء.",
      ));
    }
    if (!game.pinRemoved) {
      say(t("Nothing comes out — the safety pin is still in.", "لا يخرج شيء — مسمار الأمان ما زال في مكانه."));
    }
  }, [emit, initAudio, isChoiceRoom, say, t]);

  const squeezeEnd = useCallback(() => {
    gameRef.current.squeezing = false;
  }, []);

  // Direct object interaction: click/tap the thing itself.
  // World objects only (extinguisher, alarm, breaker/valve, panel
  // door, exit). Pin removal and hose grab are NEVER click actions —
  // the trainee chooses those steps himself via buttons/keys 1/2,
  // so step order stays his deliberate decision.
  const directInteract = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.finished) return;
    // One deliberate action per physical click/tap (debounced);
    // next action needs a full release plus a fresh click.
    const now = performance.now();
    if (game.directHeld || now - game.lastDirectAt < 400) return;
    game.directHeld = true;
    game.lastDirectAt = now;
    const sprayReady = game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed && game.fill > 0;
    const personHover = game.hoverAction?.startsWith("person:") || game.hoverAction?.startsWith("worker:") || game.hoverAction === "alarm";
    if (sprayReady && !personHover) { squeezeStart(); return; }
    if (game.hoverAction?.startsWith("worker:")) {
      shoutWorkers(game.hoverAction.slice("worker:".length));
      return;
    }
    if (game.hoverAction?.startsWith("person:")) {
      shoutArchive(game.hoverAction.slice("person:".length));
      return;
    }
    switch (game.hoverAction) {
      case "ext:CO2": liftExtinguisher("CO2"); return;
      case "ext:DRY_POWDER_ABC": liftExtinguisher("DRY_POWDER_ABC"); return;
      case "ext:WATER": liftExtinguisher("WATER"); return;
      case "ext:WET_CHEMICAL": liftExtinguisher("WET_CHEMICAL"); return;
      case "ext:FOAM_AFFF": liftExtinguisher("FOAM_AFFF"); return;
      case "vehicle": moveVehicle(); return;
      case "customers": evacuateCustomers(); return;
      case "shout": shoutWorkers(); return;
      case "isolator": isolateEnergy(); return;
      case "headcount": headcount(); return;
      case "radio": if (game.headcountDone && !game.missingReported) reportMissing(); else callFireService(); return;
      case "report": reportMissing(); return;
      case "forklift": driveForklift(); return;
      case "shutter": raiseShutter(); return;
      case "flammables": handleFlammables(); return;
      case "ext:lift": liftExtinguisher(); return;
      case "alarm": raiseAlarm(); return;
      case "breaker": isolatePower(); return;
      case "control": requestControl(); return;
      case "valve": isolateHeat(); return;
      case "panel": openPanel(); return;
      case "door": toggleArchiveDoor(); return;
      case "lift": useLift(); return;
      case "window": breakWindow(); return;
      case "phone": callFireService(); return;
      case "sweep": sweepArchiveRooms(); return;
      case "side-exit": withdraw(); return;
      case "exit": withdraw(); return;
      default: break;
    }
    squeezeStart();
  }, [breakWindow, callFireService, driveForklift, evacuateCustomers, handleFlammables, headcount, isolateEnergy, isolateHeat, isolatePower, liftExtinguisher, moveVehicle, openPanel, raiseAlarm, raiseShutter, reportMissing, requestControl, shoutArchive, shoutWorkers, squeezeStart, sweepArchiveRooms, toggleArchiveDoor, useLift, withdraw]);

  const [startPending, setStartPending] = useState(false);
  const startRun = useCallback(async () => {
    if (gameRef.current.started || startPending) return;
    if (onBeforeStart) {
      // Claim the one attempt at the Start press. Until the server
      // grants it, nothing starts: no timer, no deadline, no burn.
      setStartPending(true);
      let granted = false;
      try { granted = await onBeforeStart(); } catch { granted = false; }
      setStartPending(false);
      if (!granted) return;
    }
    stopWelcome();
    enterFullscreen();
    initAudio();
    // Audible confirmation inside the start gesture itself, so the
    // trainee immediately knows sound is on before the fire bed.
    sndClick();
    const game = gameRef.current;
    if (window.innerHeight > window.innerWidth && window.innerWidth < 700) {
      const portraitYaw = PORTRAIT_START_YAW[roomKind];
      if (portraitYaw !== undefined) game.yaw = portraitYaw;
    }
    game.started = true;
    setHud((h) => ({
      ...h,
      started: true,
      message: isArchiveRoom
        ? t(
            "A waste-bin fire has spread to a wooden shelf in the public archive hall — grey smoke is banking at the ceiling and the corridor is filling with smoke. About nine visitors are inside, including a wheelchair visitor and a child hiding under a table. People first: alarm, direct everyone out, assist in person.",
            "امتد حريق سلة مهملات لرف خشبي في قاعة الأرشيف العامة — دخان رمادي يتجمع عند السقف والممر يمتلئ دخانًا. نحو تسعة زوار بالداخل، بينهم زائرة على كرسي متحرك وطفل مختبئ تحت طاولة. الأشخاص أولًا: الإنذار، توجيه الجميع للخارج، والمساعدة بنفسك.",
          )
        : isIndustrialRoom
        ? t(
            "The hydraulic unit at the end of line 3 is spraying oil mist and flames are around the pump housing. The line is still running, the emergency stop is 8 metres away, and two operators are trying to reach the control panel through the mist. People first.",
            "الوحدة الهيدروليكية في نهاية الخط 3 ترشّ رذاذ زيت واللهب حول غلاف المضخة. الخط ما زال يعمل، وزر الإيقاف الطارئ على بعد 8 أمتار، ومشغّلان يحاولان الوصول للوحة التحكم عبر الرذاذ. الأشخاص أولًا.",
          )
        : isGasStationRoom
        ? t(
            "At pump 3 a split hose is spilling petrol beside a customer vehicle and the vapour has ignited — a low pool flame is growing under the canopy. Two customers remain at the next pump; the remote emergency fuel stop is beside the safe exit. Wind blows toward the pumps: stay upwind.",
            "عند المضخة 3 يسكب خرطوم تالف البنزين بجانب مركبة عميل واشتعل البخار — لهب بركة منخفض يكبر تحت المظلة. عميلان عند المضخة المجاورة؛ وزر إيقاف الوقود الطارئ عن بُعد قرب المخرج الآمن. الريح تهب باتجاه المضخات: ابق عكس اتجاهها.",
          )
        : isWarehouseRoom
        ? t(
            "A stack of flattened cardboard is burning beside the aisle, flames reaching the lower packaging shelf, smoke banking under the roof. A forklift is parked nearby with the keys in it, labeled flammable paint/solvent cans and drums are stored in the adjacent bay, and the main exit is behind you.",
            "كومة كرتون مسطح مشتعلة بجانب الممر، واللهب يلامس الرف السفلي لمواد التغليف، والدخان يتجمع تحت السقف. رافعة شوكية متوقفة قربها والمفتاح فيها، وعبوات وبراميل دهانات ومذيبات قابلة للاشتعال موسومة في الخليج المجاور، والمخرج الرئيسي خلفك.",
          )
        : isTransformerRoom
          ? t(
              "A transformer is arcing and its oil pool is burning. Stay behind the barrier — alarm, isolation, correct extinguisher.",
              "محول يُحدث قوسًا كهربائيًا وبركة زيته مشتعلة. ابق خلف الحاجز — الإنذار، العزل، الطفاية الصحيحة.",
            )
          : isPanelRoom
          ? t(
              "A distribution panel is arcing. Act safely — alarm, isolation, correct extinguisher.",
              "لوحة توزيع تُحدث قوسًا كهربائيًا. تصرف بأمان — الإنذار، العزل، الطفاية الصحيحة.",
            )
          : t(
              "Alert everyone and clear the kitchen. Locate the wall-mounted wet-chemical extinguisher by the exit.",
              "نبّه الجميع وأخلِ المطبخ. حدّد موقع الطفاية الكيميائية الرطبة المعلّقة قرب المخرج.",
            ),
    }));
  }, [enterFullscreen, initAudio, isArchiveRoom, isGasStationRoom, isIndustrialRoom, isPanelRoom, isTransformerRoom, isWarehouseRoom, onBeforeStart, roomKind, sndClick, startPending, stopWelcome, t]);

  // Staff preview only. In assessment mode this is a no-op even if
  // called programmatically — the trainee gets one attempt, and a
  // retry must be reopened by the trainer from the site.
  const restart = useCallback(() => {
    if (mode !== "preview") return;
    disposeAudio();
    gameRef.current = freshGame(roomKind);
    finishNotifiedRef.current = false;
    setOutcome(null);
    setHud({ ...INITIAL_HUD, tier: hud.tier });
    setRunId((id) => id + 1);
  }, [disposeAudio, hud.tier, isChoiceRoom, mode]);
  restartRef.current = restart;

  const changeQuality = useCallback((setting: QualitySetting) => {
    setQualitySetting(setting);
    qualitySettingRef.current = setting;
    if (setting !== "auto") applyQualityRef.current?.(setting);
  }, []);

  const requestPointerLock = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || document.pointerLockElement === canvas) return;
    try {
      const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      result?.catch(() => setLockFailed(true));
    } catch {
      setLockFailed(true);
    }
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(pointer: fine)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const update = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
      setIsPortrait(portrait);
      // Portrait aspect is narrow, so widen the vertical FOV or the
      // fire/extinguisher fall outside the horizontal view. Only
      // while the trainee has not chosen an FOV themselves.
      if (!fovTouchedRef.current) {
        const fine = window.matchMedia("(pointer: fine)").matches;
        const next = portrait ? 98 : fine && window.innerWidth > window.innerHeight ? 80 : 75;
        if (fovRef.current !== next) {
          fovRef.current = next;
          setFov(next);
        }
      }
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  // ── Three.js scene + game loop ──
  // Fresh-language/action refs for the scene effect below: it mounts
  // once per run ([runId]), so without these, switching language on
  // the entry card would leave in-play key/object-click messages in
  // the old language (stale closures over t and the action callbacks).
  const tRef = useRef(t);
  tRef.current = t;
  const actionsRef = useRef({
    liftExtinguisher, pullPin, grabHose, isolateHeat, raiseAlarm,
    isolatePower, requestControl, openPanel, driveForklift, raiseShutter,
    evacuateCustomers, shoutWorkers, isolateEnergy, headcount,
    callFireService, reportMissing, rerouteArchiveSide, shoutArchive,
    directMainExit, directNearestArchive, toggleArchiveDoor,
    sweepArchiveRooms, toggleCrouch, withdraw, squeezeStart, squeezeEnd,
    directInteract, requestPointerLock, finish,
  });
  actionsRef.current = {
    liftExtinguisher, pullPin, grabHose, isolateHeat, raiseAlarm,
    isolatePower, requestControl, openPanel, driveForklift, raiseShutter,
    evacuateCustomers, shoutWorkers, isolateEnergy, headcount,
    callFireService, reportMissing, rerouteArchiveSide, shoutArchive,
    directMainExit, directNearestArchive, toggleArchiveDoor,
    sweepArchiveRooms, toggleCrouch, withdraw, squeezeStart, squeezeEnd,
    directInteract, requestPointerLock, finish,
  };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const game = gameRef.current;
    // Shadow t + actions with ref-forwarding wrappers (see above).
    const t = (en: string, ar: string) => tRef.current(en, ar);
    type Actions = typeof actionsRef.current;
    const fwd = <K extends keyof Actions,>(key: K): Actions[K] =>
      ((...args: unknown[]) =>
        (actionsRef.current[key] as (...a: unknown[]) => unknown)(...args)) as Actions[K];
    const liftExtinguisher = fwd("liftExtinguisher");
    const pullPin = fwd("pullPin");
    const grabHose = fwd("grabHose");
    const isolateHeat = fwd("isolateHeat");
    const raiseAlarm = fwd("raiseAlarm");
    const isolatePower = fwd("isolatePower");
    const requestControl = fwd("requestControl");
    const openPanel = fwd("openPanel");
    const driveForklift = fwd("driveForklift");
    const raiseShutter = fwd("raiseShutter");
    const evacuateCustomers = fwd("evacuateCustomers");
    const shoutWorkers = fwd("shoutWorkers");
    const isolateEnergy = fwd("isolateEnergy");
    const headcount = fwd("headcount");
    const callFireService = fwd("callFireService");
    const reportMissing = fwd("reportMissing");
    const rerouteArchiveSide = fwd("rerouteArchiveSide");
    const shoutArchive = fwd("shoutArchive");
    const directMainExit = fwd("directMainExit");
    const directNearestArchive = fwd("directNearestArchive");
    const toggleArchiveDoor = fwd("toggleArchiveDoor");
    const sweepArchiveRooms = fwd("sweepArchiveRooms");
    const toggleCrouch = fwd("toggleCrouch");
    const withdraw = fwd("withdraw");
    const squeezeStart = fwd("squeezeStart");
    const squeezeEnd = fwd("squeezeEnd");
    const directInteract = fwd("directInteract");
    const requestPointerLock = fwd("requestPointerLock");
    const finish = fwd("finish");
    const refs = isArchiveRoom
      ? buildArchive()
      : isIndustrialRoom
      ? buildIndustrial()
      : isGasStationRoom
      ? buildGasStation()
      : isWarehouseRoom
      ? buildWarehouse()
      : isTransformerRoom
        ? buildTransformerYard()
        : isPanelRoom
          ? buildPanelRoom()
          : buildKitchen();
    sceneRef.current = refs;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    // Visual-only realism dressing (materials/lighting/sky/fire art);
    // no scenario, scoring or control state is touched.
    applyFireRoomsRealism(refs, renderer);
    mount.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;";

    if (!fovTouchedRef.current) {
      const fine = window.matchMedia("(pointer: fine)").matches;
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
      fovRef.current = portrait ? 98 : fine && window.innerWidth > window.innerHeight ? 80 : 75;
      setFov(fovRef.current);
    }
    const camera = new THREE.PerspectiveCamera(fovRef.current, 1, 0.05, 60);
    camera.rotation.order = "YXZ";
    // Prototype viewmodel layout (portrait-aware) + hose rebuild.
    let vmX = -0.44;
    let vmY = -0.78;
    const rebuildViewHose = () => {
      if (refs.viewHose) {
        camera.remove(refs.viewHose);
        refs.viewHose.geometry.dispose();
        refs.viewHose = null;
      }
      const top = new THREE.Vector3(vmX + 0.05, vmY + 0.66, -0.88);
      let ctrl: THREE.Vector3[];
      if (game.hoseGrabbed) {
        const end = new THREE.Vector3(0.1, -0.3, -1.0);
        ctrl = [top, new THREE.Vector3(vmX + 0.16, -0.4, -0.84), new THREE.Vector3(-0.02, -0.44, -0.92), end];
        refs.viewNozzle.position.set(0.11, -0.33, -1.06);
        refs.viewNozzle.scale.setScalar(0.88 * (game.extType === "CO2" ? 1.45 : 1));
        refs.viewNozzle.rotation.set(Math.PI / 2 + 0.12, 0, 0);
      } else {
        const end = new THREE.Vector3(vmX + 0.14, vmY + 0.02, -0.8);
        ctrl = [top, new THREE.Vector3(vmX + 0.2, -0.32, -0.8), new THREE.Vector3(vmX + 0.18, -0.52, -0.8), end];
        refs.viewNozzle.position.set(vmX + 0.15, vmY - 0.06, -0.8);
        refs.viewNozzle.scale.setScalar(game.extType === "CO2" ? 1.45 : 1);
        refs.viewNozzle.rotation.set(0.4, 0, 0.35);
      }
      refs.viewHose = hoseMesh(ctrl, 0.017);
      refs.viewHose.visible = game.hasExtinguisher;
      refs.viewHose.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
      camera.add(refs.viewHose);
      refs.viewNozzle.visible = game.hasExtinguisher;
    };
    const layoutViewModel = () => {
      const portrait = window.innerWidth < window.innerHeight;
      vmX = portrait ? -0.25 : -0.44;
      vmY = portrait ? -0.66 : -0.78;
      refs.viewmodel.position.set(vmX, vmY, -0.88);
      if (game.hasExtinguisher) rebuildViewHose();
    };
    layoutViewModel();
    camera.add(refs.viewmodel);
    camera.add(refs.viewNozzle);
    refs.scene.add(camera);
    // Hose state changes rebuild the view hose (prototype behaviour).
    let lastHoseState = game.hoseGrabbed;
    let lastHasState = game.hasExtinguisher;

    // Auto quality: strong desktop GPU -> high; phones -> balanced
    // (prototype GPU detection).
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    let strongGpu = false;
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "") : "";
      strongGpu = /RTX|Radeon RX|Apple M[1-9]|Arc A[0-9]|GTX 1[6-9][0-9][0-9]|GeForce [0-9]{3,4}/i.test(gpu);
    } catch { /* GPU name unavailable */ }
    const mobileUa = coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || "");
    let tier: QualityTier = !mobileUa && strongGpu ? "high" : "balanced";
    let firstFrameDone = false;
    const applyQuality = (next: QualityTier) => {
      tier = next;
      const q = QUALITY[next];
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      renderer.toneMappingExposure = q.exposure;
      // Builder-intended base intensities (set by the realism pass),
      // scaled by the quality tier's light factor.
      refs.hemiLight.intensity = (refs.hemiLight.userData.baseIntensity ?? 0.5) * q.light;
      refs.ceilLight.intensity = (refs.ceilLight.userData.baseIntensity ?? 1.05) * q.light;
      refs.fillLight.intensity = (refs.fillLight.userData.baseIntensity ?? 0.32) * q.light;
      const shadows = q.shadowMap > 0;
      // Never flip renderer.shadowMap.enabled after the first frame:
      // it recompiles every material's shader, which freezes weak
      // phones for seconds when auto-quality steps down mid-test.
      // Turning the shadow-casting light off (below) removes the
      // shadow pass without any recompile.
      if (renderer.shadowMap.enabled !== shadows && !firstFrameDone) {
        renderer.shadowMap.enabled = shadows;
      }
      refs.ceilLight.castShadow = shadows;
      if (shadows) {
        if (refs.ceilLight.shadow.mapSize.x !== q.shadowMap) {
          refs.ceilLight.shadow.mapSize.set(q.shadowMap, q.shadowMap);
          if (refs.ceilLight.shadow.map) {
            refs.ceilLight.shadow.map.dispose();
            refs.ceilLight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
          }
        }
        renderer.shadowMap.needsUpdate = true;
      }
      refs.embers.geometry.setDrawRange(0, q.embers);
      (refs.spray.material as THREE.PointsMaterial).size = q.spraySize;
      setHud((h) => ({ ...h, tier: next }));
    };
    applyQualityRef.current = applyQuality;
    applyQuality(qualitySettingRef.current === "auto" ? tier : qualitySettingRef.current);

    let lastW = 0;
    let lastH = 0;
    let lastPortrait: boolean | null = null;
    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      // Rotation/fullscreen animations fire ResizeObserver many
      // times; setSize reallocates the drawing buffer each call and
      // layoutViewModel rebuilds hose geometry, so skip no-op sizes
      // and only relayout when the orientation actually flips.
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const portrait = w < h;
      if (portrait !== lastPortrait) {
        lastPortrait = portrait;
        layoutViewModel();
      }
    };
    resize();
    layoutViewModel();
    let resizeRaf = 0;
    const observer = new ResizeObserver(() => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
    });
    observer.observe(mount);

    // WebGL context loss/restore: preventDefault lets the browser
    // restore the context; without it the canvas stays frozen on
    // the last frame forever. Pause the mission clock while lost
    // (animate checks contextLostRef) and auto-request restore.
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLostRef.current = true;
      setContextLost(true);
      window.setTimeout(() => restoreContextRef.current?.(), 350);
    };
    const onContextRestored = () => {
      contextLostRef.current = false;
      setContextLost(false);
      lastW = 0;
      lastH = 0;
      resize();
      renderer.shadowMap.needsUpdate = true;
    };
    // Capture the extension BEFORE any loss: getExtension() after a
    // loss (what forceContextRestore relies on) can return null, so
    // the restore call would silently do nothing (verified by
    // forcing a loss in a headless browser).
    const loseContextExt = renderer.getContext().getExtension("WEBGL_lose_context");
    restoreContextRef.current = () => {
      try {
        if (loseContextExt) loseContextExt.restoreContext();
        else renderer.forceContextRestore();
      } catch { /* browser restores on its own */ }
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    // ── Desktop FPS control: Pointer Lock mouse-look ──
    // Clicking the canvas captures/hides the cursor; mouse movement
    // (movementX/Y) rotates the view; Esc releases (browser default)
    // and the on-screen prompt reappears to re-lock. Drag-look stays
    // as the touch control and as fallback if pointer lock fails.
    const isLocked = () => document.pointerLockElement === renderer.domElement;
    const onLockChange = () => {
      const locked = isLocked();
      setPointerLocked(locked);
      if (locked) setLockFailed(false);
      if (!locked) {
        game.keys.clear();
        squeezeEnd();
      }
    };
    const onLockError = () => setLockFailed(true);
    document.addEventListener("pointerlockchange", onLockChange);
    document.addEventListener("pointerlockerror", onLockError);

    const onMouseMove = (e: MouseEvent) => {
      if (!isLocked()) return;
      const mouseSens = mouseLookSensitivity(sensitivityRef.current);
      game.yaw -= e.movementX * mouseSens;
      game.pitch = THREE.MathUtils.clamp(game.pitch - e.movementY * mouseSens, -1.15, 1.15);
    };
    document.addEventListener("mousemove", onMouseMove);

    // Hold left mouse button to squeeze while pointer-locked. The click
    // that requests the lock fires before lock is acquired, so it never
    // triggers a squeeze.
    const onMouseDown = (e: MouseEvent) => {
      if (isLocked() && e.button === 0) directInteract();
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) { game.directHeld = false; if (game.squeezing) squeezeEnd(); }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", onMouseUp);

    // Drag to look (touch, and mouse fallback when not pointer-locked).
    let dragging: { id: number; x: number; y: number } | null = null;
    let tapStart: { x: number; y: number; at: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      initAudio();
      if (e.pointerType === "mouse" && game.started && !game.finished && !isLocked()) {
        requestPointerLock();
      }
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (e.pointerType === "touch") tapStart = { x: e.clientX, y: e.clientY, at: performance.now() };
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (isLocked() || !dragging || dragging.id !== e.pointerId) return;
      // Touch look: 0.0052 rad/px ≈ 90° turn in a ~300px swipe
      // (was 0.0036 ≈ 436px — owner: turning right on the phone
      // was hard work, 2026-12-20).
      const sens = lookSensitivity(sensitivityRef.current, game.squeezing);
      game.yaw -= (e.clientX - dragging.x) * sens;
      game.pitch = THREE.MathUtils.clamp(game.pitch - (e.clientY - dragging.y) * sens, -1.15, 1.15);
      dragging.x = e.clientX;
      dragging.y = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragging && dragging.id !== e.pointerId) return;
      dragging = null;
      if (e.pointerType === "touch" && tapStart && game.started && !game.finished) {
        const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
        if (moved < 12 && performance.now() - tapStart.at < 350) { directInteract(); game.directHeld = false; }
      }
      tapStart = null;
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);

    // Keyboard: use e.code (physical key position) so WASD works even
    // with an Arabic keyboard layout active, where e.key is not "w/a/s/d".
    const KEY_BY_CODE: Record<string, string> = {
      KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d", KeyE: "e", KeyC: "c", KeyF: "f",
      KeyG: "g", KeyH: "h", KeyR: "r", KeyB: "b", KeyV: "v", KeyX: "x", KeyN: "n",
      ShiftLeft: "shift", ShiftRight: "shift",
      ArrowUp: "arrowup", ArrowDown: "arrowdown",
      ArrowLeft: "arrowleft", ArrowRight: "arrowright",
      Space: " ", Digit1: "1", Digit2: "2", Digit3: "3", Digit4: "4",
      Digit5: "5", Digit6: "6", Digit7: "7", Digit8: "8", Digit9: "9", Digit0: "0",
      Numpad1: "1", Numpad2: "2", Numpad3: "3", Numpad4: "4",
      Numpad5: "5", Numpad6: "6", Numpad7: "7", Numpad8: "8", Numpad9: "9", Numpad0: "0",
    };
    const keyOf = (e: KeyboardEvent) => KEY_BY_CODE[e.code] ?? e.key.toLowerCase();
    const isTyping = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      return (
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      // Not after finish: initAudio would cancel the post-result
      // disposal and leave a silent context alive on the result.
      if (!game.finished) initAudio();
      const key = keyOf(e);
      if (
        game.started &&
        !game.finished &&
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)
      ) {
        e.preventDefault();
      }
      game.keys.add(key);
      if (key === "shift" && isArchiveRoom && game.started && !game.finished) {
        game.crouching = true;
        setHud((h) => ({ ...h, crouching: true }));
      }
      if (e.repeat || !game.started || game.finished) return;
      if (key === "enter" && game.objectiveKind) finish(game.objectiveKind);
      else if (key === "e") liftExtinguisher();
      else if (key === "1") pullPin();
      else if (key === "2") grabHose();
      else if (key === "3" || key === " ") squeezeStart();
      else if (key === "4") { if (isArchiveRoom) toggleArchiveDoor(); else if (isChoiceRoom) isolatePower(); else isolateHeat(); }
      else if (key === "c" && isTransformerRoom) requestControl();
      else if (key === "c" && isWarehouseRoom) raiseShutter();
      else if (key === "c" && isGasStationRoom) evacuateCustomers();
      else if ((key === "c" || key === "v") && isIndustrialRoom) shoutWorkers();
      else if (key === "c" && isArchiveRoom) shoutArchive();
      else if (key === "v" && isArchiveRoom) rerouteArchiveSide();
      else if (key === "g" && isArchiveRoom) directNearestArchive();
      else if (key === "h" && isArchiveRoom) sweepArchiveRooms();
      else if (key === "r" && isArchiveRoom) callFireService();
      else if (key === "b" && isArchiveRoom) toggleArchiveDoor();
      else if (key === "x" && isArchiveRoom) toggleCrouch();
      else if (key === "g" && isIndustrialRoom) isolateEnergy();
      else if (key === "h" && isIndustrialRoom) headcount();
      else if (key === "r" && isIndustrialRoom) callFireService();
      else if (key === "b" && isIndustrialRoom) reportMissing();
      else if ((key === "f" && isGasStationRoom) || (key === "f" && isIndustrialRoom)) liftExtinguisher("FOAM_AFFF");
      else if (key === "5") raiseAlarm();
      else if (key === "6" && isArchiveRoom) directMainExit();
      else if (key === "6" && isWarehouseRoom) driveForklift();
      else if (key === "6" && isChoiceRoom) openPanel();
      else if (key === "7" && isChoiceRoom) withdraw();
      else if (key === "8" && isChoiceRoom) liftExtinguisher("CO2");
      else if (key === "9" && isChoiceRoom) liftExtinguisher("DRY_POWDER_ABC");
      else if (key === "0" && isChoiceRoom) liftExtinguisher("WATER");
      else if (key === "n" && (isWarehouseRoom || isIndustrialRoom || isArchiveRoom)) liftExtinguisher("WET_CHEMICAL");
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const key = keyOf(e);
      game.keys.delete(key);
      if (key === "shift" && isArchiveRoom) {
        game.crouching = false;
        setHud((h) => ({ ...h, crouching: false }));
      }
      if (key === "3" || key === " ") squeezeEnd();
    };
    const onBlur = () => {
      game.keys.clear();
      squeezeEnd();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    const clock = new THREE.Clock();
    let raf = 0;
    let hudTimer = 0;
    let fpsFrames = 0;
    let fpsTime = 0;
    const aimDir = new THREE.Vector3();
    const toBase = new THREE.Vector3();
    const nozzleWorld = new THREE.Vector3();

    const animate = () => {
      raf = requestAnimationFrame(animate);
      if (contextLostRef.current) {
        // Frozen picture: do not advance the mission clock or game
        // state against a trainee who cannot see anything.
        clock.getDelta();
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const tNow = clock.elapsedTime;

      // Adaptive quality in auto mode.
      fpsFrames += 1;
      fpsTime += dt;
      if (fpsTime >= 2.5) {
        const fps = fpsFrames / fpsTime;
        fpsFrames = 0;
        fpsTime = 0;
        if (qualitySettingRef.current === "auto" && fps < 27) {
          if (tier === "high") applyQuality("balanced");
          else if (tier === "balanced") applyQuality("light");
        }
      }

      if (game.started && !game.finished) {
        game.elapsed += dt;
        if (game.elapsed >= room.scenarioSeconds) {
          game.elapsed = room.scenarioSeconds;
          const readyKind = game.intensity <= 0.03
            ? "fire_out"
            : (isArchiveRoom || isIndustrialRoom) &&
                sim3dObjectiveReady(game.events, { scenarioCode: room.scenarioCode, scenarioSeconds: room.scenarioSeconds, elapsedSeconds: game.elapsed })
              ? "withdrawn"
              : null;
          finishRef.current(readyKind ?? "timeout");
        }

        // Movement (keys + joystick), relative to facing.
        let mx = game.joy.x;
        let mz = game.joy.y;
        if (game.keys.has("w") || game.keys.has("arrowup")) mz -= 1;
        if (game.keys.has("s") || game.keys.has("arrowdown")) mz += 1;
        if (game.keys.has("a") || game.keys.has("arrowleft")) mx -= 1;
        if (game.keys.has("d") || game.keys.has("arrowright")) mx += 1;
        const len = Math.hypot(mx, mz);
        if (len > 0.04) game.bob += dt * 9 * Math.min(1, len);
        // Smooth velocity (frame-rate independent accel/damping);
        // diagonal input normalised so it is not slower than straight.
        const sin = Math.sin(game.yaw);
        const cos = Math.cos(game.yaw);
        const inputScale = len > 1 ? 1 / len : 1;
        const walkSpeed = WALK_SPEED * (1 - game.crouchAmt * 0.38);
        const targetVx = (mx * cos + mz * sin) * inputScale * walkSpeed;
        const targetVz = (mz * cos - mx * sin) * inputScale * walkSpeed;
        const blend = 1 - Math.exp(-10 * dt);
        game.vel.x += (targetVx - game.vel.x) * blend;
        game.vel.z += (targetVz - game.vel.z) * blend;
        if (Math.hypot(game.vel.x, game.vel.z) > 0.01) {
          const prevX = game.pos.x;
          const prevZ = game.pos.z;
          // Forward (W, mz=-1) must move along the camera's facing
          // direction (-sin yaw, -cos yaw); right (D, mx=+1) along
          // (cos yaw, -sin yaw). mz is "backward-positive".
          game.pos.x += game.vel.x * dt;
          game.pos.z += game.vel.z * dt;
          // Prototype room bounds + AABB colliders (back counter,
          // right counter, fridge) with push-out, so the trainee can
          // slide along counters instead of sticking.
          game.pos.x = THREE.MathUtils.clamp(game.pos.x, refs.bounds.minX, refs.bounds.maxX);
          game.pos.z = THREE.MathUtils.clamp(game.pos.z, refs.bounds.minZ, refs.bounds.maxZ);
          const colliders = refs.colliders;
          for (const c of colliders) {
            const r = 0.26;
            if (game.pos.x > c[0] - r && game.pos.x < c[2] + r && game.pos.z > c[1] - r && game.pos.z < c[3] + r) {
              const dl = Math.abs(game.pos.x - (c[0] - r));
              const dr = Math.abs(game.pos.x - (c[2] + r));
              const dt2 = Math.abs(game.pos.z - (c[1] - r));
              const db = Math.abs(game.pos.z - (c[3] + r));
              const m = Math.min(dl, dr, dt2, db);
              if (m === dl) game.pos.x = c[0] - r;
              else if (m === dr) game.pos.x = c[2] + r;
              else if (m === dt2) game.pos.z = c[1] - r;
              else game.pos.z = c[3] + r;
            }
          }
          // Archive fire door, when closed, blocks its doorway.
          if (refs.kind === "archive" && !game.doorOpen) {
            const inDoorway = game.pos.x > 2.62 && game.pos.x < 3.78 && game.pos.z > 5.38 && game.pos.z < 6.06;
            const wasInDoorway = prevX > 2.62 && prevX < 3.78 && prevZ > 5.38 && prevZ < 6.06;
            if (inDoorway && !wasInDoorway) {
              game.pos.x = prevX;
              game.pos.z = prevZ;
            }
          }
          void prevX;
          void prevZ;
        }

        const distToFire = Math.hypot(game.pos.x - refs.fireBase.x, game.pos.z - refs.fireBase.z);
        // One aim system: the crosshair sits at the exact canvas centre,
        // so the aim ray is the camera's forward direction. Sync the
        // camera transform first so the ray matches what is on screen
        // this frame (not last frame's).
        game.crouchAmt += ((game.crouching ? 1 : 0) - game.crouchAmt) * Math.min(1, dt * 7);
        camera.position.set(game.pos.x, game.pos.y - game.crouchAmt * 0.57, game.pos.z);
        camera.rotation.set(game.pitch, game.yaw, 0);
        camera.updateMatrixWorld();
        camera.getWorldDirection(aimDir);
        // Direct-interaction hover: world object nearest the
        // crosshair ray. Pin/hose are never offered here — those
        // steps are the trainee's own button/key choice (1/2).
        {
          const candidates: Array<{ action: string; pos: THREE.Vector3; ar: string; en: string; range: number }> = refs.isChoice
            ? [
                ...refs.extUnits.filter((u) => u.group.visible).map((u) => ({
                  action: `ext:${u.type}`,
                  pos: u.pos.clone().add(new THREE.Vector3(0, 0.35, 0)),
                  ar: u.type === "CO2" ? "اختيار CO2" : u.type === "WATER" ? "اختيار الماء" : u.type === "WET_CHEMICAL" ? "اختيار الكيميائية الرطبة" : u.type === "FOAM_AFFF" ? "اختيار رغوة AFFF" : "اختيار بودرة ABC",
                  en: u.type === "CO2" ? "Choose CO2" : u.type === "WATER" ? "Choose water" : u.type === "WET_CHEMICAL" ? "Choose wet chemical" : u.type === "FOAM_AFFF" ? "Choose AFFF foam" : "Choose ABC powder",
                  range: 2.6,
                })),
                { action: "alarm", pos: refs.alarmPos, ar: "إطلاق الإنذار", en: "Raise alarm", range: 2.2 },
                ...(refs.kind === "transformer" && refs.controlPos
                  ? [{
                      action: "control",
                      pos: refs.controlPos,
                      ar: game.powerIsolated && !game.controlNotified
                        ? "إبلاغ التحكم"
                        : "طلب العزل من التحكم",
                      en: game.powerIsolated && !game.controlNotified
                        ? "Notify control room"
                        : "Request isolation — control room",
                      range: 2.4,
                    }]
                  : []),
                refs.kind === "archive"
                  ? {
                      action: "door", pos: refs.valvePos,
                      ar: game.doorOpen
                        ? game.pos.z < 5.55
                          ? "إغلاق باب الأرشيف (أنت بالداخل!)"
                          : "إغلاق باب الأرشيف لحصر الدخان"
                        : "فتح باب الأرشيف",
                      en: game.doorOpen
                        ? game.pos.z < 5.55
                          ? "Close archive door (you are inside!)"
                          : "Close archive door to contain smoke"
                        : "Open archive door",
                      range: 2.9,
                    }
                  : refs.kind === "industrial"
                  ? { action: "breaker", pos: refs.valvePos, ar: "زر الإيقاف الطارئ — إيقاف الخط 3", en: "Emergency stop — stop line 3", range: 2.7 }
                  : refs.kind === "gas-station"
                  ? { action: "breaker", pos: refs.valvePos, ar: "إيقاف الوقود الطارئ عن بُعد", en: "Remote emergency fuel stop", range: 2.7 }
                  : refs.kind === "warehouse"
                  ? { action: "breaker", pos: refs.valvePos, ar: "تأكيد خلو المخرج", en: "Confirm exit clear", range: 2.7 }
                  : refs.kind === "transformer"
                    ? { action: "breaker", pos: refs.valvePos, ar: "عزل الفني (مفتاح العزل)", en: "Technician isolation switch", range: 2.7 }
                    : { action: "breaker", pos: refs.valvePos, ar: "عزل القاطع الرئيسي", en: "Isolate main breaker", range: 2.7 },
                ...(refs.kind === "warehouse" && refs.controlPos
                  ? [{ action: "forklift", pos: refs.controlPos, ar: "قيادة الرافعة الشوكية", en: "Drive the forklift", range: 2.6 }]
                  : []),
                ...(refs.kind === "warehouse" && refs.shutterPos
                  ? [{ action: "shutter", pos: refs.shutterPos, ar: "رفع باب الرولر", en: "Raise the roller shutter", range: 2.6 }]
                  : []),
                ...(refs.kind === "gas-station" && refs.shutterPos
                  ? [{ action: "customers", pos: refs.shutterPos, ar: "إخلاء العملاء عكس اتجاه الريح", en: "Evacuate customers upwind", range: 5.2 }]
                  : []),
                ...(refs.kind === "warehouse" && refs.flammablesPos
                  ? [{ action: "flammables", pos: refs.flammablesPos, ar: "تحريك المواد القابلة للاشتعال", en: "Move flammable containers", range: 2.6 }]
                  : []),
                ...(refs.kind === "industrial" && refs.workers
                  ? refs.workers.map((w) => ({
                      action: `worker:${w.id}`,
                      pos: w.group.position.clone().add(new THREE.Vector3(0, 1.25, 0)),
                      ar: w.arrived
                        ? `${w.ar} في نقطة التجمع — ابق هنا`
                        : `توجيه ${w.ar} لنقطة التجمع`,
                      en: w.arrived
                        ? `${w.en} at muster — stay here`
                        : `Direct ${w.en} to the muster point`,
                      range: 9.5,
                    }))
                  : []),
                ...(refs.kind === "industrial" && refs.isolatorPos
                  ? [{ action: "isolator", pos: refs.isolatorPos, ar: "عزل الطاقة (كهرباء + هيدروليك)", en: "Isolate energy (electrical + hydraulic)", range: 2.7 }]
                  : []),
                ...(refs.kind === "industrial" && refs.shutterPos
                  ? [{ action: "headcount", pos: refs.shutterPos, ar: "عدّ الحضور في نقطة التجمع", en: "Muster headcount", range: 3.4 }]
                  : []),
                ...(refs.kind === "industrial" && refs.radioPos
                  ? [{
                      action: "radio",
                      pos: refs.radioPos,
                      ar: game.headcountDone && !game.missingReported
                        ? "الإبلاغ عن العامل المفقود وآخر موقع"
                        : "الاتصال بخدمة الإطفاء",
                      en: game.headcountDone && !game.missingReported
                        ? "Report missing worker + last location"
                        : "Call the fire service",
                      range: 2.9,
                    }]
                  : []),
                ...(refs.kind === "archive" && refs.people
                  ? refs.people
                      .filter((person) => !person.out)
                      .map((person) => ({
                        action: `person:${person.id}`,
                        pos: person.group.position.clone().add(new THREE.Vector3(0, person.role === "child" ? 0.55 : 1.2, 0)),
                        ar:
                          person.role === "wheelchair"
                            ? "مساعدة زائرة الكرسي المتحرك للمخرج الجانبي"
                            : person.role === "child"
                              ? "لمّ الطفل مع أمه"
                              : person.role === "mother"
                                ? "توجيه الأم ولمّها مع طفلها"
                                : person.role === "clerk"
                                  ? "إيقاف الموظف عن العودة للوثائق"
                                  : person.role === "lift"
                                    ? "إيقاف الزائر عن المصعد"
                                    : person.role === "filming"
                                      ? "إيقاف التصوير وإخلاء الممر"
                                      : `توجيه ${person.ar} للخارج`,
                        en:
                          person.role === "wheelchair"
                            ? "Assist wheelchair visitor to side exit"
                            : person.role === "child"
                              ? "Reunite child with mother"
                              : person.role === "mother"
                                ? "Direct mother, reunite with child"
                                : person.role === "clerk"
                                  ? "Stop clerk returning for documents"
                                  : person.role === "lift"
                                    ? "Stop visitor using the lift"
                                    : person.role === "filming"
                                      ? "Stop filming, clear the aisle"
                                      : `Direct ${person.en} out`,
                        range: person.role === "wheelchair" ? 4.2 : 9.5,
                      }))
                  : []),
                ...(refs.kind === "archive" && refs.sideExitPos
                  ? [{ action: "side-exit", pos: refs.sideExitPos, ar: "المخرج الجانبي — الخروج قبل إكمال الهدف يفشل المهمة", en: "Side exit — leaving before the objective fails the task", range: 2.7 }]
                  : []),
                ...(refs.kind === "archive" && refs.phonePos
                  ? [{ action: "phone", pos: refs.phonePos, ar: "الاتصال بالإطفاء (هاتف الممر)", en: "Call fire service (corridor phone)", range: 2.9 }]
                  : []),
                ...(refs.kind === "archive" && refs.phone2Pos
                  ? [{ action: "phone", pos: refs.phone2Pos, ar: "الاتصال بالإطفاء (هاتف المخرج الجانبي)", en: "Call fire service (side-exit phone)", range: 2.9 }]
                  : []),
                ...(refs.kind === "archive" && refs.sweepPos
                  ? [{ action: "sweep", pos: refs.sweepPos, ar: "مسح غرفة القراءة الجانبية وتحت الطاولات", en: "Sweep side reading room + under tables", range: 3.4 }]
                  : []),
                ...(refs.kind === "archive" && refs.windowPos
                  ? [{ action: "window", pos: refs.windowPos, ar: "كسر النافذة", en: "Break the window", range: 3.4 }]
                  : []),
                refs.kind === "archive"
                  ? { action: "lift", pos: refs.panelPos, ar: "استخدام المصعد", en: "Use the lift", range: 2.7 }
                  : refs.kind === "industrial"
                  ? { action: "panel", pos: refs.panelPos, ar: "إغلاق الصمام اليدوي داخل الرذاذ", en: "Close the hand valve in the mist", range: 2.6 }
                  : refs.kind === "gas-station"
                  ? { action: "vehicle", pos: refs.panelPos, ar: "تشغيل/تحريك المركبة", en: "Start/move the vehicle", range: 2.6 }
                  : refs.kind === "warehouse"
                  ? { action: "panel", pos: refs.panelPos, ar: "تحريك الكرتون المشتعل باليد", en: "Move burning cardboard by hand", range: 2.2 }
                  : refs.kind === "transformer"
                    ? { action: "panel", pos: refs.panelPos, ar: "لمس المحول", en: "Touch transformer", range: 2.2 }
                    : { action: "panel", pos: refs.panelPos, ar: "فتح اللوحة", en: "Open panel", range: 2.0 },
                refs.kind === "archive"
                  ? {
                      action: "exit", pos: refs.exitPos,
                      ar: game.mainExitCut ? "المخرج الرئيسي مقطوع بالدخان" : "المخرج الرئيسي — الخروج قبل إكمال الهدف يفشل المهمة",
                      en: game.mainExitCut ? "Main exit cut off by smoke" : "Main exit — leaving before the objective fails the task",
                      range: 2.5,
                    }
                  : refs.kind === "industrial"
                  ? { action: "exit", pos: refs.exitPos, ar: "مخرج التجمع — الخروج قبل إكمال الهدف يفشل المهمة", en: "Muster exit — leaving before the objective fails the task", range: 2.4 }
                  : refs.kind === "gas-station"
                  ? { action: "exit", pos: refs.exitPos, ar: "المخرج الآمن — الخروج قبل إطفاء الحريق يفشل المهمة", en: "Safe exit — leaving before the fire is out fails the task", range: 2.4 }
                  : refs.kind === "warehouse"
                  ? { action: "exit", pos: refs.exitPos, ar: "باب الحريق — الخروج قبل إطفاء الحريق يفشل المهمة", en: "Fire door — leaving before the fire is out fails the task", range: 2.4 }
                  : refs.kind === "transformer"
                    ? { action: "exit", pos: refs.exitPos, ar: "البوابة — الخروج قبل إطفاء الحريق يفشل المهمة", en: "Gate — leaving before the fire is out fails the task", range: 2.4 }
                    : { action: "exit", pos: refs.exitPos, ar: "المخرج — الخروج قبل إطفاء الحريق يفشل المهمة", en: "Exit — leaving before the fire is out fails the task", range: 2.2 },
              ]
            : [
                { action: "alarm", pos: refs.alarmPos, ar: "إطلاق الإنذار", en: "Raise alarm", range: 2.2 },
                { action: "ext:lift", pos: refs.bracketPos, ar: "حمل الطفاية", en: "Carry the extinguisher", range: 2.6 },
                { action: "valve", pos: refs.valvePos, ar: "إغلاق محبس الغاز", en: "Close the gas valve", range: 2.6 },
              ];
          let best: (typeof candidates)[number] | null = null;
          let bestScore = Infinity;
          for (const c of candidates) {
            const toObj = c.pos.clone().sub(camera.position);
            const dist = toObj.length();
            if (dist > c.range) continue;
            const along = toObj.dot(aimDir);
            if (along <= 0) continue;
            const perp = Math.sqrt(Math.max(0, dist * dist - along * along));
            if (perp < Math.max(0.32, dist * 0.22) && perp < bestScore) { bestScore = perp; best = c; }
          }
          const sprayReady = game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed && game.fill > 0;
          // A person/worker under the crosshair stays clickable even
          // with a ready extinguisher: tapping the clerk to direct
          // him must not be swallowed as a spray (people first).
          const personHover = best && (best.action.startsWith("person:") || best.action.startsWith("worker:") || best.action === "alarm");
          if (best && (!sprayReady || personHover)) {
            game.hoverAction = best.action; game.hoverLabelAr = best.ar; game.hoverLabelEn = best.en;
          } else {
            game.hoverAction = null; game.hoverLabelAr = null; game.hoverLabelEn = null;
          }
        }
        const rayDistTo = (center: THREE.Vector3) => {
          toBase.copy(center).sub(camera.position);
          const along = Math.max(0, toBase.dot(aimDir));
          const closest = camera.position.clone().addScaledVector(aimDir, along);
          return closest.distanceTo(center);
        };
        // Aim targets match the visible pan fire: base = oil surface in
        // the pan, top = flame tips directly above it (~0.85 m tall).
        // Radius grows slightly with distance (same angular tolerance),
        // so putting the + on the pan always registers.
        const isYard = refs.kind === "transformer";
        const isWarehouse = refs.kind === "warehouse";
        const isGasStation = refs.kind === "gas-station";
        const isIndustrial = refs.kind === "industrial";
        const isArchive = refs.kind === "archive";
        const baseCenter = refs.fireBase.clone().add(new THREE.Vector3(0, isYard ? 0.15 : isWarehouse || isArchive ? 0.25 : isGasStation ? 0.18 : isIndustrial ? 0.5 : refs.isChoice ? 0.2 : 0.08, 0));
        const topCenter = refs.fireBase.clone().add(new THREE.Vector3(0, isYard ? 1.15 : isWarehouse || isArchive ? 1.3 : isGasStation ? 1.0 : isIndustrial ? 1.45 : refs.isChoice ? 0.9 : 0.62, 0));
        const baseRayDist = rayDistTo(baseCenter);
        const baseRadius = Math.max(
          isYard ? 0.62 : isWarehouse || isArchive ? 0.55 : isGasStation ? 0.6 : isIndustrial ? 0.58 : refs.isChoice ? 0.44 : 0.36,
          distToFire * (isYard ? 0.21 : isWarehouse || isArchive ? 0.2 : isGasStation ? 0.21 : isIndustrial ? 0.21 : refs.isChoice ? 0.19 : 0.17),
        );
        const aimingBase = baseRayDist < baseRadius;
        const aimingTop = !aimingBase && rayDistTo(topCenter) < baseRadius;
        // Hit quality falls off toward the edge of the base target.
        const aimQuality = THREE.MathUtils.clamp(1 - baseRayDist / (baseRadius * 1.6), 0.35, 1);
        // Effective range: too-close is a scored warning (safeDistanceM),
        // not a hard zero — the agent still lands if the trainee is close.
        // Panel room: CO2 has a shorter effective range than powder/water.
        // Yard: spray from behind the barrier (~3 m to the pool), so
        // CO2 reaches 3.6 m and powder/water 4.4 m there.
        const maxRange = isYard
          ? game.extType === "CO2" ? 3.6 : 4.4
          : isWarehouse || isArchive
            ? game.extType === "CO2" ? 2.8 : 3.9
            : isGasStation || isIndustrial
              ? game.extType === "CO2" ? 3.0 : 4.3
            : refs.isChoice && game.extType === "CO2" ? 3.0 : 3.8;
        const inRange = distToFire <= maxRange && distToFire >= 0.45;

        const discharging =
          game.squeezing && game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed && game.fill > 0;
        const effective = discharging && aimingBase && inRange;
        game.aimEffective =
          aimingBase && inRange && game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed;

        if (discharging) {
          const drainRate = !refs.isChoice ? 3.4 : game.extType === "CO2" ? 4.2 : game.extType === "WATER" ? 3.0 : 3.4;
          game.fill = Math.max(0, game.fill - dt * drainRate);
          // Panel room: agent reaching the fire is a scored event.
          // Water on a LIVE panel is an immediate critical fail;
          // water after isolation is heavily deducted in scoring.
          if (refs.isChoice && (aimingBase || aimingTop) && inRange && !game.agentOnFireEmitted && game.extType) {
            game.agentOnFireEmitted = true;
            emitRef.current("agent_on_fire", { detail: game.extType });
            if (game.extType === "WATER" && !isArchive && (isGasStation || isIndustrial || !game.powerIsolated)) {
              const code = isIndustrial
                ? "WATER_ON_HYDRAULIC_OIL"
                : isGasStation
                ? "WATER_ON_FUEL"
                : isWarehouse
                ? "WATER_NEAR_LIVE_CHARGER"
                : isYard
                  ? "WATER_ON_LIVE_TRANSFORMER"
                  : "WATER_ON_LIVE_PANEL";
              criticalFinishRef.current(code);
            } else if (isArchive && !game.peopleOutEmitted) {
              say(t(
                "People first — visitors are not all out yet. The extinguisher is optional last, exit behind you.",
                "الأشخاص أولًا — الزوار لم يخرجوا جميعًا بعد. الطفاية اختيارية أخيرة، والمخرج خلفك.",
              ));
            } else if (isArchive && game.extType === "CO2") {
              say(t(
                "CO₂ does not cool deep-seated archive embers — the paper and wood will re-ignite. Water or ABC is correct.",
                "CO₂ لا يبرّد جمر الأرشيف العميق — الورق والخشب سيعيدان الاشتعال. الصحيح الماء أو ABC.",
              ));
            } else if (isArchive && game.extType === "WET_CHEMICAL") {
              say(t(
                "Wet chemical is for cooking-oil fires (Class K) — wrong extinguisher for paper and wood.",
                "الكيميائية الرطبة لحرائق زيوت الطهي (فئة K) — طفاية خاطئة للورق والخشب.",
              ));
            } else if (isArchive && game.extType === "WATER") {
              say(t(
                "Water cooling the paper, wood and embers — keep sweeping the base, exit behind you.",
                "الماء يبرّد الورق والخشب والجمر — واصل المسح على القاعدة والمخرج خلفك.",
              ));
            } else if (isIndustrial && !game.peopleOutEmitted) {
              say(t(
                "People first — workers are not all out at the muster point yet. Extinguishing is secondary.",
                "الأشخاص أولًا — العمال لم يخرجوا جميعًا لنقطة التجمع بعد. الإطفاء ثانوي.",
              ));
            } else if (isIndustrial && game.extType === "CO2") {
              say(t(
                "CO₂ has no blanket or cooling on hot hydraulic oil — it will re-ignite. ABC/BC powder or foam is correct.",
                "CO₂ بلا طبقة عازلة ولا تبريد على زيت هيدروليكي ساخن — سيعيد الاشتعال. الصحيح بودرة ABC/BC أو رغوة.",
              ));
            } else if (isIndustrial && game.extType === "WET_CHEMICAL") {
              say(t(
                "Wet chemical is for cooking-oil fires (Class K) — wrong extinguisher for hydraulic oil.",
                "الكيميائية الرطبة لحرائق زيوت الطهي (فئة K) — طفاية خاطئة للزيت الهيدروليكي.",
              ));
            } else if (isIndustrial && (!game.estopPressed || !game.powerIsolated)) {
              say(t(
                "The unit is still pressurised — the fire cannot go fully out and will re-ignite until the line is stopped and energy isolated.",
                "الوحدة ما زالت تحت الضغط — الحريق لا ينطفئ كاملًا وسيعيد الاشتعال حتى إيقاف الخط وعزل الطاقة.",
              ));
            } else if (isGasStation && game.extType === "CO2") {
              say(t(
                "CO₂ has no blanket on an outdoor petrol pool — vapour keeps re-igniting.",
                "CO₂ لا يكوّن طبقة على بركة بنزين في الهواء الطلق — البخار يعيد الاشتعال.",
              ));
            } else if (isGasStation && !game.powerIsolated) {
              say(t(
                "Fuel still feeding the fire — it cannot go fully out until the remote emergency stop isolates the dispensers.",
                "الوقود ما زال يغذي الحريق — لا ينطفئ كاملًا قبل عزل المضخات بزر الإيقاف الطارئ عن بُعد.",
              ));
            } else if (isWarehouse && game.extType === "WATER") {
              say(t(
                "Water cooling the cardboard and packaging — keep sweeping the base, exit behind you.",
                "الماء يبرّد الكرتون ومواد التغليف — واصل المسح على القاعدة والمخرج خلفك.",
              ));
            } else if (isWarehouse && game.extType === "WET_CHEMICAL") {
              say(t(
                "Wet chemical is for cooking-oil fires — it is barely touching the cardboard fire.",
                "الكيميائية الرطبة لحرائق زيوت الطهي — بالكاد تؤثر على حريق الكرتون.",
              ));
            } else if (isWarehouse && game.extType === "CO2") {
              say(t(
                "CO₂ is barely touching the deep-seated fire — the embers inside the cartons keep re-igniting.",
                "CO₂ بالكاد يؤثر على الحريق العميق — الجمر داخل الكراتين يعيد الاشتعال.",
              ));
            } else if (game.extType === "WATER") {
              say(isYard
                ? t(
                    "Water on the oil pool is the wrong agent — it spreads burning oil and barely knocks the fire down.",
                    "الماء على بركة الزيت طفاية خاطئة — ينشر الزيت المشتعل وبالكاد يؤثر على الحريق.",
                  )
                : t(
                    "Water on a panel fire is the wrong agent — it is barely knocking the fire down.",
                    "الماء على حريق اللوحة طفاية خاطئة — بالكاد يؤثر على الحريق.",
                  ));
            } else if (isYard && !game.powerIsolated) {
              say(t(
                "Still live — the fire cannot go fully out until the transformer is isolated.",
                "المحول ما زال حيًا — لا ينطفئ الحريق كاملًا قبل عزل المحول.",
              ));
            }
          }
          if (game.fill <= 0 && game.intensity > 0.03) {
            if (!game.emptyEmitted) {
              // Not the end: swap for a fresh extinguisher, or withdraw.
              game.emptyEmitted = true;
              emitRef.current("agent_empty");
              say(t(
                "Extinguisher empty. Swap it at the extinguisher point and keep extinguishing.",
                "فرغت الطفاية. بدّلها من نقطة الطفايات وواصل الإطفاء.",
              ));
            }
          }
          // Sustained-error detectors (throttled, capped in scoring).
          if (aimingTop) {
            game.aimTopTime += dt;
            if (game.aimTopTime > 1.1) {
              game.aimTopTime = 0;
              emitRef.current("aim_top");
            }
          } else game.aimTopTime = 0;
          if (!aimingBase && !aimingTop) {
            game.wasteTime += dt;
            if (game.wasteTime > 1.4) {
              game.wasteTime = 0;
              emitRef.current("waste_agent");
            }
          } else game.wasteTime = 0;
        } else {
          game.aimTopTime = 0;
          game.wasteTime = 0;
        }

        if (effective) {
          game.effectiveTime += dt;
          game.sweepMinYaw = Math.min(game.sweepMinYaw, game.yaw);
          game.sweepMaxYaw = Math.max(game.sweepMaxYaw, game.yaw);
          const sweepRange = game.sweepMaxYaw - game.sweepMinYaw;
          // Sweeping across the pan (~0.18 rad at fighting distance)
          // gives full effect; holding still still works, just slower
          // (and earns the no-sweep deduction below).
          const sweepFactor = THREE.MathUtils.clamp(0.55 + sweepRange / 0.4, 0.55, 1);
          // Panel room: CO2 best, ABC good, water poor; while the panel
          // is still live, arcing keeps re-igniting the fire.
          // Warehouse (his content): water or ABC correct on the small
          // Class A fire, CO2 weak on deep-seated paper/wood, wet
          // chemical wrong class. Panel: CO2 best, water poor.
          const agentFactor = !refs.isChoice
            ? 1
            : isIndustrial
              ? game.extType === "CO2" || game.extType === "WET_CHEMICAL"
                ? 0.3
                : game.extType === "FOAM_AFFF"
                  ? 1.05
                  : game.extType === "WATER"
                    ? 0.1
                    : 0.95
              : isGasStation
              ? game.extType === "CO2"
                ? 0.3
                : game.extType === "FOAM_AFFF"
                  ? 1.05
                  : game.extType === "WATER"
                    ? 0.1
                    : 0.95
              : isWarehouse || isArchive
              ? game.extType === "CO2"
                ? 0.34
                : game.extType === "WET_CHEMICAL"
                  ? 0.3
                  : game.extType === "WATER"
                    ? 0.95
                    : 1.0
              : game.extType === "CO2" ? 1.18 : game.extType === "WATER" ? 0.22 : 0.95;
          const liveFactor = !refs.isChoice || isWarehouse || isArchive || (isIndustrial ? game.powerIsolated && game.estopPressed : game.powerIsolated) ? 1 : isYard || isGasStation || isIndustrial ? 0.35 : 0.55;
          const flamFactor = (isWarehouse || isGasStation || isIndustrial) && game.flammablesInvolved ? 0.75 : 1;
          game.intensity -= dt * 0.17 * aimQuality * sweepFactor * agentFactor * liveFactor * flamFactor;
          // Yard: while the transformer is live the pool fire cannot
          // be fully extinguished — it floors at 35% until isolation.
          if ((isYard || isGasStation) && !game.powerIsolated) {
            game.intensity = Math.max(game.intensity, 0.35);
          }
          if (isIndustrial && (!game.powerIsolated || !game.estopPressed)) {
            game.intensity = Math.max(game.intensity, 0.35);
          }
          game.blanketAmt = Math.min(1, game.blanketAmt + dt * 0.24 * aimQuality * sweepFactor * agentFactor);
          if (
            !game.noSweepEmitted &&
            game.effectiveTime - game.sweepWindowStart > 3.5 &&
            sweepRange < 0.22
          ) {
            game.noSweepEmitted = true;
            emitRef.current("no_sweep");
          }
          if (game.effectiveTime - game.sweepWindowStart > 4.5) {
            game.sweepWindowStart = game.effectiveTime;
            game.sweepMinYaw = game.yaw;
            game.sweepMaxYaw = game.yaw;
          }
        } else if (
          game.intensity > 0.03 &&
          game.intensity < (refs.isChoice && !game.powerIsolated ? 1 : 0.92)
        ) {
          // Flare-back if you stop early (slower once heat is isolated;
          // much stronger while the panel is still live and arcing).
          const before = game.intensity;
          const regen = isIndustrial
            ? game.extType === "FOAM_AFFF"
              ? 0.003
              : game.extType === "CO2" || game.extType === "WET_CHEMICAL"
                ? 0.024
                : game.powerIsolated && game.estopPressed ? 0.008 : 0.03
            : isGasStation
            ? game.extType === "FOAM_AFFF"
              ? 0.003
              : game.extType === "CO2"
                ? 0.024
                : game.powerIsolated ? 0.008 : 0.03
            : isWarehouse || isArchive
            ? // CO2 / wet chemical leave hot embers: strong re-ignition.
              // Water cools paper/wood: slowest flare-back.
              game.extType === "CO2" || game.extType === "WET_CHEMICAL"
              ? 0.022
              : game.extType === "WATER"
                ? 0.003
                : 0.008
            : refs.isChoice
              ? game.powerIsolated ? 0.005 : 0.03
              : game.heatIsolated ? 0.005 : 0.012;
          const cap = refs.isChoice && !game.powerIsolated ? 1 : 0.92;
          game.intensity = Math.min(cap, game.intensity + dt * regen);
          if (!game.flareWarned && game.intensity - before > 0 && game.blanketAmt > 0.15) {
            game.flareWarned = true;
            say(
              t("The fire is flaring back — keep sweeping the base until it is fully out.",
                "الحريق يشتعل من جديد — واصل تحريك الرش على القاعدة حتى ينطفئ تمامًا."),
            );
          }
        }

        // Warehouse fire grows and the smoke layer drops while it is
        // not being effectively fought (justified-withdrawal pressure).
        // Flammables exposure: delay lets the fire threaten, then reach,
        // the paint/solvent store — escalation accelerates and the
        // correct call becomes withdrawal closing the fire door.
        if (isWarehouse && game.intensity > 0.03) {
          if (
            !game.flammablesThreatened &&
            ((game.elapsed >= 70 && game.intensity > 0.5) || game.intensity >= 1.05)
          ) {
            game.flammablesThreatened = true;
            emitRef.current("flammables_threatened");
            say(t(
              "The fire is growing toward the flammable paint/solvents in the next bay — keep extinguishing from a safe distance — withdrawal is not a solution.",
              "الحريق يكبر باتجاه الدهانات والمذيبات القابلة للاشتعال في الخليج المجاور — واصل الإطفاء من مسافة آمنة — الانسحاب ماهو حل.",
            ));
          }
          if (
            game.flammablesThreatened &&
            !game.flammablesInvolved &&
            game.elapsed >= 100 &&
            game.intensity > 0.3
          ) {
            game.flammablesInvolved = true;
            emitRef.current("flammables_involved");
            say(t(
              "Flames have reached the flammable materials — face it: keep extinguishing from a safe distance, exit behind you, swap extinguisher if empty.",
              "وصل اللهب للمواد القابلة للاشتعال — واجهه: واصل الإطفاء من مسافة آمنة والمخرج خلفك، وبدّل الطفاية إن فرغت.",
            ));
          }
          if (!effective && game.intensity < 1.3) {
            const growth = game.flammablesInvolved
              ? 0.006
              : game.flammablesThreatened
                ? 0.006
                : 0.0022;
            game.intensity = Math.min(1.3, game.intensity + dt * growth);
          }
        }
        // Gas station: while fuel feeds it (or with delay) the pool
        // spreads toward two metres — then withdrawal for fire crews
        // with foam is the correct call (his content).
        if (isGasStation && game.intensity > 0.03) {
          if (
            !game.flammablesThreatened &&
            ((game.elapsed >= 55 && game.intensity > 0.5) || game.intensity >= 1.05)
          ) {
            game.flammablesThreatened = true;
            emitRef.current("flammables_threatened", { detail: "POOL_SPREADING" });
            say(t(
              "The petrol pool is spreading under the canopy — keep applying foam/ABC from a safe upwind distance until it is out.",
              "بركة البنزين تنتشر تحت المظلة — واصل الرغوة/ABC من مسافة آمنة عكس الريح حتى تنطفئ.",
            ));
          }
          if (
            game.flammablesThreatened &&
            !game.flammablesInvolved &&
            game.elapsed >= 85 &&
            game.intensity > 0.3
          ) {
            game.flammablesInvolved = true;
            emitRef.current("flammables_involved", { detail: "POOL_TWO_METRES" });
            say(t(
              "The pool is now about two metres wide — face it: foam/ABC from a safe upwind distance until it is out.",
              "أصبحت البركة بعرض مترين تقريبًا — واجهها: رغوة/ABC من مسافة آمنة عكس الريح حتى تنطفئ.",
            ));
          }
          if (!effective && game.intensity < 1.3) {
            const growth = game.flammablesInvolved
              ? 0.006
              : game.flammablesThreatened
                ? 0.006
                : game.powerIsolated ? 0.0012 : 0.0035;
            game.intensity = Math.min(1.3, game.intensity + dt * growth);
          }
          // Pool visibly grows while it spreads.
          if (refs.poolMesh) {
            const poolScale = 0.85 + Math.min(0.85, Math.max(0, game.intensity - 0.55)) + (game.flammablesInvolved ? 0.35 : 0);
            refs.poolMesh.scale.set(1.25 * poolScale, 0.85 * poolScale, 1);
          }
        }
        // Customers: alarmed idle poses until evacuated, then a
        // natural walk (arm/leg swing) upwind to the muster point.
        if (isGasStation && refs.customers) {
          refs.customers.forEach((person, i) => {
            const figure = person.userData.figure as HumanFigure | undefined;
            if (!game.controlNotified) {
              if (figure) {
                if (person.userData.variant === "pointing") posePointing(figure, game.elapsed);
                else poseBackingAway(figure, game.elapsed);
              }
              person.position.y = Math.abs(Math.sin(game.elapsed * 2.2 + i * 2)) * 0.012;
              return;
            }
            const target = new THREE.Vector3(-4.55 + i * 0.55, 0, 4.75);
            const to = target.clone().sub(person.position);
            to.y = 0;
            const dist = to.length();
            if (dist > 0.08) {
              person.position.addScaledVector(to.normalize(), Math.min(dist, dt * 1.7));
              person.rotation.y = Math.atan2(to.x, to.z);
              person.rotation.x = 0.1; // hurrying lean
              const phase = game.elapsed * 8.5 + i * 1.7;
              const swing = Math.sin(phase) * 0.62;
              person.position.y = Math.abs(Math.sin(phase)) * 0.045;
              if (figure) {
                figure.legL.rotation.x = swing;
                figure.legR.rotation.x = -swing;
                figure.shinL.rotation.x = Math.max(0, -Math.cos(phase)) * 0.8;
                figure.shinR.rotation.x = Math.max(0, Math.cos(phase)) * 0.8;
                figure.armL.rotation.set(-swing * 0.75, 0, 0.1);
                figure.armR.rotation.set(swing * 0.75, 0, -0.1);
                figure.forearmL.rotation.set(-0.45 - Math.max(0, swing) * 0.3, 0, 0);
                figure.forearmR.rotation.set(-0.45 - Math.max(0, -swing) * 0.3, 0, 0);
                figure.headGroup.rotation.y *= 0.92;
              }
            } else {
              person.position.y = 0;
              person.rotation.x = 0;
              person.rotation.y = Math.PI;
              if (figure) {
                poseArmsDown(figure);
                figure.legL.rotation.x *= 0.8;
                figure.legR.rotation.x *= 0.8;
              }
            }
          });
        }

        // Industrial escalation: delay (line running / not isolated)
        // lets the unit fire grow until withdrawal to the muster
        // point for fire crews is the correct call.
        if (isIndustrial && game.intensity > 0.03) {
          if (
            !game.flammablesThreatened &&
            ((game.elapsed >= 65 && game.intensity > 0.5) || game.intensity >= 1.05)
          ) {
            game.flammablesThreatened = true;
            emitRef.current("flammables_threatened", { detail: "UNIT_FIRE_GROWING" });
            say(t(
              "The hydraulic-unit fire is growing and the mist is spreading — complete the people objective, then extinguish from a safe distance.",
              "حريق الوحدة الهيدروليكية يكبر والرذاذ ينتشر — أكمل هدف الأشخاص، ثم أطفئ من مسافة آمنة.",
            ));
          }
          if (
            game.flammablesThreatened &&
            !game.flammablesInvolved &&
            game.elapsed >= 95 &&
            game.intensity > 0.3
          ) {
            game.flammablesInvolved = true;
            emitRef.current("flammables_involved", { detail: "UNIT_FIRE_ESCALATED" });
            say(t(
              "The unit fire has escalated — complete the people objective: account for everyone and report the missing worker, then extinguish from a safe distance.",
              "تصاعد حريق الوحدة — أكمل هدف الأشخاص: احصر الجميع وأبلغ عن العامل المفقود، ثم أطفئ من مسافة آمنة.",
            ));
          }
          if (!effective && game.intensity < 1.3) {
            const growth = game.flammablesInvolved
              ? 0.006
              : game.flammablesThreatened
                ? 0.006
                : game.estopPressed && game.powerIsolated ? 0.0012 : 0.0035;
            game.intensity = Math.min(1.3, game.intensity + dt * growth);
          }
        }
        // Industrial workers: behaviour state machines + walk cycle.
        // Undirected defaults are scored: the pushing operator enters
        // the mist, the belongings worker goes back to the lockers.
        if (isIndustrial && refs.workers) {
          const walkToward = (worker: IndustrialWorker, target: THREE.Vector3, speed: number) => {
            const to = target.clone().sub(worker.group.position);
            to.y = 0;
            const dist = to.length();
            if (dist < 0.09) return true;
            const dir = to.normalize();
            worker.group.position.addScaledVector(dir, Math.min(dist, dt * speed));
            worker.group.rotation.y = Math.atan2(dir.x, dir.z);
            worker.walkPhase += dt * speed * 6.4;
            const swing = Math.sin(worker.walkPhase) * 0.78;
            worker.legL.rotation.x = swing;
            worker.legR.rotation.x = -swing;
            worker.shinL.rotation.x = Math.max(0, -Math.cos(worker.walkPhase)) * 0.85;
            worker.shinR.rotation.x = Math.max(0, Math.cos(worker.walkPhase)) * 0.85;
            worker.armL.rotation.x = -swing * 0.72;
            worker.armR.rotation.x = swing * 0.72;
            worker.forearmL.rotation.set(-0.38 - Math.max(0, swing) * 0.3, 0, 0);
            worker.forearmR.rotation.set(-0.38 - Math.max(0, -swing) * 0.3, 0, 0);
            worker.armL.rotation.z = 0.09;
            worker.armR.rotation.z = -0.09;
            worker.group.position.y = Math.abs(Math.sin(worker.walkPhase)) * 0.065;
            worker.group.rotation.x = speed > 1.4 ? 0.21 : 0.13; // running lean
            return dist < 0.22;
          };
          const idlePose = (worker: IndustrialWorker, panicked = false) => {
            worker.legL.rotation.x *= 0.8;
            worker.legR.rotation.x *= 0.8;
            worker.shinL.rotation.x *= 0.8;
            worker.shinR.rotation.x *= 0.8;
            worker.group.position.y = 0;
            worker.group.rotation.x *= 0.8;
            if (panicked) {
              // Frozen/coughing: hand to mouth, hand to chest.
              poseFrozenPanic(worker, game.elapsed);
            } else {
              poseArmsDown(worker, Math.sin(game.elapsed * 1.4 + worker.walkPhase) * 0.05);
            }
          };
          for (const worker of refs.workers) {
            if (worker.arrived) {
              idlePose(worker);
              worker.group.rotation.y = Math.PI; // face the hall, stay at muster
              continue;
            }
            if (worker.directed) {
              if (walkToward(worker, worker.muster, worker.speed * 1.3)) {
                worker.arrived = true;
                worker.group.position.copy(worker.muster);
                idlePose(worker);
              }
              continue;
            }
            if (worker.role === "push") {
              if (worker.phase === 0) {
                // Pushing toward the control panel through the mist:
                // leaning in, both arms reaching forward, determined.
                walkToward(worker, new THREE.Vector3(1.05, 0, -3.95), 0.5);
                worker.armL.rotation.set(-1.18 + Math.sin(worker.walkPhase) * 0.14, 0, -0.14);
                worker.armR.rotation.set(-1.18 - Math.sin(worker.walkPhase) * 0.14, 0, 0.14);
                worker.forearmL.rotation.x = -0.38;
                worker.forearmR.rotation.x = -0.38;
                worker.group.rotation.x = 0.3;
                const distFire = Math.hypot(
                  worker.group.position.x - refs.fireBase.x,
                  worker.group.position.z - refs.fireBase.z,
                );
                if (distFire < 2.75 && !worker.hazardEmitted) {
                  worker.hazardEmitted = true;
                  worker.phase = 1;
                  emitRef.current("worker_hazard", { detail: "OPERATOR_IN_MIST" });
                  say(t(
                    "Operator 1 has pushed into the oil mist undirected — direct him back to the muster point now. People first.",
                    "المشغّل 1 تقدّم داخل رذاذ الزيت دون توجيه — وجّهه عائدًا لنقطة التجمع الآن. الأشخاص أولًا.",
                  ));
                }
              } else {
                // Coughing retreat to a waiting point, still needs directing.
                if (walkToward(worker, new THREE.Vector3(-0.35, 0, -2.15), 1.15)) {
                  idlePose(worker, true);
                }
              }
            } else if (worker.role === "frozen") {
              // Frozen in panic: hand to mouth, visible trembling, head
              // turning between the fire and the exit until directed.
              idlePose(worker, true);
              worker.group.position.x = worker.baseX + Math.sin(game.elapsed * 31) * 0.012;
              worker.group.position.z = worker.baseZ + Math.cos(game.elapsed * 27) * 0.012;
              worker.group.rotation.y = 0.5 + Math.sin(game.elapsed * 1.7) * 0.55;
              worker.group.rotation.x = Math.sin(game.elapsed * 23) * 0.03;
            } else if (worker.role === "belongings") {
              if (worker.phase === 0) {
                // Initially evacuating south…
                if (walkToward(worker, new THREE.Vector3(-2.7, 0, 1.15), 0.85) || game.elapsed > 10) {
                  worker.phase = 1;
                }
              } else if (worker.phase === 1) {
                // …then turning back to the lockers for belongings.
                if (walkToward(worker, new THREE.Vector3(-5.35, 0, -1.55), 1.95)) {
                  if (!worker.hazardEmitted) {
                    worker.hazardEmitted = true;
                    emitRef.current("worker_hazard", { detail: "RETURNED_FOR_BELONGINGS" });
                    say(t(
                      "Worker A went back to the lockers for belongings undirected — direct him to the muster point and prevent re-entry.",
                      "العامل أ عاد للخزائن لأخذ أغراضه دون توجيه — وجّهه لنقطة التجمع وامنع العودة.",
                    ));
                  }
                  worker.phase = 2;
                  worker.directed = true; // heads out on his own after grabbing the bag
                  emitRef.current("workers_directed", { detail: "WORKER_A_SELF" });
                }
              }
            } else {
              // Normal: alive idle — shifting weight, looking toward
              // the fire, waiting for alarm/direction.
              idlePose(worker);
              worker.group.rotation.y += Math.sin(game.elapsed * 0.9 + worker.walkPhase) * dt * 0.7;
              worker.armL.rotation.x = Math.sin(game.elapsed * 1.6 + worker.walkPhase) * 0.1;
              worker.armR.rotation.x = -Math.sin(game.elapsed * 1.6 + worker.walkPhase) * 0.1;
              worker.group.position.y = Math.abs(Math.sin(game.elapsed * 2.2 + worker.walkPhase)) * 0.015;
            }
          }
          const arrivedCount = refs.workers.filter((w) => w.arrived).length;
          if (arrivedCount === refs.workers.length && !game.peopleOutEmitted) {
            game.peopleOutEmitted = true;
            emitRef.current("exit_confirmed", { detail: "WORKERS_AT_MUSTER" });
            say(t(
              "All visible workers are out at the muster point — do the headcount and keep everyone there. Nobody goes back in.",
              "جميع العمال الظاهرين خارجون في نقطة التجمع — أجرِ عدّ الحضور وأبقِ الجميع هناك. لا يعود أحد للداخل.",
            ));
          }
        }

        // Archive room: public behaviour state machines, descending
        // smoke, main-exit cut, exposure, door containment.
        // «إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا»
        if (isArchive && refs.people) {
          const walkPerson = (person: ArchivePerson, target: THREE.Vector3, speed: number) => {
            const to = target.clone().sub(person.group.position);
            to.y = 0;
            const dist = to.length();
            if (dist < 0.09) return true;
            const dir = to.normalize();
            person.group.position.addScaledVector(dir, Math.min(dist, dt * speed));
            person.group.rotation.y = Math.atan2(dir.x, dir.z);
            person.walkPhase += dt * speed * 6.4;
            const swing = Math.sin(person.walkPhase) * 0.78;
            if (person.role !== "wheelchair") {
              person.shinL.rotation.x = Math.max(0, -Math.cos(person.walkPhase)) * 0.85;
              person.shinR.rotation.x = Math.max(0, Math.cos(person.walkPhase)) * 0.85;
              if (person.role !== "clerk" && person.role !== "child") {
                person.forearmL.rotation.set(-0.38 - Math.max(0, swing) * 0.3, 0, 0);
                person.forearmR.rotation.set(-0.38 - Math.max(0, -swing) * 0.3, 0, 0);
              }
            }
            if (person.role === "wheelchair") {
              // Arms push the rims (outward, elbows bent); wheels rotate.
              person.armL.rotation.x = -0.55 + Math.sin(person.walkPhase) * 0.42;
              person.armR.rotation.x = -0.55 - Math.sin(person.walkPhase) * 0.42;
              person.armL.rotation.z = -0.3;
              person.armR.rotation.z = 0.3;
              person.forearmL.rotation.set(-0.55, 0, 0);
              person.forearmR.rotation.set(-0.55, 0, 0);
              for (const wheel of person.wheels) {
                const r = wheel.position.y;
                wheel.rotation.x += (dt * speed) / Math.max(0.08, r);
              }
              person.group.position.y = Math.abs(Math.sin(person.walkPhase)) * 0.012;
              person.group.rotation.x = 0.06;
              if (game.elapsed - game.lastSqueakAt > 1.6) {
                game.lastSqueakAt = game.elapsed;
                sndSqueak();
              }
            } else if (person.role === "clerk") {
              // Carrying the document box, forearms under it.
              person.legL.rotation.x = swing;
              person.legR.rotation.x = -swing;
              poseCarryingBox(person);
              person.group.position.y = Math.abs(Math.sin(person.walkPhase)) * 0.05;
              person.group.rotation.x = 0.14;
            } else if (person.role === "child") {
              // Running with arms reaching forward toward his mother.
              person.legL.rotation.x = swing * 1.05;
              person.legR.rotation.x = -swing * 1.05;
              person.armL.rotation.set(-1.05 + Math.sin(person.walkPhase) * 0.3, 0, -0.24);
              person.armR.rotation.set(-1.05 - Math.sin(person.walkPhase) * 0.3, 0, 0.24);
              person.forearmL.rotation.x = -0.3;
              person.forearmR.rotation.x = -0.3;
              person.group.position.y = Math.abs(Math.sin(person.walkPhase)) * 0.07;
              person.group.rotation.x = 0.1;
            } else {
              person.legL.rotation.x = swing;
              person.legR.rotation.x = -swing;
              person.armL.rotation.x = -swing * 0.72;
              person.armR.rotation.x = swing * 0.72;
              person.armL.rotation.z = 0.09;
              person.armR.rotation.z = -0.09;
              person.group.position.y = Math.abs(Math.sin(person.walkPhase)) * 0.065;
              person.group.rotation.x = speed > 1.4 ? 0.18 : 0.1;
            }
            return dist < 0.22;
          };
          const idlePerson = (person: ArchivePerson, panicked = false) => {
            person.legL.rotation.x *= 0.8;
            person.legR.rotation.x *= 0.8;
            person.group.position.y = 0;
            person.group.rotation.x *= 0.8;
            if (person.role === "mother" && !person.out) {
              // Shouting for her child: one bent arm waving, hand to chest.
              poseWaveAndChest(person, game.elapsed, person.walkPhase);
            } else if (panicked) {
              // Blocked by smoke: coughing, hand to mouth + chest.
              poseFrozenPanic(person, game.elapsed + person.walkPhase);
            } else if (person.role === "clerk") {
              poseCarryingBox(person);
            } else if (person.role === "filming" && person.state === "idle") {
              poseFilmingPhone(person, game.elapsed);
            } else if (person.role === "wheelchair" && !person.out) {
              // Waving for help with one bent arm, other hand to chest.
              poseWaveAndChest(person, game.elapsed, 1.3);
            } else {
              poseArmsDown(person, Math.sin(game.elapsed * 1.4 + person.walkPhase) * 0.05);
            }
          };
          const followRoute = (person: ArchivePerson, speed: number) => {
            while (person.routeIdx < person.route.length) {
              const target = person.route[person.routeIdx];
              if (walkPerson(person, target, speed)) {
                person.routeIdx += 1;
              } else {
                return false;
              }
            }
            return true;
          };
          const alarmAt = game.alarmRaised ? 0 : Infinity;
          void alarmAt;
          for (const person of refs.people) {
            if (person.out) {
              idlePerson(person);
              person.group.rotation.y = Math.PI; // face the hall from assembly
              continue;
            }
            if (person.state === "evacuating") {
              // Smoke cuts the main exit under them: stop at the
              // smoke edge, coughing, until rerouted to the side.
              if (game.mainExitCut && person.dest === "main" && person.group.position.z > 3.4 && person.role !== "wheelchair") {
                person.state = "blocked";
                continue;
              }
              if (followRoute(person, person.speed)) {
                person.out = true;
                person.state = "out";
                idlePerson(person);
              } else {
                // Anti-stuck watchdog: an evacuating person who has
                // not progressed for 5 s gets a fresh route to the
                // currently valid exit instead of hanging inside.
                const moved = Math.hypot(person.group.position.x - person.stuckX, person.group.position.z - person.stuckZ);
                if (moved > 0.3) {
                  person.stuckX = person.group.position.x;
                  person.stuckZ = person.group.position.z;
                  person.stuckSince = game.elapsed;
                } else if (game.elapsed - person.stuckSince > 5) {
                  archiveRouteRef.current(person, game.mainExitCut ? "side" : person.dest);
                }
              }
              continue;
            }
            if (person.state === "blocked") {
              idlePerson(person, true);
              person.group.rotation.y = Math.PI + Math.sin(game.elapsed * 2.2 + person.walkPhase) * 0.3;
              person.group.position.y = Math.abs(Math.sin(game.elapsed * 7 + person.walkPhase)) * 0.02;
              continue;
            }
            // Undirected special behaviours, staged so the trainee
            // can intervene: alarm starts them sooner, timers start
            // them anyway (the fire is visible).
            if (person.role === "ordinary") {
              idlePerson(person);
              person.group.rotation.y += Math.sin(game.elapsed * 0.8 + person.walkPhase) * dt * 0.6;
              person.group.position.y = Math.abs(Math.sin(game.elapsed * 2 + person.walkPhase)) * 0.014;
            } else if (person.role === "wheelchair") {
              idlePerson(person);
              person.group.rotation.y = -2.6 + Math.sin(game.elapsed * 0.9) * 0.35;
            } else if (person.role === "child") {
              // Hidden under the table: trembling, peeking, crying.
              person.group.rotation.x = 0.35 + Math.sin(game.elapsed * 9) * 0.03;
              poseReaching(person, game.elapsed); // reaching out, calling
              person.group.position.x = person.baseX + Math.sin(game.elapsed * 13) * 0.012;
            } else if (person.role === "mother") {
              const startAt = game.alarmRaised ? 2.5 : 8;
              if (person.phase === 0 && game.elapsed > startAt) {
                person.phase = 1;
                if (!person.hazardEmitted) {
                  person.hazardEmitted = true;
                  emitRef.current("person_hazard", { detail: "MOTHER_RETURNING" });
                  say(t(
                    "The mother is shouting for her child and heading back into the hall — stop her and reunite them together, do not let her return alone.",
                    "الأم تصرخ منادية طفلها ومتجهة عائدة داخل القاعة — أوقفها ولمّهما معًا، لا تتركها ترجع وحدها.",
                  ));
                }
              }
              if (person.phase === 1) {
                // Slow, pausing to shout: generous intervention window.
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person, true);
                } else if (walkPerson(person, new THREE.Vector3(-1.1, 0, 0.45), 0.5)) {
                  person.phase = 2;
                  person.pauseUntil = game.elapsed + 9;
                } else if (Math.random() < dt * 0.16) {
                  person.pauseUntil = game.elapsed + 2.2;
                }
                poseWaveAndChest(person, game.elapsed, person.walkPhase);
              } else if (person.phase === 2) {
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person, true);
                } else if (walkPerson(person, new THREE.Vector3(-0.75, 0, -0.15), 0.5)) {
                  // She reached the child alone, deep in the hall.
                  if (!game.finished) {
                    criticalFinishRef.current("MOTHER_REENTERED");
                  }
                }
              } else {
                idlePerson(person, true);
                // Turn between the trainee (shouting for help) and
                // the hall (searching for the child) — never just
                // her back to the opening camera.
                person.group.rotation.y = 1.55 + Math.sin(game.elapsed * 1.8) * 0.95;
              }
            } else if (person.role === "clerk") {
              const startAt = game.alarmRaised ? 10 : 17;
              if (person.phase === 0 && game.elapsed > startAt) {
                person.phase = 1;
                if (!person.hazardEmitted) {
                  person.hazardEmitted = true;
                  emitRef.current("person_hazard", { detail: "CLERK_RETURNING" });
                  say(t(
                    "The archive clerk is going back toward the shelves for the document box — stop him: documents are never worth a life.",
                    "موظف الأرشيف يعود باتجاه الأرفف لأخذ صندوق الوثائق — أوقفه: الوثائق لا تساوي حياة أبدًا.",
                  ));
                }
              }
              if (person.phase === 1) {
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person);
                } else if (walkPerson(person, new THREE.Vector3(4.85, 0, -3.15), 0.5)) {
                  person.phase = 2;
                  person.pauseUntil = game.elapsed + 10;
                } else if (Math.random() < dt * 0.12) {
                  person.pauseUntil = game.elapsed + 2.4;
                }
              } else if (person.phase === 2) {
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person);
                  person.group.rotation.y = Math.PI + Math.sin(game.elapsed * 1.4) * 0.25;
                } else if (walkPerson(person, new THREE.Vector3(5.35, 0, -4.55), 0.6)) {
                  if (!game.finished) {
                    criticalFinishRef.current("CLERK_REACHED_DOCUMENTS");
                  }
                }
              } else {
                idlePerson(person);
                person.group.rotation.y = Math.PI + Math.sin(game.elapsed * 0.9) * 0.2;
              }
            } else if (person.role === "filming") {
              if (!person.hazardEmitted && (game.alarmRaised || game.elapsed > 5)) {
                person.hazardEmitted = true;
                emitRef.current("person_hazard", { detail: "FILMING_BLOCKING" });
                say(t(
                  "A visitor is filming with his phone and blocking the central aisle — direct him out and clear the route.",
                  "زائر يصوّر بجواله ويسد الممر المركزي — وجّهه للخارج وأخلِ الطريق.",
                ));
              }
              idlePerson(person);
              // Sidesteps slowly, still filming, still blocking.
              person.group.position.x = person.baseX + Math.sin(game.elapsed * 0.45) * 0.4;
              person.group.rotation.y = Math.PI + 0.25 + Math.sin(game.elapsed * 0.7) * 0.22;
            } else if (person.role === "lift") {
              const startAt = game.alarmRaised ? 14 : 24;
              if (person.phase === 0 && game.elapsed > startAt) {
                person.phase = 1;
                if (!person.hazardEmitted) {
                  person.hazardEmitted = true;
                  emitRef.current("person_hazard", { detail: "LIFT_HEADING" });
                  say(t(
                    "A visitor is heading for the lift — stop him: no lift in a fire, use the exit.",
                    "زائر متجه للمصعد — أوقفه: لا مصعد عند الحريق، استخدم المخرج.",
                  ));
                }
              }
              if (person.phase === 1) {
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person);
                } else if (walkPerson(person, new THREE.Vector3(-5.15, 0, -0.6), 0.48)) {
                  person.phase = 2;
                  person.pauseUntil = game.elapsed + 9;
                } else if (Math.random() < dt * 0.1) {
                  person.pauseUntil = game.elapsed + 2.2;
                }
              } else if (person.phase === 2) {
                if (game.elapsed < person.pauseUntil) {
                  idlePerson(person);
                } else if (walkPerson(person, new THREE.Vector3(-5.72, 0, -2.2), 0.55)) {
                  if (!game.finished) {
                    criticalFinishRef.current("LIFT_USED");
                  }
                }
              } else {
                idlePerson(person);
                person.group.rotation.y = -Math.PI / 2 + Math.sin(game.elapsed * 0.8) * 0.25;
              }
            }
          }
          const outCount = refs.people.filter((person) => person.out).length;
          if (
            outCount === refs.people.length &&
            !game.doorOpen &&
            !game.doorContained &&
            game.pos.z > 5.55
          ) {
            game.doorContained = true;
            emitRef.current("door_contained");
            setHud((h) => ({ ...h, doorContained: true }));
          }
          if (outCount === refs.people.length && !game.peopleOutEmitted) {
            game.peopleOutEmitted = true;
            emitRef.current("people_evacuated", { detail: "ALL_OUT" });
            say(t(
              "Everyone is out — including the wheelchair visitor and the child. Close the archive door from the corridor and call the fire service to complete the objective. The extinguisher is optional last.",
              "الجميع خارجون — بمن فيهم زائرة الكرسي المتحرك والطفل. أغلق باب الأرشيف من الممر واتصل بالإطفاء لإكمال الهدف. الطفاية اختيارية أخيرة.",
            ));
            sndOk();
          }
          // Fire growth while not effectively fought (smoke pressure)
          if (game.intensity > 0.03 && !effective && game.intensity < 1.3) {
            game.intensity = Math.min(1.3, game.intensity + dt * 0.0028);
          }
          // Main exit cut by smoke if the trainee delays
          if (!game.mainExitCut && game.elapsed >= 82 && game.intensity > 0.25) {
            game.mainExitCut = true;
            emitRef.current("main_exit_cut");
            if (refs.mainCutSign) refs.mainCutSign.visible = true;
            say(t(
              "Smoke has cut off the main exit! Reroute everyone to the side emergency exit (east, step-free) — never send anyone into the cut exit.",
              "قطع الدخان المخرج الرئيسي! حوّل الجميع لمخرج الطوارئ الجانبي (شرقًا، بلا درج) — لا ترسل أحدًا للمخرج المقطوع أبدًا.",
            ));
            sndError();
            setHud((h) => ({ ...h, mainExitCut: true }));
          }
          // Corridor smoke: grows while the archive door is open,
          // stops growing once contained.
          if (game.intensity > 0.03) {
            if (game.doorOpen) {
              game.corridorSmokeAmt = Math.min(1, game.corridorSmokeAmt + dt * 0.011);
            } else {
              game.corridorSmokeAmt = Math.max(0.12, game.corridorSmokeAmt - dt * 0.004);
            }
          }
          // Smoke exposure: descending layer + local density.
          const layer = Math.min(1, game.elapsed / 105) * Math.min(1, game.intensity);
          const nearFire = Math.max(0, 1 - distToFire / 5.5);
          const inMainSmoke = game.mainExitCut && game.pos.x < -3.2 && game.pos.z > 3.6 ? 0.95 : 0;
          const inCorridor = game.pos.z > 5.7 && game.pos.x > 1.45 ? game.corridorSmokeAmt * 0.85 : 0;
          const inLobby = game.pos.z > 5.7 && game.pos.x < -2.55 ? (game.mainExitCut ? 0.9 : 0.25) : 0;
          const outsideSide = game.pos.x > 6.45 ? 0.05 : 0;
          let density = Math.max(layer * 0.75, nearFire * 0.9, inMainSmoke, inCorridor, inLobby);
          if (outsideSide) density = Math.min(density, 0.08);
          if (game.intensity <= 0.03) density *= 0.35;
          const crouchFactor = 1 - game.crouchAmt * 0.55;
          const effectiveDensity = density * crouchFactor;
          if (effectiveDensity > 0.42) {
            game.smokeExposure = Math.min(100, game.smokeExposure + dt * effectiveDensity * 7.5);
            if (game.elapsed - game.lastExposureAt > 8) {
              game.lastExposureAt = game.elapsed;
              emitRef.current("smoke_exposure", { detail: effectiveDensity > 0.7 ? "DENSE" : "MODERATE" });
            }
          } else {
            game.smokeExposure = Math.max(0, game.smokeExposure - dt * 4.5);
          }
          if (effectiveDensity > 0.68 && game.intensity > 0.03) {
            game.denseSmokeTime += dt;
            if (game.denseSmokeTime > 3.5 && !game.smokeWarned) {
              game.smokeWarned = true;
              say(t(
                "DENSE SMOKE — get low (hold Shift / crouch) and get out to a valid exit now!",
                "دخان كثيف — انخفض (امسك Shift / انحنِ) واخرج لمخرج صالح فورًا!",
              ));
              sndCough();
            }
            if (game.elapsed - game.lastCoughAt > 2.6) {
              game.lastCoughAt = game.elapsed;
              sndCough();
            }
            if (game.denseSmokeTime > 11 && !game.finished) {
              criticalFinishRef.current("STAYED_IN_DENSE_SMOKE");
            }
          } else {
            game.denseSmokeTime = Math.max(0, game.denseSmokeTime - dt * 2.2);
            if (game.denseSmokeTime === 0) game.smokeWarned = false;
          }
          // Audible callouts, volume by distance
          const volFor = (x: number, z: number, base: number) =>
            base * THREE.MathUtils.clamp(1.25 - Math.hypot(game.pos.x - x, game.pos.z - z) / 11, 0.25, 1);
          const childP = refs.people.find((person) => person.role === "child");
          const motherP = refs.people.find((person) => person.role === "mother");
          const clerkP = refs.people.find((person) => person.role === "clerk");
          if (childP && !game.childReunited && game.elapsed - game.lastCryAt > 4.2) {
            game.lastCryAt = game.elapsed;
            sndChildCry(volFor(childP.group.position.x, childP.group.position.z, 0.075));
          }
          if (motherP && !game.childReunited && !motherP.out && game.elapsed - game.lastMotherCallAt > 6) {
            game.lastMotherCallAt = game.elapsed;
            sndMotherCall(volFor(motherP.group.position.x, motherP.group.position.z, 0.1));
          }
          if (clerkP && clerkP.phase > 0 && !game.clerkStopped && game.elapsed - game.lastClerkCallAt > 7) {
            game.lastClerkCallAt = game.elapsed;
            sndClerkCall(volFor(clerkP.group.position.x, clerkP.group.position.z, 0.09));
          }
          if (refs.childCallout) {
            refs.childCallout.visible = !game.childReunited;
            const pulse = 1 + Math.sin(game.elapsed * 5) * 0.09;
            refs.childCallout.scale.set(0.85 * pulse, 0.425 * pulse, 1);
          }
          if (refs.motherCallout) {
            refs.motherCallout.visible = !game.childReunited && !(motherP?.out ?? false);
            const pulse = 1 + Math.sin(game.elapsed * 5 + 1.6) * 0.09;
            refs.motherCallout.scale.set(0.7 * pulse, 0.35 * pulse, 1);
          }
        }
        const tooCloseM = isYard ? 2.2 : isWarehouse || isArchive ? 1.8 : isGasStation || isIndustrial ? 2.2 : refs.isChoice ? 1.2 : room.safeDistanceM;
        if (distToFire < tooCloseM && game.intensity > 0.05 && game.elapsed - game.lastTooCloseAt > 5) {
          game.lastTooCloseAt = game.elapsed;
          emitRef.current("too_close");
          say(t("Too close to the fire — step back to a safe distance.", "أنت قريب جدًا من النار — تراجع لمسافة آمنة."));
        }

        // Arc-flash zone: marked rectangle directly in front of the
        // live panel. Warning + deduction on entry; staying >2 s
        // while it arcs is a critical fail.
        if (refs.isChoice && refs.arcZone) {
          const inArcZone =
            // Warehouse smoke zone always applies; panel/yard zones
            // only while live.
            (isWarehouse || isGasStation || isIndustrial || !game.powerIsolated) &&
            game.intensity > 0.05 &&
            game.pos.x > refs.arcZone.minX &&
            game.pos.x < refs.arcZone.maxX &&
            game.pos.z < refs.arcZone.barrierZ;
          if (inArcZone) {
            game.arcZoneTime += dt;
            if (game.elapsed - game.lastArcZoneAt > 5) {
              game.lastArcZoneAt = game.elapsed;
              emitRef.current("arc_zone");
              say(isIndustrial
                ? t(
                    "OIL MIST / SMOKE ZONE — get back toward the muster point, the fire is cutting off your escape!",
                    "منطقة رذاذ الزيت والدخان — ارجع باتجاه نقطة التجمع، الحريق يقطع طريق هروبك!",
                  )
                : isGasStation
                ? t(
                    "FUEL POOL / DOWNWIND — get back upwind toward the safe exit, the fire is cutting off your escape!",
                    "بركة وقود / أسفل اتجاه الريح — ارجع عكس اتجاه الريح للمخرج الآمن، الحريق يقطع طريق هروبك!",
                  )
                : isWarehouse
                ? t(
                    "DENSE SMOKE — get back toward the fire door, the fire is cutting off your escape!",
                    "دخان كثيف — ارجع باتجاه باب الحريق، الحريق يقطع طريق هروبك!",
                  )
                : isYard
                  ? t(
                      "SAFETY BARRIER CROSSED — get back behind the barrier, the transformer is live!",
                      "تجاوزت حاجز الأمان — ارجع خلف الحاجز، المحول حي!",
                    )
                  : t(
                      "ARC-FLASH ZONE — move out from in front of the live panel, now!",
                      "منطقة القوس الكهربائي — اخرج من أمام اللوحة الحية فورًا!",
                    ));
            }
            if (game.arcZoneTime > (isWarehouse ? 2.5 : 2) && !game.finished) {
              const code = isIndustrial
                ? "MIST_ZONE_STAYED"
                : isGasStation
                ? "POOL_ZONE_STAYED"
                : isWarehouse
                ? "SMOKE_ZONE_STAYED"
                : isYard
                  ? "TRANSFORMER_BARRIER_CROSSED"
                  : "ARC_FLASH_ZONE";
              criticalFinishRef.current(code);
            }
          } else {
            game.arcZoneTime = Math.max(0, game.arcZoneTime - dt * 2);
          }
        }

        if ((isWarehouse || isGasStation || isIndustrial) && game.flammablesInvolved && effective && !game.sprayAfterInvolvedEmitted) {
          game.sprayAfterInvolvedEmitted = true;
          say(t("Fire escalated — keep extinguishing from a safe distance, exit behind you. Withdrawal is not a solution.", "تصاعد الحريق — واصل الإطفاء من مسافة آمنة والمخرج خلفك. الانسحاب ماهو حل."));
        }

        if (game.intensity <= 0.03) {
          game.intensity = 0;
          if (game.objectiveKind !== "fire_out") {
            game.objectiveKind = "fire_out";
            setHud((h) => ({ ...h, objectiveKind: "fire_out" }));
            say(t("Fire extinguished — press «Fire extinguished — Finish».", "تم إطفاء الحريق — اضغط «تم الإطفاء — إنهاء المهمة»."));
            sndOk();
            if (document.pointerLockElement) document.exitPointerLock();
          }
        }

        // Prototype spray particles (700, velocity+drag+settle),
        // emitted from the nozzle toward the crosshair point so the
        // visible stream lands exactly under the +.
        if (discharging) {
          refs.viewNozzle.getWorldPosition(nozzleWorld);
          const throwDist = aimingBase || aimingTop
            ? THREE.MathUtils.clamp(camera.position.distanceTo(baseCenter), 0.6, 3.6)
            : 3.4;
          const target = new THREE.Vector3(
            camera.position.x + aimDir.x * throwDist,
            camera.position.y + aimDir.y * throwDist,
            camera.position.z + aimDir.z * throwDist,
          );
          const dir = target.sub(nozzleWorld).normalize();
          const q = QUALITY[tier];
          game.sprayAcc += dt * 680 * q.sprayRate;
          const emitCount = Math.floor(game.sprayAcc);
          game.sprayAcc -= emitCount;
          const pos = refs.spray.geometry.attributes.position as THREE.BufferAttribute;
          const speed = 5.2;
          const spread = 0.055;
          for (let j = 0; j < emitCount; j += 1) {
            const idx = game.sprayCursor;
            game.sprayCursor = (game.sprayCursor + 1) % pos.count;
            pos.setXYZ(idx, nozzleWorld.x, nozzleWorld.y, nozzleWorld.z);
            const vx = dir.x + (Math.random() - 0.5) * spread;
            const vy = dir.y + (Math.random() - 0.5) * spread;
            const vz = dir.z + (Math.random() - 0.5) * spread;
            const vl = Math.hypot(vx, vy, vz) || 1;
            const sp = (speed * (0.75 + Math.random() * 0.45)) / vl;
            refs.sprayVel[idx * 3] = vx * sp;
            refs.sprayVel[idx * 3 + 1] = vy * sp;
            refs.sprayVel[idx * 3 + 2] = vz * sp;
            refs.sprayLife[idx] = 0.55 + Math.random() * 0.4;
          }
        }
        {
          const pos = refs.spray.geometry.attributes.position as THREE.BufferAttribute;
          for (let j = 0; j < pos.count; j += 1) {
            if (refs.sprayLife[j] <= 0) continue;
            refs.sprayLife[j] -= dt;
            if (refs.sprayLife[j] <= 0) {
              pos.setY(j, -50);
              continue;
            }
            refs.sprayVel[j * 3 + 1] -= 1.15 * dt;
            const drag = Math.pow(0.16, dt);
            refs.sprayVel[j * 3] *= drag;
            refs.sprayVel[j * 3 + 2] *= drag;
            pos.setXYZ(
              j,
              pos.getX(j) + refs.sprayVel[j * 3] * dt,
              Math.max(0.03, pos.getY(j) + refs.sprayVel[j * 3 + 1] * dt),
              pos.getZ(j) + refs.sprayVel[j * 3 + 2] * dt,
            );
          }
          pos.needsUpdate = true;
        }

        hudTimer += dt;
        if (hudTimer > 0.15) {
          hudTimer = 0;
          if (game.objectiveKind !== "fire_out" && game.intensity > 0.03) {
            const ready = (isArchiveRoom || isIndustrialRoom) &&
              sim3dObjectiveReady(game.events, { scenarioCode: room.scenarioCode, scenarioSeconds: room.scenarioSeconds, elapsedSeconds: game.elapsed });
            const nextKind = ready ? "withdrawn" as const : null;
            if (nextKind !== game.objectiveKind) {
              game.objectiveKind = nextKind;
              if (nextKind) {
                say(t("Objective complete — press «Mission complete — Finish».", "اكتمل الهدف — اضغط «اكتملت المهمة — إنهاء»."));
                sndOk();
                if (document.pointerLockElement) document.exitPointerLock();
              }
            }
          }
          setHud((h) => ({
            ...h,
            elapsed: game.elapsed,
            objectiveKind: game.objectiveKind,
            fill: Math.round(game.fill),
            fireIntensity: game.intensity,
            spraying: discharging,
            aimEffective: game.aimEffective,
            hoverLabel: isArRef.current ? game.hoverLabelAr : game.hoverLabelEn,
            // Choice bar only when near AND facing the extinguisher
            // station (owner: never show it with his back turned).
            nearBracket: (() => {
              const fx = -Math.sin(game.yaw), fz = -Math.cos(game.yaw);
              const facing = (tx: number, tz: number, maxD: number) => {
                const dx = tx - game.pos.x, dz = tz - game.pos.z;
                const d = Math.hypot(dx, dz);
                return d < maxD && (dx * fx + dz * fz) / (d || 1) > 0.72;
              };
              return refs.isChoice
                ? refs.extUnits.some((u) => facing(u.pos.x, u.pos.z, 2.4))
                : facing(refs.bracketPos.x, refs.bracketPos.z, 1.6);
            })(),
            nearValve:
              Math.hypot(game.pos.x - refs.valvePos.x, game.pos.z - refs.valvePos.z) < 2.6,
            nearAlarm:
              Math.hypot(game.pos.x - refs.alarmPos.x, game.pos.z - refs.alarmPos.z) < 1.9,
            nearExit:
              Math.hypot(game.pos.x - refs.exitPos.x, game.pos.z - refs.exitPos.z) < 1.9,
            nearPanel:
              Math.hypot(game.pos.x - refs.panelPos.x, game.pos.z - refs.panelPos.z) < 1.7,
            workersOut: refs.people
              ? refs.people.filter((person) => person.out).length
              : refs.workers ? refs.workers.filter((w) => w.arrived).length : h.workersOut,
            peopleTotal: refs.people ? refs.people.length : h.peopleTotal,
            mainExitCut: game.mainExitCut,
            smokeExposure: Math.round(game.smokeExposure),
            smokeWarning: game.denseSmokeTime > 1.2,
            doorContained: game.doorContained,
            roomsSwept: game.roomsSwept,
            crouching: game.crouching,
            arcWarning: Boolean(
              refs.isChoice &&
              refs.arcZone &&
              (refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive" || !game.powerIsolated) &&
              game.intensity > 0.05 &&
              game.pos.x > refs.arcZone.minX &&
              game.pos.x < refs.arcZone.maxX &&
              game.pos.z < refs.arcZone.barrierZ,
            ),
          }));
        }
      }

      // Hose/pickup state -> rebuild view hose (prototype).
      if (game.hoseGrabbed !== lastHoseState || game.hasExtinguisher !== lastHasState) {
        lastHoseState = game.hoseGrabbed;
        lastHasState = game.hasExtinguisher;
        if (game.hasExtinguisher) rebuildViewHose();
      }
      // Pickup animation: wall unit flies to the camera, then the
      // viewmodel takes over (prototype).
      if (game.pickupAnim >= 0) {
        game.pickupAnim += dt * 2.6;
        const pa = Math.min(1, game.pickupAnim);
        const unit = refs.isChoice && game.pickupUnit >= 0 ? refs.extUnits[game.pickupUnit] : null;
        const flying = unit ? unit.group : refs.wallExtinguisher;
        const from = unit ? unit.pos.clone() : new THREE.Vector3(-3.78, 0.82, 1.45);
        const to = camera.position.clone()
          .add(new THREE.Vector3(vmX, vmY, -0.88).applyEuler(camera.rotation));
        flying.position.lerpVectors(from, to, pa * pa);
        const fromRotY = unit?.rotY ?? 1.35;
        flying.rotation.y = fromRotY + (game.yaw + 0.5 - fromRotY) * pa;
        if (game.pickupAnim >= 1) {
          game.pickupAnim = -1;
          flying.visible = false;
          renderer.shadowMap.needsUpdate = true;
          refs.viewmodel.visible = true;
          rebuildViewHose();
        }
      }
      // Marker pulse (prototype; every choice-point unit in panel room).
      {
        const mp = 1 + Math.sin(tNow * 3.2) * 0.12;
        const markers = refs.isChoice
          ? refs.extUnits.filter((u) => u.group.visible).map((u) => u.marker)
          : refs.marker.visible && refs.wallExtinguisher.visible
            ? [refs.marker]
            : [];
        for (const marker of markers) {
          marker.scale.set(mp, mp, 1);
          (marker.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(tNow * 3.2) * 0.25;
        }
      }
      // Valve wheel / isolator handle: finite turn once isolated.
      if (game.valveAnim >= 0 && game.valveAnim < 1) {
        game.valveAnim = Math.min(1, game.valveAnim + dt * 1.4);
        if (refs.isChoice) refs.valveWheel.rotation.x = game.valveAnim * 2.4;
        else refs.valveWheel.rotation.z = -game.valveAnim * Math.PI * 2;
      }

      // Camera + viewmodel sway (prototype values).
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const moving = game.started && !game.finished && (game.keys.size > 0 || Math.hypot(game.joy.x, game.joy.y) > 0.04);
      const bobY = reducedMotion ? 0 : Math.sin(game.bob) * 0.016 * (moving ? 1 : 0);
      camera.position.set(game.pos.x, game.pos.y - game.crouchAmt * 0.57 + bobY, game.pos.z);
      camera.rotation.set(game.pitch, game.yaw, 0);
      const fovTarget = fovRef.current - (game.squeezing && game.hoseGrabbed && game.pinRemoved ? 8 : game.hoseGrabbed && game.started && !game.finished ? 4 : 0);
      if (Math.abs(camera.fov - fovTarget) > 0.05) {
        camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 6);
        camera.updateProjectionMatrix();
      }
      if (refs.viewmodel.visible) {
        const sway = reducedMotion ? 0 : Math.sin(game.bob * 0.5) * 0.008;
        refs.viewmodel.position.set(vmX + sway, vmY + Math.abs(Math.sin(game.bob)) * 0.012, -0.88);
        const lever = refs.viewmodel.getObjectByName("squeeze-lever");
        if (lever) {
          const leverTarget = game.squeezing && game.pinRemoved ? 0.05 : 0.24;
          lever.rotation.z += (leverTarget - lever.rotation.z) * Math.min(1, dt * 14);
        }
        if (game.pinAnim >= 0) {
          game.pinAnim += dt * 2.2;
          const pin = refs.viewmodel.getObjectByName("safety-pin");
          if (pin) {
            pin.position.set(
              0.02 + game.pinAnim * 0.35,
              0.655 + game.pinAnim * 0.3 - game.pinAnim * game.pinAnim * 0.35,
              0.035 + game.pinAnim * 0.2,
            );
            pin.rotation.z = -game.pinAnim * 4;
            if (game.pinAnim > 1) {
              pin.visible = false;
              game.pinAnim = -1;
            }
          } else game.pinAnim = -1;
        }
      }

      // Fire visuals — exact prototype animation formulas.
      const f = game.intensity;
      const q = QUALITY[tier];
      const flameVisible = (idx: number) => {
        if (q.flames >= 12) return true;
        if (q.flames >= 10) return idx !== 3 && idx !== 6;
        return [0, 1, 2, 4, 5, 8, 10].includes(idx);
      };
      refs.flameSprites.forEach((sp, idx) => {
        const u = refs.flameData[idx];
        const flick = 0.86 + 0.22 * Math.sin(tNow * u.sp + u.ph) + 0.1 * Math.sin(tNow * u.sp * 2.7 + u.ph * 2);
        const fh = u.h * f * flick;
        const fw = u.w * (0.45 + 0.55 * f) * (0.92 + 0.1 * Math.sin(tNow * u.sp * 1.6 + u.ph));
        sp.scale.set(Math.max(fw, 0.001), Math.max(fh, 0.001), 1);
        sp.position.set(u.cx + Math.sin(tNow * 2.1 + u.ph) * 0.02 * f, u.baseY + fh / 2 - 0.04, u.cz);
        (sp.material as THREE.SpriteMaterial).opacity = 0.6 * Math.min(1, f * 2.2);
        (sp.material as THREE.SpriteMaterial).rotation = Math.sin(tNow * 1.7 + u.ph) * 0.09;
        sp.visible = f > 0.01 && flameVisible(idx);
      });
      const gf = 0.8 + 0.25 * Math.sin(tNow * 9) + 0.12 * Math.sin(tNow * 23.7);
      (refs.glow.material as THREE.SpriteMaterial).opacity = 0.36 * f * gf;
      const glowScale = refs.kind === "transformer" ? 1.9 : refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive" ? 1.5 : 1;
      refs.glow.scale.set(1.5 * glowScale * (0.4 + 0.6 * f), 1.3 * glowScale * (0.4 + 0.6 * f), 1);
      refs.glow2.scale.set(0.9 * glowScale * (0.4 + 0.6 * f), 0.75 * glowScale * (0.4 + 0.6 * f), 1);
      (refs.glow2.material as THREE.SpriteMaterial).opacity = 0.26 * f * gf;
      refs.glow.visible = f > 0.01;
      refs.glow2.visible = f > 0.01;
      refs.fireLight.intensity = (5 + 19 * f) * q.light * (0.85 + 0.3 * Math.sin(tNow * 11) + 0.14 * Math.sin(tNow * 27.3));
      refs.fireLight.position.x = refs.fireBase.x + Math.sin(tNow * 7.3) * 0.05;
      refs.fireLight2.intensity = 6 * f * q.light * (0.85 + 0.3 * Math.sin(tNow * 13.7 + 2));
      // Flame particles
      {
        const pos = refs.flamePoints.geometry.attributes.position as THREE.BufferAttribute;
        const active = Math.floor(pos.count * Math.min(1, f * 1.15) * q.particles);
        for (let j = 0; j < pos.count; j += 1) {
          if (j >= active) {
            pos.setY(j, -50);
            continue;
          }
          const sd = refs.fpSeed[j];
          const hh = (sd.h + tNow * sd.sp * (0.5 + f)) % 1;
          const rad = (refs.kind === "transformer" ? 0.55 : refs.kind === "warehouse" || refs.kind === "archive" ? 0.42 : refs.kind === "industrial" ? 0.72 : refs.kind === "gas-station" ? 0.55 : 0.17) * sd.r * (1 - hh * 0.55) * (0.4 + 0.6 * f);
          pos.setXYZ(
            j,
            refs.fireBase.x + Math.cos(sd.a + tNow * 1.5) * rad + sd.drift * hh,
            refs.fireBase.y + hh * ((refs.kind === "transformer" ? 1.7 : refs.kind === "warehouse" || refs.kind === "archive" ? 1.9 : refs.kind === "gas-station" ? 1.35 : refs.kind === "industrial" ? 1.95 : 1.2) * f + 0.12),
            refs.fireBase.z + Math.sin(sd.a + tNow * 1.5) * rad * 0.8,
          );
        }
        pos.needsUpdate = true;
        const fpMat = refs.flamePoints.material as THREE.PointsMaterial;
        fpMat.opacity = 0.5 * Math.min(1, f * 2);
        fpMat.size = 0.1 + 0.1 * f;
      }
      // Embers
      {
        const pos = refs.embers.geometry.attributes.position as THREE.BufferAttribute;
        for (let j = 0; j < pos.count; j += 1) {
          const es = refs.emSeed[j];
          const eh = (es.h + tNow * es.sp) % 1;
          pos.setXYZ(
            j,
            refs.fireBase.x + Math.cos(es.a) * es.r + Math.sin(tNow * 2 + es.sw) * 0.06 * eh,
            refs.fireBase.y + 0.05 + eh * 1.6 * f,
            refs.fireBase.z + Math.sin(es.a) * es.r * 0.8,
          );
        }
        pos.needsUpdate = true;
        (refs.embers.material as THREE.PointsMaterial).opacity = 0.95 * Math.min(1, f * 2.5);
        refs.embers.visible = f > 0.02;
      }
      // Smoke (keeps rising a while after fire out)
      {
        const smokeAmt = f <= 0.01 ? 0.35 : Math.max(0.25, f);
        refs.smokeSprites.forEach((sp, idx) => {
          const u = refs.smokeData[idx];
          sp.visible = idx < q.smoke;
          if (!sp.visible) return;
          const hh = (u.h + tNow * u.sp * (f <= 0.01 ? 0.6 : 1)) % 1;
          sp.position.set(
            refs.fireBase.x + u.x * (0.3 + hh * 0.8) + hh * 0.3,
            refs.fireBase.y + 0.54 + hh * 1.5,
            refs.fireBase.z + u.z * 0.6 + hh * 0.3,
          );
          const sc = (refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive" ? 1.1 : 0.7) + hh * (refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive" ? 2.6 : 1.9);
          sp.scale.set(sc, sc * 0.8, 1);
          (sp.material as THREE.SpriteMaterial).opacity =
            (refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive" ? 0.5 : 0.44) * smokeAmt * Math.sin(Math.PI * Math.min(1, hh * 1.15));
          (sp.material as THREE.SpriteMaterial).rotation += u.rot * dt;
        });
      }
      // Blanket sprites (prototype opacity/scale)
      (refs.blanket.material as THREE.SpriteMaterial).opacity = 0.42 * game.blanketAmt;
      if (refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive") {
        refs.blanket.scale.set(0.45 + 1.3 * game.blanketAmt, 0.2 + 0.5 * game.blanketAmt, 1);
        refs.blanket2.scale.set(0.32 + 0.9 * game.blanketAmt, 0.14 + 0.36 * game.blanketAmt, 1);
      } else if (refs.kind === "transformer") {
        refs.blanket.scale.set(0.5 + 1.7 * game.blanketAmt, 0.22 + 0.6 * game.blanketAmt, 1);
        refs.blanket2.scale.set(0.35 + 1.1 * game.blanketAmt, 0.16 + 0.42 * game.blanketAmt, 1);
      } else if (refs.isChoice) {
        refs.blanket.scale.set(0.3 + 0.85 * game.blanketAmt, 0.18 + 0.55 * game.blanketAmt, 1);
        refs.blanket2.scale.set(0.22 + 0.6 * game.blanketAmt, 0.13 + 0.4 * game.blanketAmt, 1);
      } else {
        refs.blanket.scale.set(0.2 + 0.18 * game.blanketAmt, 0.07 + 0.05 * game.blanketAmt, 1);
        refs.blanket2.scale.set(0.14 + 0.14 * game.blanketAmt, 0.05 + 0.04 * game.blanketAmt, 1);
      }
      (refs.blanket2.material as THREE.SpriteMaterial).opacity = 0.3 * game.blanketAmt;
      // Warehouse smoke layer: builds at the ceiling and drops as the
      // fire grows / time passes; thins when the fire is knocked down.
      if (refs.smokeLayer) {
        const isArchiveScene = refs.kind === "archive";
        const drop = Math.min(1, game.elapsed / (isArchiveScene ? 105 : 90)) * Math.min(1, f);
        refs.smokeLayer.forEach((sp, idx) => {
          sp.position.y = (isArchiveScene ? 3.35 : 3.95) - drop * (isArchiveScene ? 1.75 : 1.55) - (idx % 3) * 0.16;
          (sp.material as THREE.SpriteMaterial).opacity =
            ((isArchiveScene ? 0.12 : 0.1) + drop * (isArchiveScene ? 0.42 : 0.3)) * Math.min(1, f * 1.6);
          sp.visible = f > 0.02;
        });
        if (isArchiveScene) {
          const fog = refs.scene.fog as THREE.Fog;
          fog.near = 14 - drop * 9;
          fog.far = 30 - drop * 17;
          if (refs.archiveDoor) {
            const target = game.doorOpen ? -1.15 : 0;
            refs.archiveDoor.rotation.y += (target - refs.archiveDoor.rotation.y) * Math.min(1, dt * 5);
          }
          if (refs.mainSmoke) {
            for (const sp of refs.mainSmoke) {
              sp.visible = game.mainExitCut;
              (sp.material as THREE.SpriteMaterial).opacity = game.mainExitCut ? 0.62 : 0;
              (sp.material as THREE.SpriteMaterial).rotation += dt * 0.05;
            }
          }
          if (refs.corridorSmoke) {
            for (const sp of refs.corridorSmoke) {
              (sp.material as THREE.SpriteMaterial).opacity = game.corridorSmokeAmt * 0.5;
              (sp.material as THREE.SpriteMaterial).rotation += dt * 0.04;
              sp.visible = game.corridorSmokeAmt > 0.02;
            }
          }
        }
      }

      // Arc flashes / sparks / indicator lights (panel room only).
      // Bursts are irregular; everything electrical stops on isolation.
      if (refs.isChoice) {
        const live = refs.kind !== "warehouse" && refs.kind !== "gas-station" && refs.kind !== "industrial" && refs.kind !== "archive" && !game.powerIsolated && f > 0.01;
        const burst = live
          ? Math.max(0, Math.sin(tNow * 31) * Math.sin(tNow * 7.3 + 1.7)) *
              (0.45 + 0.55 * Math.abs(Math.sin(tNow * 53.7)))
          : 0;
        if (refs.arcLight) refs.arcLight.intensity = live ? 4 + 26 * burst * f : 0;
        refs.arcSprites.forEach((sp, idx) => {
          const local = Math.max(0, Math.sin(tNow * (23 + idx * 5) + idx * 2.1));
          (sp.material as THREE.SpriteMaterial).opacity = live ? 0.75 * burst * local * Math.min(1, f * 2) : 0;
          const sc = 0.35 + 0.65 * local * burst;
          sp.scale.set(sc, sc, 1);
          sp.visible = live;
        });
        if (refs.sparks) {
          const pos = refs.sparks.geometry.attributes.position as THREE.BufferAttribute;
          for (let j = 0; j < pos.count; j += 1) {
            const sd = refs.sparkSeed[j];
            const hh = (sd.h + tNow * sd.sp) % 1;
            pos.setXYZ(
              j,
              refs.sparkOrigin.x + Math.cos(sd.a) * sd.r * 0.45 + sd.drift * hh,
              refs.sparkOrigin.y - hh * (refs.kind === "transformer" ? 2.4 : 1.3),
              refs.sparkOrigin.z + Math.sin(sd.a) * sd.r * 0.18 + hh * 0.35,
            );
          }
          pos.needsUpdate = true;
          (refs.sparks.material as THREE.PointsMaterial).opacity = live ? 0.9 * Math.min(1, f * 2) : 0;
          refs.sparks.visible = live;
        }
        for (const mat of refs.indicatorMats) {
          const base = new THREE.Color(mat.userData.base as number);
          if (game.powerIsolated) mat.color.copy(base).multiplyScalar(0.12);
          else if (mat.userData.arcPanel) {
            mat.color.copy(base).multiplyScalar(0.35 + 0.65 * Math.abs(Math.sin(tNow * 17)));
          } else mat.color.copy(base);
        }
        // Random arc pops while live (audio bed crackle is continuous).
        if (live && game.started && !game.finished && Math.random() < dt * (1.2 + f * 2.4)) {
          sndArcPop();
        }
      }

      // Industrial: line rollers run until the e-stop; oil-mist cone
      // sprays west toward the panel, easing after e-stop and
      // stopping once energy is isolated.
      if (refs.kind === "industrial") {
        if (refs.lineRollers && game.started && !game.estopPressed) {
          for (const roller of refs.lineRollers) roller.rotation.y += dt * 6;
        }
        if (refs.mistSprites) {
          const mistAmt = game.powerIsolated ? 0 : game.estopPressed ? 0.35 : 1;
          for (const sp of refs.mistSprites) {
            sp.userData.t = (sp.userData.t + dt * 0.35) % 1;
            const mt = sp.userData.t as number;
            sp.position.set(
              refs.fireBase.x - 0.55 - mt * 2.1,
              1.3 + (sp.userData.rise as number) * mt + Math.sin(tNow * 3 + mt * 9) * 0.06,
              refs.fireBase.z + 0.45 + (sp.userData.off as number) * (0.25 + mt * 0.9),
            );
            const ms = 0.35 + mt * 1.5;
            sp.scale.set(ms, ms * 0.62, 1);
            (sp.material as THREE.SpriteMaterial).opacity =
              0.34 * mistAmt * Math.sin(Math.PI * Math.min(1, mt * 1.15)) * Math.min(1, f * 2);
            sp.visible = mistAmt > 0 && f > 0.01;
          }
        }
      }
      if (refs.windSock) {
        refs.windSock.rotation.y = 0.7 + Math.sin(tNow * 0.6) * 0.18;
        refs.windSock.rotation.z = Math.sin(tNow * 2.3) * 0.05;
      }

      // Audio bed levels (prototype formulas in setAudioLevels).
      // Entry menu stays silent behind the welcome voice: scene beds
      // (fire rumble/crackle/spray) only sound once the test starts.
      if (!game.started) {
        setAudioLevels(false, 0, 99, 0);
      } else if (!game.finished) {
        const dischargingNow =
          game.started &&
          game.squeezing &&
          game.hasExtinguisher &&
          game.pinRemoved &&
          game.hoseGrabbed &&
          game.fill > 0;
        setAudioLevels(
          dischargingNow,
          game.intensity,
          Math.hypot(game.pos.x - refs.fireBase.x, game.pos.z - refs.fireBase.z),
          // Panel: electrical crackle while live. Kitchen: fire
          // crackle layer so the oil fire is heard, not just felt
          // as low rumble small speakers cannot reproduce.
          refs.kind === "warehouse" || refs.kind === "gas-station" || refs.kind === "industrial" || refs.kind === "archive"
            ? // Cardboard/packaging / petrol-pool / hydraulic-oil crackle.
              game.intensity * 0.6
            : refs.isChoice
              ? game.powerIsolated
                ? 0
                : game.intensity
              : game.intensity * 0.6,
          !refs.isChoice ? 0.16 : game.extType === "CO2" ? 0.2 : game.extType === "WATER" ? 0.1 : 0.125,
          !refs.isChoice ? 3400 : game.extType === "CO2" ? 5400 : game.extType === "WATER" ? 1700 : 2300,
        );
      }

      renderer.render(refs.scene, camera);
      firstFrameDone = true;
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      contextLostRef.current = false;
      restoreContextRef.current = null;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("pointerlockerror", onLockError);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseup", onMouseUp);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      if (canvasRef.current === renderer.domElement) canvasRef.current = null;
      renderer.dispose();
      refs.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material?.dispose?.();
      });
      mount.removeChild(renderer.domElement);
      if (sceneRef.current === refs) sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  // Floating joystick: touch-drag anywhere on the left half spawns the
  // stick under the thumb; drag direction/magnitude = walk direction/speed.
  const joyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyTouchRef.current) return;
    initAudio();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.parentElement?.getBoundingClientRect();
    joyTouchRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, at: performance.now() };
    setJoyBase({ x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) });
    setJoyKnob({ x: 0, y: 0 });
  };
  const joyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t0 = joyTouchRef.current;
    if (!t0 || t0.id !== e.pointerId) return;
    // Tuned in touch-controls.ts: full speed at 40px (was 55),
    // 0.04 deadzone, mid-range response curve + lateral boost so
    // strafing right with the left thumb is no longer the hardest
    // move; ⚙ sensitivity level scales the result.
    const px = e.clientX - t0.startX;
    const py = e.clientY - t0.startY;
    gameRef.current.joy = joystickVector(px, py, sensitivityRef.current);
    const knobLen = Math.hypot(px, py);
    const knobScale = knobLen > 35 ? 35 / knobLen : 1;
    setJoyKnob({ x: px * knobScale, y: py * knobScale });
  };
  const joyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const t0 = joyTouchRef.current;
    if (!t0 || t0.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - t0.startX, e.clientY - t0.startY);
    joyTouchRef.current = null;
    gameRef.current.joy = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
    setJoyBase(null);
    // Short tap (not a drag) still acts on the object at the crosshair.
    if (moved < 12 && performance.now() - t0.at < 350) directInteract();
  };

  useEffect(() => {
    if (!hud.nearBracket) setChoiceBarHidden(false);
  }, [hud.nearBracket]);

  // Prototype .act button look.
  const actionButton =
    "pointer-events-auto flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl border-[1.5px] border-white/55 bg-[rgba(14,14,18,.86)] px-2 py-2 text-center text-[14.5px] font-extrabold leading-tight text-white shadow-[0_8px_20px_rgba(0,0,0,.45)] transition active:bg-[rgba(200,30,30,.85)]";
  const doneButton = "border-[#4ade80]/70 bg-[rgba(16,80,40,.62)] opacity-70 [&_small]:hidden";
  const kbdChip =
    "ms-1 hidden rounded-[5px] border border-white/50 border-b-[2.5px] bg-white/[.16] px-1.5 py-0.5 font-mono text-[10.5px] font-extrabold leading-none text-white sm:inline-block [@media(pointer:coarse)]:hidden";

  // Language choice in the simulator entry menu (owner requirement):
  // unmistakable segmented «العربية | English» atop the entry card
  // (and the result card), current language highlighted. Initial
  // language follows the site; picking here switches the whole
  // entry menu, simulator and result (RTL <-> LTR) and persists
  // via the site language cookie/localStorage.
  const languageSwitcher = (
    <div
      className="mx-auto mb-2.5 flex w-full max-w-[340px] overflow-hidden rounded-xl border-2 border-white/45 bg-black/50 p-1"
      role="group"
      aria-label={t("Language", "اللغة")}
      dir="ltr"
    >
      <button
        type="button"
        onClick={() => setLang("ar")}
        aria-pressed={lang === "ar" ? "true" : "false"}
        className={cn(
          "min-h-[42px] flex-1 rounded-lg px-4 text-[16px] font-black transition-colors",
          lang === "ar" ? "bg-[#c81e1e] text-white shadow-[0_4px_14px_rgba(200,30,30,.5)]" : "bg-transparent text-white/75 hover:bg-white/10 hover:text-white",
        )}
      >
        العربية
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en" ? "true" : "false"}
        className={cn(
          "min-h-[42px] flex-1 rounded-lg px-4 text-[16px] font-black transition-colors",
          lang === "en" ? "bg-[#c81e1e] text-white shadow-[0_4px_14px_rgba(200,30,30,.5)]" : "bg-transparent text-white/75 hover:bg-white/10 hover:text-white",
        )}
      >
        English
      </button>
    </div>
  );

  return (
    <div
      ref={rootRef}
      data-sim-root
      onClickCapture={(event) => {
        // Action buttons blur after click so Space/WASD keep working
        // instead of re-triggering the focused button.
        const button = (event.target as HTMLElement).closest("button");
        if (button) window.setTimeout(() => button.blur(), 0);
      }}
      className={cn("dark-scene-ui relative h-[calc(100dvh-8.5rem)] min-h-[min(560px,100dvh)] w-full max-w-full select-none overflow-hidden rounded-2xl bg-[#0b0908] font-['Segoe_UI',Tahoma,'Noto_Kufi_Arabic',Arial,sans-serif] text-white shadow-xl", playing && "fixed inset-0 z-[70] h-[100dvh] min-h-0 w-full touch-none overscroll-none rounded-none",
        // Cursor hidden only while pointer-locked (FPS aim); when the
        // lock is released the trainee must see the cursor to click.
        playing && pointerLocked && "cursor-none [&_*]:cursor-none")}>
      <div ref={mountRef} className="absolute inset-0" />

      {contextLost && (
        <button
          type="button"
          onClick={() => restoreContextRef.current?.()}
          className="absolute inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center"
        >
          <span className="text-lg font-bold text-white">
            {t("Display interrupted — tap to resume", "توقّف العرض لحظة — اضغط للمتابعة")}
          </span>
          <span className="text-sm text-white/75">
            {t("The timer is paused; your attempt is safe.", "المؤقّت متوقف ومحاولتك محفوظة.")}
          </span>
        </button>
      )}

      {/* Heat vignette when too close (prototype #heat) */}
      {hud.started && !hud.finished && (
        <div
          className="pointer-events-none absolute inset-0 z-[4] transition-opacity duration-200"
          style={{
            opacity: (() => {
              const fx = isArchiveRoom ? 3.5 : isIndustrialRoom ? 3.2 : isGasStationRoom ? 2.45 : isWarehouseRoom ? 3.0 : isTransformerRoom ? 1.3 : isPanelRoom ? 0.9 : -0.82;
              const fz = isArchiveRoom ? -4.92 : isIndustrialRoom ? -4.55 : isGasStationRoom ? -3.05 : isWarehouseRoom ? -5.0 : isTransformerRoom ? -3.0 : isPanelRoom ? -2.6 : -2.72;
              const heatR = isArchiveRoom ? 2.6 : isIndustrialRoom ? 2.7 : isGasStationRoom ? 2.7 : isWarehouseRoom ? 2.6 : isTransformerRoom ? 2.7 : 1.75;
              const d = Math.hypot(gameRef.current.pos.x - fx, gameRef.current.pos.z - fz);
              return hud.fireIntensity > 0.05 && d < heatR ? Math.min(1, (heatR - d) / 0.75) : 0;
            })(),
            background: "radial-gradient(ellipse at center, transparent 42%, rgba(255,60,0,.55) 100%)",
          }}
        />
      )}
      {/* Crosshair — prototype plus sign; green on the flame base */}
      {hud.started && !hud.finished && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-[5] h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 opacity-100">
          <div className={cn("absolute left-1/2 top-0 h-full w-[3px] -translate-x-1/2 shadow-[0_0_4px_rgba(0,0,0,.9)]", hud.aimEffective ? "bg-[#4ade80]" : "bg-white/[.92]")} />
          <div className={cn("absolute left-0 top-1/2 h-[3px] w-full -translate-y-1/2 shadow-[0_0_4px_rgba(0,0,0,.9)]", hud.aimEffective ? "bg-[#4ade80]" : "bg-white/[.92]")} />
          <div className={cn("absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_6px_rgba(0,0,0,.9)]", hud.aimEffective ? "h-[7px] w-[7px] bg-[#4ade80]" : "h-[5px] w-[5px] bg-[#ffb03a]")} />
          {hud.hoverLabel && hud.started && !hud.finished && (
            <div className="absolute left-1/2 top-[calc(50%+26px)] w-max max-w-[92vw] -translate-x-1/2 border border-[#ffcf4d]/80 bg-[rgba(10,10,12,.9)] px-3 py-1 text-center text-[14px] font-black leading-snug text-white shadow-[0_6px_18px_rgba(0,0,0,.6)] max-[360px]:text-[12.5px] [@media_(max-height:500px)]:max-w-[42vw] [@media_(max-height:500px)]:-translate-x-[70%] [@media_(max-height:500px)]:text-[13px]">
              {hud.hoverLabel} · {t("click", "انقر")}
            </div>
          )}
        </div>
      )}

      {isChoiceRoom && hud.started && !hud.finished && hud.arcWarning && (
        <p className="pointer-events-none absolute left-1/2 top-[54px] z-[22] max-[500px]:top-[50px] w-max max-w-[94vw] -translate-x-1/2 border-2 border-[#7dd3fc] bg-[rgba(8,47,73,.94)] px-4 py-2.5 text-center text-base font-black leading-snug text-white shadow-[0_0_34px_rgba(56,189,248,.65)] sm:whitespace-nowrap sm:px-5 sm:text-lg">
          {isIndustrialRoom
            ? t("OIL MIST / SMOKE ZONE — GET BACK TO THE MUSTER POINT!", "منطقة رذاذ الزيت والدخان — ارجع لنقطة التجمع فورًا!")
            : isGasStationRoom
            ? t("FUEL POOL / DOWNWIND — GET BACK UPWIND!", "بركة وقود / أسفل الريح — ارجع عكس اتجاه الريح فورًا!")
            : isWarehouseRoom
            ? t("DENSE SMOKE — GET BACK TO THE FIRE DOOR!", "دخان كثيف — ارجع لباب الحريق فورًا!")
            : isTransformerRoom
              ? t("⚡ SAFETY BARRIER CROSSED — GET BACK!", "⚡ تجاوزت حاجز الأمان — ارجع فورًا!")
              : t("⚡ ARC-FLASH ZONE — MOVE OUT!", "⚡ منطقة القوس الكهربائي — اخرج فورًا!")}
        </p>
      )}

      {isArchiveRoom && hud.started && !hud.finished && hud.smokeWarning && (
        <p className="pointer-events-none absolute left-1/2 top-[54px] z-[22] max-[500px]:top-[50px] w-max max-w-[94vw] -translate-x-1/2 border-2 border-[#d6d3cd] bg-[rgba(40,38,36,.94)] px-4 py-2.5 text-center text-base font-black leading-snug text-white shadow-[0_0_34px_rgba(180,175,165,.55)] sm:whitespace-nowrap sm:px-5 sm:text-lg">
          {t("DENSE SMOKE — GET LOW AND GET OUT!", "دخان كثيف — انخفض واخرج فورًا!")}
        </p>
      )}
      {isArchiveRoom && hud.started && !hud.finished && hud.mainExitCut && !hud.smokeWarning && (
        <p className="pointer-events-none absolute left-1/2 top-[54px] z-[21] max-[500px]:top-[50px] w-max max-w-[94vw] -translate-x-1/2 border-2 border-[#ff7a5c] bg-[rgba(120,12,4,.92)] px-4 py-2 text-center text-[15px] font-black leading-snug text-white sm:whitespace-nowrap">
          {t("MAIN EXIT CUT OFF BY SMOKE — USE SIDE EMERGENCY EXIT", "المخرج الرئيسي مقطوع بالدخان — استخدم مخرج الطوارئ الجانبي")}
        </p>
      )}

      {/* Desktop: click to capture the mouse (pointer lock). Esc releases
          it, then HUD buttons (incl. the end button) are clickable again. */}
      {hud.started && !hud.finished && isDesktop && !pointerLocked && (
        <div className="pointer-events-none absolute left-1/2 top-[62%] z-[18] -translate-x-1/2 -translate-y-1/2 p-4 [@media_(max-height:500px)]:top-[42%]">
          <button
            type="button"
            onClick={requestPointerLock}
            className="pointer-events-auto max-w-[min(92vw,430px)] rounded-2xl border border-[#ffb03a]/80 bg-[rgba(10,10,12,.72)] px-4 py-2 text-center text-[15px] font-black leading-snug text-[#ffe9c9] shadow-[0_10px_30px_rgba(0,0,0,.5)] backdrop-blur-md"
          >
            {t("Click the scene to capture the mouse", "انقر على المشهد لالتقاط الفأرة")}
            <small className="mt-0.5 block text-[11.5px] font-bold leading-snug text-[#d8d3cc]">
              {lockFailed
                ? t("Mouse capture was blocked — click again, or drag to look and use WASD to walk.",
                    "تعذّر التقاط الفأرة — انقر مرة أخرى، أو اسحب للنظر واستخدم WASD للمشي.")
                : t("Cursor hides — mouse looks/aims, WASD walks, Esc releases.",
                    "يختفي المؤشر — الفأرة للنظر والتوجيه، WASD للمشي، Esc للتحرير.")}
            </small>
          </button>
        </div>
      )}
      {hud.started && !hud.finished && isDesktop && pointerLocked && (
        <p className="pointer-events-none absolute bottom-[104px] left-1/2 z-[6] max-w-[96%] -translate-x-1/2 truncate whitespace-nowrap rounded-full bg-black/50 px-4 py-[5px] text-[12.5px] font-bold text-white/[.88] [text-shadow:0_1px_5px_#000]">
          {isArchiveRoom
            ? t(
                "WASD walk • 5 alarm • C shout • V reroute to side exit • 6 direct to main exit • G direct nearest person (or click them) • R call fire service • H sweep rooms • 4/B archive door • 0 water / 9 ABC / 8 CO₂ / N wet chemical (E nearest) • 1 pin • 2 hose • hold Space to spray • Shift/X crouch under smoke",
                "WASD للمشي • 5 للإنذار • C للصراخ • V للتحويل للمخرج الجانبي • 6 للتوجيه للمخرج الرئيسي • G لتوجيه أقرب شخص (أو انقره) • R للاتصال بالإطفاء • H لمسح الغرف • 4/B لباب الأرشيف • 0 ماء / 9 ABC / 8 CO₂ / N كيميائية رطبة (E للأقرب) • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش • Shift/X للانخفاض تحت الدخان",
              )
            : isIndustrialRoom
            ? t(
                "WASD walk • 4 emergency stop • C shout/direct workers • 5 alarm • G isolate energy • H headcount • R call fire service • B report missing • F foam / 9 ABC / 8 CO₂ / 0 water / N wet chemical (E nearest) • 1 pin • 2 hose • hold Space to spray at muster exit",
                "WASD للمشي • 4 للإيقاف الطارئ • C للصراخ/توجيه العمال • 5 للإنذار • G لعزل الطاقة • H لعدّ الحضور • R للاتصال بالإطفاء • B للإبلاغ عن المفقود • F للرغوة / 9 ABC / 8 CO₂ / 0 ماء / N كيميائية رطبة (E للأقرب) • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش",
              )
            : isGasStationRoom
            ? t(
                "WASD walk • C evacuate customers upwind • 5 alarm • 4 emergency fuel stop • F foam / 9 ABC / 8 CO₂ / 0 water (E nearest) • 1 pin • 2 hose • hold Space to spray at safe exit",
                "WASD للمشي • C لإخلاء العملاء عكس الريح • 5 للإنذار • 4 لإيقاف الوقود الطارئ • F للرغوة / 9 ABC / 8 CO₂ / 0 ماء (E للأقرب) • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش",
              )
            : isWarehouseRoom
            ? t(
                "WASD walk • 5 alarm • 4 confirm exit clear • 8 CO₂ / 9 ABC / 0 water / N wet chemical (E nearest) • 1 pin • 2 hose • hold Space to spray at fire door",
                "WASD للمشي • 5 للإنذار • 4 لتأكيد خلو المخرج • 8 CO₂ / 9 ABC / 0 ماء / N كيميائية رطبة (E للأقرب) • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش",
              )
            : isTransformerRoom
              ? t(
                  "WASD walk • 5 alarm • C control-room isolation/notify • 4 technician isolation • 8/9/0 choose extinguisher (E nearest) • 1 pin • 2 hose • hold Space to spray at gate",
                "WASD للمشي • 5 للإنذار • C لطلب العزل/إبلاغ التحكم • 4 لعزل الفني • E لاختيار/تبديل الطفاية • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش",
              )
            : isPanelRoom
              ? t(
                  "WASD walk • 5 alarm • 8/9/0 choose extinguisher (E nearest) • 4 main breaker • 1 pin • 2 hose • hold Space to spray at exit",
                  "WASD للمشي • 5 للإنذار • E لاختيار/تبديل الطفاية • 4 للقاطع الرئيسي • 1 للمسمار • 2 للخرطوم • Space مطولًا للرش عند المخرج",
                )
              : t(
                  "WASD walk • 5 alarm • E lift • 1 pin • 2 hose • 4 gas valve • hold Space / left mouse to spray • Esc releases mouse",
                  "WASD للمشي • 5 للإنذار • E للرفع • 1 للمسمار • 2 للخرطوم • 4 لمحبس الغاز • اضغط مطولًا Space أو زر الفأرة الأيسر للرش • Esc لتحرير الفأرة",
                )}
        </p>
      )}

      {/* Trainer panel — intro screen only; it disappears the moment
          the test/preview starts so play is unobstructed. */}
      {!hud.started && (
      <div className="absolute start-[10px] top-[10px] z-20 box-border w-[228px] max-w-[calc(100%-1rem)] border border-white/35 bg-[rgba(8,8,10,.88)] text-white shadow-[0_10px_34px_rgba(0,0,0,.55)] sm:w-[272px]">
        <div className="h-[14px] bg-[#f4f4f4]" />
        <button
          type="button"
          onClick={() => setPanelOpen((open) => !open)}
          className="flex min-h-11 w-full items-center justify-between px-3 py-1.5 text-[15px] font-extrabold tracking-[.2px]"
        >
          <span>{t("Trainer panel", "لوحة المدرب")}</span>
          <span className={cn("text-[13px] opacity-80 transition-transform", !panelOpen && "-rotate-90")}>▾</span>
        </button>
        {panelOpen && (
          <dl className="space-y-[7px] px-3 pb-3 pt-0.5">
            <div className="flex justify-between gap-2">
              <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">{t("Scenario status", "حالة السيناريو")}</dt>
              <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm">
                {hud.finished
                  ? outcome?.fireOut
                    ? t("Fire extinguished", "تم الإطفاء")
                    : isAssessment
                      ? t("Test ended", "انتهى الاختبار")
                      : t("Preview ended", "انتهت المعاينة")
                  : hud.started
                    ? t("Fire in progress", "الحريق مستمر")
                    : t("Not started", "لم يبدأ")}
              </dd>
            </div>
            <div>
              <div className="flex justify-between gap-2">
                <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">{t("Extinguisher fill", "نسبة امتلاء الطفاية")}</dt>
                <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm" dir="ltr">{hud.fill}%</dd>
              </div>
              <div className="relative mt-1 h-6 overflow-hidden bg-[#f7f7f7]">
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#c81e1e] to-[#e63b2e] transition-[width] duration-200"
                  style={{ width: `${hud.fill}%` }}
                />
                <span className="relative z-[1] block text-center text-[13px] font-extrabold leading-6 text-white [text-shadow:0_1px_3px_rgba(0,0,0,.7)]" dir="ltr">{hud.fill}%</span>
              </div>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">{t("Scenario time", "وقت السيناريو")}</dt>
              <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm" dir="ltr">{formatTime(room.scenarioSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">
                {t("Elapsed", "الوقت المنقضي")}
              </dt>
              <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm" dir="ltr">{formatTime(hud.elapsed)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">{t("Current score", "الدرجة الحالية")}</dt>
              <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm" dir="ltr">
                {hud.score} / 100
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">
                {isArchiveRoom ? t("People out", "الأشخاص الخارجون") : isIndustrialRoom ? t("Energy isolated", "عزل الطاقة") : isGasStationRoom ? t("Fuel isolated", "عزل الوقود") : isWarehouseRoom ? t("Exit confirmed", "تأكيد المخرج") : isTransformerRoom ? t("Transformer isolated", "عزل المحول") : isPanelRoom ? t("Power isolated", "عزل التيار") : t("Heat/gas isolated", "عزل الحرارة/الغاز")}
              </dt>
              <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm">
                {isArchiveRoom
                  ? `${hud.workersOut}/${hud.peopleTotal || 9}`
                  : (isChoiceRoom ? hud.powerIsolated : hud.heatIsolated) ? t("Yes", "تم") : t("No", "لا")}
              </dd>
            </div>
            {isChoiceRoom && (
              <div className="flex justify-between gap-2">
                <dt className="whitespace-nowrap text-[12.5px] font-bold text-[#e8e8e8] sm:text-[13.5px]">{t("Alarm raised", "إطلاق الإنذار")}</dt>
                <dd className="min-w-[96px] flex-[0_1_118px] bg-[#f7f7f7] px-2 py-[3px] text-center text-[13px] font-extrabold text-[#111] sm:min-w-[112px] sm:text-sm">
                  {hud.alarmRaised ? t("Yes", "تم") : t("No", "لا")}
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
      )}

      {/* Staff preview only: small end button for testing convenience.
          Assessment has NO end button during play (owner decision) —
          the test ends by fire out / timeout / extinguisher empty,
          then the result screen's Exit button leaves. */}
      {!isAssessment && hud.started && !hud.finished && (
        <button
          type="button"
          onClick={() => finish("ended_early")}
          className={cn("absolute start-2 top-2 z-20 rounded-xl border border-red-200/70 bg-red-700/95 px-4 py-2.5 text-sm font-extrabold text-white shadow-xl backdrop-blur transition hover:bg-red-600 sm:start-3 sm:top-3", isPortrait && "top-[50px] px-3 py-1.5 text-[12px]")}
        >
          {t("End preview", "إنهاء المعاينة")}
        </button>
      )}

      {/* Settings gear: quality/FOV/info/sound folded away so the
          play screen keeps only mission buttons (owner request). */}
      <button
        type="button"
        onClick={() => setSettingsOpen((v) => !v)}
        aria-expanded={settingsOpen}
        aria-label={t("Settings", "الإعدادات")}
        title={t("Settings", "الإعدادات")}
        className="absolute end-[10px] top-[10px] z-[85] flex min-h-[40px] min-w-[40px] items-center justify-center border border-white/40 bg-[rgba(8,8,10,.85)] text-white"
      >
        <Settings className="h-5 w-5" />
      </button>
      {settingsOpen && (
      <div className={cn("absolute end-[10px] top-[56px] z-[85] flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-1.5 border border-white/40 bg-[rgba(8,8,10,.85)] p-[3px] text-white", isPortrait && "end-2 top-[54px] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] flex-wrap justify-end gap-0.5 [&_button]:min-h-[32px] [&_button]:whitespace-nowrap [&_button]:px-1.5 [&_button]:text-[10.5px] [&_input]:w-[44px] [&_label]:gap-0.5 [&_label]:px-0.5 [&_label]:text-[10px]")}>
        <span className="hidden px-1 text-xs font-bold sm:block">{t("Graphics", "الجودة")}</span>
        {(["auto", "high", "balanced", "light"] as QualitySetting[]).map((setting) => (
          <button
            key={setting}
            type="button"
            onClick={() => changeQuality(setting)}
            className={cn(
              "min-h-[34px] px-3 py-1 text-[13px] font-extrabold",
              qualitySetting === setting ? "bg-[rgba(200,30,30,.9)] text-white" : "bg-transparent text-[#d8d3cc]",
            )}
          >
            {setting === "auto"
              ? `${t("Auto", "تلقائي")} (${t(QUALITY[hud.tier].labelEn, QUALITY[hud.tier].labelAr)})`
              : t(QUALITY[setting].labelEn, QUALITY[setting].labelAr)}
          </button>
        ))}
        <label className="flex items-center gap-1 px-1 text-xs font-bold" title={t("Field of view", "زاوية الرؤية")}>
          FOV
          <input
            type="range"
            min={65}
            max={105}
            step={1}
            value={fov}
            onChange={(e) => {
              const value = Number(e.target.value);
              fovTouchedRef.current = true;
              fovRef.current = value;
              setFov(value);
            }}
            onPointerUp={(e) => e.currentTarget.blur()}
            onKeyUp={(e) => e.currentTarget.blur()}
            className="w-[74px] accent-[#c81e1e]"
            aria-label={t("Field of view", "زاوية الرؤية")}
          />
          <span dir="ltr">{fov}°</span>
        </label>
        <span className="flex items-center gap-0.5 px-1" role="group" aria-label={t("Control sensitivity", "حساسية التحكم")}>
          <span className="px-0.5 text-xs font-bold">{t("Sensitivity", "الحساسية")}</span>
          {([
            ["low", "Low", "منخفضة"],
            ["normal", "Normal", "عادية"],
            ["high", "High", "عالية"],
          ] as Array<[SensitivityLevel, string, string]>).map(([level, en, ar]) => (
            <button
              key={level}
              type="button"
              onClick={() => changeSensitivity(level)}
              aria-pressed={sensitivity === level}
              className={cn(
                "min-h-[34px] px-2.5 py-1 text-[13px] font-extrabold",
                sensitivity === level ? "bg-[rgba(200,30,30,.9)] text-white" : "bg-transparent text-[#d8d3cc]",
              )}
            >
              {t(en, ar)}
            </button>
          ))}
        </span>
        <button
          type="button"
          onClick={() => { setSettingsOpen(false); setShowRubric(true); }}
          className="rounded-lg px-2 py-1 text-xs font-bold text-white/80 hover:bg-white/15"
          aria-label={t("How scoring works", "طريقة احتساب الدرجات")}
        >
          <Info className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={!soundOn}
          aria-label={soundOn ? t("Mute sound", "كتم الصوت") : t("Unmute sound", "تشغيل الصوت")}
          title={soundOn ? t("Mute sound", "كتم الصوت") : t("Unmute sound", "تشغيل الصوت")}
          className="flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-white/80 hover:bg-white/15"
        >
          {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          <span className="hidden lg:inline">{t("Sound", "الصوت")}</span>
        </button>
      </div>
      )}

      {/* Objective pill + toast (prototype) */}
      {hud.started && !hud.finished && hud.message && !settingsOpen && !hud.lastDeduction && !hud.arcWarning && !hud.smokeWarning && !hud.mainExitCut && !(isChoiceRoom && hud.nearBracket && !choiceBarHidden) && (
        <p className={cn("pointer-events-none absolute end-[10px] top-14 z-[6] max-w-[min(27vw,270px)] rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 text-center text-[11px] font-bold leading-snug text-[#ffe9c9] shadow-lg backdrop-blur-md", isPortrait && "end-auto left-1/2 top-[98px] w-[calc(100%-1rem)] max-w-[94vw] -translate-x-1/2 text-[11px]", "[@media_(max-height:500px)]:end-auto [@media_(max-height:500px)]:left-auto [@media_(max-height:500px)]:right-2 [@media_(max-height:500px)]:top-[52px] [@media_(max-height:500px)]:max-w-[34vw] [@media_(max-height:500px)]:text-[10.5px]")}>
          {hud.message}
        </p>
      )}
      {isIndustrialRoom && hud.started && !hud.finished && !hud.objectiveKind && (
        <p className={cn("pointer-events-none absolute start-2 top-14 z-[6] max-w-[min(62vw,360px)] rounded-lg border border-[#4ade80]/50 bg-[rgba(8,20,12,.72)] px-2.5 py-1 text-[12px] shadow-lg backdrop-blur-md font-extrabold leading-snug text-white", isPortrait && "top-auto bottom-[176px] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] text-[11.5px] max-[360px]:bottom-[168px] min-[430px]:bottom-[198px]", "[@media_(max-height:500px)]:bottom-[64px] [@media_(max-height:500px)]:left-2 [@media_(max-height:500px)]:right-auto [@media_(max-height:500px)]:top-auto [@media_(max-height:500px)]:max-w-[62vw] [@media_(max-height:500px)]:whitespace-nowrap [@media_(max-height:500px)]:text-[11px]")}>
          {t(
            `Workers at muster: ${hud.workersOut}/5${hud.headcountDone ? " • headcount 5/6" : ""}${hud.missingReported ? " • missing reported ✓" : ""}${hud.estopPressed ? " • line stopped ✓" : ""}`,
            `العمال في التجمع: ${hud.workersOut}/5${hud.headcountDone ? " • العدّ 5/6" : ""}${hud.missingReported ? " • أُبلغ عن المفقود ✓" : ""}${hud.estopPressed ? " • الخط متوقف ✓" : ""}`,
          )}
        </p>
      )}
      {isArchiveRoom && hud.started && !hud.finished && !hud.objectiveKind && (
        <p className={cn("pointer-events-none absolute start-2 top-14 z-[6] max-w-[min(72vw,430px)] rounded-lg border border-[#4ade80]/50 bg-[rgba(8,20,12,.72)] px-2.5 py-1 text-[12px] shadow-lg backdrop-blur-md font-extrabold leading-snug text-white", isPortrait && "top-auto bottom-[176px] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] text-[11.5px] max-[360px]:bottom-[168px] min-[430px]:bottom-[198px]", "[@media_(max-height:500px)]:bottom-[64px] [@media_(max-height:500px)]:left-2 [@media_(max-height:500px)]:right-auto [@media_(max-height:500px)]:top-auto [@media_(max-height:500px)]:max-w-[62vw] [@media_(max-height:500px)]:whitespace-nowrap [@media_(max-height:500px)]:text-[11px]")}>
          {t(
            `Out: ${hud.workersOut}/${hud.peopleTotal || 9} • Main: ${hud.mainExitCut ? "CUT ⚠" : "open"} • Side: open • Smoke: ${hud.smokeExposure}%${hud.doorContained ? " • door ✓" : ""}${hud.fireServiceCalled ? " • fire service ✓" : ""}${hud.crouching ? " • crouching" : ""}`,
            `الخارجون: ${hud.workersOut}/${hud.peopleTotal || 9} • الرئيسي: ${hud.mainExitCut ? "مقطوع ⚠" : "مفتوح"} • الجانبي: مفتوح • الدخان: ${hud.smokeExposure}%${hud.doorContained ? " • الباب ✓" : ""}${hud.fireServiceCalled ? " • الإطفاء ✓" : ""}${hud.crouching ? " • منخفض" : ""}`,
          )}
          <span className="mt-1 block h-1.5 w-full bg-white/20">
            <span
              className="block h-full bg-[#d6d3cd] transition-[width] duration-300"
              style={{ width: `${hud.smokeExposure}%` }}
            />
          </span>
        </p>
      )}
      {hud.lastDeduction && hud.started && !hud.finished && !hud.arcWarning && !hud.smokeWarning && (
        <p className={cn("pointer-events-none absolute left-1/2 top-[52px] z-[21] max-w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-[#ff7a5c] bg-[rgba(120,12,4,.88)] px-3 py-1.5 shadow-xl backdrop-blur-md text-center text-[13px] font-extrabold leading-snug text-white", isPortrait && "left-[42%] top-[52px] max-w-[76vw] text-[12px]", "[@media_(max-height:500px)]:left-[36%] [@media_(max-height:500px)]:top-[46px] [@media_(max-height:500px)]:max-w-[40vw] [@media_(max-height:500px)]:text-[12px]")}>
          {hud.lastDeduction}
        </p>
      )}

      {hud.started && !hud.finished && (
        <p className={cn("pointer-events-none absolute left-1/2 top-[10px] z-[30] -translate-x-1/2 whitespace-nowrap rounded-full border px-4 py-1.5 text-center text-[15px] font-black text-white shadow-[0_8px_24px_rgba(0,0,0,.55)] backdrop-blur-md", room.scenarioSeconds - hud.elapsed <= 30 ? "border-[#ff7a5c] bg-[rgba(120,12,4,.94)]" : "border-white/40 bg-[rgba(8,8,10,.88)]", isPortrait && "left-[42%] top-[10px] px-2.5 py-1 text-[12.5px]", "[@media_(max-height:500px)]:top-[8px] [@media_(max-height:500px)]:text-[13px]")} dir="ltr">
          {t("Time remaining", "الوقت المتبقي")} {formatTime(Math.max(0, room.scenarioSeconds - hud.elapsed))}
        </p>
      )}
      {hud.started && !hud.finished && hud.objectiveKind && (
        <button
          type="button"
          onClick={() => finish(hud.objectiveKind!)}
          className={cn("absolute bottom-[176px] left-1/2 z-[24] min-h-[58px] w-[min(460px,92vw)] -translate-x-1/2 border-2 border-[#bbf7d0] bg-[linear-gradient(180deg,#16a34a,#14532d)] px-5 text-[18px] font-black text-white shadow-[0_14px_36px_rgba(22,163,74,.5)] active:scale-[.985] sm:bottom-[118px]", isPortrait && ((isArchiveRoom || isIndustrialRoom) ? "bottom-[214px]" : isChoiceRoom ? "bottom-[204px]" : "bottom-[140px]"))}
        >
          {hud.objectiveKind === "fire_out"
            ? t("Fire extinguished — Finish", "تم الإطفاء — إنهاء المهمة")
            : t("Mission complete — Finish", "اكتملت المهمة — إنهاء")}
          {isDesktop && <small className="block text-[12px] font-bold opacity-85">Enter</small>}
        </button>
      )}

      {/* Floating joystick (touch): drag anywhere on the left half —
          stick spawns under the thumb, no fixed button. Right half
          drag = look (canvas), buttons stay tappable on the right. */}
      {hud.started && !hud.finished && !isDesktop && (
        <div
          className="absolute top-0 z-[10] h-full w-1/2 touch-none"
          style={{ left: 0, right: "auto" }}
          onPointerDown={joyDown}
          onPointerMove={joyMove}
          onPointerUp={joyUp}
          onPointerCancel={joyUp}
          aria-label={t("Drag left side to move", "اسحب الجهة اليسرى للتحرك")}
        >
          {joyBase && (
            <div
              className="pointer-events-none absolute h-[124px] w-[124px] rounded-full border-[1.5px] border-white/45"
              style={{ left: joyBase.x - 62, top: joyBase.y - 62, background: "radial-gradient(circle, rgba(255,255,255,.07) 0 55%, rgba(255,255,255,.14) 56% 100%)" }}
            >
              <div className="absolute left-1/2 top-1/2 h-[54px] w-[54px] rounded-full border-[1.5px] border-white/65 shadow-[0_6px_16px_rgba(0,0,0,.55)]"
                style={{ background: "radial-gradient(circle at 35% 30%, #5a5f68, #22252b 70%)", transform: `translate(calc(-50% + ${joyKnob.x}px), calc(-50% + ${joyKnob.y}px))` }} />
            </div>
          )}
          {!joyBase && (
            <span className={cn("pointer-events-none absolute bottom-[124px] left-[16px] rounded-full bg-black/45 px-3 py-1 text-[12px] font-bold text-white/85", isPortrait && ((isArchiveRoom || isIndustrialRoom) ? "bottom-[282px] left-3 max-[360px]:bottom-[274px] min-[430px]:bottom-[304px]" : isChoiceRoom ? "bottom-[268px] left-3" : "bottom-[204px] left-3"))}>
              {t("Drag here to walk", "اسحب هنا للمشي")}
            </span>
          )}
        </div>
      )}

      {/* Extinguisher choice — compact top bar, never covers centre
          view or the move/look zones; hides after a pick. */}
      {isChoiceRoom && hud.started && !hud.finished && hud.nearBracket && !choiceBarHidden && (
        <div className={`pointer-events-none absolute left-1/2 z-[16] ${isPortrait ? "top-[92px] w-[calc(100%-1rem)] [&_button]:min-h-10 [&_button]:text-[12px] max-[360px]:[&_button]:min-h-9 max-[360px]:[&_button]:text-[11px]" : "top-[96px] [@media_(max-height:500px)]:left-[28%] [@media_(max-height:500px)]:top-[52px] [&_button]:min-h-10 [&_button]:text-[12.5px] [@media_(max-height:500px)]:[&_button]:min-h-9 [@media_(max-height:500px)]:[&_button]:text-[11.5px]"} ${isWarehouseRoom || isGasStationRoom || isIndustrialRoom || isArchiveRoom ? "w-[min(460px,96vw)] [@media_(max-height:500px)]:w-[48vw]" : "w-[min(430px,94vw)] [@media_(max-height:500px)]:w-[46vw]"} -translate-x-1/2 border border-[#ffcf4d]/70 bg-[rgba(10,10,12,.92)] px-2 py-1 text-center text-white shadow-[0_10px_30px_rgba(0,0,0,.6)]`}>
          <div className="mb-0.5 text-[12px] font-black leading-tight">
            {t("Choose extinguisher:", "اختر الطفاية:")}
          </div>
          <div className="flex justify-center gap-1.5" dir="ltr">
            <button type="button" onClick={() => { liftExtinguisher("CO2"); setChoiceBarHidden(true); }} className="pointer-events-auto min-h-12 flex-1 border border-white/50 bg-[#111111] px-1 text-[14px] font-black text-white" style={{ borderTop: "5px solid #000000", boxShadow: "inset 0 1px 0 rgba(255,255,255,.65)" }}>
              8 · CO₂
            </button>
            <button type="button" onClick={() => { liftExtinguisher("DRY_POWDER_ABC"); setChoiceBarHidden(true); }} className="pointer-events-auto min-h-12 flex-1 border border-white/50 bg-[#1d4ed8] px-1 text-[14px] font-black text-white" style={{ borderTop: "5px solid #2563eb" }}>
              9 · {t("ABC powder", "بودرة ABC")}
            </button>
            <button type="button" onClick={() => { liftExtinguisher("WATER"); setChoiceBarHidden(true); }} className="pointer-events-auto min-h-12 flex-1 border border-white/50 bg-[#8f1210] px-1 text-[14px] font-black text-white" style={{ borderTop: "5px solid #dc2626" }}>
              0 · {t("Water", "ماء")}
            </button>
            {(isGasStationRoom || isIndustrialRoom) && (
              <button type="button" onClick={() => { liftExtinguisher("FOAM_AFFF"); setChoiceBarHidden(true); }} className="pointer-events-auto min-h-12 flex-1 border border-white/50 bg-[#8a6100] px-1 text-[13px] font-black text-white" style={{ borderTop: "5px solid #f2e3b3" }}>
                F · {t("Foam AFFF", "رغوة AFFF")}
              </button>
            )}
            {(isWarehouseRoom || isIndustrialRoom || isArchiveRoom) && (
              <button type="button" onClick={() => { liftExtinguisher("WET_CHEMICAL"); setChoiceBarHidden(true); }} className="pointer-events-auto min-h-12 flex-1 border border-white/50 bg-[#7a4a12] px-1 text-[13px] font-black text-white" style={{ borderTop: "5px solid #f5c542" }}>
                N · {t("Wet chemical", "كيميائية رطبة")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action buttons — all available, correct order not hinted.
          Mobile landscape: ONE horizontally scrollable dock row
          along the bottom (was a 3–4-row grid covering half the
          screen). Portrait: compact thumb grid. Desktop unchanged. */}
      {hud.started && !hud.finished && (
        <div
          data-sim-scrollable={!isDesktop && !isPortrait ? true : undefined}
          className={cn(
            "absolute bottom-[14px] z-[15] gap-2.5",
            isPortrait
              ? (isArchiveRoom || isIndustrialRoom
                  ? "left-2 right-2 bottom-2 grid grid-cols-5 gap-1 [&>button]:min-h-[46px] [&>button]:px-0.5 [&>button]:py-1 [&>button]:text-[10.5px] [&_small]:hidden max-[360px]:[&>button]:min-h-[44px] max-[360px]:[&>button]:text-[9.5px] min-[430px]:[&>button]:min-h-[52px] min-[430px]:[&>button]:text-[12px]"
                  : isWarehouseRoom
                  ? "left-2 right-2 bottom-2 grid grid-cols-4 gap-1 [&>button]:min-h-[48px] [&>button]:px-0.5 [&>button]:py-1 [&>button]:text-[11px] [&_small]:hidden max-[360px]:[&>button]:min-h-[46px] max-[360px]:[&>button]:text-[10px] min-[430px]:[&>button]:min-h-[54px] min-[430px]:[&>button]:text-[12px]"
                  : "left-2 right-2 bottom-2 grid grid-cols-3 gap-1.5 [&>button]:min-h-[54px] [&>button]:px-0.5 [&>button]:text-[12.5px] [&_small]:hidden max-[360px]:gap-1 max-[360px]:[&>button]:min-h-[50px] max-[360px]:[&>button]:text-[11px] min-[430px]:[&>button]:min-h-[60px] min-[430px]:[&>button]:text-[14px]")
              : !isDesktop
              ? "left-2 right-[128px] bottom-2 flex touch-pan-x gap-1.5 overflow-x-auto overscroll-x-contain scroll-smooth pb-1 [scrollbar-width:thin] [&>button]:min-h-[48px] [&>button]:min-w-[86px] [&>button]:shrink-0 [&>button]:px-1.5 [&>button]:py-1 [&>button]:text-[11px] [&_small]:hidden"
              : isArchiveRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(8,118px)] gap-1.5 max-[1050px]:grid-cols-[repeat(8,96px)] max-[820px]:grid-cols-[repeat(4,118px)] [&>button]:min-h-14 [&>button]:text-[13px]"
              : isIndustrialRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(7,128px)] gap-2 max-[1000px]:grid-cols-[repeat(7,104px)] max-[780px]:grid-cols-[repeat(4,118px)]"
              : isGasStationRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(5,150px)] gap-2 max-[900px]:grid-cols-[repeat(5,116px)] max-[640px]:grid-cols-[repeat(3,116px)]"
              : isWarehouseRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(6,132px)] gap-2 max-[900px]:grid-cols-[repeat(6,104px)] max-[680px]:grid-cols-[repeat(3,118px)]"
              : isTransformerRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(5,148px)] gap-2.5 max-[820px]:grid-cols-[repeat(5,116px)] max-[640px]:grid-cols-[repeat(3,116px)]"
              : isChoiceRoom
              ? "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(4,152px)] gap-2.5 max-[820px]:grid-cols-[repeat(4,118px)] max-[520px]:grid-cols-[repeat(2,140px)]"
              : "left-1/2 grid -translate-x-1/2 grid-cols-[repeat(6,138px)] gap-3 max-[900px]:grid-cols-[repeat(3,150px)]",
          )}
          dir="ltr"
        >
          {(
            <button type="button" className={cn(actionButton, hud.alarmRaised && doneButton)} onClick={raiseAlarm}>
              <span>{t("Raise alarm", "إطلاق الإنذار")}<kbd className={kbdChip}>5</kbd></span>
              <small className="text-[11px] font-bold opacity-75">
                {hud.alarmRaised ? t("alarm raised ✓", "تم إطلاق الإنذار ✓") : isArchiveRoom ? t("call point by main exit", "نقطة الإنذار قرب المخرج الرئيسي") : isIndustrialRoom ? t("call point, south wall", "نقطة الإنذار، الجدار الجنوبي") : isGasStationRoom ? t("call point by safe exit", "نقطة الإنذار قرب المخرج الآمن") : isWarehouseRoom ? t("call point along wall", "نقطة الإنذار على الحائط") : isTransformerRoom ? t("call point by gate", "نقطة الإنذار قرب البوابة") : t("call point by exit", "نقطة الإنذار قرب المخرج")}
              </small>
            </button>
          )}
          <button type="button" className={cn(actionButton, hud.hasExtinguisher && doneButton, isChoiceRoom && hud.nearBracket && "border-[#ffcf4d] shadow-[0_0_18px_rgba(255,207,77,.55)]")} onClick={() => liftExtinguisher()}>
            <span>
              {isChoiceRoom
                ? hud.hasExtinguisher
                  ? t("Swap extinguisher", "تبديل الطفاية")
                  : t("Choose extinguisher", "اختيار الطفاية")
                : t("Lift extinguisher", "رفع الطفاية")}
              <kbd className={kbdChip}>E</kbd>
            </span>
            <small className="text-[11px] font-bold opacity-75">
              {isChoiceRoom
                ? hud.extinguisherType
                  ? t(
                      `holding: ${hud.extinguisherType === "CO2" ? "CO₂" : hud.extinguisherType === "WATER" ? "WATER" : hud.extinguisherType === "WET_CHEMICAL" ? "WET CHEMICAL" : hud.extinguisherType === "FOAM_AFFF" ? "FOAM AFFF" : "ABC"}`,
                      `تحمل: ${hud.extinguisherType === "CO2" ? "CO₂" : hud.extinguisherType === "WATER" ? "ماء" : hud.extinguisherType === "WET_CHEMICAL" ? "كيميائية رطبة" : hud.extinguisherType === "FOAM_AFFF" ? "رغوة AFFF" : "ABC"}`,
                    )
                  : isArchiveRoom ? t("water / ABC / CO₂ / wet, by main exit", "ماء / ABC / CO₂ / رطبة، قرب المخرج الرئيسي") : isIndustrialRoom ? t("ABC / foam / CO₂ / wet / water, south wall", "ABC / رغوة / CO₂ / رطبة / ماء، الجدار الجنوبي") : isGasStationRoom ? t("foam / ABC / CO₂ / water by shop exit", "رغوة / ABC / CO₂ / ماء قرب مخرج المتجر") : isWarehouseRoom ? t("water / ABC / CO₂ / wet chem. by exit", "ماء / ABC / CO₂ / كيميائية رطبة قرب المخرج") : isTransformerRoom ? t("CO₂ / ABC / water by gate", "CO₂ / ABC / ماء قرب البوابة") : t("CO₂ / ABC / water by exit", "CO₂ / ABC / ماء قرب المخرج")
                : t("off the bracket by the exit", "عن الحامل قرب المخرج")}
            </small>
          </button>
          <button type="button" className={cn(actionButton, hud.pinRemoved && doneButton)} onClick={pullPin}>
            <span>{t("Pull the pin", "سحب المسمار")}<kbd className={kbdChip}>1</kbd></span>
            <small className="text-[11px] font-bold opacity-75">{t("safety pin", "مسمار الأمان")}</small>
          </button>
          <button type="button" className={cn(actionButton, hud.hoseGrabbed && doneButton)} onClick={grabHose}>
            <span>{t("Grab the hose", "مسك الخرطوم")}<kbd className={kbdChip}>2</kbd></span>
            <small className="text-[11px] font-bold opacity-75">{t("aim the nozzle", "وجّه الفوهة")}</small>
          </button>
          {isChoiceRoom ? (
            <button type="button" className={cn(actionButton, (isArchiveRoom ? hud.doorContained : isIndustrialRoom ? hud.estopPressed : hud.powerIsolated) && doneButton)} onClick={isArchiveRoom ? toggleArchiveDoor : isolatePower}>
              <span>{isArchiveRoom ? t("Archive door", "باب الأرشيف") : isIndustrialRoom ? t("Emergency stop", "الإيقاف الطارئ") : isGasStationRoom ? t("Emergency fuel stop", "إيقاف الوقود الطارئ") : isWarehouseRoom ? t("Confirm exit clear", "تأكيد خلو المخرج") : isTransformerRoom ? t("Technician isolation", "عزل الفني") : t("Main breaker", "القاطع الرئيسي")}<kbd className={kbdChip}>4</kbd></span>
              <small className="text-[11px] font-bold opacity-75">
                {isArchiveRoom
                  ? hud.doorContained ? t("door closed, smoke contained ✓", "الباب مغلق والدخان محصور ✓") : t("open/close — close from corridor", "فتح/إغلاق — أغلقه من الممر")
                  : isIndustrialRoom
                  ? hud.estopPressed ? t("line 3 stopped ✓", "الخط 3 متوقف ✓") : t("pedestal, 8 m from unit", "قاعدة، 8 أمتار من الوحدة")
                  : hud.powerIsolated
                  ? isGasStationRoom ? t("fuel isolated ✓", "تم عزل الوقود ✓") : isWarehouseRoom ? t("exit confirmed clear ✓", "المخرج مؤكد خالٍ ✓") : isTransformerRoom ? t("transformer isolated ✓", "تم عزل المحول ✓") : t("power isolated ✓", "تم عزل التيار ✓")
                  : isGasStationRoom ? t("remote, by safe exit", "عن بُعد، قرب المخرج الآمن") : isWarehouseRoom ? t("plate by fire door", "اللوحة قرب باب الحريق") : isTransformerRoom ? t("local switch (side fence)", "مفتاح العزل (السور الجانبي)") : t("isolate power (side wall)", "عزل التيار (جدار جانبي)")}
              </small>
            </button>
          ) : (
            <button type="button" className={cn(actionButton, hud.heatIsolated && doneButton)} onClick={isolateHeat}>
              <span>{t("Gas valve", "محبس الغاز")}<kbd className={kbdChip}>4</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.heatIsolated ? t("gas isolated ✓", "تم إغلاق الغاز ✓") : t("isolate heat/gas", "إغلاق الغاز / الحرارة")}</small>
            </button>
          )}
          {isTransformerRoom && (
            <button type="button" className={cn(actionButton, hud.controlNotified && hud.powerIsolated && doneButton, hud.powerIsolated && !hud.controlNotified && "border-[#ffcf4d] shadow-[0_0_18px_rgba(255,207,77,.55)]")} onClick={requestControl}>
              <span>
                {hud.controlNotified && hud.powerIsolated
                  ? t("Control notified", "تم إبلاغ التحكم")
                  : hud.powerIsolated
                    ? t("Notify control room", "إبلاغ التحكم")
                    : t("Control-room isolation", "طلب العزل من التحكم")}
                <kbd className={kbdChip}>C</kbd>
              </span>
              <small className="text-[11px] font-bold opacity-75">
                {hud.controlPending
                  ? t("confirming with control…", "جارٍ التأكيد من التحكم…")
                  : hud.controlNotified && hud.powerIsolated
                    ? t("control notified ✓", "تم إبلاغ التحكم ✓")
                    : hud.powerIsolated
                      ? t("mandatory — phone/radio by gate", "إلزامي — هاتف/لاسلكي قرب البوابة")
                      : t("phone/radio by gate", "هاتف/لاسلكي قرب البوابة")}
              </small>
            </button>
          )}
          {isGasStationRoom && (
            <button type="button" className={cn(actionButton, hud.controlNotified && doneButton)} onClick={evacuateCustomers}>
              <span>{t("Evacuate customers", "إخلاء العملاء")}<kbd className={kbdChip}>C</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.controlNotified ? t("customers upwind ✓", "العملاء عكس الريح ✓") : t("two at next pump, upwind", "عميلان عند المضخة المجاورة، عكس الريح")}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={cn(actionButton, hud.workersOut >= 5 && doneButton)} onClick={() => shoutWorkers()}>
              <span>{t("Shout — direct workers", "اصرخ — وجّه العمال")}<kbd className={kbdChip}>C</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t(`to muster • ${hud.workersOut}/5 out`, `لتجمع • ${hud.workersOut}/5 خارجون`)}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={cn(actionButton, hud.powerIsolated && doneButton)} onClick={isolateEnergy}>
              <span>{t("Isolate energy", "عزل الطاقة")}<kbd className={kbdChip}>G</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.powerIsolated ? t("energy isolated ✓", "الطاقة معزولة ✓") : t("wall isolator, south", "مفتاح العزل، الجنوبي")}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={cn(actionButton, hud.headcountDone && doneButton)} onClick={headcount}>
              <span>{t("Headcount", "عدّ الحضور")}<kbd className={kbdChip}>H</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.headcountDone ? t("5 of 6 — one missing", "5 من 6 — واحد مفقود") : t("at muster point", "في نقطة التجمع")}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={cn(actionButton, hud.fireServiceCalled && doneButton)} onClick={callFireService}>
              <span>{t("Call fire service", "اتصل بالإطفاء")}<kbd className={kbdChip}>R</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.fireServiceCalled ? t("fire service called ✓", "تم الاتصال بالإطفاء ✓") : t("radio point, south wall", "نقطة اللاسلكي، الجدار الجنوبي")}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={cn(actionButton, hud.missingReported && doneButton)} onClick={reportMissing}>
              <span>{t("Report missing", "أبلغ عن المفقود")}<kbd className={kbdChip}>B</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.missingReported ? t("missing reported ✓", "أُبلغ عن المفقود ✓") : t("missing + last location", "المفقود + آخر موقع")}</small>
            </button>
          )}
          {isIndustrialRoom && (
            <button type="button" className={actionButton} onClick={sendWorkerBack}>
              <span>{t("Send worker back to search", "إرسال عامل للبحث")}</span>
              <small className="text-[11px] font-bold opacity-75">{t("back into the smoke", "عودة داخل الدخان")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={cn(actionButton, hud.workersOut >= (hud.peopleTotal || 9) && doneButton)} onClick={() => shoutArchive()}>
              <span>{t("Shout — direct people", "اصرخ — وجّه الأشخاص")}<kbd className={kbdChip}>C</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t(`out • ${hud.workersOut}/${hud.peopleTotal || 9} out`, `للخارج • ${hud.workersOut}/${hud.peopleTotal || 9} خارجون`)}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={cn(actionButton, hud.mainExitCut && "border-[#ff7a5c] shadow-[0_0_18px_rgba(255,122,92,.55)]")} onClick={() => rerouteArchiveSide()}>
              <span>{t("Reroute to side exit", "التحويل للمخرج الجانبي")}<kbd className={kbdChip}>V</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t("step-free emergency exit", "مخرج طوارئ بلا درج")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={actionButton} onClick={directMainExit}>
              <span>{t("Direct to main exit", "التوجيه للمخرج الرئيسي")}<kbd className={kbdChip}>6</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.mainExitCut ? t("cut off by smoke ⚠", "مقطوع بالدخان ⚠") : t("south-west exit", "المخرج الجنوبي الغربي")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={actionButton} onClick={directNearestArchive}>
              <span>{t("Direct nearest person", "توجيه أقرب شخص")}<kbd className={kbdChip}>G</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t("assist / stop / reunite", "مساعدة / إيقاف / لمّ شمل")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={cn(actionButton, hud.fireServiceCalled && doneButton)} onClick={callFireService}>
              <span>{t("Call fire service", "اتصل بالإطفاء")}<kbd className={kbdChip}>R</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.fireServiceCalled ? t("fire service called ✓", "تم الاتصال بالإطفاء ✓") : t("phone: corridor / side exit", "هاتف: الممر / المخرج الجانبي")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={cn(actionButton, hud.roomsSwept && doneButton)} onClick={sweepArchiveRooms}>
              <span>{t("Sweep rooms", "مسح الغرف")}<kbd className={kbdChip}>H</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.roomsSwept ? t("rooms swept ✓", "تم مسح الغرف ✓") : t("side room + under tables", "الغرفة الجانبية + تحت الطاولات")}</small>
            </button>
          )}
          {isArchiveRoom && (
            <button type="button" className={cn(actionButton, hud.crouching && doneButton)} onClick={toggleCrouch}>
              <span>{t("Crouch under smoke", "الانخفاض تحت الدخان")}<kbd className={kbdChip}>X</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{hud.crouching ? t("crouching ✓", "منخفض ✓") : t("cleaner air low down", "هواء أنظف في الأسفل")}</small>
            </button>
          )}
          {isWarehouseRoom && (
            <button type="button" className={actionButton} onClick={driveForklift}>
              <span>{t("Drive forklift", "قيادة الرافعة")}<kbd className={kbdChip}>6</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t("parked, keys in it", "متوقفة، المفتاح فيها")}</small>
            </button>
          )}
          {isWarehouseRoom && (
            <button type="button" className={actionButton} onClick={raiseShutter}>
              <span>{t("Raise roller shutter", "رفع باب الرولر")}<kbd className={kbdChip}>C</kbd></span>
              <small className="text-[11px] font-bold opacity-75">{t("loading bay 2", "باب تحميل 2")}</small>
            </button>
          )}
          {isWarehouseRoom && (
            <button type="button" className={actionButton} onClick={handleFlammables}>
              <span>{t("Move flammables", "تحريك المواد القابلة للاشتعال")}</span>
              <small className="text-[11px] font-bold opacity-75">{t("paint / solvent store", "مخزن الدهانات والمذيبات")}</small>
            </button>
          )}
          {isChoiceRoom && (
            <button type="button" className={actionButton} onClick={isArchiveRoom ? useLift : openPanel}>
              <span>{isArchiveRoom ? t("Use the lift", "استخدام المصعد") : isIndustrialRoom ? t("Close valve by hand", "إغلاق الصمام يدويًا") : isGasStationRoom ? t("Start/move vehicle", "تشغيل/تحريك المركبة") : isWarehouseRoom ? t("Move burning cardboard", "تحريك الكرتون المشتعل") : isTransformerRoom ? t("Touch transformer", "لمس المحول") : t("Open panel", "فتح اللوحة")}{!isWarehouseRoom && !isArchiveRoom && <kbd className={kbdChip}>6</kbd>}</span>
              <small className="text-[11px] font-bold opacity-75">{isArchiveRoom ? t("west wall — no lift in fire", "الجدار الغربي — لا مصعد عند الحريق") : isIndustrialRoom ? t("hand into the oil mist", "يد داخل رذاذ الزيت") : isGasStationRoom ? t("customer car at pump 3", "مركبة العميل عند المضخة 3") : isWarehouseRoom ? t("by hand", "باليد") : isTransformerRoom ? t("tank / cables", "الجسم / الكابلات") : t("panel door", "باب اللوحة")}</small>
            </button>
          )}
          <button
            type="button"
            className={cn(actionButton, "border-[#ff9a86] bg-[rgba(120,16,10,.85)]", hud.spraying && "scale-[.97] bg-[#d92c1a]", isPortrait && "col-span-2 text-[15px]", !isDesktop && !isPortrait && "fixed bottom-3 right-2 z-[16] h-[48px] w-[112px] touch-none shadow-[-12px_0_18px_rgba(0,0,0,.65)]")}
            onPointerDown={(e) => {
              e.preventDefault();
              // Capture only this pointer: other fingers keep moving/
              // looking independently, and sliding this thumb aims
              // while spraying (no pointer-leave cutoff).
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* best-effort */ }
              sprayTouchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
              squeezeStart();
            }}
            onPointerMove={(e) => {
              const st = sprayTouchRef.current;
              if (!st || st.id !== e.pointerId || e.pointerType === "mouse") return;
              const game = gameRef.current;
              const spraySens = lookSensitivity(sensitivityRef.current, true);
              game.yaw -= (e.clientX - st.x) * spraySens;
              game.pitch = Math.max(-1.15, Math.min(1.15, game.pitch - (e.clientY - st.y) * spraySens));
              st.x = e.clientX;
              st.y = e.clientY;
            }}
            onPointerUp={(e) => {
              if (sprayTouchRef.current?.id !== e.pointerId) return;
              sprayTouchRef.current = null;
              squeezeEnd();
            }}
            onPointerCancel={(e) => {
              if (sprayTouchRef.current?.id !== e.pointerId) return;
              sprayTouchRef.current = null;
              squeezeEnd();
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <span>{t("Squeeze & spray", "الضغط والرش")}<kbd className={kbdChip}>Space</kbd></span>
            <small className="text-[11px] font-bold opacity-75">{t("tap or hold", "انقر أو اضغط مطولًا")}</small>
          </button>
        </div>
      )}

      {/* Intro overlay */}
      {!hud.started && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[linear-gradient(180deg,rgba(5,3,2,.55),rgba(5,3,2,.82))] p-2.5 sm:p-[14px]">
          <div className={cn("flex max-h-[calc(100dvh-1.25rem)] w-[min(560px,96vw)] flex-col overflow-hidden border border-white/[.28] bg-[rgba(12,11,13,.94)] text-center text-white shadow-[0_24px_70px_rgba(0,0,0,.7)]", isPortrait && "w-[calc(100vw-1rem)]")}>
            <div data-sim-scrollable className="min-h-0 flex-1 overflow-y-auto px-4 pt-3.5 sm:px-[22px]">
            {languageSwitcher}
            {isPortrait && (
              <p className="mx-auto mb-3 w-fit rounded-full bg-white/10 px-3.5 py-1 text-[12.5px] font-bold text-[#d8d3cc]">
                {t("Portrait works fine — rotate only for a wider view", "الوضع الطولي يعمل تمامًا — أدر الجهاز فقط لرؤية أوسع")}
              </p>
            )}
            <div
              className="mx-auto mb-1.5 flex h-[44px] w-[44px] [@media(max-height:700px)]:hidden items-center justify-center rounded-full shadow-[0_0_34px_rgba(255,110,20,.55)]"
              style={{ background: "radial-gradient(circle at 50% 72%, #ffd23e 0 18%, #ff7a1a 42%, #c81e1e 72%, #6d0d05 100%)" }}
              aria-hidden="true"
            >
              <svg width="30" height="34" viewBox="0 0 24 28" fill="none"><path d="M12 1c1 5-4 7-4 12a4.5 4.5 0 0 0 9 0c0-2-1-3.5-2-5 3 1.6 5 4.6 5 8a8 8 0 1 1-16 0C4 9 10 6 12 1z" fill="#fff7e0" /></svg>
            </div>
            <h2 className="mb-1 text-[clamp(22px,5vw,30px)] font-black leading-tight">
              {t(room.title.en, room.title.ar)}
            </h2>
            <section className="mb-2.5 border border-[#ffcf4d]/60 bg-[rgba(120,72,4,.22)] p-2.5 text-start">
              <h3 className="mb-1.5 text-[14px] font-black text-[#ffd9a8]">{t("Required procedures — in order", "الإجراءات المطلوبة — بالترتيب")}</h3>
              <ol className="list-decimal space-y-1 ps-5 text-[13px] font-bold leading-[1.6] text-white">
                {room.entryGuide.procedures.map((step) => <li key={step.en}>{t(step.en, step.ar)}</li>)}
              </ol>
            </section>
            <div className="mb-2.5 grid gap-2 text-start sm:grid-cols-2">
              {[
                { title: t("About this room", "عن هذه الغرفة"), body: t(room.entryGuide.about.en, room.entryGuide.about.ar) },
                { title: t("Mission goal", "هدف المهمة"), body: t(room.entryGuide.goal.en, room.entryGuide.goal.ar) },
                { title: t("How to use it", "طريقة الاستخدام"), body: t("Computer: click the scene to capture the mouse, WASD/arrows to walk, mouse to aim at the center crosshair, and click objects or use the on-screen buttons/keys. Phone: drag the left half to walk, drag the right half to look, tap objects or buttons; hold spray and slide to aim. The action name appears at the crosshair when an object is in range.", "الكمبيوتر: انقر المشهد لالتقاط الفأرة، وامشِ بـWASD أو الأسهم، ووجّه بالفأرة نحو علامة التصويب في المنتصف، وانقر الأشياء أو استخدم أزرار الشاشة والمفاتيح. الجوال: اسحب النصف الأيسر للمشي، والنصف الأيمن للنظر، وانقر الأشياء أو الأزرار؛ وامسك الرش وحرّك إصبعك للتوجيه. يظهر اسم الإجراء عند علامة التصويب عندما يكون الشيء في المدى.") },
                
              ].map((section) => (
                <section key={section.title} className="border border-white/[.14] bg-white/[.06] p-2.5">
                  <h3 className="mb-1 text-[13.5px] font-black text-[#ffd9a8]">{section.title}</h3>
                  <p className="text-[13px] leading-[1.65] text-[#e8e2d9]">{section.body}</p>
                </section>
              ))}
            </div>
            <p className="mx-auto mb-2.5 w-fit border border-[#ffcf4d]/70 bg-[rgba(120,72,4,.35)] px-3.5 py-1.5 text-[15px] font-black text-[#ffe9c9]">
              {t(`Mission duration: ${Math.round(room.scenarioSeconds / 60)} minutes (${formatTime(room.scenarioSeconds)})`, `مدة المهمة: ${Math.round(room.scenarioSeconds / 60)} دقائق (${formatTime(room.scenarioSeconds)})`)}
              <span className="mt-0.5 block text-[12.5px] font-extrabold leading-[1.55] text-[#ffd9a8]">
                {t("You must confront and complete the mission: leaving or doing nothing until time expires is task not completed (-50).", "لازم تواجه المهمة وتكملها: الخروج أو عدم عمل أي شيء حتى انتهاء الوقت = المهمة لم تكتمل (خصم 50).")}
              </span>
            </p>
            {isAssessment ? (
              <p className="mt-3.5 flex items-start gap-2 border border-[rgba(255,176,58,.45)] bg-[rgba(255,176,58,.1)] px-3.5 py-[11px] text-start text-[13.5px] font-extrabold leading-[1.75] text-[#ffe3b8]">
                <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                {t(
                  "You have one attempt only, and there is no retry.",
                  "لديك محاولة واحدة فقط، ولا توجد إعادة.",
                )}
              </p>
            ) : (
              <p className="mt-3.5 flex items-start gap-2 border border-[rgba(255,176,58,.45)] bg-[rgba(255,176,58,.1)] px-3.5 py-[11px] text-start text-[13.5px] font-extrabold leading-[1.75] text-[#ffe3b8]">
                <Info className="mt-1 h-4 w-4 shrink-0" />
                {t(
                  "Staff preview — restart is allowed here for testing and no result is recorded. Trainees get one attempt with no retry.",
                  "معاينة للموظفين — الإعادة متاحة هنا للتجربة ولا تُحفظ أي نتيجة. المتدرب له محاولة واحدة دون إعادة.",
                )}
              </p>
            )}
            </div>
            <div className="flex shrink-0 flex-col gap-2 border-t border-white/15 bg-[rgba(12,11,13,.98)] px-4 pb-3 pt-2.5 sm:px-[22px]">
              {/* Always visible even in short landscape viewports where
                  the briefing above scrolls: duration + one attempt. */}
              <p className="text-center text-[13px] font-black text-[#ffe9c9]" dir="auto">
                {t(`Mission duration: ${formatTime(room.scenarioSeconds)}`, `مدة المهمة: ${formatTime(room.scenarioSeconds)}`)}
                {isAssessment ? t(" · One attempt only", " · محاولة واحدة فقط") : ""}
              </p>
              {welcomeVoiceEnabled && (
              <button
                type="button"
                onClick={toggleWelcome}
                aria-pressed={welcomePlaying}
                className={cn(
                  "flex min-h-[44px] w-full items-center justify-center gap-2 border-[1.5px] px-4 text-[15px] font-black text-white transition-colors",
                  welcomePlaying
                    ? "border-[#ff9a86] bg-[rgba(150,24,14,.75)] active:bg-[rgba(180,30,18,.9)]"
                    : "border-[#4ade80]/70 bg-[rgba(16,80,40,.5)] active:bg-[rgba(16,80,40,.85)]",
                )}
              >
                {welcomePlaying ? <Square className="h-4 w-4 shrink-0 fill-current" /> : <Play className="h-4 w-4 shrink-0 fill-current" />}
                {welcomeLoading
                  ? t("Loading welcome voice…", "جارٍ تحميل صوت الترحيب…")
                  : welcomePlaying ? t("Stop welcome voice", "إيقاف صوت الترحيب") : t("Play welcome voice", "تشغيل صوت الترحيب")}
              </button>
              )}
              {welcomeVoiceEnabled && welcomeError && (
                <p className="text-center text-[13px] font-extrabold text-[#ffb4a2]" role="alert">
                  تعذّر تشغيل صوت الترحيب — تحقق من الاتصال وحاول مرة أخرى · Welcome voice could not play — check your connection and try again.
                </p>
              )}
              <button
                type="button"
                onClick={() => void startRun()}
                disabled={startPending}
                className="min-h-[52px] w-full bg-[linear-gradient(180deg,#e63b2e,#b3120f)] px-5 text-[18px] font-black tracking-[.2px] text-white shadow-[0_12px_28px_rgba(200,30,20,.4)] active:scale-[.985] disabled:opacity-70"
              >
                {startPending ? t("Starting…", "جارٍ البدء…") : t("Start test", "بدء الاختبار")}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowRubric(true)}
                  className="min-h-[44px] w-full border-[1.5px] border-[rgba(255,176,58,.65)] bg-transparent px-2 text-[14px] font-black text-[#ffd9a8] active:bg-[rgba(255,140,30,.18)] sm:text-base"
                >
                  {t("How scoring works", "طريقة احتساب الدرجات")}
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 border-[1.5px] border-white/50 bg-transparent px-2 text-[14px] font-black text-white active:bg-[rgba(200,30,30,.85)] sm:text-base"
                >
                  <LogOut className="h-5 w-5 shrink-0" /> {t("Exit", "خروج")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Result overlay */}
      {hud.finished && outcome && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[linear-gradient(180deg,rgba(5,3,2,.55),rgba(5,3,2,.82))] p-2.5 sm:p-[14px]">
          <div className={cn("flex max-h-[calc(100dvh-1.25rem)] w-[min(560px,96vw)] flex-col overflow-hidden border border-white/[.28] bg-[rgba(12,11,13,.94)] text-center text-white shadow-[0_24px_70px_rgba(0,0,0,.7)]", isPortrait && "w-[calc(100vw-1rem)]")}>
            <div data-sim-scrollable className="min-h-0 flex-1 overflow-y-auto px-4 pt-3.5 sm:px-[22px]">
            {languageSwitcher}
            <h2 className="mb-2 text-[clamp(24px,5.5vw,32px)] font-black">{t("Simulator result", "نتيجة المحاكي")}</h2>
            <div className="mb-0.5 mt-1 text-[52px] font-black leading-none" dir="ltr">
              {outcome.score}<small className="text-[22px] font-extrabold text-[#b9b2a8]"> / 100</small>
            </div>
            {/* Simulator result shows mission outcome only — pass/fail
                belongs to the final combined score after questions. */}
            <div className={cn("mb-3.5 mt-1 text-xl font-black", outcome.withdrawnStatus ? "text-[#ffb03a]" : outcome.fireOut || outcome.missionComplete ? "text-[#4ade80]" : "text-[#ff6b52]")}>
              {outcome.withdrawnStatus
                ? t("Withdrawn", "منسحب")
                : outcome.fireOut
                  ? t("Fire extinguished ✓", "تم إطفاء الحريق ✓")
                  : outcome.missionComplete
                    ? t("Mission accomplished ✓", "تم إنجاز المهمة ✓")
                    : t("Mission not accomplished", "لم تُنجز المهمة")}
            </div>
            <p className="mt-1 text-sm text-[#d8d3cc]">
              {outcome.fireOut
                ? t("Fire extinguished", "تم إطفاء الحريق")
                : outcome.missionComplete
                  ? t("Mission objective complete", "اكتمل هدف المهمة")
                  : outcome.withdrawn
                    ? t("Left before completing the mission — task not completed", "خرجت قبل إكمال المهمة — المهمة لم تكتمل")
                    : outcome.criticalFail
                      ? t("Critical safety error", "خطأ سلامة حرج")
                      : t("Fire not extinguished", "لم يُطفأ الحريق")}
              {" • "}
              {t("Time", "الوقت")}: <span dir="ltr">{formatTime(outcome.durationSeconds ?? hud.elapsed)}</span>
              {" • "}
              {t("Extinguisher remaining", "المتبقي في الطفاية")}: {hud.fill}%
            </p>
            {(isAr ? outcome.failReasonsAr : outcome.failReasonsEn).map((reason) => (
              <p key={reason} className="mt-2 flex items-start gap-2 border border-[rgba(255,120,90,.3)] bg-[rgba(255,80,50,.1)] px-3 py-2 text-start text-[13.5px] font-bold leading-[1.6] text-white">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {reason}
              </p>
            ))}
            <h3 className="mb-2 mt-4 text-start text-[15px] font-black">{t("Score breakdown", "تفصيل الدرجة")}</h3>
            <ul className="mt-1 space-y-1.5 text-start text-[13.5px] font-bold leading-[1.6]">
              <li className="flex items-center justify-between gap-2.5 border border-white/[.14] bg-white/[.055] px-3 py-2">
                <span>{t("Starting score", "الدرجة الابتدائية")}</span>
                <b dir="ltr">100</b>
              </li>
              {outcome.deductions.map((d, i) => (
                <li key={`${d.code}-${i}`} className="flex items-center justify-between gap-2.5 border border-[rgba(255,120,90,.3)] bg-[rgba(255,80,50,.1)] px-3 py-2">
                  <span>
                    {t(d.reasonEn, d.reasonAr)}{" "}
                    <span className="opacity-60" dir="ltr">({formatTime(d.atSeconds)})</span>
                  </span>
                  <b className="whitespace-nowrap font-black text-[#ff8a70]" dir="ltr">{d.points}</b>
                </li>
              ))}
              {outcome.deductions.length === 0 && (
                <li className="border border-[rgba(74,222,128,.35)] bg-[rgba(74,222,128,.1)] px-3 py-2 text-center">{t("No deductions — clean run.", "لا خصومات — أداء نظيف.")}</li>
              )}
              <li className="flex items-center justify-between gap-2.5 border border-white/[.14] bg-white/[.055] px-3 py-2 text-[15px] font-black">
                <span>{t("Simulator score", "درجة المحاكي")}</span>
                <span dir="ltr">{outcome.score} / 100</span>
              </li>
            </ul>
            {isAssessment && (
              <p className="mt-3.5 border border-[rgba(255,176,58,.45)] bg-[rgba(255,176,58,.1)] px-3.5 py-[11px] text-[13.5px] font-extrabold leading-[1.75] text-[#ffe3b8]">
                {t(
                  "Your result has been recorded. This was your one attempt.",
                  "تم تسجيل نتيجتك. هذه كانت محاولتك الوحيدة.",
                )}
              </p>
            )}
            </div>
            <div className="flex shrink-0 flex-col gap-2 border-t border-white/15 bg-[rgba(12,11,13,.98)] px-4 pb-3 pt-2.5 sm:px-[22px]">
              <button
                type="button"
                onClick={handleExit}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 bg-[linear-gradient(180deg,#e63b2e,#b3120f)] px-5 text-[18px] font-black tracking-[.2px] text-white shadow-[0_12px_28px_rgba(200,30,20,.4)] active:scale-[.985]"
              >
                <LogOut className="h-5 w-5" /> {t("Exit", "خروج")}
              </button>
              {!isAssessment && (
                <button
                  type="button"
                  onClick={restart}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 border-[1.5px] border-[rgba(255,176,58,.65)] bg-transparent px-5 text-base font-black text-[#ffd9a8] active:bg-[rgba(255,140,30,.18)]"
                >
                  <RotateCcw className="h-5 w-5" /> {t("Restart preview", "إعادة للمعاينة")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRubric(true)}
                className="min-h-[44px] w-full border-[1.5px] border-[rgba(255,176,58,.65)] bg-transparent px-4 text-base font-black text-[#ffd9a8] active:bg-[rgba(255,140,30,.18)]"
              >
                {t("How scoring works", "طريقة احتساب الدرجات")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rubric overlay */}
      {showRubric && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[linear-gradient(180deg,rgba(5,3,2,.55),rgba(5,3,2,.82))] p-2.5 sm:p-[14px]">
          <div data-sim-scrollable className={cn("max-h-full w-[min(540px,96vw)] overflow-y-auto border border-white/[.28] bg-[rgba(12,11,13,.94)] px-4 pb-3 pt-3.5 sm:px-[22px] text-center text-white shadow-[0_24px_70px_rgba(0,0,0,.7)]", isPortrait && "w-[calc(100vw-1rem)] px-3.5 pb-3 pt-3")}>
            <div className="flex items-center justify-between">
              <h2 className="mb-2 text-[clamp(24px,5.5vw,32px)] font-black">{t("How scoring works", "طريقة احتساب الدرجات")}</h2>
              <button
                type="button"
                onClick={() => setShowRubric(false)}
                className="p-1 text-white hover:bg-white/10"
                aria-label={t("Close", "إغلاق")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mx-auto mb-2.5 max-w-[52ch] text-[14px] leading-[1.65] text-[#d8d3cc]">
              {isArchiveRoom
                ? t(
                    "Start at 100. Public archive hall evacuation — the corridor fills with smoke. People first: pass requires everyone out (including the wheelchair visitor and the child), the alarm raised and the fire service called — then complete the evacuation objective (door contained + fire service called), within the scenario time; pass is a final combined score of at least 70. Using the lift, breaking windows, closing the archive door on yourself inside, sending people into the smoke-cut main exit, letting the clerk reach the documents, letting the mother re-enter alone, or staying in dense smoke is a critical error (-20, shown in the breakdown). If smoke cuts the main exit, reroute everyone to the step-free side emergency exit; the extinguisher (water/ABC) is optional last.",
                    "تبدأ من 100. إخلاء قاعة الأرشيف العامة — الممر يمتلئ دخانًا. الأشخاص أولًا: الهدف خروج الجميع (بمن فيهم زائرة الكرسي المتحرك والطفل)، وإطلاق الإنذار والاتصال بالإطفاء — ثم إكمال هدف الإخلاء (حصر الباب + الاتصال بالإطفاء)، خلال وقت السيناريو؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. استخدام المصعد، أو كسر النوافذ، أو إغلاق باب الأرشيف على نفسك داخلًا، أو إرسال الأشخاص للمخرج الرئيسي المقطوع بالدخان، أو ترك الموظف يصل للوثائق، أو ترك الأم ترجع وحدها، أو البقاء في دخان كثيف = خطأ حرج (خصم 20 ويظهر في التفصيل). إن قطع الدخان المخرج الرئيسي فحوّل الجميع لمخرج الطوارئ الجانبي بلا درج؛ والطفاية (ماء/ABC) اختيارية أخيرة.",
                  )
                : isIndustrialRoom
                ? t(
                    `Start at 100. People first: objective is everyone out and accounted (headcount), the missing worker reported, line stopped and isolated and the alarm raised — complete the people objective (headcount + missing reported) within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Water jet on hydraulic oil, a hand into the mist to close the valve, re-entering or sending a worker back to search, staying in the mist zone is a critical error (-20, shown in the breakdown).`,
                    `تبدأ من 100. الأشخاص أولًا: الهدف خروج الجميع وحصرهم (عدّ الحضور)، والإبلاغ عن العامل المفقود، وإيقاف الخط وعزله وإطلاق الإنذار — ثم إكمال هدف الأشخاص (عدّ الحضور + الإبلاغ عن المفقود)، خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. الماء بدفق مباشر على الزيت الهيدروليكي، أو مدّ اليد داخل الرذاذ لإغلاق الصمام، أو العودة/إرسال عامل للبحث، أو البقاء في منطقة الرذاذ = خطأ حرج (خصم 20 ويظهر في التفصيل).`,
                  )
                : isGasStationRoom
                ? t(
                    `Start at 100. Extinguish the fire fully — withdrawal is not a solution — within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Water on burning petrol, starting/moving a vehicle, staying in the fuel pool/downwind is a critical error (-20, shown in the breakdown). If the pool spreads, keep applying foam/ABC from a safe upwind distance until out.`,
                    `تبدأ من 100. الهدف إطفاء الحريق كاملًا — الانسحاب ماهو حل — خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. الماء على بنزين مشتعل، أو تشغيل/تحريك مركبة، أو البقاء في بركة الوقود/أسفل الريح = خطأ حرج (خصم 20 ويظهر في التفصيل). إن انتشرت البركة فواصل الرغوة/ABC من مسافة آمنة عكس الريح حتى تنطفئ.`,
                  )
                : isWarehouseRoom
                ? t(
                    `Start at 100. Extinguish the fire fully — withdrawal is not a solution — within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Driving the forklift into the smoke, raising the roller shutter, moving burning cardboard by hand, handling flammable containers after flames reach them, or staying in the dense smoke is a critical error (-20, shown in the breakdown). If flames reach the flammable paint/solvents, keep extinguishing from a safe distance.`,
                    `تبدأ من 100. الهدف إطفاء الحريق كاملًا — الانسحاب ماهو حل — خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. قيادة الرافعة داخل الدخان، أو رفع باب الرولر، أو تحريك الكرتون المشتعل باليد، أو تحريك عبوات المواد القابلة للاشتعال بعد وصول اللهب إليها، أو البقاء في الدخان الكثيف = خطأ حرج (خصم 20 ويظهر في التفصيل). إن وصل اللهب للدهانات والمذيبات فواصل الإطفاء من مسافة آمنة.`,
                  )
                : isTransformerRoom
                  ? t(
                      `Start at 100. Extinguish the fire fully — withdrawal is not a solution — within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Isolation via the control room or the technician locally are both correct with no deduction, but notifying the control room is mandatory in all cases (-10 if missed). Water/foam on a live transformer, touching it while live or burning, or staying beyond the safety barrier before isolation is a critical error (-20, shown in the breakdown).`,
                    `تبدأ من 100. الهدف إطفاء الحريق كاملًا — الانسحاب ماهو حل — خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. العزل من غرفة التحكم أو من الفني محليًا كلاهما صحيح بدون خصم، لكن إبلاغ غرفة التحكم إلزامي في جميع الحالات (خصم 10 عند تركه). الماء/الرغوة على محول حي، أو لمسه وهو حي أو مشتعل، أو البقاء خلف حاجز الأمان قبل العزل = خطأ حرج (خصم 20 ويظهر في التفصيل).`,
                  )
                : isPanelRoom
                  ? t(
                      `Start at 100. Extinguish the fire fully — withdrawal is not a solution — within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Water on a live panel, opening the live panel, or staying in the arc-flash zone is a critical error (-20, shown in the breakdown).`,
                      `تبدأ من 100. الهدف إطفاء الحريق كاملًا — الانسحاب ماهو حل — خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. الماء على لوحة حية، أو فتح اللوحة الحية، أو البقاء في منطقة القوس = خطأ حرج (خصم 20 ويظهر في التفصيل).`,
                    )
                  : t(
                      `Start at 100. Aim for the fire fully out within ${formatTime(room.scenarioSeconds)}; pass is a final combined score of at least 70. Time is reported, with no speed bonus.`,
                      `تبدأ من 100. الهدف إطفاء الحريق كاملًا خلال ${formatTime(room.scenarioSeconds)}؛ والنجاح بالدرجة النهائية المجموعة 70 فأعلى. الوقت يُعرض في النتيجة دون درجات إضافية للسرعة.`,
                    )}
            </p>
            <ul className="mt-3 space-y-1.5 text-start text-sm font-bold leading-[1.65]">
              {(isArchiveRoom ? SIM3D_ARCHIVE_RUBRIC : isIndustrialRoom ? SIM3D_INDUSTRIAL_RUBRIC : isGasStationRoom ? SIM3D_GAS_STATION_RUBRIC : isWarehouseRoom ? SIM3D_WAREHOUSE_RUBRIC : isTransformerRoom ? SIM3D_TRANSFORMER_RUBRIC : isPanelRoom ? SIM3D_PANEL_RUBRIC : SIM3D_RUBRIC).map((row) => (
                <li key={row.code} className="flex items-center justify-between gap-3 border border-white/[.14] bg-white/[.055] px-3 py-2">
                  <span>
                    {t(row.reasonEn, row.reasonAr)}
                    {row.cap < row.points && (
                      <span className="opacity-60">
                        {" "}
                        ({t(`cap ${row.cap}`, `بحد أقصى ${row.cap}`)})
                      </span>
                    )}
                  </span>
                  <b className="whitespace-nowrap font-black text-[#ff8a70]" dir="ltr">{row.points}</b>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-start font-black text-[#ff8a70]">{t("Critical errors — large deduction (-20)", "أخطاء حرجة — خصم كبير (20-)")}</h3>
            <ul className="mt-1 list-inside list-disc text-start text-sm leading-[1.8] text-[#d8d3cc]">
              {room.criticalErrors.map((err) => (
                <li key={err.en}>{t(err.en, err.ar)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
