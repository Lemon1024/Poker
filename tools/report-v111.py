"""Render only recorded data. Run in repository root after both simulations."""
from pathlib import Path
import json,math,hashlib,zipfile
out=Path('reports/v11.1')
def read(p):
    return json.loads(Path(p).read_text(encoding='utf8'))
def sha(data):
    return hashlib.sha256(data).hexdigest()
assets=[]
old=read('reports/android-build-strategy-v11-release-3.json')
for manifest in ('desktop-scenario-v12-5','android-build-strategy-v12-debug-5','android-build-strategy-v12-release-3'):
    m=read('reports/'+manifest+'.json')
    package=Path('dist')/m['artifact']
    assert sha(package.read_bytes())==m['sha256']
    apk=package.suffix=='.apk'
    if apk:
        assert m['signer_certificate_sha256']==old['signer_certificate_sha256']
        assert m['version_code']==12 and m['version_name']=='11.1' and m['package']==old['package']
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
for asset,h in read('reports/desktop-scenario-v11-3.json')['assets'].items():
    assert sha((Path('.work/v111/base')/asset).read_bytes())==h
datasets={m:[read(out/('base-'+m+'.json')),read(out/('new-'+m+'-final.json'))] for m in ['fixed','free']}
def show(pair):
    k,n=pair
    if not n:return 'N/A'
    p=k/n
    z=1.96
    denom=1+z*z/n
    mid=(p+z*z/(2*n))/denom
    half=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/denom
    return f'{k}/{n} · {p:.2%} [{max(0,mid-half):.2%}, {min(1,mid+half):.2%}]'+(' 低样本' if n<100 else '')
lines=['# v11.1 机器人行为校准','',
'旧版来自 v11-3 完整解压目录，逐项核对基线清单。新版本使用同一工作区的交付代码。种子 12112026。两组都使用 calibrate_battle.cjs 的 dealAt、reference 与 legalDecision。每种桌型发 1,680 个牌序，每个牌序在六间房各打一手，按钮轮转，均匀 100 BB 与混合 18/40/100/160 BB 交替。参考席每 36 个牌序在价值、被动和施压间切换。策略改变后动作路径会分叉，自由仿真仅作分布比较。','',
'表格为动作数/合法机会数、比例和 Wilson 95% 描述区间。零机会记 N/A，少于 100 次标低样本。相同牌序、同一手内多次行动和固定题重复存在相关性，区间不能视作独立样本下的总体推断。大注按实际跟注成本 C ≥ 0.66 × max(1, P−C) 分桶，P 是行动前池。该口径含短码与盲注形成的价格，另列跟光。全下仅统计可主动加注且实际加到全栈的动作。3-bet、4-bet 机会分别指翻前已有 1、2 次主动加注且引擎允许再加注。','',
'## 固定局面','',
'两种桌型各 7 桶，每桶 180 组决策种子 × 6 档 = 1,080 次。按钮为 0，盲注 1/2，座位 3 开到 6，下一位面对开池。再加注到 22 后其余人弃牌回到开池者，第四次下注到 56 的样本由下一位加到 56 后折回开池者。短码 18 BB 时用 16 代替 22。直接推为 200。测试牌依次循环 KQo、JJ、AJo、T9s、QTo、A5s、AQo、TT、KQs、AKo，AA 独立为价值对照。全部是人工指定的可见起手牌题，非自然牌力分布。位置和盲注固定，只轮换角色、能力、个体参数和策略种子。','',
'| 人数与场景 | 动作 | v11 | v11.1 |','|---|---|---|---|']
for n in [6,9]:
    for key,label,metric in [('open','面对开池','three'),('three','面对 3-bet','four'),('four','面对 4-bet','jam'),('short-open','短码面对开池','three'),('short-three','短码面对 3-bet','jam'),('jam','面对直接推','callOff'),('aces','AA 面对 3-bet','four')]:
        a,b=[x['rows'][f'{n}/bucket/{key}'] for x in datasets['fixed']]
        assert a[metric][1]==b[metric][1]==1080
        lines.append(f'| {n} 人 {label} | {metric} | {show(a[metric])} | {show(b[metric])} |')
lines+=['','其中 three 为 3-bet，four 为 4-bet，jam 为主动全下，callOff 为全下跟注。部分高压题的边缘组合在新版没有再加注。不能据此认定所有非 AA 都不会再加注。自由仿真另列全牌力样本。','',
'## 终局控制实验','',
'仅在 Node 单挑封闭决策中传入已知权益，原始池 100。20% 和 50% 是公式测试输入。相同权益按不同投入重算，未用于生成实战策略。','',
'| 投入 | 条件权益 | 打平线 | 增量 EV | 跟注 | 负收益损失 |','|---|---|---|---|---|---|']
for c in datasets['fixed'][1]['controls']:
    lines.append('| {amount} | {knownEquity:.0%} | {price:.2%} | {ev:g} | {rate} | {loss:g} |'.format(**c,rate=show((c['calls'],c['n']))))
    assert not c['loss']
lines+=['','## 自由仿真及分层','',
'每种版本 20,160 手，仅统计机器人。各维度重叠，不能相加。下列四种动作数依次为弃牌、过牌、跟注和下注或加注。更细的位置、价格、深度、行动层级与对手数量见原始 JSON。位置编号从大盲后一位起从 0 递增。','',
'| 分组 | 版本 | 决策数 | 弃 / 过 / 跟 / 加 | 3-bet | 4-bet | 主动全下 | 大注跟注 |','|---|---|---|---|---|---|---|---|']
for key in sorted(set().union(*(d['rows'] for d in datasets['free']))):
    if not any('/'+w in key for w in ['all','room/','role/','street/','depth/','field/']):continue
    for label,d in zip(['v11','v11.1'],datasets['free']):
        r=d['rows'][key]
        nums=' / '.join(str(r[x]) for x in ['fold','check','call','raise'])
        lines.append(f"| {key} | {label} | {r['n']} | {nums} | "+' | '.join(show(r[x]) for x in ['three','four','jam','large'])+' |')
lines+=['','## 性能与合法性','',
'Node 单进程、墙钟毫秒。含缓存与冷启动，最终复测期间有浏览器和模拟器并行运行。最大值包含垃圾回收及宿主调度，无法直接换算手机帧率。没有使用墙钟超时改变随机决策，计算预算按样本数限制。','',
'| 集合 | 版本 | 决策数 | p50 | p95 | p99 | 最大 | 平均每手 | 非法 / 回退 / 预算回退 / 已淘汰动作 |','|---|---|---|---|---|---|---|---|---|']
for mode,rows in datasets.items():
    for d in rows:
        file=d['edition']+'-'+mode+('-final' if d['edition']=='new' else '')+'.json'
        ms=d['decisionMs']
        mean='%.3f'%d['handMs']['mean'] if d['handMs'] else 'N/A'
        cnt=' / '.join(map(str,d['counters'].values())) if d['edition']=='new' else '0 / N/A / N/A / N/A'
        lines.append(f"| [{mode}]({file}) | {d['edition']} | {ms['n']} | "+' | '.join('%.4f'%ms[x] for x in ['p50','p95','p99','max'])+f' | {mean} | {cnt} |')
        assert not any(d['counters'].values())
    assert rows[1]['rows']==read(out/('new-'+mode+'.json'))['rows']
lines+=['','固定题 p95 超过旧版的 1.25 倍建议值。新版对有压力决策执行条件范围抽样，成本主要来自可争池分层、对手组合与候选尺度比较。重复运行两套新版数据的所有动作分桶一致。校准只描述上述样本，不是 GTO 标准或对真人胜率的承诺。']
(out/'CALIBRATION.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
print(assets)
