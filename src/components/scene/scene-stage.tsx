"use client";

import { useId, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Procedural scene art. Every preset is drawn from scratch (no stock assets),
 * so each scenario depicts its own real environment: a substation transformer,
 * a timber workshop, a fuel yard, a commercial kitchen, a warehouse aisle,
 * a switchgear room, a plant equipment room or a defensive-driving road.
 *
 * The layers are intentionally photographic-ish: dusk gradients, rim light,
 * perspective floors, grime and grain — then animated flame/smoke overlays sit
 * on top of the exact fire origin of that scene.
 */

type Spot = { left: number; bottom: number; w: number; h?: number; delay?: number };

const FX: Record<string, { flames: Spot[]; smoke: Spot[] }> = {
  TRANSFORMER: {
    flames: [
      { left: 33, bottom: 52, w: 7, h: 13 },
      { left: 41, bottom: 55, w: 9, h: 17, delay: -0.5 },
      { left: 50, bottom: 53, w: 8, h: 15, delay: -1.1 },
      { left: 57, bottom: 51, w: 6, h: 11, delay: -0.8 },
      { left: 46, bottom: 57, w: 5, h: 9, delay: -0.2 },
    ],
    smoke: [
      { left: 40, bottom: 62, w: 34 },
      { left: 52, bottom: 70, w: 30 },
      { left: 30, bottom: 68, w: 26 },
    ],
  },
  WOODEN_ROOM: {
    flames: [
      { left: 62, bottom: 33, w: 6, h: 14 },
      { left: 68, bottom: 30, w: 8, h: 18, delay: -0.6 },
      { left: 74, bottom: 34, w: 6, h: 12, delay: -1.2 },
      { left: 57, bottom: 27, w: 5, h: 9, delay: -0.3 },
    ],
    smoke: [
      { left: 56, bottom: 55, w: 30 },
      { left: 70, bottom: 62, w: 28 },
      { left: 40, bottom: 70, w: 34 },
    ],
  },
  GASOLINE: {
    flames: [
      { left: 36, bottom: 8, w: 9, h: 12 },
      { left: 44, bottom: 6, w: 11, h: 15, delay: -0.4 },
      { left: 53, bottom: 9, w: 9, h: 11, delay: -0.9 },
      { left: 60, bottom: 7, w: 7, h: 10, delay: -1.3 },
    ],
    smoke: [
      { left: 34, bottom: 22, w: 30 },
      { left: 50, bottom: 34, w: 34 },
      { left: 62, bottom: 30, w: 26 },
    ],
  },
  KITCHEN: {
    flames: [
      { left: 58, bottom: 24, w: 7, h: 15 },
      { left: 64, bottom: 22, w: 8, h: 19, delay: -0.5 },
      { left: 70, bottom: 25, w: 6, h: 13, delay: -1 },
      { left: 54, bottom: 21, w: 4, h: 9, delay: -0.2 },
    ],
    smoke: [
      { left: 58, bottom: 44, w: 26 },
      { left: 66, bottom: 54, w: 30 },
    ],
  },
  WAREHOUSE: {
    flames: [
      { left: 30, bottom: 34, w: 8, h: 16 },
      { left: 37, bottom: 31, w: 10, h: 21, delay: -0.6 },
      { left: 44, bottom: 35, w: 8, h: 15, delay: -1.1 },
      { left: 50, bottom: 38, w: 6, h: 10, delay: -0.4 },
    ],
    smoke: [
      { left: 22, bottom: 56, w: 36 },
      { left: 36, bottom: 66, w: 40 },
      { left: 54, bottom: 72, w: 34 },
    ],
  },
  ELECTRICAL_PANEL: {
    flames: [
      { left: 45, bottom: 40, w: 6, h: 12 },
      { left: 50, bottom: 42, w: 7, h: 15, delay: -0.5 },
      { left: 55, bottom: 41, w: 5, h: 11, delay: -1 },
    ],
    smoke: [
      { left: 42, bottom: 54, w: 28 },
      { left: 52, bottom: 60, w: 30 },
    ],
  },
  INDUSTRIAL: {
    flames: [
      { left: 42, bottom: 30, w: 6, h: 13 },
      { left: 48, bottom: 28, w: 8, h: 17, delay: -0.6 },
      { left: 54, bottom: 31, w: 6, h: 12, delay: -1.1 },
      { left: 39, bottom: 26, w: 4, h: 8, delay: -0.3 },
    ],
    smoke: [
      { left: 40, bottom: 46, w: 30 },
      { left: 50, bottom: 58, w: 32 },
    ],
  },
};

function Grain({ p, opacity = 0.35 }: { p: string; opacity?: number }) {
  return (
    <>
      <filter id={`${p}-grain`} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncA type="linear" slope="0.55" intercept="0" />
        </feComponentTransfer>
      </filter>
      <rect width="1200" height="675" filter={`url(#${p}-grain)`} opacity={opacity} style={{ mixBlendMode: "overlay" }} />
    </>
  );
}

function Transformer({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a1730" />
          <stop offset="0.45" stopColor="#1a2a48" />
          <stop offset="0.72" stopColor="#5d3a3f" />
          <stop offset="0.86" stopColor="#8a4a2c" />
          <stop offset="1" stopColor="#160f14" />
        </linearGradient>
        <linearGradient id={`${p}-ground`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b342f" />
          <stop offset="0.5" stopColor="#241f1e" />
          <stop offset="1" stopColor="#0d0c0e" />
        </linearGradient>
        <linearGradient id={`${p}-steel`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4c5a6d" />
          <stop offset="0.45" stopColor="#2b3646" />
          <stop offset="1" stopColor="#141b26" />
        </linearGradient>
        <linearGradient id={`${p}-fin`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1a222e" />
          <stop offset="0.5" stopColor="#3d4a5c" />
          <stop offset="1" stopColor="#151b24" />
        </linearGradient>
        <linearGradient id={`${p}-porcelain`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8a5b3a" />
          <stop offset="0.45" stopColor="#c88a5c" />
          <stop offset="1" stopColor="#5a3826" />
        </linearGradient>
        <radialGradient id={`${p}-glow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ff8a3c" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff8a3c" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-sky)`} />
      <circle cx="880" cy="470" r="330" fill={`url(#${p}-glow)`} />

      {/* distant plant + treeline */}
      <path d="M0 430 L60 400 L130 420 L200 392 L270 418 L340 404 L420 424 L520 396 L610 420 L700 400 L800 426 L900 402 L1010 424 L1100 406 L1200 424 L1200 470 L0 470 Z" fill="#101a2b" opacity="0.85" />
      <g fill="#0d1524" opacity="0.9">
        <rect x="120" y="352" width="16" height="80" />
        <rect x="180" y="330" width="10" height="102" />
        <rect x="1010" y="342" width="14" height="90" />
        <rect x="1060" y="366" width="8" height="66" />
      </g>

      {/* chain-link fence */}
      <g stroke="#8ea0bd" strokeWidth="1" opacity="0.32">
        <line x1="0" y1="468" x2="1200" y2="468" />
        <line x1="0" y1="516" x2="1200" y2="516" />
        <line x1="0" y1="560" x2="1200" y2="560" />
        {Array.from({ length: 25 }).map((_, i) => (
          <line key={i} x1={i * 50} y1="462" x2={i * 50 - 16} y2="566" />
        ))}
        {Array.from({ length: 25 }).map((_, i) => (
          <line key={`b${i}`} x1={i * 50} y1="462" x2={i * 50 + 16} y2="566" />
        ))}
        <line x1="60" y1="440" x2="60" y2="600" strokeWidth="4" stroke="#3d4a5c" opacity="0.9" />
        <line x1="1140" y1="440" x2="1140" y2="600" strokeWidth="4" stroke="#3d4a5c" opacity="0.9" />
      </g>

      {/* ground */}
      <rect y="566" width="1200" height="109" fill={`url(#${p}-ground)`} />
      <ellipse cx="600" cy="612" rx="330" ry="34" fill="#000" opacity="0.45" />

      {/* transformer body */}
      <g>
        <rect x="452" y="318" width="300" height="240" rx="8" fill={`url(#${p}-steel)`} stroke="#0b1119" strokeWidth="2" />
        {/* cooling fins */}
        {Array.from({ length: 8 }).map((_, i) => (
          <rect key={`l${i}`} x={396 + i * 7} y={344} width="6" height="196" rx="2" fill={`url(#${p}-fin)`} />
        ))}
        {Array.from({ length: 8 }).map((_, i) => (
          <rect key={`r${i}`} x={760 + i * 7} y={344} width="6" height="196" rx="2" fill={`url(#${p}-fin)`} />
        ))}
        {/* top cover */}
        <rect x="440" y="300" width="324" height="26" rx="6" fill="#38465a" stroke="#0b1119" strokeWidth="2" />
        <rect x="440" y="300" width="324" height="7" rx="3" fill="#ff9a52" opacity="0.5" />
        {/* bushings */}
        {[498, 602, 706].map((x, i) => (
          <g key={x}>
            <rect x={x - 9} y={252 - i * 6} width="18" height="52" rx="7" fill={`url(#${p}-porcelain)`} />
            {[0, 1, 2].map((k) => (
              <ellipse key={k} cx={x} cy={262 - i * 6 + k * 14} rx="15" ry="5" fill="#d9a37a" opacity="0.55" />
            ))}
            <rect x={x - 13} y={296 - i * 6} width="26" height="8" rx="3" fill="#1c2531" />
          </g>
        ))}
        {/* conservator + pipes */}
        <rect x="470" y="236" width="120" height="26" rx="13" fill={`url(#${p}-steel)`} stroke="#0b1119" />
        <path d="M530 262 v22" stroke="#2b3646" strokeWidth="8" />
        <path d="M690 300 q40 -34 88 -20" stroke="#2b3646" strokeWidth="7" fill="none" />
        <rect x="770" y="272" width="14" height="46" rx="4" fill="#242e3b" />
        {/* rating plate */}
        <rect x="478" y="392" width="52" height="34" rx="3" fill="#c9d4e2" opacity="0.5" />
        <rect x="486" y="400" width="36" height="3" fill="#3a4757" opacity="0.8" />
        <rect x="486" y="408" width="30" height="3" fill="#3a4757" opacity="0.8" />
        <rect x="486" y="416" width="34" height="3" fill="#3a4757" opacity="0.8" />
        {/* scorch + flame origin */}
        <path d="M470 318 q30 -18 66 -6 q30 10 58 0 q26 -8 50 4 v-14 h-174 z" fill="#120d0c" opacity="0.75" />
      </g>

      {/* gantry on the right */}
      <g stroke="#26313f" strokeWidth="8" fill="none" opacity="0.9">
        <line x1="1010" y1="300" x2="1010" y2="596" />
        <line x1="1150" y1="300" x2="1150" y2="596" />
        <line x1="986" y1="306" x2="1174" y2="306" strokeWidth="10" />
        <line x1="986" y1="340" x2="1174" y2="340" strokeWidth="6" />
      </g>
      <g fill="#8ea0bd" opacity="0.5">
        {[1040, 1090, 1140].map((x) => (
          <rect key={x} x={x} y="312" width="6" height="20" rx="3" />
        ))}
      </g>

      {/* cable tray on the ground */}
      <rect x="60" y="590" width="250" height="10" rx="4" fill="#1c2430" />
      <rect x="60" y="600" width="250" height="5" rx="2" fill="#0f151d" />

      <Grain p={p} />
      <rect width="1200" height="675" fill="#ff9a52" opacity="0.05" />
    </g>
  );
}

function WoodenRoom({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-wall`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#4a3122" />
          <stop offset="0.6" stopColor="#33211a" />
          <stop offset="1" stopColor="#1a110d" />
        </linearGradient>
        <linearGradient id={`${p}-wall2`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#20140f" />
          <stop offset="1" stopColor="#402a1e" />
        </linearGradient>
        <linearGradient id={`${p}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a2718" />
          <stop offset="1" stopColor="#120c08" />
        </linearGradient>
        <linearGradient id={`${p}-door`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c8d8ee" />
          <stop offset="0.55" stopColor="#7d93b0" />
          <stop offset="1" stopColor="#3c4a5e" />
        </linearGradient>
        <radialGradient id={`${p}-light`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe0b0" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffe0b0" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-wall)`} />

      {/* plank lines on the back wall */}
      <g stroke="#0d0806" strokeWidth="2" opacity="0.45">
        {Array.from({ length: 12 }).map((_, i) => (
          <line key={i} x1="150" y1={40 + i * 38} x2="1050" y2={40 + i * 38} />
        ))}
      </g>
      <g stroke="#6b4a32" strokeWidth="1" opacity="0.25">
        {Array.from({ length: 12 }).map((_, i) => (
          <line key={`h${i}`} x1="150" y1={46 + i * 38} x2="1050" y2={46 + i * 38} />
        ))}
      </g>

      {/* side walls (perspective) */}
      <path d="M0 0 L150 60 L150 500 L0 675 Z" fill={`url(#${p}-wall2)`} opacity="0.95" />
      <path d="M1200 0 L1050 60 L1050 500 L1200 675 Z" fill={`url(#${p}-wall2)`} opacity="0.95" />

      {/* ceiling */}
      <path d="M0 0 L1200 0 L1050 60 L150 60 Z" fill="#160e0a" />

      {/* floor */}
      <path d="M150 500 L1050 500 L1200 675 L0 675 Z" fill={`url(#${p}-floor)`} />
      <g stroke="#0a0604" strokeWidth="2" opacity="0.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <line key={i} x1={150 + i * 150} y1="500" x2={-100 + i * 280} y2="675" />
        ))}
      </g>

      {/* doorway with daylight */}
      <rect x="812" y="196" width="150" height="304" fill={`url(#${p}-door)`} />
      <rect x="806" y="188" width="162" height="14" rx="4" fill="#2a1a12" />
      <path d="M812 500 L962 500 L1130 675 L680 675 Z" fill="#ffe0b0" opacity="0.16" />
      <circle cx="880" cy="380" r="180" fill={`url(#${p}-light)`} />

      {/* shelving with timber */}
      <g>
        <rect x="196" y="150" width="14" height="352" fill="#2a1a12" />
        <rect x="392" y="150" width="14" height="352" fill="#2a1a12" />
        {[190, 268, 346, 424].map((y) => (
          <rect key={y} x="190" y={y} width="222" height="12" fill="#3a2517" />
        ))}
        {[0, 1, 2].map((row) =>
          [0, 1, 2, 3].map((col) => (
            <rect
              key={`${row}-${col}`}
              x={202 + col * 52}
              y={202 + row * 78 - col * 2}
              width="46"
              height={58 + (col % 2) * 8}
              fill={col % 2 === 0 ? "#7a5334" : "#5e3f27"}
              opacity="0.9"
            />
          )),
        )}
      </g>

      {/* workbench */}
      <g>
        <rect x="470" y="402" width="330" height="18" fill="#6b4a32" />
        <rect x="478" y="420" width="14" height="112" fill="#3a2517" />
        <rect x="778" y="420" width="14" height="112" fill="#3a2517" />
        <rect x="470" y="402" width="330" height="5" fill="#a4764c" opacity="0.8" />
        {/* vice + tools */}
        <rect x="520" y="380" width="46" height="24" rx="3" fill="#38424f" />
        <rect x="560" y="386" width="30" height="8" rx="2" fill="#59677a" />
        <rect x="660" y="388" width="90" height="6" rx="3" fill="#8b95a3" transform="rotate(-6 660 388)" />
        <rect x="700" y="392" width="6" height="14" fill="#b0742f" />
        {/* sawdust */}
        <g fill="#c9a06a" opacity="0.5">
          {Array.from({ length: 22 }).map((_, i) => (
            <circle key={i} cx={480 + ((i * 37) % 320)} cy={500 + ((i * 23) % 60)} r="2" />
          ))}
        </g>
      </g>

      {/* smoke-blackened corner above the seat of the fire */}
      <path d="M700 120 q120 -30 200 30 q40 90 -20 140 q-90 40 -180 -10 q-40 -80 0 -160 z" fill="#0a0705" opacity="0.55" />

      <Grain p={p} opacity={0.32} />
    </g>
  );
}

function Gasoline({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#101d33" />
          <stop offset="0.6" stopColor="#2c3646" />
          <stop offset="1" stopColor="#6b5340" />
        </linearGradient>
        <linearGradient id={`${p}-concrete`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a5751" />
          <stop offset="0.55" stopColor="#3b3833" />
          <stop offset="1" stopColor="#1a1917" />
        </linearGradient>
        <linearGradient id={`${p}-truck`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#33465c" />
          <stop offset="1" stopColor="#121a24" />
        </linearGradient>
        <radialGradient id={`${p}-shine`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ff8a3c" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ff8a3c" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-sky)`} />
      {/* distant fence + buildings */}
      <path d="M0 300 L1200 300 L1200 360 L0 360 Z" fill="#141c28" opacity="0.65" />
      <g stroke="#7c8ba1" strokeWidth="1.5" opacity="0.22">
        {Array.from({ length: 40 }).map((_, i) => (
          <line key={i} x1={i * 31} y1="300" x2={i * 31 - 10} y2="360" />
        ))}
        <line x1="0" y1="316" x2="1200" y2="316" />
        <line x1="0" y1="344" x2="1200" y2="344" />
      </g>

      {/* yard */}
      <rect y="356" width="1200" height="319" fill={`url(#${p}-concrete)`} />
      <g stroke="#121212" strokeWidth="2" opacity="0.35">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <line key={i} x1={-200 + i * 280} y1="675" x2={300 + i * 150} y2="356" />
        ))}
        {[0, 1, 2].map((i) => (
          <line key={`c${i}`} x1="0" y1={400 + i * 90} x2="1200" y2={400 + i * 90} />
        ))}
      </g>

      {/* drainage channel */}
      <rect x="0" y="596" width="1200" height="16" fill="#1b1a18" />
      <g stroke="#0d0d0c" strokeWidth="3" opacity="0.7">
        {Array.from({ length: 30 }).map((_, i) => (
          <line key={i} x1={i * 42} y1="596" x2={i * 42} y2="612" />
        ))}
      </g>

      {/* drums */}
      <g>
        {[
          [1040, 402],
          [1108, 418],
          [968, 428],
        ].map(([x, y], i) => (
          <g key={i}>
            <rect x={x} y={y} width="62" height="96" rx="6" fill={i === 1 ? "#3b4a3a" : "#43372c"} stroke="#12100e" strokeWidth="2" />
            <ellipse cx={x + 31} cy={y} rx="31" ry="9" fill="#5b4a39" />
            <ellipse cx={x + 31} cy={y + 96} rx="31" ry="9" fill="#1a1512" opacity="0.8" />
            <rect x={x + 8} y={y + 24} width="46" height="6" fill="#1d1a16" opacity="0.6" />
          </g>
        ))}
      </g>

      {/* bollards */}
      <g>
        {[120, 236, 352].map((x) => (
          <g key={x}>
            <rect x={x} y="500" width="20" height="92" rx="6" fill="#c9a227" />
            <rect x={x} y="500" width="20" height="92" rx="6" fill="#1a1a1a" opacity="0.35" />
            <rect x={x - 6} y="578" width="32" height="14" rx="4" fill="#2a2722" />
          </g>
        ))}
      </g>

      {/* pickup truck */}
      <g>
        <path d="M212 486 q10 -60 70 -66 l96 -4 l44 -50 l150 -6 l24 56 l60 8 q26 6 26 34 v34 l-14 10 h-430 q-30 0 -26 -16 z" fill={`url(#${p}-truck)`} stroke="#080c12" strokeWidth="3" />
        <path d="M410 428 l34 -40 l120 -5 l18 45 z" fill="#0e1720" />
        <rect x="228" y="500" width="404" height="12" fill="#0b1118" opacity="0.8" />
        <circle cx="322" cy="534" r="38" fill="#0e1116" stroke="#2a3038" strokeWidth="6" />
        <circle cx="322" cy="534" r="16" fill="#4b525b" />
        <circle cx="556" cy="534" r="38" fill="#0e1116" stroke="#2a3038" strokeWidth="6" />
        <circle cx="556" cy="534" r="16" fill="#4b525b" />
        <rect x="600" y="470" width="34" height="26" rx="4" fill="#ffb020" opacity="0.8" />
      </g>

      {/* tipped fuel container */}
      <g transform="rotate(-24 760 566)">
        <rect x="706" y="540" width="112" height="52" rx="8" fill="#9a2b1e" stroke="#1a0d0b" strokeWidth="3" />
        <rect x="738" y="524" width="30" height="18" rx="4" fill="#7a2117" />
        <path d="M818 552 q26 -4 32 10" stroke="#5a1710" strokeWidth="6" fill="none" />
        <rect x="716" y="556" width="60" height="6" rx="3" fill="#c2402c" opacity="0.7" />
      </g>

      {/* burning spill */}
      <path d="M300 640 q60 -34 150 -26 q120 10 210 -8 q60 -12 96 6 q30 22 -6 40 q-120 34 -250 28 q-140 -6 -200 -40 z" fill="#141210" opacity="0.9" />
      <ellipse cx="520" cy="620" rx="290" ry="42" fill={`url(#${p}-shine)`} />
      <path d="M330 622 q80 -12 160 -2 q90 10 150 -4" stroke="#ffb020" strokeWidth="2" opacity="0.35" fill="none" />

      <Grain p={p} opacity={0.3} />
    </g>
  );
}

function Kitchen({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-wall`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b4148" />
          <stop offset="1" stopColor="#1b1f24" />
        </linearGradient>
        <linearGradient id={`${p}-steel`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#c3ccd6" />
          <stop offset="0.35" stopColor="#8b98a6" />
          <stop offset="0.62" stopColor="#59636f" />
          <stop offset="1" stopColor="#2f363d" />
        </linearGradient>
        <linearGradient id={`${p}-hood`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9aa6b3" />
          <stop offset="0.5" stopColor="#5d6874" />
          <stop offset="1" stopColor="#2a3037" />
        </linearGradient>
        <linearGradient id={`${p}-oil`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9761c" />
          <stop offset="0.5" stopColor="#7a3f0f" />
          <stop offset="1" stopColor="#3a1c07" />
        </linearGradient>
        <radialGradient id={`${p}-hot`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffb020" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffb020" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-wall)`} />

      {/* wall tiles */}
      <g stroke="#0f1216" strokeWidth="2" opacity="0.5">
        {Array.from({ length: 10 }).map((_, i) => (
          <line key={i} x1="0" y1={40 + i * 44} x2="1200" y2={40 + i * 44} />
        ))}
        {Array.from({ length: 24 }).map((_, i) => (
          <line key={`v${i}`} x1={i * 52} y1="30" x2={i * 52} y2="470" />
        ))}
      </g>
      <rect width="1200" height="470" fill="#ffffff" opacity="0.03" />

      {/* extraction hood */}
      <g>
        <path d="M420 40 L980 40 L900 150 L500 150 Z" fill={`url(#${p}-hood)`} stroke="#15191d" strokeWidth="3" />
        <path d="M500 150 L900 150 L880 196 L520 196 Z" fill="#3d454e" stroke="#15191d" strokeWidth="2" />
        <rect x="560" y="182" width="300" height="10" rx="4" fill="#1d2227" />
        <g fill="#22282e" opacity="0.9">
          {[640, 700, 760].map((x) => (
            <rect key={x} x={x} y="44" width="10" height="4" />
          ))}
        </g>
        <path d="M470 40 L470 10 L930 10 L930 40 Z" fill="#2a3037" />
      </g>

      {/* grease film */}
      <path d="M500 196 q4 80 60 120" stroke="#5c4a2a" strokeWidth="26" opacity="0.25" fill="none" />

      {/* counters */}
      <rect x="0" y="430" width="1200" height="26" fill={`url(#${p}-steel)`} />
      <rect x="0" y="456" width="1200" height="150" fill="#242a30" />
      <g stroke="#161b20" strokeWidth="2" opacity="0.7">
        {[120, 320, 520, 720, 920, 1120].map((x) => (
          <line key={x} x1={x} y1="456" x2={x} y2="606" />
        ))}
      </g>

      {/* deep fryer */}
      <g>
        <rect x="612" y="352" width="236" height="82" rx="6" fill={`url(#${p}-steel)`} stroke="#1b2127" strokeWidth="2" />
        <rect x="624" y="362" width="212" height="46" rx="4" fill={`url(#${p}-oil)`} />
        <rect x="624" y="362" width="212" height="6" fill="#ffcf7a" opacity="0.55" />
        <g stroke="#2a2f36" strokeWidth="3">
          {Array.from({ length: 9 }).map((_, i) => (
            <line key={i} x1={640 + i * 22} y1="366" x2={640 + i * 22} y2="404" />
          ))}
        </g>
        {/* basket handle */}
        <path d="M700 350 q10 -46 60 -44" stroke="#3a424a" strokeWidth="7" fill="none" />
        <rect x="750" y="292" width="14" height="34" rx="6" fill="#14181c" />
        {/* controls */}
        <rect x="624" y="414" width="212" height="14" rx="4" fill="#1a1f24" />
        <circle cx="646" cy="421" r="5" fill="#ff6b2c" />
        <circle cx="666" cy="421" r="5" fill="#5cd07a" />
        <rect x="700" y="416" width="46" height="10" rx="3" fill="#0f1216" />
        <rect x="772" y="416" width="46" height="10" rx="3" fill="#0f1216" />
        <circle cx="812" cy="330" r="120" fill={`url(#${p}-hot)`} />
      </g>

      {/* gas range */}
      <g>
        <rect x="880" y="372" width="200" height="62" rx="5" fill={`url(#${p}-steel)`} stroke="#1b2127" strokeWidth="2" />
        <g fill="#15191d">
          {[912, 976, 1040].map((x) => (
            <circle key={x} cx={x} cy="400" r="17" />
          ))}
        </g>
        {[912, 976, 1040].map((x) => (
          <circle key={`b${x}`} cx={x} cy="400" r="9" fill="#3d454e" />
        ))}
        <g fill="#c3ccd6">
          {[896, 918, 940].map((x) => (
            <circle key={`k${x}`} cx={x} cy="424" r="4" />
          ))}
        </g>
      </g>

      {/* fire blanket cabinet */}
      <g>
        <rect x="228" y="252" width="76" height="96" rx="4" fill="#a8231b" stroke="#5c120d" strokeWidth="2" />
        <rect x="238" y="262" width="56" height="60" rx="2" fill="#d8d2c4" opacity="0.85" />
        <rect x="246" y="272" width="40" height="4" fill="#7a1a14" />
        <rect x="246" y="282" width="34" height="4" fill="#7a1a14" />
        <rect x="246" y="292" width="38" height="4" fill="#7a1a14" />
        <rect x="252" y="330" width="28" height="6" rx="3" fill="#e8e2d4" />
      </g>

      {/* utensils */}
      <g stroke="#9aa6b3" strokeWidth="3" opacity="0.85">
        <line x1="180" y1="196" x2="180" y2="252" />
        <path d="M170 252 q10 26 20 0" fill="none" />
        <line x1="214" y1="196" x2="214" y2="246" />
        <rect x="204" y="246" width="20" height="26" rx="4" fill="none" />
        <line x1="336" y1="196" x2="336" y2="244" />
        <circle cx="336" cy="254" r="12" fill="none" />
      </g>

      {/* floor */}
      <rect y="606" width="1200" height="69" fill="#1a1e22" />
      <g stroke="#2b3138" strokeWidth="2" opacity="0.8">
        {Array.from({ length: 10 }).map((_, i) => (
          <line key={i} x1={i * 130} y1="606" x2={i * 130 - 40} y2="675" />
        ))}
      </g>

      <Grain p={p} opacity={0.28} />
    </g>
  );
}

function Warehouse({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-air`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#161c26" />
          <stop offset="0.6" stopColor="#222a35" />
          <stop offset="1" stopColor="#0e1218" />
        </linearGradient>
        <linearGradient id={`${p}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3d40" />
          <stop offset="0.5" stopColor="#26282b" />
          <stop offset="1" stopColor="#121314" />
        </linearGradient>
        <linearGradient id={`${p}-beam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a6470" />
          <stop offset="1" stopColor="#2a313a" />
        </linearGradient>
        <radialGradient id={`${p}-lamp`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#cfd8e4" stopOpacity="0.35" />
          <stop offset="1" stopColor="#cfd8e4" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-air)`} />

      {/* roof trusses */}
      <g stroke="#39424e" strokeWidth="4" fill="none" opacity="0.9">
        <path d="M-40 120 L640 20 L1320 120" strokeWidth="6" />
        <path d="M-40 210 L640 96 L1320 210" strokeWidth="4" />
        {Array.from({ length: 9 }).map((_, i) => (
          <g key={i}>
            <line x1={-40 + i * 160} y1="120" x2={-120 + i * 170} y2="210" strokeWidth="2" />
            <line x1={-40 + i * 160} y1="120" x2={40 + i * 150} y2="210" strokeWidth="2" />
          </g>
        ))}
      </g>

      {/* sprinkler pipe */}
      <line x1="-20" y1="252" x2="1220" y2="252" stroke="#5c2f2a" strokeWidth="10" />
      {Array.from({ length: 12 }).map((_, i) => (
        <g key={i}>
          <line x1={60 + i * 100} y1="252" x2={60 + i * 100} y2="288" stroke="#5c2f2a" strokeWidth="5" />
          <circle cx={60 + i * 100} cy="292" r="5" fill="#c9a227" />
        </g>
      ))}

      {/* lights */}
      <g>
        {[300, 640, 980].map((x) => (
          <g key={x}>
            <circle cx={x} cy="300" r="150" fill={`url(#${p}-lamp)`} />
            <rect x={x - 34} y="292" width="68" height="10" rx="4" fill="#e7eef7" opacity="0.85" />
          </g>
        ))}
      </g>

      {/* floor */}
      <path d="M0 470 L1200 470 L1200 675 L0 675 Z" fill={`url(#${p}-floor)`} />
      <g stroke="#3f4348" strokeWidth="2" opacity="0.55">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <line key={i} x1={-100 + i * 240} y1="675" x2={380 + i * 90} y2="470" />
        ))}
      </g>
      {/* aisle guide lines */}
      <path d="M470 675 L600 470" stroke="#c9a227" strokeWidth="4" opacity="0.5" />
      <path d="M760 675 L680 470" stroke="#c9a227" strokeWidth="4" opacity="0.5" />

      {/* left racking (perspective) */}
      <g>
        {[0, 1, 2].map((row) => {
          const x0 = -40 + row * 130;
          const shrink = 1 - row * 0.22;
          return (
            <g key={row} opacity={0.95 - row * 0.12}>
              <rect x={x0} y={220 + row * 26} width={16 * shrink + 8} height={250 * shrink + 40} fill={`url(#${p}-beam)`} />
              <rect x={x0 + 150 * shrink + 20} y={220 + row * 26} width={16 * shrink + 8} height={250 * shrink + 40} fill={`url(#${p}-beam)`} />
              {[0, 1, 2].map((shelf) => (
                <g key={shelf}>
                  <rect
                    x={x0}
                    y={250 + shelf * 76 * shrink + row * 26}
                    width={170 * shrink + 20}
                    height={10 * shrink + 4}
                    fill="#6b7480"
                  />
                  <rect x={x0 + 12} y={250 + shelf * 76 * shrink + row * 26 - 44 * shrink} width={70 * shrink} height={42 * shrink} fill="#8a6a45" />
                  <rect x={x0 + 88} y={250 + shelf * 76 * shrink + row * 26 - 38 * shrink} width={60 * shrink} height={36 * shrink} fill="#a98b63" />
                </g>
              ))}
            </g>
          );
        })}
      </g>

      {/* right racking */}
      <g>
        {[0, 1, 2].map((row) => {
          const x0 = 1240 - row * 150;
          const shrink = 1 - row * 0.2;
          const w = 190 * shrink;
          return (
            <g key={row} opacity={0.95 - row * 0.12}>
              <rect x={x0 - w} y={210 + row * 28} width={18 * shrink + 8} height={260 * shrink + 40} fill={`url(#${p}-beam)`} />
              <rect x={x0 - 10} y={210 + row * 28} width={18 * shrink + 8} height={260 * shrink + 40} fill={`url(#${p}-beam)`} />
              {[0, 1, 2].map((shelf) => (
                <g key={shelf}>
                  <rect x={x0 - w} y={240 + shelf * 78 * shrink + row * 28} width={w + 10} height={10 * shrink + 4} fill="#6b7480" />
                  <rect x={x0 - w + 14} y={240 + shelf * 78 * shrink + row * 28 - 46 * shrink} width={72 * shrink} height={44 * shrink} fill="#8a6a45" />
                  <rect x={x0 - w + 96} y={240 + shelf * 78 * shrink + row * 28 - 40 * shrink} width={62 * shrink} height={38 * shrink} fill="#b09268" />
                </g>
              ))}
            </g>
          );
        })}
      </g>

      {/* pallets on the floor */}
      <g>
        <rect x="330" y="560" width="180" height="20" fill="#7a5a35" />
        <rect x="352" y="516" width="140" height="46" fill="#96703f" />
        <rect x="352" y="516" width="140" height="10" fill="#b98a4f" />
      </g>

      <Grain p={p} opacity={0.3} />
    </g>
  );
}

function ElectricalPanel({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-wall`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#3f454b" />
          <stop offset="0.6" stopColor="#2a2e33" />
          <stop offset="1" stopColor="#16191c" />
        </linearGradient>
        <linearGradient id={`${p}-cab`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c858f" />
          <stop offset="0.45" stopColor="#525a63" />
          <stop offset="1" stopColor="#2b3035" />
        </linearGradient>
        <linearGradient id={`${p}-inside`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0b0c" />
          <stop offset="0.6" stopColor="#1c1512" />
          <stop offset="1" stopColor="#08090a" />
        </linearGradient>
        <radialGradient id={`${p}-soot`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.65" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${p}-copper`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8a5a2a" />
          <stop offset="0.5" stopColor="#d9a05a" />
          <stop offset="1" stopColor="#6b4220" />
        </linearGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-wall)`} />
      {/* wall panel seams */}
      <g stroke="#111417" strokeWidth="3" opacity="0.5">
        <line x1="0" y1="120" x2="1200" y2="120" />
        <line x1="0" y1="360" x2="1200" y2="360" />
        <line x1="400" y1="0" x2="400" y2="520" />
        <line x1="820" y1="0" x2="820" y2="520" />
      </g>

      {/* cable tray overhead */}
      <g>
        <rect x="0" y="128" width="1200" height="18" fill="#3a4149" />
        <rect x="0" y="146" width="1200" height="6" fill="#23282d" />
        <g stroke="#1a1d21" strokeWidth="7" fill="none" opacity="0.95">
          <path d="M0 132 q300 26 600 6 q300 -18 600 10" />
          <path d="M0 140 q320 10 640 -8 q280 -14 560 6" stroke="#3f3324" strokeWidth="5" />
        </g>
        <g stroke="#2c3238" strokeWidth="5">
          {[200, 480, 760, 1040].map((x) => (
            <line key={x} x1={x} y1="118" x2={x} y2="0" />
          ))}
        </g>
      </g>

      {/* conduit runs */}
      <g stroke="#4a5158" strokeWidth="10" opacity="0.9">
        <line x1="120" y1="160" x2="120" y2="470" />
        <line x1="150" y1="160" x2="150" y2="470" />
        <line x1="1080" y1="160" x2="1080" y2="470" />
      </g>

      {/* switchgear row */}
      <g>
        {[
          { x: 170, open: false },
          { x: 400, open: false },
          { x: 630, open: true },
          { x: 860, open: false },
        ].map((cab) => (
          <g key={cab.x}>
            <rect x={cab.x} y="196" width="200" height="326" rx="4" fill={`url(#${p}-cab)`} stroke="#14181c" strokeWidth="3" />
            <rect x={cab.x + 14} y="214" width="172" height="290" rx="2" fill="none" stroke="#1b2024" strokeWidth="2" />
            {!cab.open && (
              <>
                <circle cx={cab.x + 60} cy="262" r="22" fill="#0f1215" stroke="#20262b" strokeWidth="2" />
                <circle cx={cab.x + 60} cy="262" r="16" fill="#1d2328" />
                <path d={`M${cab.x + 60} 262 L${cab.x + 60} 250`} stroke="#ff6b2c" strokeWidth="2" />
                <rect x={cab.x + 104} y="246" width="62" height="32" rx="3" fill="#0b0e10" />
                <rect x={cab.x + 110} y="254" width="50" height="6" fill="#4bd07a" opacity="0.8" />
                <rect x={cab.x + 110} y="264" width="34" height="5" fill="#7f8b96" opacity="0.6" />
                <rect x={cab.x + 30} y="318" width="140" height="14" rx="4" fill="#1a1f23" />
                <rect x={cab.x + 138} y="352" width="14" height="60" rx="6" fill="#2b3136" />
                <circle cx={cab.x + 60} cy="392" r="14" fill="#8f2020" stroke="#2a0f0f" strokeWidth="2" />
              </>
            )}
            {cab.open && (
              <>
                <rect x={cab.x + 14} y="214" width="172" height="290" rx="2" fill={`url(#${p}-inside)`} />
                {/* breaker modules */}
                {[0, 1, 2].map((row) =>
                  [0, 1].map((col) => (
                    <g key={`${row}-${col}`}>
                      <rect x={cab.x + 26 + col * 82} y={230 + row * 78} width="70" height="62" rx="3" fill="#26292c" stroke="#0b0c0d" />
                      <rect x={cab.x + 34 + col * 82} y={240 + row * 78} width="54" height="14" rx="2" fill="#3a3f44" />
                      <rect x={cab.x + 44 + col * 82} y={262 + row * 78} width="34" height="10" rx="2" fill="#111315" />
                    </g>
                  )),
                )}
                {/* copper busbars */}
                {[0, 1, 2].map((i) => (
                  <rect key={i} x={cab.x + 26} y={466 - i * 10} width="148" height="6" fill={`url(#${p}-copper)`} />
                ))}
                {/* door hanging open */}
                <path d={`M${cab.x + 186} 214 L${cab.x + 246} 236 L${cab.x + 246} 486 L${cab.x + 186} 504 Z`} fill="#3c434a" stroke="#15181b" strokeWidth="2" />
                <rect x={cab.x + 226} y="300" width="10" height="60" rx="5" fill="#22272b" />
              </>
            )}
            <rect x={cab.x} y="188" width="200" height="12" rx="3" fill="#9aa4ae" opacity="0.55" />
          </g>
        ))}
      </g>

      {/* soot plume above the burning cabinet */}
      <circle cx="760" cy="150" r="220" fill={`url(#${p}-soot)`} />
      <path d="M690 200 q60 -70 150 -60 q50 60 -10 100 q-80 30 -140 -40 z" fill="#08090a" opacity="0.5" />

      {/* floor */}
      <rect y="522" width="1200" height="153" fill="#23262a" />
      <g stroke="#31353a" strokeWidth="2" opacity="0.8">
        {Array.from({ length: 10 }).map((_, i) => (
          <line key={i} x1={i * 130} y1="522" x2={i * 130 - 60} y2="675" />
        ))}
        <line x1="0" y1="600" x2="1200" y2="600" />
      </g>
      {/* rubber mat */}
      <rect x="600" y="530" width="330" height="40" rx="4" fill="#141618" opacity="0.9" />

      <Grain p={p} opacity={0.3} />
    </g>
  );
}

function Industrial({ p }: { p: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${p}-wall`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#31363b" />
          <stop offset="0.55" stopColor="#23272b" />
          <stop offset="1" stopColor="#121416" />
        </linearGradient>
        <linearGradient id={`${p}-machine`} x1="0" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#7d8894" />
          <stop offset="0.4" stopColor="#4e5a66" />
          <stop offset="1" stopColor="#232a31" />
        </linearGradient>
        <linearGradient id={`${p}-pipe`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a929b" />
          <stop offset="0.45" stopColor="#4d545b" />
          <stop offset="1" stopColor="#23282d" />
        </linearGradient>
        <linearGradient id={`${p}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3d40" />
          <stop offset="1" stopColor="#151719" />
        </linearGradient>
        <radialGradient id={`${p}-hot`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ff8a3c" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ff8a3c" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1200" height="675" fill={`url(#${p}-wall)`} />

      {/* wall ribs */}
      <g stroke="#171a1d" strokeWidth="3" opacity="0.45">
        {Array.from({ length: 14 }).map((_, i) => (
          <line key={i} x1={i * 90} y1="0" x2={i * 90} y2="470" />
        ))}
      </g>

      {/* overhead pipework */}
      <g>
        <rect x="0" y="96" width="1200" height="26" fill={`url(#${p}-pipe)`} />
        <rect x="0" y="150" width="1200" height="18" fill={`url(#${p}-pipe)`} opacity="0.85" />
        {[220, 640, 980].map((x) => (
          <rect key={x} x={x} y="70" width="22" height="30" rx="4" fill="#3c434a" />
        ))}
        {/* valve wheels */}
        {[380, 900].map((x) => (
          <g key={x}>
            <circle cx={x} cy="140" r="26" fill="none" stroke="#8f2a1e" strokeWidth="7" />
            <line x1={x - 26} y1="140" x2={x + 26} y2="140" stroke="#8f2a1e" strokeWidth="5" />
            <line x1={x} y1="114" x2={x} y2="166" stroke="#8f2a1e" strokeWidth="5" />
          </g>
        ))}
      </g>

      {/* control box on the wall */}
      <g>
        <rect x="150" y="240" width="150" height="170" rx="5" fill="#5b646d" stroke="#1a1e22" strokeWidth="3" />
        <rect x="164" y="254" width="122" height="96" rx="3" fill="#0d0f11" />
        <circle cx="196" cy="284" r="13" fill="#1e2429" stroke="#3a4249" />
        <circle cx="232" cy="284" r="13" fill="#1e2429" stroke="#3a4249" />
        <rect x="170" y="312" width="110" height="8" rx="3" fill="#4bd07a" opacity="0.75" />
        <rect x="170" y="328" width="78" height="8" rx="3" fill="#ffb020" opacity="0.6" />
        <circle cx="196" cy="382" r="12" fill="#a8231b" />
        <circle cx="240" cy="382" r="12" fill="#2f6b3a" />
      </g>

      {/* motor + pump */}
      <g>
        {/* plinth */}
        <rect x="420" y="474" width="380" height="48" rx="4" fill="#2b2f33" stroke="#131618" strokeWidth="3" />
        {/* motor */}
        <rect x="440" y="330" width="230" height="150" rx="16" fill={`url(#${p}-machine)`} stroke="#141a20" strokeWidth="3" />
        {Array.from({ length: 10 }).map((_, i) => (
          <rect key={i} x={456 + i * 21} y="342" width="9" height="126" rx="4" fill="#1b222a" opacity="0.55" />
        ))}
        <rect x="440" y="330" width="230" height="14" rx="7" fill="#aab4c0" opacity="0.35" />
        {/* terminal box */}
        <rect x="500" y="290" width="110" height="44" rx="6" fill="#5a636c" stroke="#191d21" strokeWidth="2" />
        <rect x="516" y="300" width="78" height="10" rx="3" fill="#14181c" />
        {/* coupling guard */}
        <path d="M670 372 q44 -22 70 0 v66 q-26 22 -70 0 z" fill="#c9a227" opacity="0.85" stroke="#6b5410" strokeWidth="2" />
        <g stroke="#6b5410" strokeWidth="3">
          {[0, 1, 2].map((i) => (
            <line key={i} x1={678 + i * 22} y1="366" x2={678 + i * 22} y2="446" />
          ))}
        </g>
        {/* pump volute */}
        <circle cx="820" cy="404" r="72" fill={`url(#${p}-machine)`} stroke="#141a20" strokeWidth="3" />
        <circle cx="820" cy="404" r="44" fill="#2c343c" />
        <circle cx="820" cy="404" r="14" fill="#151a1e" />
        {/* suction / discharge */}
        <rect x="882" y="376" width="110" height="42" rx="8" fill={`url(#${p}-pipe)`} />
        <rect x="960" y="240" width="42" height="150" rx="8" fill={`url(#${p}-pipe)`} />
        <rect x="990" y="404" width="14" height="70" fill="#3c434a" />
        {/* gauge */}
        <circle cx="700" cy="300" r="26" fill="#d8dee6" stroke="#2b3138" strokeWidth="3" />
        <path d="M700 300 L714 286" stroke="#8f2a1e" strokeWidth="3" />
        <circle cx="700" cy="300" r="3" fill="#2b3138" />
        <rect x="694" y="326" width="12" height="16" fill="#4d545b" />
        <circle cx="700" cy="380" r="150" fill={`url(#${p}-hot)`} />
      </g>

      {/* floor + grating */}
      <rect y="520" width="1200" height="155" fill={`url(#${p}-floor)`} />
      <g stroke="#2c3034" strokeWidth="2" opacity="0.9">
        {Array.from({ length: 18 }).map((_, i) => (
          <line key={i} x1={i * 70} y1="520" x2={i * 70 - 80} y2="675" />
        ))}
        {Array.from({ length: 4 }).map((_, i) => (
          <line key={`h${i}`} x1="0" y1={540 + i * 34} x2="1200" y2={540 + i * 34} />
        ))}
      </g>
      {/* cabinet on the floor */}
      <rect x="120" y="520" width="120" height="90" fill="#3f4a53" stroke="#171b1f" strokeWidth="3" />
      <rect x="134" y="534" width="92" height="10" fill="#14181c" />

      <Grain p={p} opacity={0.3} />
    </g>
  );
}

function DefensiveDriving({ p }: { p: string }) {
  return (
    <g transform="translate(0 -118)">
      <defs>
        <linearGradient id={`${p}-drive-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fb6d9" />
          <stop offset="0.55" stopColor="#cfe7ef" />
          <stop offset="1" stopColor="#f2e2bd" />
        </linearGradient>
        <linearGradient id={`${p}-drive-road`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#59636d" />
          <stop offset="1" stopColor="#20262d" />
        </linearGradient>
        <linearGradient id={`${p}-drive-car`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2f5f7" />
          <stop offset="0.45" stopColor="#b9c7d2" />
          <stop offset="1" stopColor="#5f7282" />
        </linearGradient>
        <linearGradient id={`${p}-drive-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9fd4e8" />
          <stop offset="1" stopColor="#17384a" />
        </linearGradient>
      </defs>
      <rect width="1200" height="675" fill={`url(#${p}-drive-sky)`} />
      <circle cx="1010" cy="105" r="52" fill="#fff2bd" opacity="0.9" />
      <path d="M0 360 L170 285 L330 345 L520 270 L720 350 L900 292 L1200 360 L1200 675 L0 675 Z" fill="#8aa487" />
      <path d="M0 405 L1200 405 L1200 675 L0 675 Z" fill="#c9b183" />
      {/* road in perspective */}
      <path d="M420 675 L565 405 L655 405 L850 675 Z" fill={`url(#${p}-drive-road)`} />
      <path d="M420 675 L565 405" stroke="#f7f7f2" strokeWidth="10" />
      <path d="M850 675 L655 405" stroke="#f7f7f2" strokeWidth="10" />
      <g fill="#ffd34d">
        <path d="M604 430 L618 430 L622 465 L600 465 Z" />
        <path d="M596 492 L626 492 L634 545 L588 545 Z" />
        <path d="M582 585 L640 585 L652 675 L570 675 Z" />
      </g>
      {/* palms / roadside */}
      {[130, 245, 960, 1085].map((x, i) => (
        <g key={x} stroke="#496b43" strokeWidth="10" strokeLinecap="round" fill="none">
          <path d={`M${x} 455 Q${x + (i % 2 ? -18 : 18)} 365 ${x} 292`} />
          <path d={`M${x} 292 Q${x - 72} 248 ${x - 108} 282`} />
          <path d={`M${x} 292 Q${x - 35} 235 ${x + 8} 250`} />
          <path d={`M${x} 292 Q${x + 48} 238 ${x + 105} 278`} />
          <path d={`M${x} 292 Q${x + 78} 268 ${x + 112} 318`} />
        </g>
      ))}
      {/* traffic light + warning sign */}
      <g>
        <rect x="884" y="250" width="12" height="210" fill="#26313a" />
        <rect x="852" y="170" width="76" height="150" rx="18" fill="#17212a" />
        <circle cx="890" cy="205" r="20" fill="#5b2020" />
        <circle cx="890" cy="250" r="20" fill="#6b5320" />
        <circle cx="890" cy="295" r="20" fill="#35c46a" />
        <path d="M255 205 L330 335 L180 335 Z" fill="#fff" stroke="#c62828" strokeWidth="18" strokeLinejoin="round" />
        <path d="M255 252 L255 298" stroke="#17212a" strokeWidth="13" strokeLinecap="round" />
        <circle cx="255" cy="318" r="7" fill="#17212a" />
        <rect x="248" y="335" width="14" height="125" fill="#26313a" />
      </g>
      {/* car, rear three-quarter, clearly the subject */}
      <g>
        <ellipse cx="610" cy="612" rx="285" ry="42" fill="#000" opacity="0.32" />
        <path d="M365 570 Q380 490 470 462 L520 390 Q545 355 610 352 Q690 355 725 398 L790 462 Q870 490 875 570 L858 610 L382 610 Z" fill={`url(#${p}-drive-car)`} stroke="#24313d" strokeWidth="5" />
        <path d="M500 455 L545 392 Q560 372 610 370 Q665 372 692 400 L735 455 Z" fill={`url(#${p}-drive-glass)`} stroke="#24313d" strokeWidth="5" />
        <path d="M610 370 L610 455" stroke="#24313d" strokeWidth="7" />
        <path d="M390 520 Q610 488 850 520" stroke="#7d8f9d" strokeWidth="6" fill="none" />
        <rect x="395" y="525" width="118" height="34" rx="16" fill="#c62828" />
        <rect x="727" y="525" width="118" height="34" rx="16" fill="#c62828" />
        <rect x="548" y="535" width="144" height="48" rx="8" fill="#f7f7f2" stroke="#24313d" strokeWidth="4" />
        <text x="620" y="568" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="30" fontWeight="700" fill="#24313d">SAFE</text>
        <circle cx="455" cy="608" r="48" fill="#151a1f" /><circle cx="455" cy="608" r="24" fill="#aebbc5" />
        <circle cx="790" cy="608" r="48" fill="#151a1f" /><circle cx="790" cy="608" r="24" fill="#aebbc5" />
        <path d="M470 462 L420 438 Q390 430 382 455 Q390 478 430 478 L478 478" fill="#8fa3b2" stroke="#24313d" strokeWidth="4" />
        <path d="M775 462 L825 438 Q855 430 863 455 Q855 478 815 478 L767 478" fill="#8fa3b2" stroke="#24313d" strokeWidth="4" />
      </g>
      <Grain p={p} opacity={0.16} />
    </g>
  );
}

const ART: Record<string, (props: { p: string }) => React.ReactElement> = {
  TRANSFORMER: Transformer,
  WOODEN_ROOM: WoodenRoom,
  GASOLINE: Gasoline,
  KITCHEN: Kitchen,
  WAREHOUSE: Warehouse,
  ELECTRICAL_PANEL: ElectricalPanel,
  INDUSTRIAL: Industrial,
  DEFENSIVE_DRIVING: DefensiveDriving,
};

export function SceneArt({ scene, className }: { scene: string | null; className?: string }) {
  const raw = useId();
  const p = "s" + raw.replace(/[^a-zA-Z0-9]/g, "");
  const Art = ART[(scene ?? "").toUpperCase()] ?? Transformer;
  return (
    <svg
      viewBox="0 0 1200 675"
      preserveAspectRatio="xMidYMid slice"
      className={cn("absolute inset-0 h-full w-full", className)}
      role="img"
      aria-label=""
    >
      <Art p={p} />
    </svg>
  );
}

export function SceneStage({
  scene,
  atmosphere,
  intensity = 0.5,
  image,
  video,
  audio,
  audioEnabled = true,
  immersive = false,
  lookX = 0,
  lookY = 0,
  eyeOffset = 0,
  onLookChange,
  alt,
  className,
  children,
}: {
  scene: string | null;
  atmosphere: string | null;
  intensity?: number;
  image?: string | null;
  video?: string | null;
  audio?: string | null;
  audioEnabled?: boolean;
  immersive?: boolean;
  lookX?: number;
  lookY?: number;
  eyeOffset?: number;
  onLookChange?: (look: { x: number; y: number }) => void;
  alt?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const dragOrigin = useRef<{ x: number; y: number; lookX: number; lookY: number } | null>(null);
  const sceneKey = (scene ?? "TRANSFORMER").toUpperCase();
  const isDriving = sceneKey === "DEFENSIVE_DRIVING";
  const kind = isDriving ? "NONE" : (atmosphere ?? "NONE").toUpperCase();
  const smoke = kind === "SMOKE" || kind === "SMOKE_AND_FLAME";
  const flame = kind === "FLAME" || kind === "SMOKE_AND_FLAME";
  const sparks = kind === "SPARKS" || kind === "SMOKE_AND_FLAME";
  const fx = FX[sceneKey] ?? FX.TRANSFORMER;
  const heat = Math.max(0, Math.min(1, intensity));
  // The supplied room clips already contain fire composited at the real ignition
  // point. Adding procedural flames over them creates a second, floating fire.
  // Keep the positioned procedural effects for the illustrated fallback only.
  const useProceduralFire = !video && !image;
  const light = {
    TRANSFORMER: { x: "47%", y: "49%", color: "255,132,54" },
    WOODEN_ROOM: { x: "68%", y: "64%", color: "255,105,35" },
    GASOLINE: { x: "49%", y: "86%", color: "255,171,54" },
    KITCHEN: { x: "65%", y: "72%", color: "255,152,55" },
    WAREHOUSE: { x: "39%", y: "61%", color: "255,122,46" },
    ELECTRICAL_PANEL: { x: "51%", y: "57%", color: "111,190,255" },
    INDUSTRIAL: { x: "48%", y: "68%", color: "255,125,48" },
  }[sceneKey] ?? { x: "50%", y: "65%", color: "255,132,54" };

  return (
    <div
      className={cn("absolute inset-0 overflow-hidden", immersive && "fixed inset-0 z-[100] touch-none bg-black", className)}
      onPointerDown={(event) => {
        if (!immersive || event.pointerType !== "touch" || !onLookChange) return;
        dragOrigin.current = { x: event.clientX, y: event.clientY, lookX, lookY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!immersive || !onLookChange) return;
        if (event.pointerType === "mouse") {
          onLookChange({
            x: ((event.clientX / window.innerWidth) * 2 - 1) * 12,
            y: ((event.clientY / window.innerHeight) * 2 - 1) * 9,
          });
        } else if (event.pointerType === "touch" && dragOrigin.current) {
          onLookChange({
            x: Math.max(-20, Math.min(20, dragOrigin.current.lookX + (dragOrigin.current.x - event.clientX) * 0.08)),
            y: Math.max(-14, Math.min(14, dragOrigin.current.lookY + (dragOrigin.current.y - event.clientY) * 0.08)),
          });
        }
      }}
      onPointerUp={() => { dragOrigin.current = null; }}
      onPointerCancel={() => { dragOrigin.current = null; }}
    >
      {video ? (
        <video
          key={video}
          src={video}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={alt}
          className="absolute inset-0 h-full w-full object-cover"
          style={eyeOffset || lookX || lookY ? {
            transform: `scale(1.28) translate(${eyeOffset * 1.5 - lookX * 0.5}%, ${lookY * 0.5}%)`,
            transition: "transform 110ms linear",
          } : undefined}
        />
      ) : image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={image} src={image} alt={alt ?? ""} className="absolute inset-0 h-full w-full object-cover" style={eyeOffset || lookX || lookY ? { transform: `scale(1.28) translate(${eyeOffset * 1.5 - lookX * 0.5}%, ${lookY * 0.5}%)`, transition: "transform 110ms linear" } : undefined} />
      ) : (
        <div
          className="absolute inset-0"
          style={eyeOffset || lookX || lookY ? {
            transform: `scale(1.28) translate(${eyeOffset * 1.5 - lookX * 0.5}%, ${lookY * 0.5}%)`,
            transition: "transform 110ms linear",
          } : undefined}
        >
          <SceneArt scene={sceneKey} />
        </div>
      )}

      {/* warm ambient bounce from the fire */}
      <div
        aria-hidden
        className={cn("pointer-events-none absolute inset-0 mix-blend-screen", flame && "scene-firelight")}
        style={{
          background: `radial-gradient(38% 42% at ${light.x} ${light.y}, rgba(${light.color},${video ? 0.13 : 0.2}), transparent 78%)`,
          opacity: flame ? 0.25 + heat * 0.45 : 0.08,
          transformOrigin: `${light.x} ${light.y}`,
        }}
      />

      {smoke && useProceduralFire &&
        fx.smoke.map((s, i) => (
          <span
            key={`s${i}`}
            className="fx-smoke"
            style={{
              left: `${s.left}%`,
              bottom: `${s.bottom}%`,
              width: `${s.w}%`,
              height: `${Math.round(s.w * 0.62)}%`,
              opacity: 0.3 + heat * 0.45,
              animationDelay: `${i * -3.4}s`,
            }}
          />
        ))}

      {flame && useProceduralFire &&
        fx.flames.map((f, i) => (
          <span
            key={`f${i}`}
            className="fx-flame"
            style={{
              left: `${f.left}%`,
              bottom: `${f.bottom}%`,
              width: `${f.w}%`,
              height: `${f.h}%`,
              opacity: 0.55 + heat * 0.45,
              animationDelay: `${f.delay ?? 0}s`,
              filter: `blur(${(1 + i * 0.4).toFixed(1)}px)`,
            }}
          />
        ))}

      {sparks && useProceduralFire &&
        [8, 17, 26, 35, 44, 53, 62, 71, 80, 89].map((left, index) => (
          <span
            key={`e${left}`}
            className="fx-ember"
            style={{
              left: `${left}%`,
              bottom: `${12 + (index % 4) * 7}%`,
              animationDelay: `${(index * 0.42).toFixed(2)}s`,
              animationDuration: `${3.4 + (index % 3) * 0.8}s`,
              // @ts-expect-error custom property consumed by the keyframes
              "--drift": `${index % 2 === 0 ? 14 : -18}px`,
            }}
          />
        ))}

      {flame && useProceduralFire && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#ff6b2c]/25 via-transparent to-transparent mix-blend-screen"
          style={{ opacity: 0.4 + heat * 0.6 }}
        />
      )}

      {audio && <audio key={audio} data-simulation-audio src={audio} autoPlay loop muted={!audioEnabled} preload="metadata" />}

      <div aria-hidden className={cn("pointer-events-none absolute inset-0", immersive ? "bg-gradient-to-t from-black/45 via-black/10 to-transparent" : "bg-gradient-to-t from-ink via-ink/35 to-transparent")} />
      {children}
    </div>
  );
}
