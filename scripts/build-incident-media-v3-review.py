"""Build review incident clips v3 - real moving fire/smoke composited on room stills.
DOES NOT replace active media. Outputs to public/media/incident-scenes-review-v3/.
Uses RTX 4070 NVENC. Composites stock flame/smoke motion over scenario-specific stills.
"""
from pathlib import Path
import subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / ".media-enhance-work" / "incident-final"
OUT = ROOT / "public" / "media" / "incident-scenes-review-v3"
FLAMES = ROOT / "public" / "media" / "source" / "flames-burst.mp4"
SMOKE_B = ROOT / "public" / "media" / "source" / "smoke-black.mp4"
SMOKE_W = ROOT / "public" / "media" / "source" / "smoke-white.mp4"

# per-scene fire placement (x,y,w,h) relative to 1280x720 composition
# tuned roughly to equipment location in each generated still
PLACEMENT = {
    "kitchen":          dict(x=700,y=300,w=420,h=360),
    "transformer":      dict(x=430,y=180,w=420,h=420),
    "gas-station":      dict(x=520,y=260,w=360,h=380),
    "warehouse":        dict(x=420,y=220,w=520,h=420),
    "wooden-room":      dict(x=620,y=260,w=420,h=380),
    "electrical-panel": dict(x=470,y=170,w=340,h=420),
    "industrial":       dict(x=430,y=220,w=500,h=430),
}

SCENES = ["warehouse","kitchen","gas-station","wooden-room","transformer","electrical-panel","industrial"]
PHASES = ["observe","escalate","controlled"]

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print("CMD:", " ".join(cmd[:12]), "...", file=sys.stderr)
        print(r.stderr[-1200:], file=sys.stderr)
        raise SystemExit(r.returncode)

def build(scene, phase):
    img = SRC / f"{scene}-{phase}.jpg"
    if not img.exists():
        raise FileNotFoundError(img)
    dst = OUT / f"{scene}-{phase}.mp4"
    p = PLACEMENT[scene]
    # base camera motion
    if phase == "observe":
        z = "z='min(zoom+0.00045,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        eq = "eq=brightness=0.01*sin(2*PI*t*3):contrast=1.04:saturation=1.05"
        fire_scale = 0.75
        fire_op = 0.72
        smoke = SMOKE_W
        smoke_op = 0.22
        tdur = 6
    elif phase == "escalate":
        z = "z='min(zoom+0.0008,1.09)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-sin(on/24*1.2)*2'"
        eq = "eq=brightness=0.03*sin(2*PI*t*7)-0.015:contrast=1.08:saturation=1.15"
        fire_scale = 1.0
        fire_op = 0.90
        smoke = SMOKE_B
        smoke_op = 0.38
        tdur = 6
    else: # controlled - no active flames, residual smoke only, slight pullback
        z = "z='if(eq(on,1),1.06,max(1.0,zoom-0.00035))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        eq = "eq=brightness=-0.03:contrast=1.02:saturation=0.80"
        fire_scale = 0.0
        fire_op = 0.0
        smoke = SMOKE_W
        smoke_op = 0.16
        tdur = 6

    fw = int(p['w'] * (fire_scale if fire_scale>0 else 1))
    fh = int(p['h'] * (fire_scale if fire_scale>0 else 1))
    fx = p['x'] + (p['w']-fw)//2
    fy = p['y'] + (p['h']-fh)//2

    base = f"[0:v]scale=1280:720,zoompan={z}:d=144:s=1280x720:fps=24,{eq},format=rgba[bg];"
    if phase == "controlled":
        # only faint smoke
        fc = (
            base +
            f"[2:v]scale=1280:720,format=rgba,colorchannelmixer=aa={smoke_op}[sm];"
            f"[bg][sm]overlay=shortest=1:format=auto,format=yuv420p[v]"
        )
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
               "-loop","1","-framerate","24","-i",str(img),
               "-stream_loop","-1","-i",str(FLAMES), # dummy unused? no, keep inputs aligned
               "-stream_loop","-1","-i",str(smoke),
               "-filter_complex",fc,"-map","[v]","-t",str(tdur),"-an",
               "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
    else:
        # fire + smoke
        fc = (
            base +
            f"[1:v]scale={fw}:{fh},format=rgba,colorkey=0x000000:0.20:0.10,colorchannelmixer=aa={fire_op}[fire];"
            f"[2:v]scale=1280:720,format=rgba,colorchannelmixer=aa={smoke_op}[sm];"
            f"[bg][fire]overlay={fx}:{fy}:shortest=1:format=auto[tmp];"
            f"[tmp][sm]overlay=shortest=1:format=auto,format=yuv420p[v]"
        )
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
               "-loop","1","-framerate","24","-i",str(img),
               "-stream_loop","-1","-i",str(FLAMES),
               "-stream_loop","-1","-i",str(smoke),
               "-filter_complex",fc,"-map","[v]","-t",str(tdur),"-an",
               "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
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
