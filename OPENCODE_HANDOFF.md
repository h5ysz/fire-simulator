# OpenCode handoff: Fire Simulator

Read this before continuing work in this repository. The project is `GCCLAB-Fire-Simulator`.

## Recent implementation changes

- The simulation runner now uses a single full-screen immersive view with stronger phone-orientation, mouse, and touch-drag panning; the duplicated side-by-side image has been removed. It is still a 2D scene view, not true stereoscopic/360 WebXR.
- Room/stage media remain visible while answer feedback is shown. If the chosen answer has outcome media, that image/video is shown during feedback; continuing then switches to the next stage's authored media. Scenario scene video remains the fallback when a stage has no media.
- `prisma/seed.ts` now attaches three phase-specific incident clips per scenario. `observe` shows the ignition at the scenario equipment, `escalate` depicts the incident spreading, and `controlled` shows the aftermath without active flames. A safe first action keeps the incident visible while the next decision is pending; only a completed safe response transitions to `controlled`. Unsafe outcomes show the escalation clip. These are synthetic SSD-1B reconstructions with a subtle camera push, not documentary footage or a physics-based fire simulation. The old flame-overlay clips remain in the repository but are no longer attached by the current seed.
- The runner displays a bilingual procedure and extinguisher card matched to each room, including in immersive mode. Electrical yard trainees are instructed to evacuate and leave suppression to specialists after verified isolation; kitchen guidance prioritizes the fixed hood system before Class K.
- The simulation audio ramps up gradually instead of starting at full volume.
- The instructor can control whether the alarm is triggered; it should not start automatically. Review the runner and room controls before changing alarm behavior.
- Room administration and API/service code were updated to persist room media and simulation settings. `prisma/schema.prisma` has a new field; check migration/database requirements before deployment.
- The scene stage avoids drawing a second procedural fire over a supplied room video or image.
- Review corrections in this pass: the transformer scenario is 11 kV and trainees must not attempt portable-extinguisher attack; fire crews take over after authorized isolation. The kitchen sequence now activates the fixed hood system before a trained person considers Class K. The petrol story is a filling-station dispenser incident so the room, scene and steps agree. Fuel-pool response is evacuation/isolation/fire-service, not trainee extinguisher use.
- Local seed was rerun after these edits. Built-in v1 scenario copy/questions now sync on reseed even when the scenario has attempts; previously started attempts retain their frozen snapshots. The local database was checked to confirm the revised transformer, petrol-dispenser and kitchen responses are present.
- `seedRealismMedia()` now preserves non-seed stage, audio, answer-outcome and scenario-video media chosen/uploaded by staff. Only built-in media URLs are refreshed. Built-in v1 stage copy is synchronized on reseed; active attempts retain the frozen scenario snapshot.
- The landing page now uses the kitchen's equipment-origin scene clip instead of the rejected legacy flame-overlay video. Entering/exiting immersive mode reapplies the gradual alarm-volume ramp so a newly mounted player does not start loudly.
- The landing page's kitchen preview now uses `public/media/incident-scenes/kitchen-observe.mp4`; entering immersive mode reapplies the gradual audio ramp. Preserve all existing user changes and review `git status` before editing.

## RTX 4070 media work

- Six distinct AI-generated environment stills remain under `public/media/rooms/**/**-environment.png`. Twenty-one phase stills in `.media-enhance-work/incident-final/` depict seven scenario-specific incidents at three phases. Gas imagery is matched to a filling-station forecourt. Their NVENC-rendered clips are in `public/media/incident-scenes/`.
- Rebuild the clips from the stills with `python scripts/build-incident-media.py`. The older flame-overlay experiment is still rejected and must not be used.
- `prisma/seed.ts` wires each incident phase to stage and answer media. Re-run the project seed for new attempts to pick up the new references; already started attempts keep their frozen snapshot.
- Synthetic images vary in fidelity and are not actual recorded footage. Keep that distinction clear in demos and training materials.
- The background model was Segmind SSD-1B (Apache-2.0 model license). Existing stock source clips remain in `public/media/source/`.

## Next work

1. The in-app "immersive" view is still a 2D clip with gyro/pointer pan; it is not WebXR, stereoscopic, or a 360-degree VR scene. Do not describe it as actual headset simulation.
2. The phase clips are six-second gentle camera pushes on synthetic stills, not temporally animated fire. Continue improving true equipment interaction/animation and inspect every room on phones before calling it realistic.
3. Inspect the new clips on target phones and tune any generated still that misrepresents the room or equipment.
4. Check database migration needs for `prisma/schema.prisma` before running against a shared database.
5. Explain clearly which media are AI-generated stills and which are actual footage.

No commit or push has been made. The changes are local in this working tree; GitHub/OpenCode cloud will not receive them unless the user commits and pushes, or OpenCode opens this same local folder.
