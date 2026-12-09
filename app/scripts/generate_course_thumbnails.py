"""Regenerate bundled list thumbnails; full-resolution course assets are not changed."""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import tempfile

app = Path(__file__).resolve().parents[1]
public = app / 'public'
pkg = public / 'course-package'
out = public / 'course-thumbnails'
index = json.loads((pkg / 'formal-v1.1/learning-index.json').read_text(encoding='utf-8'))
covers = {}
for frame in index['event_frames']:
    if frame.get('image'):
        covers.setdefault(frame['scene_id'], frame['image'])

def generate(path):
    original = pkg / path
    # This scene has an existing corrected illustration in the application bundle.
    if path == 'event-frames/SC-C01-014-E01.webp':
        original = app / 'src/assets/sc-c01-014-cover-repair.webp'
    name = path.replace('/', '--').rsplit('.', 1)[0] + '.webp'
    with tempfile.TemporaryDirectory(dir=out) as temp:
        dest = Path(temp) / name
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1',
                        '-filter_threads', '1', '-i', str(original), '-frames:v', '1',
                        '-vf', "scale='min(480,iw)':-2", '-c:v', 'libwebp', '-threads', '1',
                        '-quality', '74', str(dest)], check=True)
        size = dest.stat().st_size
        if size >= original.stat().st_size:
            return None
        os.replace(dest, out / name)
        return path, name, original.stat().st_size, size

out.mkdir(exist_ok=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    rows = [row for row in pool.map(generate, sorted(set(covers.values()))) if row]
manifest = app / 'src/security/course-thumbnails.json'
manifest.write_text(json.dumps({path: name for path, name, *_ in rows}, indent=2) + '\n', encoding='utf-8')
print(f'{len(rows)}/{len(covers)} compressed: {sum(row[2] for row in rows):,} -> {sum(row[3] for row in rows):,} bytes')
