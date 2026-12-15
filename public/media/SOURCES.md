# GCC LAB Fire Simulator — media sources & licences

All clips in this folder are composed locally with `ffmpeg` from free / CC0
source media. No copyrighted or unlicensed material is included. The original
sources are kept under `public/media/source/` so every composed clip can be
rebuilt with `scripts/make-media.ps1`.

## Source assets

| Asset | Origin | Licence | Used for |
| --- | --- | --- | --- |
| `source/transformer-yard.jpg` | Wikimedia Commons — electrical substation / transformer yard | CC0 (public domain) | Transformer room fire + calm background |
| `source/flames-burst.mp4` | Mixkit Free Stock Video — fire/flame burst | Mixkit Free Licence (free commercial use, no attribution required) | Flame overlay in every room |
| `source/smoke-black.mp4` | Mixkit Free Stock Video — black smoke | Mixkit Free Licence | Smoke overlay, warehouse/fire-base scenes |
| `source/smoke-white.mp4` | Mixkit Free Stock Video — white/grey smoke | Mixkit Free Licence | Smoke overlay, building/panel scenes |
| `source/industrial.mp4` | Mixkit Free Stock Video — industrial plant | Mixkit Free Licence | Gas station + industrial base footage |
| `source/firefighters.mp4` | Mixkit Free Stock Video — firefighters in action | Mixkit Free Licence | Reserved for future response clip |
| `audio/alarm.mp3` | Mixkit Free Sound Effect — fire alarm / siren | Mixkit Free Licence | Loop audio for active-hazard stages |

Licence references:
- Mixkit Free Licence: https://mixkit.co/license/
- Wikimedia Commons CC0: https://creativecommons.org/publicdomain/zero/1.0/

## Composed room clips (`rooms/`)

Each room clip is 1280×720 H.264/AAC, ~8 s, fast-start, with alarm audio
embedded. A matching calm/`safe` clip is used after the trainee chooses a
correct, controlled response so the visible scene changes with the decision.

| Room | Fire clip | Calm clip |
| --- | --- | --- |
| Transformer | `transformer/transformer-fire.mp4` | `transformer/transformer-safe.mp4` |
| Kitchen | `kitchen/kitchen-fire.mp4` | `building/building-safe.mp4` |
| Warehouse | `warehouse/warehouse-fire.mp4` | `building/building-safe.mp4` |
| Gas station | `gas-station/gas-station-fire.mp4` | `building/building-safe.mp4` |
| Building | `building/building-fire.mp4` | `building/building-safe.mp4` |
| Electrical panel | `electrical-panel/electrical-panel-fire.mp4` | `building/building-safe.mp4` |
| Industrial | `industrial/industrial-fire.mp4` | `building/building-safe.mp4` |

## How the media is wired

- `prisma/seed.ts` → `REALISM` map + `seedRealismMedia()` attaches three
  `ScenarioMedia` rows per scenario (fire video, calm video, alarm audio) and
  binds them to stages (`mediaId`, `audioMediaId`) and decision answers
  (`outcomeMediaId`). Running the seed again is idempotent.
- Attempts freeze a snapshot at start, so re-seeding media never rewrites the
  evidence of past attempts.
- The editor (`/scenario-library/[id]`) can change or upload scene video, scene
  audio and per-answer outcome video from the scenario media library.
- The runner plays stage video/audio and shows the outcome clip in the feedback
  panel before the trainee continues. Correct answers and critical flags are
  still revealed by the server only, never in the client bundle.
