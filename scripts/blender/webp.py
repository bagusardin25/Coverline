"""6. Turns rendered frames into web pictures. Run with any Python that has Pillow."""
import glob, os
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
jobs = [(p, f"public/film/cast/{os.path.basename(p)[:-4]}.webp", (960, 1280), 84) for p in glob.glob("studio/frames/cast/*.png")]
jobs += [(p, f"public/film/curtain/{int(os.path.basename(p)[:-4]):02d}.webp", (1440, 900), 66) for p in glob.glob("studio/frames/curtain/*.png")]
# A phone holds its screen upright: half as many curtain frames, cut to that shape round the spot CurtainScene.tsx looks at.
jobs += [(f"studio/frames/curtain/{round(i * 47 / 23):04d}.png", f"public/film/curtain-tall/{i:02d}.webp", (470, 756), 68, (466, 0, 1026, 900)) for i in range(24) if os.path.exists(f"studio/frames/curtain/{round(i * 47 / 23):04d}.png")]
jobs += [(p, f"public/film/cast/{os.path.basename(p)[:-4]}-480.webp", (480, 640), 82) for p in glob.glob("studio/frames/cast/*.png")]
jobs += [(p, f"public/film/faces/{os.path.basename(p)[:-4]}.webp", (480, 600), 82) for p in glob.glob("studio/frames/faces/*.png")]
os.makedirs("public/film/faces", exist_ok=True); os.makedirs("public/film/curtain-tall", exist_ok=True)
for n in ("maya", "aisyah", "priya", "hannah"):
    if os.path.exists(f"studio/faces/{n}.png"): jobs += [(f"studio/faces/{n}.png", f"public/figure/face-{n}.webp", (1024, 1024), 86), (f"studio/faces/{n}_eye.png", f"public/figure/eye-{n}.webp", (256, 256), 88)]
for k, size in (("wide", (1600, 900)), ("tall", (720, 1280))):
    if os.path.exists(f"studio/frames/{k}/0000.png"): jobs.append((f"studio/frames/{k}/0000.png", f"public/film/{k}.webp", size, 80))
def one(j): im = Image.open(j[0]).convert("RGB"); im = im.crop(j[4]) if len(j) > 4 else im; im = im if im.size == j[2] else im.resize(j[2], Image.LANCZOS); im.save(j[1], quality=j[3], method=5); return os.path.getsize(j[1])
with ThreadPoolExecutor(8) as x: print(len(jobs), "pictures,", sum(x.map(one, jobs)) // 1024, "KB")
