"""Build review incident clips (v2) - clearer state motion. DOES NOT replace active media.
Outputs to public/media/incident-scenes-review/ for approval.
Uses RTX 4070 NVENC. Synthetic stills + simple motion/smoke cues.
"""
from pathlib import Path
import subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / ".media-enhance-work" / "incident-final"
OUT = ROOT / "public" / "media" / "incident-scenes-review"
SMOKE = ROOT / "public" / "media" / "source" / "smoke-black.mp4"
SMOKE_W = ROOT / "public" / "media" / "source" / "smoke-white.mp4"

SCENES = ["warehouse","kitchen","gas-station","wooden-room","transformer","electrical-panel","industrial"]
PHASES = ["observe","escalate","controlled"]

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-1000:], file=sys.stderr)
        raise SystemExit(r.returncode)

def build(scene, phase):
    img = SOURCE / f"{scene}-{phase}.jpg"
    if not img.exists():
        raise FileNotFoundError(img)
    dst = OUT / f"{scene}-{phase}.mp4"
    if phase == "observe":
        z = "z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        eq = "eq=brightness=0.012*sin(2*PI*t*4):contrast=1.03:saturation=1.08"
        smoke = SMOKE_W
        smoke_opacity = 0.18
    elif phase == "escalate":
        # no on-frame expression vars beyond t/PI; keep simple
        z = "z='min(zoom+0.00075,1.09)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-sin(on/24*1.5)*2'"
        eq = "eq=brightness=0.03*sin(2*PI*t*6)-0.01:contrast=1.08:saturation=1.18"
        smoke = SMOKE
        smoke_opacity = 0.32
    else:
        z = "z='if(eq(on,1),1.06,max(1.0,zoom-0.00035))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        eq = "eq=brightness=-0.02:contrast=1.02:saturation=0.85"
        smoke = None
        smoke_opacity = 0.0

    vf_base = f"scale=1280:720,zoompan={z}:d=144:s=1280x720:fps=24,{eq},format=rgba"
    if smoke and smoke.exists():
        filter_complex = (
            f"[0:v]{vf_base}[bg];"
            f"[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa={smoke_opacity}[sm];"
            f"[bg][sm]overlay=shortest=1:format=auto,format=yuv420p[v]"
        )
        cmd = [
            "ffmpeg","-hide_banner","-loglevel","error","-y",
            "-loop","1","-framerate","24","-i",str(img),
            "-stream_loop","-1","-i",str(smoke),
            "-filter_complex",filter_complex,
            "-map","[v]","-t","6","-an",
            "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","24",
            "-movflags","+faststart", str(dst)
        ]
    else:
        vf = f"scale=1280:720,zoompan={z}:d=144:s=1280x720:fps=24,{eq},format=yuv420p"
        cmd = [
            "ffmpeg","-hide_banner","-loglevel","error","-y",
            "-loop","1","-framerate","24","-i",str(img),
            "-vf",vf,
            "-t","6","-an",
            "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","24",
            "-movflags","+faststart", str(dst)
        ]
    run(cmd)
    print(f"ok {dst.relative_to(ROOT)}")

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sel = sys.argv[1:]
    scenes = sel if sel else SCENES
    for scene in scenes:
        for phase in PHASES:
            build(scene, phase)

if __name__ == '__main__':
    main()
