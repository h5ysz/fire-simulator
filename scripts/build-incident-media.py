"""Render generated incident stills as short, gently moving scene clips.

The camera push adds motion without pasting artificial flames over equipment.
The source stills live in .media-enhance-work/incident-final and are synthetic.
"""

from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / ".media-enhance-work" / "incident-final"
OUTPUT = ROOT / "public" / "media" / "incident-scenes"
SCENES = (
    "warehouse",
    "kitchen",
    "gas-station",
    "wooden-room",
    "transformer",
    "electrical-panel",
    "industrial",
)
PHASES = ("observe", "escalate", "controlled")


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for scene in SCENES:
        for phase in PHASES:
            image = SOURCE / f"{scene}-{phase}.jpg"
            if not image.exists():
                raise FileNotFoundError(image)
            destination = OUTPUT / f"{scene}-{phase}.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                    "-loop", "1", "-framerate", "24", "-i", str(image),
                    "-vf",
                    "zoompan=z='min(zoom+0.00035,1.045)':d=1:s=1280x720:fps=24,format=yuv420p",
                    "-t", "6", "-an", "-c:v", "h264_nvenc", "-preset", "p5",
                    "-rc", "vbr", "-cq", "25", "-movflags", "+faststart",
                    str(destination),
                ],
                check=True,
            )
            print(f"rendered {destination.relative_to(ROOT)}", flush=True)


if __name__ == "__main__":
    main()
