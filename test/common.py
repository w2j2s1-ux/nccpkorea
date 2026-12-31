"""시험에 함께 쓰는 것: 서버 켜기, 글꼴, 크롬. 필요한 것: python3 -m pip install playwright, 구글 크롬이나 크로미엄, node, npm"""
import atexit,os,re,shutil,socket,subprocess,tempfile,time,urllib.request
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PUB=ROOT+'/platform/public/'; PW='test-pass-1234'
SHOTS=os.environ.get('SHOTS',tempfile.gettempdir()+'/nccpkorea-shots/'); os.makedirs(SHOTS,exist_ok=True)
def server(**env):
    """새 폴더에서 서버를 켜고 주소를 돌려준다. BASE가 있으면 그 주소를 쓴다"""
    if os.environ.get('BASE'): return os.environ['BASE']
    s=socket.socket(); s.bind(('127.0.0.1',0)); port=s.getsockname()[1]; s.close(); d=tempfile.mkdtemp()
    p=subprocess.Popen(['node',ROOT+'/platform/server.mjs'],env={'PATH':os.environ['PATH'],'HOST':'127.0.0.1','PORT':str(port),'DATA_DIR':d,'ADMIN_PASSWORD':PW,**env},stdout=subprocess.DEVNULL)
    atexit.register(lambda:(p.terminate(),p.wait(),shutil.rmtree(d,ignore_errors=True))); u=f'http://127.0.0.1:{port}/'
    for _ in range(50):
        try: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(u,timeout=2); return u
        except OSError: time.sleep(.1)
    raise SystemExit('서버가 켜지지 않음')
def fontdir():
    """화면 글꼴을 npm에서 한 번 받아 둔다"""
    c=os.path.expanduser('~/.cache/nccpkorea-fonts/')
    for k,v in {'pretendard':'pretendard@1.3.9','rh':'@fontsource/red-hat-display@5'}.items():
        if os.path.isdir(c+k+'/package'): continue
        os.makedirs(c+k,exist_ok=True); r=subprocess.run(['npm','pack','--silent',v],cwd=c+k,capture_output=True,text=True)
        if r.returncode: print('글꼴을 받지 못해 기본 글꼴로 시험함'); return None
        subprocess.run(['tar','xzf',r.stdout.strip().split('\n')[-1]],cwd=c+k,check=True)
    return c
FONT=fontdir()
def fonts(ctx):
    if not FONT: return
    def pre(r):
        p=FONT+'pretendard/package/'+r.request.url.split('pretendard@1.3.9/')[1].split('?')[0]
        r.fulfill(path=p,content_type='text/css' if p.endswith('.css') else 'font/woff2',headers={'Access-Control-Allow-Origin':'*'}) if os.path.exists(p) else r.abort()
    ctx.route('**/cdn.jsdelivr.net/npm/pretendard@1.3.9/**',pre)
    css=''.join(f"@font-face{{font-family:'Red Hat Display';font-weight:{w};src:url(https://fonts.gstatic.com/rh{w}.woff2)}}" for w in (700,800))
    ctx.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(body=css,content_type='text/css'))
    ctx.route('**/fonts.gstatic.com/**',lambda r:r.fulfill(path=FONT+'rh/package/files/red-hat-display-latin-'+re.search(r'rh(\d+)',r.request.url).group(1)+'-normal.woff2',content_type='font/woff2',headers={'Access-Control-Allow-Origin':'*'}))
def chrome(p):
    exe=next((x for x in map(shutil.which,('google-chrome','chromium','chromium-browser')) if x),None)
    return p.chromium.launch(executable_path=exe,args=['--no-sandbox']+[a for a in os.environ.get('CHROME_ARGS','').split('|') if a])
class Check:
    def __init__(s): s.ok=0; s.bad=[]
    def __call__(s,n,c,x=''):
        if c: s.ok+=1
        else: s.bad.append(n)
        print(('통과 ' if c else '실패 ')+n,'' if c else str(x)[:300])
    def done(s,errors=()):
        e=[x for x in dict.fromkeys(errors)]; print(f'\n통과 {s.ok}, 실패 {len(s.bad)}',s.bad or '','화면 오류:',e or '없음'); raise SystemExit(1 if s.bad or e else 0)
