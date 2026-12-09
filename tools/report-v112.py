"""Verify release files and recorded v11.2 evidence from the repository root."""
from pathlib import Path
import json,hashlib,zipfile
out=Path('reports/v11.2')
def read(p):
    return json.loads(Path(p).read_text(encoding='utf8'))
def sha(data):
    return hashlib.sha256(data).hexdigest()
assets=[]
old=read('reports/android-build-strategy-v12-release-3.json')
for manifest in ('desktop-scenario-v13','android-build-strategy-v13-debug','android-build-strategy-v13-release'):
    m=read('reports/'+manifest+'.json')
    package=Path('dist')/m['artifact']
    assert sha(package.read_bytes())==m['sha256']
    apk=package.suffix=='.apk'
    if apk:
        assert m['signer_certificate_sha256']==old['signer_certificate_sha256']
        assert m['version_code']==13 and m['version_name']=='11.2' and m['package']==old['package']
        assert m['debuggable']==('debug' in manifest)
    else:
        desktop=m['assets']
    assert m['assets']==desktop
    with zipfile.ZipFile(package) as archive:
        prefix='assets/' if apk else ''
        entries=[name[len(prefix):] for name in archive.namelist() if name.startswith(prefix) and not name.endswith('/')]
        assert sorted(entries)==sorted(desktop)
        for name,h in desktop.items():
            assert sha(archive.read(prefix+name))==h==sha(Path(name).read_bytes()),name
    assets.append(dict(file=package.name,sha256=m['sha256'],bytes=package.stat().st_size,assets=len(desktop),certificate=m.get('signer_certificate_sha256')))
(out/'artifacts.json').write_text(json.dumps(assets,indent=2),encoding='utf8')
def save(name,obj):
    (out/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n',encoding='utf8')

prior=read('reports/desktop-scenario-v12-5.json')
assert set(prior['assets'])==set(desktop)
for f,digest in prior['assets'].items():
    assert sha((Path('.work/v112/base')/f).read_bytes())==digest,f
    assert sha((Path('.work/v112/ship')/f).read_bytes())==desktop[f],f
delta=sorted(f for f,h in desktop.items() if h!=prior['assets'][f])
assert delta==sorted('''battle/action-panel.js battle/table-view.js battle/style.css
training/index.html training/ui.js training/style.css training/scenario-ui.js training/scenario.css
preflop/index.html preflop/ui.js strategy/index.html strategy/style.css strategy/ui.js'''.split()),delta
base=read(out/'baseline-files.json')
changed={f:{'before':h,'after':sha(Path(f).read_bytes())} for f,h in base.items() if sha(Path(f).read_bytes())!=h}
for f in changed:
    assert f in delta or f.startswith(('tests/','docs/')) or f in ['android/AndroidManifest.xml','README.md'],f
for f in ['tests/v112-hub.cjs','tests/v112-map.cjs','tests/v112-screens.cjs','tools/report-v112.py']:
    assert f not in base
    changed[f]={'before':None,'after':sha(Path(f).read_bytes())}
save('changes.json',{'files':changed,'packagedChanges':delta,'unchangedWebAssets':len(desktop)-len(delta)})
before,after=[read(out/x/'result.json') for x in ('before','after')]
assert before['models']==after['models'] and not before['errors'] and not after['errors']
for result in after['models'].values():
    assert result['target']==.001 and result['error']<=.001 and result['infos']==64
for folder,log in (('before',before),('after',after)):
    for row in log['cases']:
        name=f"{row['name']}-{row['width']}.png"
        assert (out/folder/name).read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
        if folder=='after':
            assert row['scrollWidth']<=row['width'],row
assert len(after['cases'])==56 and len(before['cases'])==9
runs={}
for folder in ['delivery','layout-check','supplement']:
    for line in (out/folder/'exits.txt').read_text(encoding='utf8').splitlines():
        test,rc=line.split()
        runs.setdefault(test,[]).append({'log':folder+'/'+test+'/log.txt','exit':int(rc)})
for line in (out/'extra.txt').read_text(encoding='utf8').splitlines():
    test,rc=line.split()
    log={'battle-settlement-browser':'settlement/log.txt','v112-screens':'after/log.txt','database':'database.log'}[test]
    runs.setdefault(test,[]).append({'log':log,'exit':int(rc)})
for name,attempts in runs.items():
    assert attempts[-1]['exit']==0,name
    assert (out/attempts[-1]['log']).exists(),name
for sub in ('upgrade-v10','upgrade'):
    report=read(out/sub/'upgrade.json')
    assert report['status']=='passed' and report['target']['sha256']==assets[0]['sha256']
    assert not report['network'] and not report['errors']
    a,b=(report['baseline'],report['current']) if sub=='upgrade' else (report['v10'],report['v11'])
    assert len(a['hashes'])==8 and a==b
    if sub=='upgrade':assert report['restoredRoundsAndCheckpoint']
for file,count in [('baseline',202),('core',202),('database',10),('t1',21),('t4',8)]:
    log=(out/(file+'.log')).read_text(encoding='utf8')
    assert f'pass {count}\n' in log and 'fail 0\n' in log and 'skipped 0\n' in log,file
tables=read(out/'layout-check/battle-layout-browser/battle-layout-browser.json')
assert tables['status']=='passed' and len(tables['viewports'])==60
assert sum(bool(v.get('editorInView')) for v in tables['viewports'])==20
four=read(out/'supplement/ui-v2-battle/acceptance.json')
assert four['pass'] and len(four['pots'])==8
funds=read(out/'settlement/battle-settlement-browser.json')
assert funds['status']=='passed' and funds['pots']==[150,140] and funds['refunds']==[{'seat':0,'amount':80}]
cells=read(out/'delivery/v112-map/coverage.json')
assert len(cells)==66 and sum(c[1] for c in cells)==3403
assert read(out/'supplement/scenario-cases-browser/cases.json')['coverage']['distinct']==3403
save('desktop-checks.json',{'runs':runs,'upgrades':['upgrade-v10','upgrade'],'riverIdentical':True,
     'postflopUnits':len(cells),'layoutChecks':len(tables['viewports']),'releasedAssets':len(desktop)})
print(len(runs),'scripts,',len(changed),'changed files,',len(delta),'changed assets')
shots=out/'verified-screens'
assert read(shots/'result.json')['models']==before['models']
assert (shots/'log.txt').read_text(encoding='utf8').strip()=='passed 56 64 64'
assert len(list(shots.glob('*.png')))==66
device={}
for phase,expected in [('prepare',prior),('check',assets[1]),('release',assets[2])]:
    results=sorted((out/'android').glob(phase+'-v112-*/runtime.json'))
    latest=results[-1]
    row=read(latest)
    assert row['status']=='passed' and all(s['status']=='passed' for s in row['scenarios'])
    assert not row.get('missingScreenshots') and not row['exceptions'] and not row['externalRequests']
    assert row['device']['api']=='35' and row['offlineAfterRun'].endswith('none')
    apk=row['apks'][0]
    digest=read('reports/android-build-strategy-v12-debug-5.json')['sha256'] if phase=='prepare' else expected['sha256']
    assert apk['installedSha256']==apk['sha256']==digest
    if phase=='prepare':
        sample=row['sample']
    if phase=='check':
        assert row['current']==sample and row['unchangedAfterUse'] and row['ime']['hit']
        assert row['river']['matrix']==169 and row['river']['quality']=='已达标'
        assert all(v['width']>=v['page'] for v in row['views'].values())
    if phase=='release':
        assert 'Status: ok' in row['releaseLaunch']
    device[phase]={'report':latest.relative_to(out).as_posix(),'scenarios':len(row['scenarios']),
        'sha256':apk['sha256'],'screenshots':len(list(latest.parent.glob('*.png')))}
save('device-checks.json',device)
print('Verified Android samples, installed digests and screenshots')
