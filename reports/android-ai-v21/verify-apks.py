from pathlib import Path
import hashlib, json, re
from zipfile import ZipFile
out=Path(__file__).resolve().parent
root=out.parents[1]
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def digest(b):return hashlib.sha256(b).hexdigest()
frozen=read(root/'reports/ai-quality-v21/frozen.json')
gate=read(root/'reports/ai-quality-v21/gate.json')
assert gate['verdict']=='PASS' and gate['signature']==frozen['signature']
for k,v in frozen['inputs'].items():assert digest((root/k).read_bytes())==v,k
old=read(out/'apk-before.json')
for k,v in old.items():assert digest((root/k).read_bytes())==v,k
cert=read(root/'reports/android-build-strategy-v13-release.json')['signer_certificate_sha256']
manifest={}
for mode in ['debug','release']:
 r=read(root/f'reports/android-build-strategy-v14-{mode}-2.json')
 p=root/'dist'/r['artifact']
 assert digest(p.read_bytes())==r['sha256']
 assert r['signer_certificate_sha256']==cert and r['signature_verified'] and r['zip_alignment_verified']
 assert r['package']=='org.rivernotes.poker' and r['version_name']=='11.3' and r['version_code']==14 and r['debuggable']==(mode=='debug')
 with ZipFile(p) as z:
  hashes={k[7:]:digest(z.read(k)) for k in z.namelist() if k.startswith('assets/')}
  assert hashes==r['assets']
  for k,v in hashes.items():assert digest((root/k).read_bytes())==v,k
  assert b'const released=true;' in z.read("assets/battle/value-release.js")
  for k,v in frozen['inputs'].items():
   if not k.startswith("tools/"):assert hashes[k]==v,k
  for name in ('index.html','battle/index.html'):
   for script in re.findall(r'<script defer src="([^"]+)"',z.read('assets/'+name).decode()):
    script=(root/Path(name).parent/script).resolve().relative_to(root).as_posix()
    assert script in hashes
    assert 'case "/'+script+'":' in (root/'android/src/org/rivernotes/poker/MainActivity.java').read_text(encoding='utf8')
  if mode=='debug': debug=hashes
  else: assert debug==hashes
 manifest[mode]={'name':p.name,'sha256':r['sha256'],'bytes':p.stat().st_size,'assets':len(hashes),'debuggable':r['debuggable']}
manifest.update(previousApksIntact=len(old),matchesOldCertificate=True,frozen=frozen['signature'],assetsIdentical=True)
(out/'apk-audit-final.json').write_text(json.dumps(manifest,indent=2),encoding='utf8')
print(json.dumps(manifest))
