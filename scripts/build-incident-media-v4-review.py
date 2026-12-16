"""Build review incident clips v4 - REAL fire footage segments (no static-image shake).
DOES NOT replace active media. Outputs to public/media/incident-scenes-review-v4/.
Uses RTX 4070 NVENC. Cuts real room fire videos into phase-specific short clips.
"""
from pathlib import Path
import subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
ROOMS = ROOT / "public" / "media" / "rooms"
OUT = ROOT / "public" / "media" / "incident-scenes-review-v4"
SMOKE_B = ROOT / "public" / "media" / "source" / "smoke-black.mp4"
SMOKE_W = ROOT / "public" / "media" / "source" / "smoke-white.mp4"

# (fire_video, safe_video_or_None)
SOURCES = {
    "warehouse":        (ROOMS/"warehouse/warehouse-fire.mp4",        None),
    "kitchen":          (ROOMS/"kitchen/kitchen-fire.mp4",            None),
    "gas-station":      (ROOMS/"gas-station/gas-station-fire.mp4",    None),
    "wooden-room":      (ROOMS/"building/building-fire.mp4",          ROOMS/"building/building-safe.mp4"),
    "transformer":      (ROOMS/"transformer/transformer-fire.mp4",    ROOMS/"transformer/transformer-safe.mp4"),
    "electrical-panel": (ROOMS/"electrical-panel/electrical-panel-fire.mp4", None),
    "industrial":       (ROOMS/"industrial/industrial-fire.mp4",      None),
}
PHASES = ["observe","escalate","controlled"]

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-1200:], file=sys.stderr)
        raise SystemExit(r.returncode)

def build(scene, phase):
    fire, safe = SOURCES[scene]
    dst = OUT / f"{scene}-{phase}.mp4"
    if phase == "observe":
        # real fire footage, early moment, gentle push-in
        vf = ("scale=1280:720,"
              "zoompan=z='min(zoom+0.00035,1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=24,"
              "eq=contrast=1.03:saturation=1.05,format=yuv420p")
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
               "-ss","0","-t","6","-i",str(fire),
               "-vf",vf,"-an",
               "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
    elif phase == "escalate":
        # real fire footage, later/harder moment, stronger push + slight shake + darker smoke feel
        vf = ("scale=1280:720,"
              "zoompan=z='min(zoom+0.0007,1.08)':x='iw/2-(iw/zoom/2)+sin(on/8)*2':y='ih/2-(ih/zoom/2)+sin(on/10)*2':d=1:s=1280x720:fps=24,"
              "eq=brightness=-0.02:contrast=1.10:saturation=1.18,format=rgba[bg];"
              f"[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.22[sm];"
              "[bg][sm]overlay=shortest=1:format=auto,format=yuv420p")
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
               "-ss","2","-t","6","-i",str(fire),
               "-stream_loop","-1","-i",str(SMOKE_B),
               "-filter_complex",vf,"-map","0:v?","-map","-0:a?","-an",
               "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
        # filter_complex uses [bg][sm] but we need to map [v]? actually our vf produces final [v] label? no.
        # easier build properly below
        cmd = None
    else:
        cmd = None

    if phase == "escalate":
        filter_complex = (
            "[0:v]scale=1280:720,"
            "zoompan=z='min(zoom+0.0007,1.08)':x='iw/2-(iw/zoom/2)+sin(on/8)*2':y='ih/2-(ih/zoom/2)+sin(on/10)*2':d=1:s=1280x720:fps=24,"
            "eq=brightness=-0.02:contrast=1.10:saturation=1.18,format=rgba[bg];"
            "[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.22[sm];"
            "[bg][sm]overlay=shortest=1:format=auto,format=yuv420p[v]"
        )
        cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
               "-ss","2","-t","6","-i",str(fire),
               "-stream_loop","-1","-i",str(SMOKE_B),
               "-filter_complex",filter_complex,"-map","[v]","-an",
               "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
    elif phase == "controlled":
        if safe and safe.exists():
            vf = ("scale=1280:720,"
                  "zoompan=z='if(eq(on,1),1.04,max(1.0,zoom-0.00025))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=24,"
                  "eq=brightness=0.01:contrast=1.02:saturation=0.95,format=yuv420p")
            cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
                   "-ss","0","-t","6","-i",str(safe),
                   "-vf",vf,"-an",
                   "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]
        else:
            # no safe clip: show calming fade-out from fire footage (desaturate/darken) + light smoke = controlled/suppressed look
            filter_complex = (
                "[0:v]scale=1280:720,"
                "zoompan=z='if(eq(on,1),1.05,max(1.0,zoom-0.0003))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=24,"
                "eq=brightness='-0.04*min(t/4,1)':contrast=1.0:saturation='1-0.55*min(t/4,1)',format=rgba[bg];"
                "[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.18[sm];"
                "[bg][sm]overlay=shortest=1:format=auto,format=yuv420p[v]"
            )
            cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y",
                   "-ss","0","-t","6","-i",str(fire),
                   "-stream_loop","-1","-i",str(SMOKE_W),
                   "-filter_complex",filter_complex,"-map","[v]","-an",
                   "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","23","-movflags","+faststart",str(dst)]

    run(cmd)
    print(f"ok {dst.relative_to(ROOT)}")

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sel = sys.argv[1:]
    scenes = sel if sel else list(SOURCES.keys())
    for scene in scenes:
        for phase in PHASES:
            build(scene, phase)

if __name__ == '__main__':
    main()
