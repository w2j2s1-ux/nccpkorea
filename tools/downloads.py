"""data.js의 글로 내려받는 파일을 다시 만든다: 법안 PDF, 회의 기록 PDF, 언론보도와 참여단체 표. python3 tools/downloads.py
필요한 것: python3 -m pip install playwright openpyxl, 구글 크롬이나 크로미엄, npm(글꼴)"""
import sys,re,html,os,json,tempfile
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../test'))
from common import PUB,FONT,chrome
SRC=open(PUB+'js/data.js',encoding='utf-8').read(); D=json.loads(SRC[SRC.index('{'):SRC.rindex('}')+1])
if not FONT: raise SystemExit('글꼴이 있어야 만들 수 있음')
F=FONT+'pretendard/package/dist/web/static/woff2/'; O=PUB+'files/'; W=tempfile.mkdtemp()+'/'
E=html.escape
def inl(t):
    t=E(t,quote=False); t=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',t); t=re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)',r'<a href="\2">\1</a>',t); return re.sub(r'\[([^\]]+)\]\(#[^)]*\)','',t)
def md(s):
    out=[]; st=[]; tb=[]
    def close(n=0):
        while len(st)>n: out.append(f'</{st.pop()}>')
    def ftb():
        if tb:
            r=''.join('<tr>'+''.join(f'<{"th" if i==0 else "td"}>{inl(c)}</{"th" if i==0 else "td"}>' for c in x)+'</tr>' for i,x in enumerate(tb)); out.append(f'<table>{r}</table>'); tb.clear()
    for l in s.split('\n'):
        if l.startswith('|'): close(); tb.append([c.strip() for c in l.strip().strip('|').split('|')]); continue
        ftb()
        if not l.strip(): continue
        m=re.match(r'^(\s*)(-|\d+\.)\s+(.*)$',l)
        if m:
            d=len(m.group(1))//2+1; t='ul' if m.group(2)=='-' else 'ol'; close(d) if len(st)>d else None
            if len(st)==d and st[-1]!=t: close(d-1)
            while len(st)<d: out.append(f'<{t}>'); st.append(t)
            out.append(f'<li>{inl(m.group(3))}</li>'); continue
        close()
        if l.startswith('### '): out.append(f'<h4>{inl(l[4:])}</h4>')
        elif l.startswith('## '): out.append(f'<h3>{inl(l[3:])}</h3>')
        elif l.startswith('> '): out.append(f'<blockquote>{inl(l[2:])}</blockquote>')
        else: out.append(f'<p>{inl(l)}</p>')
    close(); ftb(); return ''.join(out)
def seats():
    import math
    rows=11; r0,r1=118,288; rs=[r0+(r1-r0)*i/(rows-1) for i in range(rows)]; tot=sum(rs); c=[int(300*r/tot+.5) for r in rs]; c[-1]+=300-sum(c)
    pts=[(300+r*math.cos(math.pi*(1-(j+.5)/c[i])),296-r*math.sin(math.pi*(1-(j+.5)/c[i]))) for i,r in enumerate(rs) for j in range(c[i])]
    o=[137]; d=[math.hypot(x-pts[137][0],y-pts[137][1]) for x,y in pts]
    while len(o)<60:
        b=max((v*(1+((i*7919)%97)/260),-i) for i,v in enumerate(d) if v>0); b=-b[1]; o.append(b); d=[min(v,math.hypot(x-pts[b][0],y-pts[b][1])) for v,(x,y) in zip(d,pts)]
    return pts,o
PTS,ORD=seats()
def hemi(n=29,ink='#191919',hot='#FF6900'):
    on=set(ORD[:n]); s=''
    for i,(x,y) in enumerate(PTS):
        r=8.4 if i in on else 6.7; s+=f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{hot if i in on else ink}"/>'
        if i in on: s+=f'<path fill="{hot}" d="M{x-r*.55:.1f} {y+r*.83:.1f}L{x-r*.95:.1f} {y+r*1.5:.1f}L{x+r*.2:.1f} {y+r*.98:.1f}Z"/>'
    return f'<svg viewBox="0 0 600 306" width="100%">{s}</svg>'
CSS=f'''@font-face{{font-family:P;font-weight:400;src:url(file://{F}Pretendard-Regular.woff2)}}@font-face{{font-family:P;font-weight:600;src:url(file://{F}Pretendard-SemiBold.woff2)}}@font-face{{font-family:P;font-weight:800;src:url(file://{F}Pretendard-ExtraBold.woff2)}}
@page{{size:A4;margin:20mm 18mm 18mm}}@page:first{{margin:0}}*{{box-sizing:border-box}}body{{margin:0;font:400 11pt/1.7 P,"Noto Sans CJK KR",sans-serif;color:#191919;word-break:keep-all;-webkit-print-color-adjust:exact}}
.cover{{height:297mm;padding:26mm 20mm 18mm;display:flex;flex-direction:column;break-after:page}}.cover h1{{font-weight:800;font-size:46pt;line-height:1.08;letter-spacing:-.045em;margin:0}}.cover p{{font-size:14pt;margin:6mm 0 0;color:#4A4E52}}.cover .h{{margin-top:auto;padding:0 4mm}}.cover .f{{margin-top:14mm;font-weight:600;font-size:11pt}}
h2{{font-weight:800;font-size:22pt;letter-spacing:-.035em;line-height:1.25;margin:0 0 3mm}}h3{{font-weight:800;font-size:14pt;letter-spacing:-.02em;margin:7mm 0 2mm;break-after:avoid}}h4{{font-weight:600;font-size:12pt;margin:5mm 0 1.5mm;break-after:avoid}}p{{margin:0 0 2.6mm}}ul,ol{{margin:0 0 3mm;padding-left:5.5mm}}li{{margin:0 0 1.2mm}}blockquote{{margin:3mm 0;padding:3mm 4mm;background:#F4F4F6;border-radius:2.5mm}}a{{color:#B34A00}}
table{{width:100%;border-collapse:collapse;margin:2mm 0 4mm;font-size:10pt;line-height:1.55}}th{{text-align:left;font-weight:600;background:#F1F1F3;padding:2mm 2.5mm}}td{{border-bottom:.3mm solid #DADDE1;padding:2mm 2.5mm;vertical-align:top}}tr{{break-inside:avoid}}
.easy{{background:#191919;color:#fff;border-radius:3.5mm;padding:4mm 5mm;margin:0 0 4mm;break-inside:avoid}}.meta{{color:#4A4E52;font-size:10.5pt;margin-bottom:4mm}}
.ch{{margin:0 0 5mm;padding-top:3mm;border-top:1.2mm solid #FF6900;break-after:avoid;break-inside:avoid}}.ch p{{color:#4A4E52}}.sec{{break-before:page}}
.a{{display:grid;grid-template-columns:52mm 1fr;gap:7mm;padding:5mm 0;border-top:.3mm solid #C9CCD2}}.a b.w{{display:block;font-weight:800;font-size:16pt;letter-spacing:-.03em;line-height:1.2}}.a .e{{margin:1.5mm 0 0;font-size:10.5pt;line-height:1.65}}.a .n{{font-weight:600;margin:0 0 1.5mm}}.a .o p{{margin:0 0 1.4mm;font-size:10pt;line-height:1.65}}.a .l{{break-inside:avoid}}
.who{{columns:4;font-size:10.5pt;margin:0;padding:0;list-style:none}}.toc{{columns:2;column-gap:10mm;padding:0;list-style:none;font-size:10.5pt}}.toc li{{break-inside:avoid;margin:0 0 1.6mm}}.toc b{{font-weight:600}}'''
def page(t,sub,body): return f'<!doctype html><html lang="ko"><meta charset="utf-8"><title>{t.replace(' / ',' ')}</title><style>{CSS}</style><section class="cover"><h1>{t.replace(" / ","<br>")}</h1><p>{sub}</p><div class="h">{hemi()}</div><div class="f">국가시민참여위원회 설립 시민사회추진위원회</div></section>{body}</html>'
def render(name,h):
    p=W+name+'.html'; open(p,'w',encoding='utf-8').write(h)
    foot='<div style="width:100%;font:8pt sans-serif;color:#4A4E52;text-align:center"><span class="pageNumber"></span></div>'
    from playwright.sync_api import sync_playwright
    with sync_playwright() as q:
        b=chrome(q); g=b.new_page(); g.goto('file://'+p); g.evaluate('document.fonts.ready'); g.wait_for_timeout(300)
        g.pdf(path=O+name+'.pdf',prefer_css_page_size=True,print_background=True,display_header_footer=True,header_template='<span></span>',footer_template=foot,tagged=True,outline=True); b.close()
    print(name+'.pdf',round(os.path.getsize(O+name+'.pdf')/1e6,2),'MB')
# 법안
b=''
for x in D['bill']:
    o=''.join(f'<p>{inl(l)}</p>' for l in x['b'].split('\n') if l.strip())
    if x['i'] in('reason','points'): b+=f'<section class="{"sec" if x["i"]=="points" else ""}"><h2>{x["t"]}</h2><div class="easy">{x["e"]}</div>{o}</section>'
    elif x['i'].startswith('ch'): b+=f'<div class="ch"><h2>{x["t"]}</h2><p>{x["e"]}</p>{o}</div>'
    else: b+=f'<div class="a"><div class="l"><b class="w">{x["w"] or x["t"]}</b><p class="e">{x["e"]}</p></div><div class="o"><p class="n">{x["t"]}</p>{o}</div></div>'
who=f'<section class="sec"><h2>발의한 국회의원 {len(D["who"])}명</h2>'+'<p class="meta">'+D['billMeta'].replace(' | ',' · ')+'</p><ul class="who">'+''.join(f'<li>{n}</li>' for n in D['who'])+'</ul><blockquote>왼쪽은 이해를 돕는 쉬운 설명이고, 오른쪽이 국회에 낸 법안 원문이에요. 법안은 국회 심사를 거치면서 바뀔 수 있어요.</blockquote></section>'
render('law-easy',page('시민참여 / 기본법안','조문 30개를 쉬운 말과 원문으로 나란히 읽어요',b+who))
# 회의 기록
rs=sorted(D['records'],key=lambda r:(r['date']+'-00')[:10]); dt=lambda s:'.'.join(str(int(v)) for v in s.split('-')) if s else ''
t='<section><h2>차례</h2><ul class="toc">'+''.join(f'<li><b>{dt(r["date"])}</b> {r["title"]}</li>' for r in rs)+'</ul></section>'
for r in rs:
    t+=f'<section class="{"sec" if len(r.get("body",""))>1500 else ""}" style="margin-top:9mm"><div class="ch"><h2>{r["title"]}</h2><p>{" · ".join(x for x in (dt(r["date"])+(" "+r["time"] if r.get("time") else ""),r.get("place",""),r.get("who","")) if x)}</p></div><div class="easy">{r["easy"]}</div>{md(r.get("body",""))}</section>'
ym=lambda s:'%d년 %d월'%tuple(int(v) for v in s.split('-')[:2])
render('records',page('회의 / 기록',f'{ym(rs[0]["date"])}부터 {ym(rs[-1]["date"])}까지, 전국에서 나눈 이야기 {len(rs)}건',t))
# 표
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment
def xl(fn,sheet,head,rows,w):
    wb=Workbook(); s=wb.active; s.title=sheet; s.append(head)
    for r in rows: s.append(r)
    for c in s[1]: c.font=Font(name='맑은 고딕',bold=True,color='FFFFFF'); c.fill=PatternFill('solid',fgColor='191919')
    for i,x in enumerate(w): s.column_dimensions[chr(65+i)].width=x
    for r in s.iter_rows(min_row=2):
        for c in r:
            c.font=Font(name='맑은 고딕'); c.alignment=Alignment(vertical='top',wrap_text=c.column_letter in 'D')
            if isinstance(c.value,str) and c.value.startswith('http'): c.hyperlink=c.value; c.font=Font(name='맑은 고딕',color='B34A00',underline='single')
    s.freeze_panes='A2'; s.auto_filter.ref=s.dimensions; wb.save(O+fn)
    import csv
    with open(O+fn.replace('.xlsx','.csv'),'w',encoding='utf-8-sig',newline='') as f: w2=csv.writer(f); w2.writerow(head); w2.writerows(rows)
xl('press.xlsx','언론보도',['날짜','언론사','갈래','제목','글쓴이','주소'],[[p['d'],p['o'],p['k'],p['t'],p['a'],p['u']] for p in D['press']],[12,20,9,70,22,60])
xl('orgs.xlsx','참여단체',['번호','단체 이름','지역','참여 시기'],[[i+1,o['n'],o['r'],'출범 때부터(2025.12)' if o['f'] else '그 뒤에 참여'] for i,o in enumerate(sorted(D['orgs'],key=lambda x:x['n']))],[8,52,10,24])
# 화면에 나오는 파일 크기도 맞춘다
size=lambda f:(lambda b:f'{b/1e6:.1f}MB' if b>=1e5 else f'{max(1,round(b/1e3))}KB')(os.path.getsize(PUB+f))
new=[]
for l in SRC.split('\n'):
    m=re.search(r'"u":"(files/[^"]+)"',l)
    if m and os.path.exists(PUB+m.group(1)):
        l=re.sub(r'"s":"[^"]*"',lambda _:'"s":"'+size(m.group(1))+'"',l,count=1)
        if m.group(1).endswith('.xlsx'): l=re.sub(r'"cs":"[^"]*"',lambda _:'"cs":"'+size(m.group(1)[:-4]+'csv')+'"',l,count=1)
    new.append(l)
NEW='\n'.join(new); json.loads(NEW[NEW.index('{'):NEW.rindex('}')+1]); open(PUB+'js/data.js','w',encoding='utf-8').write(NEW)
