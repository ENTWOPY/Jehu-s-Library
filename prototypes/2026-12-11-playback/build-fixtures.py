# Created: 2026-12-11. Original synthetic audio, no external recordings.
from pathlib import Path
import subprocess, hashlib, json
root=Path(__file__).parent
tracks=[]
for mode,duration in [('quick',4),('long',660)]:
 for n,freq in enumerate([220,277,330],1):
  path=root/f'media/2026-12-11-{mode}-{n}.mp3'
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',f'sine=frequency={freq}:sample_rate=22050:duration={duration}','-af','volume=0.15','-c:a','libmp3lame','-b:a','32k','-metadata','date=2026-12-11',str(path)],check=True)
  data=path.read_bytes();tracks.append(dict(mode=mode,title=f'Chapter {n}',url=str(path.relative_to(root)),duration=duration,bytes=len(data),sha256=hashlib.sha256(data).hexdigest()))
(root/'manifest.json').write_text(json.dumps(dict(created='2026-12-11',tracks=tracks),indent=2)+'\n')
