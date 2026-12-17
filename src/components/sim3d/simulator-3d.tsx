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
import * as THREE from "three";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  Hand,
  Info,
  MousePointer2,
  Move,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import {
  SIM3D_RUBRIC,
  scoreSim3dEvents,
  type Sim3dEvent,
  type Sim3dScoreOutcome,
} from "@/lib/simulations/sim3d-scoring";
import { getSim3dRoom, type Sim3dRoomConfig } from "./room-config";

type QualitySetting = "auto" | "high" | "balanced" | "light";
type QualityTier = "high" | "balanced" | "light";

const QUALITY: Record<
  QualityTier,
  { pixelRatio: number; shadows: boolean; shadowMap: number; particles: number; labelAr: string; labelEn: string }
> = {
  high: { pixelRatio: 2, shadows: true, shadowMap: 2048, particles: 1, labelAr: "عالية", labelEn: "High" },
  balanced: { pixelRatio: 1.5, shadows: true, shadowMap: 1024, particles: 0.6, labelAr: "متوازنة", labelEn: "Balanced" },
  light: { pixelRatio: 1, shadows: false, shadowMap: 512, particles: 0.35, labelAr: "خفيفة", labelEn: "Light" },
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
  nearBracket: boolean;
  nearValve: boolean;
  spraying: boolean;
  aimEffective: boolean;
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
  nearBracket: false,
  nearValve: false,
  spraying: false,
  aimEffective: false,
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
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function woodFloorTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#7a4a28";
    ctx.fillRect(0, 0, w, h);
    const rows = 6;
    for (let r = 0; r < rows; r += 1) {
      const y = (r * h) / rows;
      ctx.fillStyle = `hsl(${26 + Math.random() * 8}, ${42 + Math.random() * 14}%, ${26 + Math.random() * 9}%)`;
      ctx.fillRect(0, y, w, h / rows - 2);
      ctx.strokeStyle = "rgba(40,20,8,0.55)";
      for (let i = 0; i < 14; i += 1) {
        ctx.beginPath();
        const gy = y + Math.random() * (h / rows - 4);
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.3, gy + 3, w * 0.7, gy - 3, w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(30,16,6,0.8)";
      ctx.fillRect(((r * 197) % w), y, 3, h / rows - 2);
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

function tileTexture(): THREE.CanvasTexture {
  const texture = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#cfd6d2";
    ctx.fillRect(0, 0, w, h);
    const n = 4;
    for (let x = 0; x < n; x += 1) {
      for (let y = 0; y < n; y += 1) {
        ctx.fillStyle = `hsl(160, 8%, ${80 + Math.random() * 7}%)`;
        ctx.fillRect((x * w) / n + 2, (y * h) / n + 2, w / n - 4, h / n - 4);
      }
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 2);
  return texture;
}

/** Arabic wet-chemical label wrapped on the extinguisher body. */
function extinguisherLabelTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#f5f2ea";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#b4232a";
    ctx.fillRect(0, 0, w, 86);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 44px Tahoma, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("طفاية حريق", w / 2, 58);
    ctx.fillStyle = "#1c1c1c";
    ctx.font = "bold 40px Tahoma, sans-serif";
    ctx.fillText("كيميائية رطبة", w / 2, 160);
    ctx.font = "30px Tahoma, sans-serif";
    ctx.fillText("حرائق زيوت الطهي", w / 2, 210);
    // Class marking: F in a square, K in a hexagon (EN / NFPA style).
    ctx.strokeStyle = "#1c1c1c";
    ctx.lineWidth = 5;
    ctx.strokeRect(w / 2 - 130, 245, 92, 92);
    ctx.font = "bold 62px Tahoma, sans-serif";
    ctx.fillText("F", w / 2 - 84, 312);
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = w / 2 + 84 + Math.cos(a) * 52;
      const py = 291 + Math.sin(a) * 52;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.fillText("K", w / 2 + 84, 312);
    ctx.font = "26px Tahoma, sans-serif";
    ctx.fillStyle = "#444";
    ctx.fillText("WET CHEMICAL • CLASS F/K", w / 2, 392);
    ctx.fillText("لا تستخدم الماء على الزيت المشتعل", w / 2, 442);
  });
}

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
    // Down arrow pointing at the bracket below the sign.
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

// ── Extinguisher model (shared by wall unit + first-person viewmodel) ───

function buildExtinguisher(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xc0181f, roughness: 0.35, metalness: 0.35 });
  const black = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6, metalness: 0.2 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.3, metalness: 0.85 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.46, 28), red);
  body.position.y = 0.23;
  body.castShadow = true;
  group.add(body);

  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.087, 0.088, 0.3, 28, 1, true),
    new THREE.MeshStandardMaterial({ map: extinguisherLabelTexture(), roughness: 0.55 }),
  );
  label.position.y = 0.24;
  label.rotation.y = Math.PI;
  group.add(label);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), red);
  shoulder.position.y = 0.46;
  group.add(shoulder);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 16), steel);
  neck.position.y = 0.53;
  group.add(neck);

  // Carry handle + squeeze lever.
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.018, 0.035), red);
  handle.position.set(-0.02, 0.585, 0);
  handle.rotation.z = 0.1;
  group.add(handle);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.014, 0.03), red);
  lever.position.set(-0.015, 0.615, 0);
  lever.rotation.z = 0.22;
  lever.name = "squeeze-lever";
  group.add(lever);

  // Safety pin with pull ring (hidden once removed).
  const pin = new THREE.Group();
  pin.name = "safety-pin";
  const pinShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 10), steel);
  pinShaft.rotation.x = Math.PI / 2;
  pin.add(pinShaft);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 10, 24), steel);
  ring.position.set(0, -0.045, 0.06);
  pin.add(ring);
  const seal = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.07, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.6 }),
  );
  seal.position.set(0, -0.02, -0.045);
  pin.add(seal);
  pin.position.set(0.01, 0.575, 0);
  group.add(pin);

  // Pressure gauge.
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 20), steel);
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(0.045, 0.545, 0.045);
  group.add(gauge);
  const gaugeFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.021, 20),
    new THREE.MeshStandardMaterial({ color: 0xe8f3e8, roughness: 0.4 }),
  );
  gaugeFace.position.set(0.045, 0.545, 0.053);
  group.add(gaugeFace);

  // Hose curving down the side to its nozzle in a retaining clip.
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, 0.54, 0),
    new THREE.Vector3(0.14, 0.5, 0.02),
    new THREE.Vector3(0.16, 0.34, 0.03),
    new THREE.Vector3(0.135, 0.2, 0.02),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 24, 0.016, 10), black);
  hose.name = "hose";
  group.add(hose);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.026, 0.13, 14), black);
  nozzle.position.set(0.135, 0.13, 0.02);
  nozzle.name = "nozzle";
  group.add(nozzle);

  group.scale.setScalar(scale);
  return group;
}

// ── Kitchen environment ──────────────────────────────────────────────────

interface SceneRefs {
  scene: THREE.Scene;
  fireLight: THREE.PointLight;
  flameUniforms: { uTime: { value: number }; uIntensity: { value: number } };
  flameGroup: THREE.Group;
  smoke: THREE.Points;
  embers: THREE.Points;
  spray: THREE.Points;
  blanket: THREE.Mesh;
  wallExtinguisher: THREE.Group;
  viewmodel: THREE.Group;
  viewNozzle: THREE.Object3D;
  valveWheel: THREE.Object3D;
  fireBase: THREE.Vector3;
  bracketPos: THREE.Vector3;
  valvePos: THREE.Vector3;
}

const FLAME_VERTEX = `
  varying vec2 vUv;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.x += sin(uTime * 7.0 + uv.y * 9.0) * 0.045 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const FLAME_FRAGMENT = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 uv = vUv;
    float n = noise(vec2(uv.x * 5.0, uv.y * 3.0 - uTime * 2.6))
            + 0.5 * noise(vec2(uv.x * 11.0, uv.y * 6.0 - uTime * 4.2));
    float width = 0.46 * (1.0 - uv.y * 0.78) * (0.55 + 0.45 * uIntensity);
    float body = smoothstep(width, width * 0.25, abs(uv.x - 0.5) + (n - 0.75) * 0.16);
    float shape = body * smoothstep(1.0, 0.55, uv.y + (n - 0.75) * 0.35) * uIntensity;
    if (shape < 0.02) discard;
    vec3 col = mix(vec3(0.85, 0.16, 0.02), vec3(1.0, 0.55, 0.08), shape);
    col = mix(col, vec3(1.0, 0.9, 0.45), pow(shape, 3.0));
    gl_FragColor = vec4(col * (1.4 + shape), shape * 0.92);
  }
`;

function box(
  parent: THREE.Object3D,
  w: number, h: number, d: number,
  x: number, y: number, z: number,
  material: THREE.Material,
  castShadow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildKitchen(): SceneRefs {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1210);
  scene.fog = new THREE.FogExp2(0x241612, 0.045);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8c9b8, roughness: 0.95 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x2e3438, roughness: 0.55, metalness: 0.15 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0xe6ded2, roughness: 0.25, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.3, metalness: 0.85 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 });

  // Floor, walls, ceiling.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6.6, 6.8),
    new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.7 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const backWall = box(scene, 6.6, 3.1, 0.15, 0, 1.55, -3.05, wallMat);
  backWall.receiveShadow = true;
  box(scene, 0.15, 3.1, 6.8, -3.28, 1.55, 0.2, wallMat);
  box(scene, 0.15, 3.1, 6.8, 3.28, 1.55, 0.2, wallMat);
  box(scene, 6.6, 3.1, 0.15, 0, 1.55, 3.55, wallMat);
  box(scene, 6.6, 0.12, 6.8, 0, 3.12, 0.2, new THREE.MeshStandardMaterial({ color: 0xe8e0d2, roughness: 1 }));
  // Tiled backsplash behind the stove run.
  const splash = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.5),
    new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.35 }),
  );
  splash.position.set(-0.9, 1.65, -2.96);
  scene.add(splash);

  // Base cabinets + countertop along the back wall, stove in the middle.
  box(scene, 4.4, 0.86, 0.62, -0.9, 0.43, -2.66, cabinetMat, true);
  box(scene, 4.5, 0.05, 0.68, -0.9, 0.885, -2.66, counterMat, true);
  for (let i = 0; i < 5; i += 1) {
    const x = -2.75 + i * 0.92;
    box(scene, 0.8, 0.68, 0.03, x, 0.42, -2.34, new THREE.MeshStandardMaterial({ color: 0x363e44, roughness: 0.5 }));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), steelMat);
    knob.position.set(x + 0.3, 0.68, -2.31);
    scene.add(knob);
  }
  // Oven front + hob.
  box(scene, 0.86, 0.62, 0.04, -1.3, 0.42, -2.33, steelMat);
  box(scene, 0.7, 0.42, 0.02, -1.3, 0.42, -2.3, new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.15, metalness: 0.4 }));
  box(scene, 0.9, 0.03, 0.6, -1.3, 0.925, -2.66, blackMat);
  for (const [bx, bz] of [[-1.52, -2.82], [-1.08, -2.82], [-1.52, -2.5], [-1.08, -2.5]] as const) {
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.02, 20), blackMat);
    burner.position.set(bx, 0.95, bz);
    scene.add(burner);
  }
  for (let i = 0; i < 4; i += 1) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 14), blackMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(-1.58 + i * 0.19, 0.8, -2.31);
    scene.add(knob);
  }
  // Range hood.
  box(scene, 1.0, 0.08, 0.62, -1.3, 1.98, -2.66, steelMat, true);
  box(scene, 0.44, 1.0, 0.4, -1.3, 2.55, -2.8, steelMat);

  // The burning oil pan on the front-right burner. fireBase is the
  // centre of the oil surface inside the pan (pan top radius 0.21 m,
  // rim at y≈1.02): every flame, smoke and ember element originates
  // here and rises above the pan only — never beside the stove.
  const fireBase = new THREE.Vector3(-1.08, 1.022, -2.5);
  const pan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.17, 0.07, 28),
    new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.4, metalness: 0.7 }),
  );
  pan.position.set(fireBase.x, 0.985, fireBase.z);
  pan.castShadow = true;
  scene.add(pan);
  const oil = new THREE.Mesh(
    new THREE.CircleGeometry(0.19, 28),
    new THREE.MeshStandardMaterial({ color: 0x5a2c08, roughness: 0.15, emissive: 0x903c00, emissiveIntensity: 0.55 }),
  );
  oil.rotation.x = -Math.PI / 2;
  oil.position.set(fireBase.x, fireBase.y, fireBase.z);
  scene.add(oil);
  const panHandle = box(scene, 0.3, 0.025, 0.045, fireBase.x + 0.33, 1.0, fireBase.z, blackMat);
  panHandle.rotation.y = -0.35;
  // Saponification blanket that grows over the oil as mist lands effectively.
  const blanket = new THREE.Mesh(
    new THREE.CircleGeometry(0.2, 28),
    new THREE.MeshStandardMaterial({
      color: 0xf3ead2, roughness: 0.9, transparent: true, opacity: 0,
    }),
  );
  blanket.rotation.x = -Math.PI / 2;
  blanket.position.set(fireBase.x, fireBase.y + 0.008, fireBase.z);
  blanket.scale.setScalar(0.2);
  scene.add(blanket);

  // Kettle, bottles, coffee machine, fridge — set dressing.
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.2, 20), steelMat);
  kettle.position.set(-2.35, 1.01, -2.66);
  kettle.castShadow = true;
  scene.add(kettle);
  for (let i = 0; i < 3; i += 1) {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0x2c4a22, roughness: 0.2, metalness: 0.1 }),
    );
    bottle.position.set(-0.25 + i * 0.12, 1.06, -2.85);
    scene.add(bottle);
  }
  box(scene, 0.34, 0.42, 0.4, 0.75, 1.12, -2.7, steelMat, true);
  box(scene, 0.26, 0.16, 0.05, 0.75, 1.02, -2.48, blackMat);
  box(scene, 0.85, 1.95, 0.72, -2.8, 0.98, -1.55, steelMat, true);
  box(scene, 0.03, 0.7, 0.04, -2.4, 1.25, -1.35, blackMat);
  // Right-hand counter run.
  box(scene, 0.62, 0.86, 2.6, 2.9, 0.43, -1.7, cabinetMat, true);
  box(scene, 0.68, 0.05, 2.7, 2.9, 0.885, -1.7, counterMat, true);
  box(scene, 0.5, 0.34, 0.36, 2.9, 1.08, -2.55, blackMat, true); // microwave
  // Upper cabinets.
  box(scene, 1.7, 0.95, 0.38, -2.35, 2.35, -2.8, cabinetMat, true);
  box(scene, 1.1, 0.95, 0.38, 0.45, 2.35, -2.8, cabinetMat, true);

  // Exit door on the right wall + green running-man style sign.
  const door = box(scene, 0.06, 2.1, 0.95, 3.18, 1.05, 2.55, new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.7 }));
  door.receiveShadow = true;
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.3),
    new THREE.MeshBasicMaterial({ map: signTexture(["مخرج", "EXIT"], "#0d7a3e", "#ffffff") }),
  );
  exitSign.rotation.y = -Math.PI / 2;
  exitSign.position.set(3.18, 2.38, 2.55);
  scene.add(exitSign);

  // ── Wall-mounted wet-chemical extinguisher on its bracket, near the
  //    exit, sign above. Handle height ≈1.45 m. NEVER on the floor. ──
  const bracketPos = new THREE.Vector3(3.02, 1.45, 1.45);
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.4, metalness: 0.8 });
  box(scene, 0.05, 0.62, 0.3, 3.19, 1.12, 1.45, bracketMat); // wall plate
  box(scene, 0.24, 0.04, 0.26, 3.08, 0.84, 1.45, bracketMat); // bottom cradle shelf
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 10, 20, Math.PI), bracketMat);
  hook.position.set(3.06, 1.47, 1.45);
  hook.rotation.set(0, Math.PI / 2, Math.PI);
  scene.add(hook);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.012, 8, 28), bracketMat);
  strap.rotation.x = Math.PI / 2;
  strap.position.set(3.04, 1.18, 1.45);
  scene.add(strap);

  const wallExtinguisher = buildExtinguisher(1.15);
  wallExtinguisher.position.set(3.04, 0.86, 1.45);
  wallExtinguisher.rotation.y = -Math.PI / 2; // label faces into the room
  scene.add(wallExtinguisher);

  const extSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.52),
    new THREE.MeshBasicMaterial({
      map: signTexture(["طفاية", "كيميائية رطبة", "زيوت الطهي F/K", "FIRE EXTINGUISHER", "Wet Chemical F/K"], "#b4232a", "#ffffff"),
    }),
  );
  extSign.rotation.y = -Math.PI / 2;
  extSign.position.set(3.19, 2.05, 1.45);
  scene.add(extSign);

  // Gas isolation valve on the back wall, reachable from the side of
  // the stove without reaching over the flames.
  const valvePos = new THREE.Vector3(0.18, 1.32, -2.9);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.5, 12), steelMat);
  pipe.position.set(valvePos.x, 1.1, -2.94);
  scene.add(pipe);
  const valveWheel = new THREE.Group();
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.085, 0.016, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xd8a017, roughness: 0.45, metalness: 0.5 }),
  );
  valveWheel.add(wheel);
  for (let i = 0; i < 3; i += 1) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.018), wheel.material);
    spoke.rotation.z = (Math.PI / 3) * i;
    valveWheel.add(spoke);
  }
  valveWheel.position.copy(valvePos);
  scene.add(valveWheel);
  const valveSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.2),
    new THREE.MeshBasicMaterial({ map: signTexture(["محبس الغاز", "GAS VALVE"], "#8a6100", "#ffffff") }),
  );
  valveSign.position.set(valvePos.x, 1.58, -2.96);
  scene.add(valveSign);

  // Lighting: warm ceiling light + flickering fire light.
  scene.add(new THREE.AmbientLight(0xffe2c4, 0.55));
  const ceiling = new THREE.PointLight(0xfff1dd, 22, 12, 1.8);
  ceiling.position.set(0, 2.85, 0.4);
  ceiling.castShadow = true;
  ceiling.shadow.mapSize.set(1024, 1024);
  scene.add(ceiling);
  const fill = new THREE.DirectionalLight(0xcfd8e6, 0.35);
  fill.position.set(-3, 2.4, 3);
  scene.add(fill);
  const fireLight = new THREE.PointLight(0xff7a22, 30, 9, 1.7);
  // Centred directly above the pan so the glow reads as the pan fire.
  fireLight.position.set(fireBase.x, fireBase.y + 0.43, fireBase.z);
  scene.add(fireLight);

  // Flames: crossed shader planes billboarding around Y.
  const flameUniforms = { uTime: { value: 0 }, uIntensity: { value: 1 } };
  const flameGroup = new THREE.Group();
  const flameMat = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    uniforms: flameUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 3; i += 1) {
    // Plane width matches the pan diameter (0.42 m) so the shader body
    // (~92% of plane width at the base) stays inside the pan rim, and
    // the plane bottom sits exactly on the oil surface.
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.85), flameMat);
    plane.position.y = 0.425;
    plane.rotation.y = (Math.PI / 3) * i;
    flameGroup.add(plane);
  }
  flameGroup.position.set(fireBase.x, fireBase.y, fireBase.z);
  scene.add(flameGroup);

  const makePoints = (count: number, color: number, size: number, opacity: number, additive = false) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const material = new THREE.PointsMaterial({
      color, size, transparent: true, opacity, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    return points;
  };
  const smoke = makePoints(420, 0x4a423e, 0.13, 0.34);
  const embers = makePoints(260, 0xffa63d, 0.022, 0.95, true);
  // Fine wet-chemical mist (not a dry-powder cloud).
  const spray = makePoints(900, 0xf6efdc, 0.035, 0.55);
  spray.visible = false;

  // First-person viewmodel: extinguisher low in frame, nozzle rises
  // once the hose is grabbed.
  const viewmodel = buildExtinguisher(0.92);
  viewmodel.visible = false;
  const viewNozzle = viewmodel.getObjectByName("nozzle") ?? viewmodel;

  return {
    scene, fireLight, flameUniforms, flameGroup, smoke, embers, spray,
    blanket, wallExtinguisher, viewmodel, viewNozzle, valveWheel,
    fireBase, bracketPos, valvePos,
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
  joy: { x: number; y: number };
  hasExtinguisher: boolean;
  pinRemoved: boolean;
  hoseGrabbed: boolean;
  heatIsolated: boolean;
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
  deductionCount: number;
  aimEffective: boolean;
}

function freshGame(): GameState {
  return {
    started: false,
    finished: false,
    elapsed: 0,
    events: [],
    pos: new THREE.Vector3(0.4, 1.62, 2.7),
    yaw: 0.25,
    pitch: -0.04,
    keys: new Set(),
    joy: { x: 0, y: 0 },
    hasExtinguisher: false,
    pinRemoved: false,
    hoseGrabbed: false,
    heatIsolated: false,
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
    deductionCount: 0,
    aimEffective: false,
  };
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
  | "extinguisher_empty";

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
}

export function Simulator3D({
  scenarioCode = "KITCHEN_OIL_FIRE",
  mode = "assessment",
  onFinish,
}: Simulator3DProps) {
  const isAssessment = mode === "assessment";
  const { t, isAr } = useI18n();
  const room: Sim3dRoomConfig =
    getSim3dRoom(scenarioCode) ?? (getSim3dRoom("KITCHEN_OIL_FIRE") as Sim3dRoomConfig);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameState>(freshGame());
  const sceneRef = useRef<SceneRefs | null>(null);
  const applyQualityRef = useRef<((tier: QualityTier) => void) | null>(null);
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [outcome, setOutcome] = useState<Sim3dScoreOutcome | null>(null);
  const [qualitySetting, setQualitySetting] = useState<QualitySetting>("auto");
  const qualitySettingRef = useRef<QualitySetting>("auto");
  const [showRubric, setShowRubric] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishNotifiedRef = useRef(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [runId, setRunId] = useState(0);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  // Desktop FPS control: pointer lock hides the cursor and mouse
  // movement looks/aims. `isDesktop` = fine pointer (mouse) device.
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [lockFailed, setLockFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Wide-but-controlled FOV for peripheral awareness (fire, extinguisher,
  // alarm, exit): ~80° desktop landscape, ~75° mobile, slider 65-95°.
  const [fov, setFov] = useState(80);
  const fovRef = useRef(80);
  const fovTouchedRef = useRef(false);

  const say = useCallback((message: string) => {
    setHud((h) => ({ ...h, message }));
  }, []);

  const emit = useCallback(
    (type: Sim3dEvent["type"], extra: Partial<Sim3dEvent> = {}) => {
      const game = gameRef.current;
      game.events.push({ type, atSeconds: Math.round(game.elapsed * 10) / 10, ...extra });
      const scored = scoreSim3dEvents(game.events, { requiresHeatIsolation: true });
      const fresh = scored.deductions.slice(game.deductionCount);
      game.deductionCount = scored.deductions.length;
      setHud((h) => ({
        ...h,
        score: scored.score,
        lastDeduction: fresh.length
          ? `${fresh[fresh.length - 1].points} — ${isAr ? fresh[fresh.length - 1].reasonAr : fresh[fresh.length - 1].reasonEn}`
          : h.lastDeduction,
      }));
      return scored;
    },
    [isAr],
  );

  const finish = useCallback(
    (type: Simulator3DEndReason) => {
      const game = gameRef.current;
      if (game.finished) return;
      game.finished = true;
      game.squeezing = false;
      game.keys.clear();
      setConfirmEnd(false);
      if (document.pointerLockElement) document.exitPointerLock();
      const scored = emit(type);
      setOutcome(scored);
      setHud((h) => ({ ...h, finished: true, spraying: false, score: scored.score }));
      // Submit exactly once, whatever the ending (fire out, timeout,
      // empty, or End test). The runner posts the event log and the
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
    [emit, mode, room.scenarioCode],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const emitRef = useRef(emit);
  emitRef.current = emit;

  // ── Actions (all available; no hinting at the correct order) ──
  const liftExtinguisher = useCallback(() => {
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || game.hasExtinguisher) return;
    const dist = Math.hypot(game.pos.x - (refs?.bracketPos.x ?? 3), game.pos.z - (refs?.bracketPos.z ?? 1.45));
    if (dist > 1.6) {
      say(t("Go to the wall-mounted extinguisher by the exit and lift it off its bracket.", "توجّه للطفاية المعلّقة على الحامل قرب المخرج وارفعها عنه."));
      return;
    }
    game.hasExtinguisher = true;
    if (refs) {
      refs.wallExtinguisher.visible = false;
      refs.viewmodel.visible = true;
    }
    emit("extinguisher_lifted");
    say(t("Wet-chemical extinguisher lifted off the bracket.", "رفعت الطفاية الكيميائية الرطبة عن الحامل."));
    setHud((h) => ({ ...h, hasExtinguisher: true }));
  }, [emit, say, t]);

  const pullPin = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.finished || game.pinRemoved) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.pinRemoved = true;
    const pin = sceneRef.current?.viewmodel.getObjectByName("safety-pin");
    if (pin) pin.visible = false;
    emit("pin_removed");
    setHud((h) => ({ ...h, pinRemoved: true }));
  }, [emit, say, t]);

  const grabHose = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.finished || game.hoseGrabbed) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.hoseGrabbed = true;
    emit("hose_grabbed", { pinRemoved: game.pinRemoved });
    setHud((h) => ({ ...h, hoseGrabbed: true }));
  }, [emit, say, t]);

  const isolateHeat = useCallback(() => {
    const game = gameRef.current;
    const refs = sceneRef.current;
    if (!game.started || game.finished || game.heatIsolated) return;
    const dist = Math.hypot(game.pos.x - (refs?.valvePos.x ?? 0.18), game.pos.z - (refs?.valvePos.z ?? -2.9));
    if (dist > 1.8) {
      say(t("The gas isolation valve is on the wall beside the stove — reach it from the side, never over the flames.", "محبس عزل الغاز على الجدار بجانب الموقد — صِله من الجانب، ولا تمد يدك فوق اللهب أبدًا."));
      return;
    }
    game.heatIsolated = true;
    emit("heat_isolated");
    say(t("Gas isolated. Heat source off.", "تم عزل الغاز وإغلاق مصدر الحرارة."));
    setHud((h) => ({ ...h, heatIsolated: true }));
  }, [emit, say, t]);

  const squeezeStart = useCallback(() => {
    const game = gameRef.current;
    if (!game.started || game.finished || game.squeezing) return;
    if (!game.hasExtinguisher) {
      say(t("You are not holding the extinguisher yet.", "أنت لا تحمل الطفاية بعد."));
      return;
    }
    game.squeezing = true;
    emit("squeeze_attempt", { pinRemoved: game.pinRemoved, hoseGrabbed: game.hoseGrabbed });
    if (!game.pinRemoved) {
      say(t("Nothing comes out — the safety pin is still in.", "لا يخرج شيء — مسمار الأمان ما زال في مكانه."));
    }
  }, [emit, say, t]);

  const squeezeEnd = useCallback(() => {
    gameRef.current.squeezing = false;
  }, []);

  const startRun = useCallback(() => {
    const game = gameRef.current;
    game.started = true;
    setHud((h) => ({
      ...h,
      started: true,
      message: t(
        "Alarm raised. Locate the wall-mounted wet-chemical extinguisher by the exit.",
        "تم إطلاق الإنذار. حدّد موقع الطفاية الكيميائية الرطبة المعلّقة قرب المخرج.",
      ),
    }));
  }, [t]);

  // Staff preview only. In assessment mode this is a no-op even if
  // called programmatically — the trainee gets one attempt, and a
  // retry must be reopened by the trainer from the site.
  const restart = useCallback(() => {
    if (mode !== "preview") return;
    gameRef.current = freshGame();
    finishNotifiedRef.current = false;
    setConfirmEnd(false);
    setOutcome(null);
    setHud({ ...INITIAL_HUD, tier: hud.tier });
    setRunId((id) => id + 1);
  }, [hud.tier, mode]);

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

  // ── Three.js scene + game loop ──
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const game = gameRef.current;
    const refs = buildKitchen();
    sceneRef.current = refs;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;";

    if (!fovTouchedRef.current) {
      const mobile = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820;
      fovRef.current = mobile ? 75 : 80;
      setFov(fovRef.current);
    }
    const camera = new THREE.PerspectiveCamera(fovRef.current, 1, 0.05, 60);
    camera.rotation.order = "YXZ";
    refs.viewmodel.position.set(-0.36, -0.46, -0.66);
    refs.viewmodel.rotation.set(0.12, 0.35, 0.05);
    camera.add(refs.viewmodel);
    refs.scene.add(camera);

    // Auto quality: capable desktop (e.g. RTX-class) -> high; phones -> balanced/light.
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency ?? 4;
    let tier: QualityTier = coarse || window.innerWidth < 820 ? (cores <= 4 ? "light" : "balanced") : "high";
    const applyQuality = (next: QualityTier) => {
      tier = next;
      const q = QUALITY[next];
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      renderer.shadowMap.enabled = q.shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      refs.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.material) {
          (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
            m.needsUpdate = true;
          });
        }
      });
      setHud((h) => ({ ...h, tier: next }));
    };
    applyQualityRef.current = applyQuality;
    applyQuality(qualitySettingRef.current === "auto" ? tier : qualitySettingRef.current);

    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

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
      game.yaw -= e.movementX * 0.0022;
      game.pitch = THREE.MathUtils.clamp(game.pitch - e.movementY * 0.0022, -1.15, 1.15);
    };
    document.addEventListener("mousemove", onMouseMove);

    // Hold left mouse button to squeeze while pointer-locked. The click
    // that requests the lock fires before lock is acquired, so it never
    // triggers a squeeze.
    const onMouseDown = (e: MouseEvent) => {
      if (isLocked() && e.button === 0) squeezeStart();
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0 && game.squeezing) squeezeEnd();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", onMouseUp);

    // Drag to look (touch, and mouse fallback when not pointer-locked).
    let dragging: { id: number; x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && game.started && !game.finished && !isLocked()) {
        requestPointerLock();
      }
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (isLocked() || !dragging || dragging.id !== e.pointerId) return;
      game.yaw -= (e.clientX - dragging.x) * 0.0036;
      game.pitch = THREE.MathUtils.clamp(game.pitch - (e.clientY - dragging.y) * 0.0036, -1.15, 1.15);
      dragging.x = e.clientX;
      dragging.y = e.clientY;
    };
    const onPointerUp = () => {
      dragging = null;
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerUp);

    // Keyboard: use e.code (physical key position) so WASD works even
    // with an Arabic keyboard layout active, where e.key is not "w/a/s/d".
    const KEY_BY_CODE: Record<string, string> = {
      KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d", KeyE: "e",
      ArrowUp: "arrowup", ArrowDown: "arrowdown",
      ArrowLeft: "arrowleft", ArrowRight: "arrowright",
      Space: " ", Digit1: "1", Digit2: "2", Digit3: "3", Digit4: "4",
      Numpad1: "1", Numpad2: "2", Numpad3: "3", Numpad4: "4",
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
      const key = keyOf(e);
      if (
        game.started &&
        !game.finished &&
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)
      ) {
        e.preventDefault();
      }
      game.keys.add(key);
      if (e.repeat || !game.started || game.finished) return;
      if (key === "e") liftExtinguisher();
      else if (key === "1") pullPin();
      else if (key === "2") grabHose();
      else if (key === "3" || key === " ") squeezeStart();
      else if (key === "4") isolateHeat();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const key = keyOf(e);
      game.keys.delete(key);
      if (key === "3" || key === " ") squeezeEnd();
    };
    const onBlur = () => {
      game.keys.clear();
      squeezeEnd();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    // Particle seeds.
    const seed = (points: THREE.Points) => {
      const count = points.geometry.attributes.position.count;
      return Array.from({ length: count }, () => Math.random());
    };
    const smokeSeed = seed(refs.smoke);
    const emberSeed = seed(refs.embers);
    const spraySeed = seed(refs.spray);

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
          finishRef.current("timeout");
        }

        // Movement (keys + joystick), relative to facing.
        let mx = game.joy.x;
        let mz = game.joy.y;
        if (game.keys.has("w") || game.keys.has("arrowup")) mz -= 1;
        if (game.keys.has("s") || game.keys.has("arrowdown")) mz += 1;
        if (game.keys.has("a") || game.keys.has("arrowleft")) mx -= 1;
        if (game.keys.has("d") || game.keys.has("arrowright")) mx += 1;
        const len = Math.hypot(mx, mz);
        if (len > 0.01) {
          const speed = 2.15 * dt * Math.min(1, len);
          const sin = Math.sin(game.yaw);
          const cos = Math.cos(game.yaw);
          const prevX = game.pos.x;
          const prevZ = game.pos.z;
          // Forward (W, mz=-1) must move along the camera's facing
          // direction (-sin yaw, -cos yaw); right (D, mx=+1) along
          // (cos yaw, -sin yaw). mz is "backward-positive".
          game.pos.x += ((mx * cos + mz * sin) / (len || 1)) * speed * (len > 1 ? 1 : len);
          game.pos.z += ((mz * cos - mx * sin) / (len || 1)) * speed * (len > 1 ? 1 : len);
          game.pos.x = THREE.MathUtils.clamp(game.pos.x, -2.85, 2.9);
          game.pos.z = THREE.MathUtils.clamp(game.pos.z, -2.05, 3.15);
          const inCounter = game.pos.z < -2.02 && game.pos.x < 1.35;
          const inRightCounter = game.pos.x > 2.42 && game.pos.z < -0.25;
          const inFridge = game.pos.x < -2.28 && game.pos.z > -2.05 && game.pos.z < -1.05;
          if (inCounter || inRightCounter || inFridge) {
            game.pos.x = prevX;
            game.pos.z = prevZ;
          }
        }

        const distToFire = Math.hypot(game.pos.x - refs.fireBase.x, game.pos.z - refs.fireBase.z);
        // One aim system: the crosshair sits at the exact canvas centre,
        // so the aim ray is the camera's forward direction. Sync the
        // camera transform first so the ray matches what is on screen
        // this frame (not last frame's).
        camera.position.set(game.pos.x, game.pos.y, game.pos.z);
        camera.rotation.set(game.pitch, game.yaw, 0);
        camera.updateMatrixWorld();
        camera.getWorldDirection(aimDir);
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
        const baseCenter = refs.fireBase.clone().add(new THREE.Vector3(0, 0.08, 0));
        const topCenter = refs.fireBase.clone().add(new THREE.Vector3(0, 0.62, 0));
        const baseRayDist = rayDistTo(baseCenter);
        const baseRadius = Math.max(0.36, distToFire * 0.17);
        const aimingBase = baseRayDist < baseRadius;
        const aimingTop = !aimingBase && rayDistTo(topCenter) < Math.max(0.36, distToFire * 0.17);
        // Hit quality falls off toward the edge of the base target.
        const aimQuality = THREE.MathUtils.clamp(1 - baseRayDist / (baseRadius * 1.6), 0.35, 1);
        // Effective range: too-close is a scored warning (safeDistanceM),
        // not a hard zero — the agent still lands if the trainee is close.
        const inRange = distToFire <= 3.8 && distToFire >= 0.45;

        const discharging =
          game.squeezing && game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed && game.fill > 0;
        const effective = discharging && aimingBase && inRange;
        game.aimEffective =
          aimingBase && inRange && game.hasExtinguisher && game.pinRemoved && game.hoseGrabbed;

        if (discharging) {
          game.fill = Math.max(0, game.fill - dt * 3.4);
          if (game.fill <= 0 && game.intensity > 0.03) {
            finishRef.current("extinguisher_empty");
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
          game.intensity -= dt * 0.17 * aimQuality * sweepFactor;
          game.blanketAmt = Math.min(1, game.blanketAmt + dt * 0.24 * aimQuality * sweepFactor);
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
        } else if (game.intensity > 0.03 && game.intensity < 0.92) {
          // Flare-back if you stop early (slower once heat is isolated).
          const before = game.intensity;
          game.intensity = Math.min(0.92, game.intensity + dt * (game.heatIsolated ? 0.005 : 0.012));
          if (!game.flareWarned && game.intensity - before > 0 && game.blanketAmt > 0.15) {
            game.flareWarned = true;
            say(
              t("The fire is flaring back — keep sweeping the base until it is fully out.",
                "الحريق يشتعل من جديد — واصل تحريك الرش على القاعدة حتى ينطفئ تمامًا."),
            );
          }
        }

        if (distToFire < room.safeDistanceM && game.intensity > 0.05 && game.elapsed - game.lastTooCloseAt > 5) {
          game.lastTooCloseAt = game.elapsed;
          emitRef.current("too_close");
          say(t("Too close to the fire — step back to a safe distance.", "أنت قريب جدًا من النار — تراجع لمسافة آمنة."));
        }

        if (game.intensity <= 0.03) {
          game.intensity = 0;
          finishRef.current("fire_out");
        }

        refs.spray.visible = discharging;
        if (discharging) {
          refs.viewNozzle.getWorldPosition(nozzleWorld);
          // The stream converges on the point under the crosshair: the
          // target is on the camera-centre ray, at the pan's distance
          // when aiming at the fire, else at full throw. (Previously
          // particles flew parallel from the offset nozzle with a heavy
          // gravity drop, so the visible stream landed left/below the +.)
          const throwDist = aimingBase || aimingTop
            ? THREE.MathUtils.clamp(camera.position.distanceTo(baseCenter), 0.6, 3.6)
            : 3.4;
          const targetX = camera.position.x + aimDir.x * throwDist;
          const targetY = camera.position.y + aimDir.y * throwDist;
          const targetZ = camera.position.z + aimDir.z * throwDist;
          const pos = refs.spray.geometry.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < pos.count; i += 1) {
            const phase = (spraySeed[i] + tNow * 1.9) % 1;
            const spread = 0.015 + phase * 0.13;
            const a = spraySeed[(i * 7) % pos.count] * Math.PI * 2;
            const px = nozzleWorld.x + (targetX - nozzleWorld.x) * phase + Math.cos(a) * spread * (spraySeed[i] - 0.5);
            const py = nozzleWorld.y + (targetY - nozzleWorld.y) * phase + Math.sin(a) * spread * 0.6 - phase * phase * 0.07;
            const pz = nozzleWorld.z + (targetZ - nozzleWorld.z) * phase + Math.sin(a) * spread * (spraySeed[(i * 3) % pos.count] - 0.5);
            pos.setXYZ(i, px, Math.max(0.05, py), pz);
          }
          pos.needsUpdate = true;
          const q = QUALITY[tier];
          refs.spray.geometry.setDrawRange(0, Math.floor(pos.count * q.particles));
        }

        hudTimer += dt;
        if (hudTimer > 0.15) {
          hudTimer = 0;
          setHud((h) => ({
            ...h,
            elapsed: game.elapsed,
            fill: Math.round(game.fill),
            fireIntensity: game.intensity,
            spraying: discharging,
            aimEffective: game.aimEffective,
            nearBracket:
              Math.hypot(game.pos.x - refs.bracketPos.x, game.pos.z - refs.bracketPos.z) < 1.6,
            nearValve:
              Math.hypot(game.pos.x - refs.valvePos.x, game.pos.z - refs.valvePos.z) < 1.8,
          }));
        }
      }

      // Camera + viewmodel.
      const bob = game.started && !game.finished ? Math.sin(tNow * 7) * 0.008 : 0;
      camera.position.set(game.pos.x, game.pos.y + bob, game.pos.z);
      camera.rotation.set(game.pitch, game.yaw, 0);
      // Slightly narrow FOV while aiming/discharging for precision, then restore.
      const aimingNow = game.squeezing && game.hoseGrabbed && game.pinRemoved;
      const targetFov = fovRef.current - (aimingNow ? 8 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
        camera.updateProjectionMatrix();
      }
      if (refs.viewmodel.visible) {
        const targetX = game.hoseGrabbed ? -0.3 : -0.36;
        refs.viewmodel.position.x += (targetX - refs.viewmodel.position.x) * 0.08;
        refs.viewmodel.position.y = -0.46 + Math.sin(tNow * 1.7) * 0.006;
        const lever = refs.viewmodel.getObjectByName("squeeze-lever");
        if (lever) lever.rotation.z = game.squeezing && game.pinRemoved ? 0.02 : 0.22;
      }
      if (game.heatIsolated) refs.valveWheel.rotation.z += dt * 2.2;

      // Fire visuals.
      refs.flameUniforms.uTime.value = tNow;
      refs.flameUniforms.uIntensity.value = game.intensity;
      refs.flameGroup.visible = game.intensity > 0.01;
      // Shrink mostly in height as the fire dies; width never exceeds
      // the pan diameter (scale 1 = 0.44 m plane over the 0.42 m pan).
      const flameWidth = 0.72 + game.intensity * 0.28;
      refs.flameGroup.scale.set(flameWidth, 0.35 + game.intensity * 0.65, flameWidth);
      refs.flameGroup.rotation.y = Math.atan2(camera.position.x - refs.fireBase.x, camera.position.z - refs.fireBase.z);
      refs.fireLight.intensity = game.intensity * (26 + Math.sin(tNow * 11) * 5 + Math.sin(tNow * 23.7) * 4);
      const blanketMat = refs.blanket.material as THREE.MeshStandardMaterial;
      blanketMat.opacity = game.blanketAmt * 0.92;
      // Blanket radius caps at 0.19 m — the oil surface, inside the rim.
      refs.blanket.scale.setScalar(0.2 + game.blanketAmt * 0.75);

      const updateRising = (points: THREE.Points, seeds: number[], speed: number, spread: number, top: number) => {
        const pos = points.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i += 1) {
          const phase = (seeds[i] + tNow * speed * (0.6 + seeds[(i * 5) % pos.count])) % 1;
          // Spawn inside the pan (offset ≤ ~0.07 m from its centre) and
          // widen only as the plume rises above the stove.
          pos.setXYZ(
            i,
            refs.fireBase.x + (seeds[(i * 3) % pos.count] - 0.5) * spread * (0.35 + phase),
            refs.fireBase.y + 0.03 + phase * top,
            refs.fireBase.z + (seeds[(i * 11) % pos.count] - 0.5) * spread * (0.35 + phase),
          );
        }
        pos.needsUpdate = true;
        const q = QUALITY[tier];
        points.geometry.setDrawRange(0, Math.floor(pos.count * q.particles * Math.max(0.08, game.intensity)));
        points.visible = game.intensity > 0.02;
      };
      updateRising(refs.smoke, smokeSeed, 0.16, 0.38, 1.55);
      updateRising(refs.embers, emberSeed, 0.5, 0.26, 0.85);

      renderer.render(refs.scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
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

  const onJoystick = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const dy = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const len = Math.hypot(dx, dy);
    const scale = len > 1 ? 1 / len : 1;
    gameRef.current.joy = { x: dx * scale, y: dy * scale };
    setJoyKnob({ x: dx * scale * 34, y: dy * scale * 34 });
  };
  const endJoystick = () => {
    gameRef.current.joy = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  const actionButton =
    "pointer-events-auto flex min-h-12 items-center gap-2 rounded-xl bg-black/70 px-3 py-2 text-sm font-bold text-white backdrop-blur transition hover:bg-black/85 active:scale-[0.98] border border-white/20";

  return (
    <div className="relative h-[calc(100dvh-8.5rem)] min-h-[560px] w-full select-none overflow-hidden rounded-2xl bg-black shadow-xl">
      <div ref={mountRef} className="absolute inset-0" />

      {/* Crosshair */}
      {hud.started && !hud.finished && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          {/* Turns green when the + is on the base of the fire in range,
              so the trainee can see the aim point is registering. */}
          <div
            className={cn(
              "h-5 w-5 rounded-full border-2 transition-colors",
              hud.aimEffective ? "border-emerald-300" : "border-white/70",
            )}
          />
          <div
            className={cn(
              "absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors",
              hud.aimEffective ? "bg-emerald-300" : "bg-white",
            )}
          />
        </div>
      )}

      {/* Desktop: click to capture the mouse (pointer lock). Esc releases
          it, then HUD buttons (incl. the end button) are clickable again. */}
      {hud.started && !hud.finished && isDesktop && !pointerLocked && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
          <button
            type="button"
            onClick={requestPointerLock}
            className="pointer-events-auto flex max-w-md flex-col items-center gap-1.5 rounded-2xl border border-white/25 bg-black/75 px-6 py-4 text-center text-white shadow-2xl backdrop-blur transition hover:bg-black/85"
          >
            <MousePointer2 className="h-7 w-7" />
            <span className="text-lg font-extrabold">
              {t("Click to control", "انقر للتحكم")}
            </span>
            <span className="text-sm leading-6 text-white/85">
              {lockFailed
                ? t(
                    "Mouse capture was blocked — click again, or drag to look and use WASD to walk.",
                    "تعذّر التقاط الفأرة — انقر مرة أخرى، أو اسحب للنظر واستخدم WASD للمشي.",
                  )
                : t(
                    "The cursor will hide: move the mouse to look/aim, WASD to walk. Press Esc to release the mouse.",
                    "سيختفي المؤشر: حرّك الفأرة للنظر والتوجيه، وامشِ بـWASD. اضغط Esc لتحرير الفأرة.",
                  )}
            </span>
          </button>
        </div>
      )}
      {hud.started && !hud.finished && isDesktop && pointerLocked && (
        <p className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white/85 backdrop-blur">
          {t(
            "WASD walk • E lift • 1 pin • 2 hose • 4 gas valve • hold Space / left mouse to spray • Esc releases mouse",
            "WASD للمشي • E للرفع • 1 للمسمار • 2 للخرطوم • 4 لمحبس الغاز • اضغط مطولًا Space أو زر الفأرة الأيسر للرش • Esc لتحرير الفأرة",
          )}
        </p>
      )}

      {/* Trainer panel */}
      <div className="absolute start-3 top-3 z-20 w-60 max-w-[72vw] rounded-xl border border-white/15 bg-black/72 p-3 text-white backdrop-blur">
        <button
          type="button"
          onClick={() => setPanelOpen((open) => !open)}
          className="flex w-full items-center justify-between text-sm font-extrabold"
        >
          <span className="flex items-center gap-2">
            <Gauge className="h-4 w-4" /> {t("Trainer panel", "لوحة المدرب")}
          </span>
          <span className="text-xs opacity-70">{panelOpen ? "−" : "+"}</span>
        </button>
        {panelOpen && (
          <dl className="mt-2 space-y-1.5 text-[13px]">
            <div className="flex justify-between gap-2">
              <dt className="opacity-75">{t("Scenario status", "حالة السيناريو")}</dt>
              <dd className="font-bold">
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
                <dt className="opacity-75">{t("Extinguisher fill", "نسبة امتلاء الطفاية")}</dt>
                <dd className="font-bold" dir="ltr">{hud.fill}%</dd>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded bg-white/20">
                <div
                  className={cn("h-full transition-all", hud.fill > 30 ? "bg-emerald-400" : "bg-red-400")}
                  style={{ width: `${hud.fill}%` }}
                />
              </div>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="opacity-75">{t("Scenario time", "وقت السيناريو")}</dt>
              <dd className="font-bold" dir="ltr">{formatTime(room.scenarioSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="flex items-center gap-1 opacity-75">
                <Clock className="h-3.5 w-3.5" /> {t("Elapsed", "الوقت المنقضي")}
              </dt>
              <dd className="font-bold" dir="ltr">{formatTime(hud.elapsed)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="opacity-75">{t("Current score", "الدرجة الحالية")}</dt>
              <dd className={cn("font-extrabold", hud.score >= 70 ? "text-emerald-300" : "text-red-300")} dir="ltr">
                {hud.score} / 100
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="opacity-75">{t("Heat/gas isolated", "عزل الحرارة/الغاز")}</dt>
              <dd className="font-bold">{hud.heatIsolated ? t("Yes", "تم") : t("No", "لا")}</dd>
            </div>
          </dl>
        )}
        {hud.started && !hud.finished && (
          <button
            type="button"
            onClick={() => (isAssessment ? setConfirmEnd(true) : finish("ended_early"))}
            className="mt-3 w-full rounded-lg border border-red-300/50 bg-red-500/20 px-3 py-2 text-sm font-bold text-red-100 hover:bg-red-500/35"
          >
            {isAssessment ? t("End test", "إنهاء الاختبار") : t("End preview", "إنهاء المعاينة")}
          </button>
        )}
      </div>

      {/* Quality selector */}
      <div className="absolute end-3 top-3 z-20 flex items-center gap-1 rounded-xl border border-white/15 bg-black/72 p-1.5 text-white backdrop-blur">
        <span className="hidden px-1 text-xs font-bold sm:block">{t("Graphics", "الجودة")}</span>
        {(["auto", "high", "balanced", "light"] as QualitySetting[]).map((setting) => (
          <button
            key={setting}
            type="button"
            onClick={() => changeQuality(setting)}
            className={cn(
              "rounded-lg px-2 py-1 text-xs font-bold",
              qualitySetting === setting ? "bg-white text-black" : "text-white/80 hover:bg-white/15",
            )}
          >
            {setting === "auto"
              ? `${t("Auto", "تلقائي")} (${t(QUALITY[hud.tier].labelEn, QUALITY[hud.tier].labelAr)})`
              : t(QUALITY[setting].labelEn, QUALITY[setting].labelAr)}
          </button>
        ))}
        <label className="hidden items-center gap-1 px-1 text-xs font-bold md:flex" title={t("Field of view", "زاوية الرؤية")}>
          FOV
          <input
            type="range"
            min={65}
            max={95}
            step={1}
            value={fov}
            onChange={(e) => {
              const value = Number(e.target.value);
              fovTouchedRef.current = true;
              fovRef.current = value;
              setFov(value);
            }}
            className="w-20 accent-white"
            aria-label={t("Field of view", "زاوية الرؤية")}
          />
          <span dir="ltr">{fov}°</span>
        </label>
        <button
          type="button"
          onClick={() => setShowRubric(true)}
          className="rounded-lg px-2 py-1 text-xs font-bold text-white/80 hover:bg-white/15"
          aria-label={t("How scoring works", "طريقة احتساب الدرجات")}
        >
          <Info className="h-4 w-4" />
        </button>
      </div>

      {/* Message + last deduction */}
      <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-1 px-4 text-center sm:bottom-32">
        {hud.lastDeduction && hud.started && !hud.finished && (
          <p className="rounded-full bg-red-600/90 px-3 py-1 text-sm font-extrabold text-white">
            {hud.lastDeduction}
          </p>
        )}
        {hud.message && hud.started && !hud.finished && (
          <p className="max-w-xl rounded-full bg-black/70 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur">
            {hud.message}
          </p>
        )}
      </div>

      {/* Joystick (touch devices only — desktop uses WASD + pointer lock) */}
      {hud.started && !hud.finished && !isDesktop && (
        <div
          className="absolute bottom-5 start-5 z-20 flex h-28 w-28 touch-none items-center justify-center rounded-full border border-white/25 bg-white/10 backdrop-blur"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onJoystick(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons > 0) onJoystick(e);
          }}
          onPointerUp={endJoystick}
          onPointerCancel={endJoystick}
          aria-label={t("Move joystick", "عصا التحكم بالحركة")}
        >
          <Move className="absolute h-5 w-5 text-white/50" />
          <div
            className="h-12 w-12 rounded-full bg-white/35 shadow"
            style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
          />
        </div>
      )}

      {/* Action buttons — all available, correct order not hinted */}
      {hud.started && !hud.finished && (
        <div className="absolute bottom-5 end-3 z-20 grid w-52 max-w-[58vw] grid-cols-1 gap-2">
          <button type="button" className={actionButton} onClick={liftExtinguisher}>
            <Hand className="h-4 w-4 shrink-0" />
            {t("Lift extinguisher off bracket", "رفع الطفاية عن الحامل")}
            <kbd className="ms-auto hidden rounded bg-white/20 px-1 text-[11px] sm:block">E</kbd>
          </button>
          <button type="button" className={actionButton} onClick={pullPin}>
            {t("Pull safety pin", "سحب مسمار الأمان")}
            <kbd className="ms-auto hidden rounded bg-white/20 px-1 text-[11px] sm:block">1</kbd>
          </button>
          <button type="button" className={actionButton} onClick={grabHose}>
            {t("Grab hose & aim", "مسك الخرطوم والتوجيه")}
            <kbd className="ms-auto hidden rounded bg-white/20 px-1 text-[11px] sm:block">2</kbd>
          </button>
          <button type="button" className={actionButton} onClick={isolateHeat}>
            {t("Isolate gas / heat", "إغلاق الغاز / مصدر الحرارة")}
            <kbd className="ms-auto hidden rounded bg-white/20 px-1 text-[11px] sm:block">4</kbd>
          </button>
          <button
            type="button"
            className={cn(actionButton, "min-h-14 justify-center bg-red-700/85 text-base hover:bg-red-600/90")}
            onPointerDown={(e) => {
              e.preventDefault();
              squeezeStart();
            }}
            onPointerUp={squeezeEnd}
            onPointerLeave={squeezeEnd}
            onPointerCancel={squeezeEnd}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Flame className="h-5 w-5 shrink-0" />
            {t("Hold to squeeze & spray", "اضغط مطولًا للرش")}
            <kbd className="hidden rounded bg-white/20 px-1 text-[11px] sm:block">Space</kbd>
          </button>
        </div>
      )}

      {/* Intro overlay */}
      {!hud.started && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-burgundy-deep shadow-2xl">
            <h2 className="flex items-center gap-2 text-xl font-extrabold">
              <Flame className="h-6 w-6 text-ember" />
              {t(room.title.en, room.title.ar)}
            </h2>
            <p className="mt-2 text-sm leading-6">{t(room.learningObjective.en, room.learningObjective.ar)}</p>
            <div className="mt-3 rounded-xl bg-burgundy-pale p-3 text-sm leading-6">
              <p className="font-extrabold">
                {t("Wet-chemical extinguisher — cooking-oil fires (Class F/K), wall-mounted by the exit.",
                  "طفاية كيميائية رطبة — حرائق زيوت الطهي (Class F/K)، معلّقة على الحامل قرب المخرج.")}
              </p>
              <ul className="mt-1 list-inside list-disc">
                {room.preSteps.map((step) => (
                  <li key={step.en}>{t(step.en, step.ar)}</li>
                ))}
              </ul>
            </div>
            {isAssessment ? (
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold leading-6 text-amber-900">
                <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />
                {t(
                  "You have one attempt only. Ending the test submits your result, and there is no retry.",
                  "لديك محاولة واحدة فقط. إنهاء الاختبار يُرسل نتيجتك، ولا توجد إعادة.",
                )}
              </p>
            ) : (
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm font-bold leading-6 text-sky-900">
                <Info className="mt-1 h-4 w-4 shrink-0" />
                {t(
                  "Staff preview — restart is allowed here for testing and no result is recorded. Trainees get one attempt with no retry.",
                  "معاينة للموظفين — الإعادة متاحة هنا للتجربة ولا تُحفظ أي نتيجة. المتدرب له محاولة واحدة دون إعادة.",
                )}
              </p>
            )}
            <p className="mt-3 flex items-start gap-2 text-sm leading-6">
              <MousePointer2 className="mt-1 h-4 w-4 shrink-0" />
              {t(
                "Computer: click the scene to capture the mouse (cursor hides), move the mouse to look/aim, WASD/arrows to walk, E lift extinguisher, 1 pin, 2 hose, 4 gas valve, hold Space or the left mouse button to spray. Press Esc to release the mouse — then the on-screen buttons, including the end button, are clickable again. Phone: joystick to walk, drag to look, on-screen buttons.",
                "الكمبيوتر: انقر على المشهد لالتقاط الفأرة (يختفي المؤشر)، حرّك الفأرة للنظر والتوجيه، وامشِ بـWASD أو الأسهم، E لرفع الطفاية، 1 للمسمار، 2 للخرطوم، 4 لمحبس الغاز، واضغط مطولًا على المسافة أو زر الفأرة الأيسر للرش. اضغط Esc لتحرير الفأرة — عندها تعود أزرار الشاشة قابلة للنقر، ومنها زر الإنهاء. الجوال: عصا التحكم للحركة، اسحب للنظر، والأزرار على الشاشة.",
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={startRun}
                className="min-h-12 flex-1 rounded-xl bg-ember px-5 text-base font-extrabold text-white hover:brightness-110"
              >
                {isAssessment ? t("Start test", "بدء الاختبار") : t("Start preview", "بدء المعاينة")}
              </button>
              <button
                type="button"
                onClick={() => setShowRubric(true)}
                className="min-h-12 rounded-xl border border-line px-4 font-bold hover:bg-burgundy-pale"
              >
                {t("How scoring works", "طريقة احتساب الدرجات")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Result overlay */}
      {hud.finished && outcome && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-burgundy-deep shadow-2xl">
            <h2 className="flex items-center gap-2 text-xl font-extrabold">
              {outcome.passed ? (
                <CheckCircle2 className="h-7 w-7 text-mint" />
              ) : (
                <XCircle className="h-7 w-7 text-rose" />
              )}
              {outcome.passed ? t("Passed", "ناجح") : t("Failed", "راسب")} — {outcome.score}/100
            </h2>
            <p className="mt-1 text-sm">
              {outcome.fireOut
                ? t("Fire extinguished", "تم إطفاء الحريق")
                : t("Fire not extinguished", "لم يُطفأ الحريق")}
              {" • "}
              {t("Time", "الوقت")}: <span dir="ltr">{formatTime(outcome.durationSeconds ?? hud.elapsed)}</span>
              {" • "}
              {t("Extinguisher remaining", "المتبقي في الطفاية")}: {hud.fill}%
            </p>
            {(isAr ? outcome.failReasonsAr : outcome.failReasonsEn).map((reason) => (
              <p key={reason} className="mt-2 flex items-start gap-2 rounded-lg bg-rose/10 p-2 text-sm font-semibold text-rose">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {reason}
              </p>
            ))}
            <h3 className="mt-4 font-extrabold">{t("Score breakdown", "تفصيل الدرجة")}</h3>
            <ul className="mt-1 space-y-1 text-sm">
              <li className="flex justify-between border-b border-line-soft py-1">
                <span>{t("Starting score", "الدرجة الابتدائية")}</span>
                <b dir="ltr">100</b>
              </li>
              {outcome.deductions.map((d, i) => (
                <li key={`${d.code}-${i}`} className="flex justify-between gap-3 border-b border-line-soft py-1">
                  <span>
                    {t(d.reasonEn, d.reasonAr)}{" "}
                    <span className="opacity-60" dir="ltr">({formatTime(d.atSeconds)})</span>
                  </span>
                  <b className="text-rose" dir="ltr">{d.points}</b>
                </li>
              ))}
              {outcome.deductions.length === 0 && (
                <li className="py-1 text-mint">{t("No deductions — clean run.", "لا خصومات — أداء نظيف.")}</li>
              )}
              <li className="flex justify-between py-1 text-base font-extrabold">
                <span>{t("Final score", "الدرجة النهائية")}</span>
                <span dir="ltr">{outcome.score} / 100</span>
              </li>
            </ul>
            {isAssessment && (
              <p className="mt-4 rounded-xl bg-burgundy-pale p-3 text-sm font-bold leading-6">
                {t(
                  "Your result has been recorded. This was your one attempt.",
                  "تم تسجيل نتيجتك. هذه كانت محاولتك الوحيدة.",
                )}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {!isAssessment && (
                <button
                  type="button"
                  onClick={restart}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-ember px-5 font-extrabold text-white hover:brightness-110"
                >
                  <RotateCcw className="h-5 w-5" /> {t("Restart preview", "إعادة للمعاينة")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRubric(true)}
                className="min-h-12 rounded-xl border border-line px-4 font-bold hover:bg-burgundy-pale"
              >
                {t("How scoring works", "طريقة احتساب الدرجات")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End-test confirmation — assessment only, no way back after. */}
      {confirmEnd && isAssessment && hud.started && !hud.finished && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white p-5 text-burgundy-deep shadow-2xl"
          >
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <AlertTriangle className="h-6 w-6 text-amber-600" />
              {t("End the test now? You cannot retry.", "إنهاء الاختبار الآن؟ لن تتمكن من الإعادة.")}
            </h2>
            <p className="mt-2 text-sm leading-6">
              {t(
                "Your result will be submitted as it stands. The timer keeps running until you confirm.",
                "ستُرسل نتيجتك كما هي الآن. الوقت مستمر حتى تؤكد الإنهاء.",
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConfirmEnd(false)}
                className="min-h-12 flex-1 rounded-xl border border-line px-4 font-extrabold hover:bg-burgundy-pale"
              >
                {t("Cancel — keep going", "إلغاء — أكمل الاختبار")}
              </button>
              <button
                type="button"
                onClick={() => finish("ended_early")}
                className="min-h-12 flex-1 rounded-xl bg-red-700 px-4 font-extrabold text-white hover:bg-red-600"
              >
                {t("End test", "إنهاء الاختبار")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rubric overlay */}
      {showRubric && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-burgundy-deep shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">{t("How scoring works", "طريقة احتساب الدرجات")}</h2>
              <button
                type="button"
                onClick={() => setShowRubric(false)}
                className="rounded-lg p-1 hover:bg-burgundy-pale"
                aria-label={t("Close", "إغلاق")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm">
              {t(
                "Start at 100. Pass requires the fire fully out within 03:00 and a score of at least 70. Time is reported, with no speed bonus.",
                "تبدأ من 100. النجاح يشترط إطفاء الحريق كاملًا خلال 03:00 ودرجة لا تقل عن 70. الوقت يُعرض في النتيجة دون درجات إضافية للسرعة.",
              )}
            </p>
            <ul className="mt-3 space-y-1 text-sm">
              {SIM3D_RUBRIC.map((row) => (
                <li key={row.code} className="flex justify-between gap-3 border-b border-line-soft py-1.5">
                  <span>
                    {t(row.reasonEn, row.reasonAr)}
                    {row.cap < row.points && (
                      <span className="opacity-60">
                        {" "}
                        ({t(`cap ${row.cap}`, `بحد أقصى ${row.cap}`)})
                      </span>
                    )}
                  </span>
                  <b className="text-rose" dir="ltr">{row.points}</b>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 font-extrabold text-rose">{t("Critical errors — immediate fail", "أخطاء حرجة — رسوب فوري")}</h3>
            <ul className="mt-1 list-inside list-disc text-sm leading-6">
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
