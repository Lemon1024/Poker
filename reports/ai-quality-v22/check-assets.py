import json,sys,hashlib
from pathlib import Path
sys.path.insert(0,'tools')
import android_release as a
assets=a.ASSETS+a.STRATEGY_ASSETS
assert len(set(assets))==len(assets)
assert all(Path(p).is_file() for p in assets)
host=Path('android/src/org/rivernotes/poker/MainActivity.java').read_text(encoding='utf8')
denied=[p for p in assets if ('case "/'+p+'":') not in host and not p.startswith('data/training/')]
assert not denied,denied
out={'count':len(assets),'missing':denied,'sha256':{p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in assets}}
Path('reports/ai-quality-v22/assets.json').write_text(json.dumps(out,indent=2),encoding='utf8')
print(len(assets),'verified')
