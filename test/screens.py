"""사람처럼 눌러 보는 시험: 제안, 공감, 댓글, 응원, 투표, 신청, 관리 화면. python3 test/screens.py"""
import json,os,re
from common import *
from playwright.sync_api import sync_playwright
B=server(); ck=Check()
with sync_playwright() as p:
    b=chrome(p); er=[]
    def person(w=390,h=844):
        c=b.new_context(viewport={'width':w,'height':h},is_mobile=w<600,has_touch=w<600,accept_downloads=True); fonts(c); c.grant_permissions(['clipboard-read','clipboard-write'],origin=B[:-1]); g=c.new_page(); g.on('pageerror',lambda e: er.append(str(e)[:300])); g.on('console',lambda m: er.append(m.text[:200]) if m.type=='error' and 'Failed to load resource' not in m.text else None); return g
    a=person(); a.goto(B); a.wait_for_timeout(700)
    a.fill('#quick','회의를 저녁에도 열면 좋겠어요.'); a.click('text=이어서 쓰기'); a.wait_for_timeout(300)
    ck('첫 화면 글이 쓰기 화면으로 이어짐',a.input_value('#p-i')=='회의를 저녁에도 열면 좋겠어요.')
    a.click('text=제안 올리기'); a.wait_for_timeout(200); ck('빈 칸 안내',a.locator('.er').count()>=2,a.locator('.er').count())
    a.fill('#p-t','저녁 회의 <b>열기</b>'); a.fill('#p-p','낮에는 갈 수 없어요.'); a.fill('#p-n','하늘'); a.select_option('#f-region','대구'); a.check('[name=abroad]') if a.locator('[name=abroad]').count() else None; a.click('text=제안 올리기'); a.wait_for_timeout(700)
    ck('제안 화면으로 이동','#proposal-' in a.url,a.url); ck('꺾쇠가 글자로 보임','저녁 회의 <b>열기</b>' in a.inner_text('h1'),a.inner_text('h1'))
    pid=a.url.split('#proposal-')[1]
    a.click('.like'); a.wait_for_timeout(400); ck('공감 1',a.inner_text('.like .num')=='1')
    a.fill('#c-t','저도 같은 생각이에요.'); a.fill('#c-n','바다'); a.click('text=댓글 남기기'); a.wait_for_timeout(500); ck('댓글 보임','저도 같은 생각이에요.' in a.inner_text('main'))
    a.screenshot(path=SHOTS+'f-prop.png',full_page=True)
    a.goto(B+'#join-cheer'); a.wait_for_timeout(500); a.fill('#ch-t','시민의 목소리가 정책이 되길!'); a.fill('#ch-n','별'); a.click('[data-f=cheer] button'); a.wait_for_timeout(600); ck('응원 보임','시민의 목소리가 정책이 되길!' in a.inner_text('[data-live=cheers]')); ck('의석 말풍선 1개',a.locator('[data-live=cheers] .hemi .s').count()==1)
    a.locator('[data-live=polls] button').nth(2).click(); a.wait_for_timeout(500); ck('투표 결과',a.locator('[data-live=polls] .num').first.inner_text()=='0명' and '1명이 골랐어요' in a.inner_text('[data-live=polls]'),a.inner_text('[data-live=polls]')[:120])
    a.goto(B+'#join-org'); a.wait_for_timeout(300); a.fill('#j-n','홍길동'); a.fill('#j-o','우리동네모임'); a.fill('#j-c','hong@example.com'); a.fill('#j-m','함께하고 싶어요.'); a.click('[data-f=join] >> text=보내기'); a.wait_for_timeout(200); ck('동의 안내','동의해야 보낼 수 있어요' in a.inner_text('[data-f=join]'))
    a.check('[name=agree]'); a.check('[data-f=join] [name=abroad]') if a.locator('[data-f=join] [name=abroad]').count() else None; a.click('[data-f=join] >> text=보내기'); a.wait_for_timeout(500); ck('신청 완료','잘 받았어요' in a.inner_text('[data-live=joinForm]'))
    a.select_option('#l-mp','김영진'); a.fill('#l-n','홍길동'); a.fill('#l-o','제 경험입니다.'); a.wait_for_timeout(200); L=a.inner_text('#letter'); ck('요청문',L.startswith('김영진 의원님께') and '제 경험입니다.' in L and '홍길동 드림' in L,L[:80]); a.click('text=복사하기'); a.wait_for_timeout(200); ck('요청문 복사',a.evaluate('navigator.clipboard.readText()').startswith('김영진 의원님께'))
    c=person(1280,860); c.goto(B+'#propose'); c.wait_for_timeout(800); ck('다른 사람도 제안을 봄','저녁 회의' in c.inner_text('[data-live=board]')); ck('남의 제안에는 내 제안 표시 없음','내 제안' not in c.inner_text('[data-live=board]')); c.screenshot(path=SHOTS+'f-board.png')
    r=c.evaluate("async id=>(await fetch('api/posts/'+id,{method:'DELETE',headers:{'X-CP':'1','Content-Type':'application/json'},body:'{}'})).status",pid); ck('남의 제안은 못 지움',r==403,r)
    r=c.evaluate("async()=>[(await fetch('api/admin/inbox',{headers:{'X-CP':'1'}})).status,(await fetch('api/admin/cfg',{method:'PATCH',headers:{'X-CP':'1','Content-Type':'application/json'},body:'{\"orgCount\":1}'})).status,(await fetch('api/posts',{method:'POST',body:'{}'})).status]"); ck('관리 주소는 막힘',r==[401,401,403],r)
    r=c.evaluate("async()=>[(await fetch('/..%2fserver.mjs')).status,(await fetch('/uploads/..%2fdb.json')).status,(await fetch('/uploads/..%2f..%2fetc/passwd')).status]"); ck('다른 파일은 못 엶',r==[404,404,404],r)
    d=person(1280,860); d.goto(B+'#admin'); d.wait_for_timeout(700); d.fill('#lo-i','admin'); d.fill('#lo-p','wrong'); d.click('[data-f=adLogin] button'); d.wait_for_timeout(500); ck('틀린 비밀번호','맞지 않아요' in d.inner_text('#toast'),d.inner_text('#toast'))
    d.fill('#lo-i','admin'); d.fill('#lo-p',PW); d.click('[data-f=adLogin] button'); d.wait_for_timeout(900); ck('로그인 뒤 접수 보임','우리동네모임' in d.inner_text('main'),d.inner_text('main')[:200]); d.screenshot(path=SHOTS+'f-adm1.png')
    d.click('.adm nav >> text=제안'); d.wait_for_timeout(300); d.locator('[data-f=adAnswer] .opt label').nth(2).click(); d.fill('[data-f=adAnswer] textarea','좋은 제안이에요. 다음 회의에서 다룰게요.'); d.click('[data-f=adAnswer] >> text=저장'); d.wait_for_timeout(600)
    d.click('.adm nav >> text=활동'); d.wait_for_timeout(300); d.click('text=더하기'); d.wait_for_timeout(200)
    d.fill('#ad-word','새해 간담회'); d.fill('#ad-title','2027년 새해 전국 간담회'); d.fill('#ad-date','2027-01-20'); d.fill('#ad-easy','새해에 할 일을 함께 정하는 모임이에요.'); d.fill('#ad-body','## 순서\n- 인사\n- 의논'); d.check('#ad-apply')
    d.set_input_files('[data-up=pic]',[PUB+'photos/p0119-01.webp',PUB+'photos/p1217-01.webp']); d.wait_for_timeout(900); ck('사진 두 장 올림',d.locator('#ups img').count()==2,d.locator('#ups img').count()); d.screenshot(path=SHOTS+'f-adm2.png',full_page=True)
    d.click('[data-f=adSave] >> text=저장'); d.wait_for_timeout(700); ck('활동 저장','새해 간담회' in d.inner_text('main'))
    d.click('.adm nav >> text=자료'); d.wait_for_timeout(300); d.click('text=더하기'); d.wait_for_timeout(200); d.set_input_files('[data-up=file]',PUB+'files/plan-251111.pdf'); d.wait_for_timeout(700); d.fill('#ad-t','시험 자료'); d.select_option('#ad-g','문서'); d.fill('#ad-e','시험으로 올린 자료예요.'); d.click('[data-f=adSave] >> text=저장'); d.wait_for_timeout(600)
    d.click('.adm nav >> text=언론'); d.wait_for_timeout(300); d.click('text=더하기'); d.fill('#ad-t','시험 기사'); d.fill('#ad-o','시험신문'); d.fill('#ad-d','2026-12-30'); d.fill('#ad-u','javascript:alert(1)'); d.select_option('#ad-k','지역'); d.click('[data-f=adSave] >> text=저장'); d.wait_for_timeout(400); ck('위험한 주소 막음','https://' in d.inner_text('#toast') or d.locator('#ad-u').count()==1,d.inner_text('#toast')); d.fill('#ad-u','https://example.com/1'); d.click('[data-f=adSave] >> text=저장'); d.wait_for_timeout(600)
    d.click('.adm nav >> text=설정'); d.wait_for_timeout(300); d.select_option('#cf-s','4'); d.fill('#cf-n','130'); d.fill('#cf-t','소위원회를 지났어요.'); d.click('[data-f=adCfg] button'); d.wait_for_timeout(600)
    with d.expect_download() as dd: d.click('.adm nav >> text=내보내기'); d.wait_for_timeout(200); d.click('text=제안과 답변')
    t=open(dd.value.path(),encoding='utf-8-sig').read(); ck('제안 내보내기','저녁 회의' in t and '좋은 제안이에요' in t,t[:200])
    c.goto(B+'#home'); c.reload(); c.wait_for_timeout(1000); m=c.inner_text('main'); ck('첫 화면에 새 활동','새해 간담회' in m); ck('단체 수 바뀜','130' in m); ck('심사 단계 바뀜',c.inner_text('.steps .on b').startswith('의결'),c.inner_text('.steps .on b')); 
    c.evaluate("location.hash='#proposal-%s'"%pid); c.wait_for_timeout(500); ck('답변 보임','좋은 제안이에요' in c.inner_text('main')); ck('진행 상황 3단계',c.locator('.flow .on').count()==3)
    c.evaluate("location.hash='#files'"); c.wait_for_timeout(500); ck('새 자료 보임','시험 자료' in c.inner_text('main'))
    with c.expect_download() as dd: c.locator('.fl li',has_text='시험 자료').locator('a.btn').click()
    ck('올린 자료 받기',dd.value.suggested_filename.startswith('시험 자료'),dd.value.suggested_filename)
    with c.expect_download() as dd: c.locator('.fl li',has_text='23문 23답 인쇄용').locator('a.btn').click()
    ck('소책자 받기',os.path.getsize(dd.value.path())>4e6 and dd.value.suggested_filename=='23문 23답 인쇄용.pdf',dd.value.suggested_filename)
    c.evaluate("location.hash='#press'"); c.wait_for_timeout(500); ck('새 기사 보임','시험 기사' in c.inner_text('main'))
    c.evaluate("location.hash='#events'"); c.wait_for_timeout(400); c.click('text=새해 간담회'); c.wait_for_timeout(500); ck('참가 신청 단추','참가 신청' in c.inner_text('main')); c.click('text=참가 신청'); c.wait_for_timeout(600); ck('신청서에 행사 이름','새해 전국 간담회' in c.input_value('#j-m') and c.is_checked('[name=what][value="행사 신청"]'))
    a.goto(B+'#proposal-'+pid); a.reload(); a.wait_for_timeout(700); a.click('text=내 제안 지우기'); a.wait_for_timeout(200); a.click('#yes'); a.wait_for_timeout(700); ck('내 제안 지움','저녁 회의' not in a.inner_text('main'))
    # 찾기, 큰 글씨, 넘겨 보기, 사진
    a.goto(B+'#home'); a.click('.hd [data-a=find]'); a.fill('#find input','보이텔스바흐'); a.wait_for_timeout(400); ck('찾기 결과',a.locator('#found a').count()>=1,a.locator('#found a').count()); a.screenshot(path=SHOTS+'f-find.png'); a.locator('#found a').first.click(); a.wait_for_timeout(700); ck('찾기에서 이동',a.locator('details[open]').count()>=1,a.url)
    a.click('[data-a=big]'); a.wait_for_timeout(200); ck('큰 글씨',a.evaluate("getComputedStyle(document.documentElement).fontSize")=='18.5px'); ck('큰 글씨에서 넘침 없음',a.evaluate('document.documentElement.scrollWidth')<=390); a.click('[data-a=big]')
    a.goto(B+'#cards'); a.wait_for_timeout(700); a.click('.vw >> text=다음'); a.wait_for_timeout(700); ck('카드 넘기기',a.inner_text('.vw output')=='2 / 14',a.inner_text('.vw output'))
    c.evaluate("location.hash='#book'"); c.wait_for_timeout(700); c.click('.vw >> text=다음'); c.wait_for_timeout(700); c.click('.vw >> text=다음'); c.wait_for_timeout(700); ck('책 두 쪽씩',c.inner_text('.vw output')=='4–5 / 68',c.inner_text('.vw output')); c.screenshot(path=SHOTS+'f-book.png')
    c.evaluate("location.hash='#photos'"); c.wait_for_timeout(700); c.locator('.gal').nth(1).locator('button').nth(1).click(); c.wait_for_timeout(500); ck('사진 크게',c.inner_text('#lb .num')=='2 / 34',c.inner_text('#lb .num')); c.keyboard.press('ArrowRight'); c.wait_for_timeout(200); ck('화살표로 넘김',c.inner_text('#lb .num')=='3 / 34'); c.screenshot(path=SHOTS+'f-lb.png'); c.keyboard.press('Escape')
    a.click('#menuBtn'); a.wait_for_timeout(300); a.screenshot(path=SHOTS+'f-menu.png'); a.click('#menu >> text=단체'); a.wait_for_timeout(400); ck('메뉴 이동',a.url.endswith('#orgs') and not a.evaluate("document.getElementById('menu').open"))
    b.close(); ck.done(er)
