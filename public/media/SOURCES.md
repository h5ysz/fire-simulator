# GCC LAB Fire Simulator — media sources & licences

The media folder contains legacy stock footage and locally rendered synthetic
incident reconstructions. Source and licence information is listed by asset
below; synthetic clips can be rebuilt with `scripts/build-incident-media.py`.

## Source assets

| Asset | Origin | Licence | Used for |
| --- | --- | --- | --- |
| `source/transformer-yard.jpg` | Wikimedia Commons — electrical substation / transformer yard | CC0 (public domain) | Transformer room fire + calm background |
| `source/flames-burst.mp4` | Mixkit Free Stock Video — fire/flame burst | Mixkit Free Licence (free commercial use, no attribution required) | Flame overlay in every room; source for the transparent login-page fire accent |\n| `brand/realistic-fire-overlay.webm` | Derived locally from `source/flames-burst.mp4` by keying out black and encoding VP9 alpha | Same Mixkit Free Licence as source | Soft, transparent fire accent on the staff login panel |
| `source/smoke-black.mp4` | Mixkit Free Stock Video — black smoke | Mixkit Free Licence | Smoke overlay, warehouse/fire-base scenes |
| `source/smoke-white.mp4` | Mixkit Free Stock Video — white/grey smoke | Mixkit Free Licence | Smoke overlay, building/panel scenes |
| `source/industrial.mp4` | Mixkit Free Stock Video — industrial plant | Mixkit Free Licence | Gas station + industrial base footage |
| `source/firefighters.mp4` | Mixkit Free Stock Video — firefighters in action | Mixkit Free Licence | Reserved for future response clip |
| `audio/alarm.mp3` | Mixkit Free Sound Effect — fire alarm / siren | Mixkit Free Licence | Loop audio for active-hazard stages |

Licence references:
- Mixkit Free Licence: https://mixkit.co/license/
- Wikimedia Commons CC0: https://creativecommons.org/publicdomain/zero/1.0/

## Existing stock-based room clips (`rooms/`)

These earlier clips remain in the repository for backwards compatibility. The
scenario seed now attaches the phase-specific clips under `incident-scenes/`.

| Room | Legacy active incident clip | Legacy room still |
| --- | --- | --- |
| Transformer | `transformer/transformer-fire.mp4` | `source/transformer-yard.jpg` |
| Kitchen | `kitchen/kitchen-fire.mp4` | `rooms/kitchen/kitchen-environment.png` |
| Warehouse | `warehouse/warehouse-fire.mp4` | `rooms/warehouse/warehouse-environment.png` |
| Gas station | `gas-station/gas-station-fire.mp4` | `rooms/gas-station/gas-station-environment.png` |
| Building | `building/building-fire.mp4` | `rooms/building/wooden-room-environment.png` |
| Electrical panel | `electrical-panel/electrical-panel-fire.mp4` | `rooms/electrical-panel/electrical-panel-environment.png` |
| Industrial | `industrial/industrial-fire.mp4` | `rooms/industrial/industrial-environment.png` |

## Phase-specific incident scene clips (`incident-scenes/`)

There are three short clips for each room: `observe`, `escalate`, and
`controlled`. Each begins with a room-specific still generated locally with
Segmind SSD-1B, then uses a restrained NVENC camera push for motion. The depicted
ignition point is the scenario's equipment or fuel source (fryer, panel,
transformer, hydraulic pump, cartons, leaking filling-station dispenser hose,
or paper bin). Escalation
changes the incident state; controlled scenes show the aftermath without active
flames. These are synthetic reconstructions, not documentary footage or a
physics-based fire simulation. There is no pasted flame overlay. No generated
audio is embedded; the separate alarm remains manually controlled by the trainee
and administrator.

| Room | Observe | Escalate | Controlled |
| --- | --- | --- | --- |
| Transformer | `transformer-observe.mp4` | `transformer-escalate.mp4` | `transformer-controlled.mp4` |
| Kitchen | `kitchen-observe.mp4` | `kitchen-escalate.mp4` | `kitchen-controlled.mp4` |
| Warehouse | `warehouse-observe.mp4` | `warehouse-escalate.mp4` | `warehouse-controlled.mp4` |
| Filling-station forecourt | `gas-station-observe.mp4` | `gas-station-escalate.mp4` | `gas-station-controlled.mp4` |
| Wooden archive | `wooden-room-observe.mp4` | `wooden-room-escalate.mp4` | `wooden-room-controlled.mp4` |
| Electrical panel | `electrical-panel-observe.mp4` | `electrical-panel-escalate.mp4` | `electrical-panel-controlled.mp4` |
| Industrial pump | `industrial-observe.mp4` | `industrial-escalate.mp4` | `industrial-controlled.mp4` |

The renders are 1280×720 H.264 clips with gentle camera motion, encoded using
the RTX 4070's NVENC encoder from the source stills in
`.media-enhance-work/incident-final/`. Rebuild them with
`python scripts/build-incident-media.py`.

## Generated room environments

The six `rooms/*/*-environment.png` environment stills were generated locally
with Segmind SSD-1B using the RTX 4070. The model weights are licensed Apache-2.0:
https://huggingface.co/segmind/SSD-1B. They are synthetic environment images,
not documentary fire footage. The transformer still is the existing Wikimedia
Commons CC0 photograph.

## How the media is wired

- `prisma/seed.ts` → `REALISM` map + `seedRealismMedia()` attaches the three
  incident phases and the alarm to each scenario. Initial and discovery stages
  show `observe`; risk branches and unsafe answer feedback show `escalate`; only
  a completed safe response shows `controlled`. Running the seed again is idempotent.
- Attempts freeze a snapshot at start, so re-seeding media never rewrites the
  evidence of past attempts.
- The runner also shows a room-specific response procedure and extinguisher
  guidance in both standard and immersive views. Site emergency plans and the
  actual extinguisher label take precedence over this training summary.
- The runner plays stage video/audio and shows the outcome clip in the feedback
  panel before the trainee continues. Correct answers and critical flags are
  still revealed by the server only, never in the client bundle.
