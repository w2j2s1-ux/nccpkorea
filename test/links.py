"""모든 화면을 열어 넘침, 빈 화면, 끊긴 링크, 없는 그림을 찾는다. python3 test/links.py"""
import re
from common import *
from playwright.sync_api import sync_playwright
B=server(); ck=Check()
with sync_playwright() as p:
    b=chrome(p); c=b.new_context(viewport={'width':390,'height':844}); fonts(c); g=c.new_page(); miss=set(); er=[]
    g.on('response',lambda r: miss.add(r.url) if r.status>=400 else None); g.on('pageerror',lambda e: er.append(str(e)[:200])); g.on('console',lambda m: er.append(m.text[:200]) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    g.goto(B); g.wait_for_timeout(1500)
    ids=g.evaluate("()=>{const D=CP_DATA;return ['home','about','bill','qa','events','records','files','book','cards','press','photos','orgs','join','join-org','join-ask','join-cheer','join-vote','propose','write','lang','admin','proposal-none','event-none'].concat(D.events.map(e=>'event-'+e.id),D.records.map(e=>'record-'+e.id))}")
    seen=set(); links=set(); bad=[]; assets=set()
    for h in ids:
        g.evaluate("h=>{location.hash=h}",'#'+h); g.wait_for_timeout(180)
        r=g.evaluate("()=>({w:document.documentElement.scrollWidth-innerWidth,h1:(document.querySelector('main h1')||{}).textContent,a:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),i:[...document.querySelectorAll('img')].map(i=>i.getAttribute('src'))})")
        if r['w']>0: bad.append((h,'넘침',r['w']))
        if not r['h1']: bad.append((h,'제목 없음'))
        for a in r['a']: links.add(a)
        for i in r['i']: assets.add(i)
    inner={l[1:] for l in links if l.startswith('#')}; print('안쪽 링크',len(inner),'바깥 링크',len([l for l in links if l.startswith('http')]),'그림',len(assets))
    for h in sorted(inner):
        g.evaluate("h=>{location.hash=h}",'#'+h); g.wait_for_timeout(60); t=g.evaluate("()=>document.querySelector('main h1').textContent")
        if '없어요' in t and 'none' not in h: bad.append((h,t))
    for u in sorted(assets|{l for l in links if re.match(r'(files|img|photos)/',l)}|{f'files/cards/card-{i:02d}.png' for i in range(1,15)}|{f'img/book-{i:02d}.webp' for i in range(1,69)}|{f'img/card-{i:02d}.webp' for i in range(1,15)}):
        s=g.evaluate("async u=>{const r=await fetch(u,{method:'HEAD'});return r.status}",u)
        if s!=200: bad.append((u,s))
    allp=g.evaluate("()=>CP_DATA.sets.flatMap(s=>s.p.flatMap(p=>['photos/'+p[0]+'.webp','photos/'+p[0]+'-s.webp']))"); n=0
    for u in allp:
        if g.evaluate("async u=>(await fetch(u,{method:'HEAD'})).status",u)!=200: bad.append((u,'사진 없음'))
        n+=1
    ck(f'화면 {len(ids)}개, 안쪽 링크 {len(inner)}개, 그림과 파일 {len(assets)+n}개',not bad and not miss,(bad[:20],sorted(miss)[:10])); b.close(); ck.done(er)
