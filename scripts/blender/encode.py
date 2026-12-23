"""7. Joins the film frames into small, silent, looping MP4s with Blender's own encoder.
   blender -b -P encode.py -- wide 1600 900 H264 24 wide.mp4
   The last numbers are the quality (lower is better and bigger) and the file. AV1 is a third of the size, H264 is for browsers without it."""
import os, sys, glob
sys.path.insert(0, os.path.dirname(__file__))
from kit import *
name, w, h, codec, crf, file = sys.argv[sys.argv.index("--") + 1:]; clear(); s = bpy.context.scene
frames = sorted(os.path.basename(p) for p in glob.glob(os.path.join(STUDIO, "frames", name, "*.png")))
q = s.sequence_editor_create(); strip = q.strips.new_image("film", os.path.join(STUDIO, "frames", name, frames[0]), 1, 1)
for f in frames[1:]: strip.elements.append(f)
s.frame_start, s.frame_end, s.render.fps = 1, len(frames), 24; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = int(w), int(h), 100
s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"; s.render.use_sequencer = True
i = s.render.image_settings
if hasattr(i, "media_type"): i.media_type = "VIDEO"
i.file_format = "FFMPEG"; m = s.render.ffmpeg; m.format = "MPEG4"; m.codec = codec; m.audio_codec = "NONE"; m.constant_rate_factor = "CUSTOM"; m.custom_constant_rate_factor = int(crf); m.gopsize = 72; m.ffmpeg_preset = "GOOD" if codec == "AV1" else "BEST"
out = os.path.join(ROOT, "public", "film", file); s.render.filepath = out; s.render.use_file_extension = False; bpy.ops.render.render(animation=True); print("OK", name, len(frames), os.path.getsize(out) // 1024, "KB")
