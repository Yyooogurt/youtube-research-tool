import base64, binascii, json, os, re, secrets, sqlite3, threading, time, urllib.parse, urllib.request, urllib.error
from collections import deque
from http.cookies import SimpleCookie, CookieError
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG = {}
for line in (ROOT / '.env.local').read_text().splitlines() if (ROOT / '.env.local').exists() else []:
    if '=' in line and not line.lstrip().startswith('#'):
        k, v = line.split('=', 1)
        if k.strip() in ('YOUTUBE_API_KEY','PORT'): CONFIG[k.strip()] = v.strip().strip('"\'')
# Зберігаємо сумісність із раніше створеною локальною базою та її шляхом.
legacy_db = ROOT / 'ternala.sqlite3'
DB = os.environ.get('RESEARCH_DB') or os.environ.get('TERNALA_DB') or str(legacy_db if legacy_db.exists() else ROOT / 'research.sqlite3')
KEY = CONFIG.get('YOUTUBE_API_KEY', '')
# Render вмикає закритий тестовий режим автоматично; без налаштувань він не запуститься.
HOSTED = os.environ.get('RENDER', '').lower() == 'true' or os.environ.get('RESEARCH_HOSTED') == '1'
HOSTED_ORIGIN = os.environ.get('RESEARCH_PUBLIC_ORIGIN') or os.environ.get('RENDER_EXTERNAL_URL', '')
HOSTED_PASSWORD = os.environ.get('RESEARCH_WEB_PASSWORD', '')
if HOSTED: KEY = ''  # У тестовому доступі не витрачаємо спільний серверний ключ.
AUTH_FAILURES = deque()
AUTH_LOCK = threading.Lock()
LOCK = threading.Lock()
ACTIVE = set()
SESSION_LOCK = threading.Lock()
SESSIONS = {}
SESSION_TIMERS = {}
SESSION_LIFETIME = 12 * 60 * 60

def validate_hosted_config():
    try:
        origin = urllib.parse.urlsplit(HOSTED_ORIGIN)
        valid_origin = (origin.scheme == 'https' and origin.hostname and
            re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.onrender\.com', origin.hostname) and
            origin.netloc == origin.hostname and not origin.path and not origin.query and not origin.fragment)
    except ValueError:
        valid_origin = False
    if not valid_origin:
        raise ValueError('Render requires its exact HTTPS onrender.com origin.')
    if not re.fullmatch(r'[A-Za-z0-9_-]{43,128}', HOSTED_PASSWORD):
        raise ValueError('Set RESEARCH_WEB_PASSWORD to a randomly generated secret of at least 43 URL-safe characters.')

def valid_access(auth):
    try:
        scheme, encoded = auth.split(' ', 1)
        if scheme.lower() != 'basic' or len(encoded) > 1024: return False
        supplied = base64.b64decode(encoded, validate=True)
        return secrets.compare_digest(supplied, ('tester:' + HOSTED_PASSWORD).encode('ascii'))
    except (ValueError, UnicodeEncodeError, binascii.Error):
        return False

def check_access(auth):
    with AUTH_LOCK:
        now = time.monotonic()
        while AUTH_FAILURES and AUTH_FAILURES[0] <= now - 60: AUTH_FAILURES.popleft()
        if auth and len(AUTH_FAILURES) >= 20: return 'limited'
        if valid_access(auth): return 'ok'
        if auth: AUTH_FAILURES.append(now)
        return 'unauthorized'

def expire_session(token):
    with SESSION_LOCK:
        SESSIONS.pop(token, None)
        timer=SESSION_TIMERS.pop(token, None)
        if timer: timer.cancel()

def session_key(token):
    with SESSION_LOCK:
        now = time.time()
        for expired in [item for item, (_, deadline) in SESSIONS.items() if deadline <= now]:
            del SESSIONS[expired]
            timer=SESSION_TIMERS.pop(expired, None)
            if timer: timer.cancel()
        return SESSIONS.get(token, ('', 0))[0]

def db():
    con = sqlite3.connect(DB, timeout=30); con.row_factory = sqlite3.Row
    con.execute('PRAGMA foreign_keys=ON'); return con

def init():
    with db() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY,title TEXT NOT NULL,source TEXT NOT NULL,status TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',page_token TEXT,threads_done INTEGER NOT NULL DEFAULT 0,created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,parent_id TEXT,author TEXT NOT NULL,author_id TEXT,text TEXT NOT NULL,published TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reply_jobs(parent_id TEXT PRIMARY KEY,video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,page_token TEXT);
        CREATE TABLE IF NOT EXISTS manual_marks(comment_id TEXT PRIMARY KEY REFERENCES comments(id) ON DELETE CASCADE, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS hidden_demo(video_id TEXT PRIMARY KEY);
        ''')
        # Видаляємо дані API разом із курсорами через 29 днів.
        c.execute("DELETE FROM videos WHERE source='live' AND created < ?", (time.time()-29*86400,))
        c.execute("UPDATE videos SET status='interrupted', error='Завантаження перервано. Натисніть «Продовжити».' WHERE status IN ('loading','queued')")
        seed(c)

def seed(c):
    now=time.time()
    vids=[('demoERP0001','Інтеграція інтернет-магазину та ERP','demo','complete','',None,1,now),('demoERP0002','Вебінар: дані та процеси e-commerce','demo','complete','',None,1,now)]
    hidden={r['video_id'] for r in c.execute('SELECT video_id FROM hidden_demo')}
    vids=[v for v in vids if v[0] not in hidden]
    c.executemany('INSERT OR IGNORE INTO videos VALUES (?,?,?,?,?,?,?,?)',vids)
    rows=[
      ('d1','demoERP0001',None,'Анна','demo-anna','У нас залишки в інтернет-магазині розходяться з ERP після повернень. Як організувати синхронізацію, щоб не продавати відсутній товар?','2026-03-01T10:00:00Z'),
      ('d2','demoERP0001','d1','Експерт','demo-expert','Потрібна черга подій і регулярне звіряння залишків з ERP.','2026-03-01T11:00:00Z'),
      ('d3','demoERP0001',None,'Ігор','demo-igor','Яку версію протоколу використовувати для обміну?','2026-03-02T09:00:00Z'),
      ('d4','demoERP0001',None,'Марія','demo-maria','Порадьте агентство, яке допоможе впровадити інтеграцію магазину з ERP. Можете оцінити розробку?','2026-03-03T09:00:00Z'),
      ('d5','demoERP0001','d4','Експерт','demo-expert','Для оцінки підготуйте опис процесів і список систем.','2026-03-03T11:00:00Z'),
      ('d6','demoERP0001','d4','Марія','demo-maria','Дякую, підрядника вже знайшли.','2026-03-05T10:00:00Z'),
      ('d7','demoERP0002',None,'Олег','demo-oleg','Після повернень залишки між ERP і сайтом розходяться. Як уникнути продажу товару, якого немає на складі?','2026-03-07T08:00:00Z'),
      ('d8','demoERP0002','d7','Консультант','demo-consult','Перевірте обробку помилок обміну та періодично звіряйте дані.','2026-03-07T10:00:00Z')]
    rows=[row for row in rows if row[1] not in hidden]
    c.executemany('INSERT OR IGNORE INTO comments VALUES (?,?,?,?,?,?,?)',rows)
    # Оновлюємо тільки вбудовані демозаписи, не торкаючись реальних даних і позначок.
    c.executemany("UPDATE videos SET title=? WHERE id=? AND source='demo'", [(v[1],v[0]) for v in vids])
    c.executemany("UPDATE comments SET author=?, text=? WHERE id=? AND video_id=? AND EXISTS (SELECT 1 FROM videos WHERE id=comments.video_id AND source='demo')", [(r[3],r[5],r[0],r[1]) for r in rows])

def parse_urls(raw):
    ids=[]; bad=[]
    for value in re.split(r'[\s,]+',raw.strip()):
        if not value: continue
        try:
            u=urllib.parse.urlparse(value); host=(u.hostname or '').lower(); parts=u.path.strip('/').split('/')
            if u.scheme not in ('http','https'): raise ValueError()
            if host in ('youtu.be','www.youtu.be') and len(parts)==1: vid=parts[0]
            elif host in ('youtube.com','www.youtube.com','m.youtube.com') and u.path=='/watch': vid=urllib.parse.parse_qs(u.query).get('v',[''])[0]
            elif host in ('youtube.com','www.youtube.com','m.youtube.com') and len(parts)==2 and parts[0]=='shorts': vid=parts[1]
            else: raise ValueError()
            if not re.fullmatch(r'[A-Za-z0-9_-]{11}',vid): raise ValueError()
            if vid not in ids: ids.append(vid)
        except ValueError: bad.append(value)
    return ids,bad

def url(video,comment): return 'https://www.youtube.com/watch?'+urllib.parse.urlencode({'v':video,'lc':comment})

class APIError(Exception):
    def __init__(self,reason,message): super().__init__(message); self.reason=reason

def youtube(endpoint, params, key=None):
    query=urllib.parse.urlencode({**params,'key':KEY if key is None else key})
    try:
        with urllib.request.urlopen('https://www.googleapis.com/youtube/v3/'+endpoint+'?'+query, timeout=25) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            err=json.load(e).get('error',{}); reason=err.get('errors',[{}])[0].get('reason','apiError'); message=err.get('message','Помилка YouTube API')
        except Exception: reason='apiError'; message='Помилка YouTube API'
        raise APIError(reason,message)
    except (OSError,ValueError) as e: raise APIError('network','Немає з’єднання з YouTube API: '+str(e))

# Демоканали і відео вигадані; ідентифікатори відео відповідають локальним демокоментарям.
DEMO_CHANNELS = [
    {'id':'demo-channel-erp','title':'Бізнес і цифрові процеси','description':'Демонстраційний канал про e-commerce, ERP та автоматизацію.'},
    {'id':'demo-channel-tools','title':'Інструменти для бізнесу','description':'Демонстраційний канал про цифрові інструменти для компаній.'},
]
DEMO_CHANNEL_VIDEOS = {
    'demo-channel-erp':[{'id':'demoERP0001','title':'Інтеграція інтернет-магазину та ERP','published':'2026-03-01T10:00:00Z','description':'Як узгодити дані магазину й ERP.'}],
    'demo-channel-tools':[{'id':'demoERP0002','title':'Вебінар: дані та процеси e-commerce','published':'2026-03-07T08:00:00Z','description':'Приклади цифрових процесів в e-commerce.'}],
}

def discovery_search(query, language='', page_token='', demo=False, include_unknown=False, api=youtube):
    if not isinstance(query,str) or not query.strip() or len(query)>200: raise ValueError('Вкажіть пошуковий запит до 200 символів.')
    if language not in ('','uk','en'): raise ValueError('Некоректна мова пошуку.')
    if not isinstance(include_unknown,bool): raise ValueError('Некоректний фільтр мови.')
    if not isinstance(page_token,str) or len(page_token)>500: raise ValueError('Некоректна сторінка.')
    if demo: return {'channels':DEMO_CHANNELS,'nextPageToken':'','demo':True}
    params={'part':'snippet','type':'channel','q':query.strip(),'maxResults':15}
    if language: params['relevanceLanguage']=language
    if page_token: params['pageToken']=page_token
    result=api('search',params); channels=[]; seen=set()
    for item in result.get('items',[]):
        cid=(item.get('id') or {}).get('channelId',''); snippet=item.get('snippet') or {}
        if not re.fullmatch(r'UC[A-Za-z0-9_-]{22}',cid) or cid in seen: continue
        seen.add(cid)
        channels.append({'id':cid,'title':snippet.get('title',''),'description':snippet.get('description','')})
    # Без hl використовуємо початкові назву й опис з channels.list, а не локалізований переклад.
    if channels:
        details=api('channels',{'part':'snippet,statistics,brandingSettings','id':','.join(c['id'] for c in channels)})
        by_id={item.get('id'):item for item in details.get('items',[])}
        verified=[]
        for channel in channels:
            item=by_id.get(channel['id'])
            if not item: continue
            snippet=item.get('snippet',{}); stats=item.get('statistics',{})
            channel['title']=snippet.get('title','')
            channel['description']=snippet.get('description','')
            channel['defaultLanguage']=snippet.get('defaultLanguage') or None
            thumbnails=snippet.get('thumbnails') or {}
            channel['thumbnail']=(thumbnails.get('medium') or thumbnails.get('default') or {}).get('url')
            trailer=(item.get('brandingSettings') or {}).get('channel',{}).get('unsubscribedTrailer','')
            channel['trailerId']=trailer if isinstance(trailer,str) and re.fullmatch(r'[A-Za-z0-9_-]{11}',trailer) else None
            channel['subscriberCount']=None if stats.get('hiddenSubscriberCount') else stats.get('subscriberCount')
            channel['videoCount']=stats.get('videoCount')
            default=(channel['defaultLanguage'] or '').lower().replace('_','-').split('-')[0]
            if not language or default==language or (not default and include_unknown): verified.append(channel)
        channels=verified
    return {'channels':channels,'nextPageToken':result.get('nextPageToken',''),'demo':False}

def discovery_search_videos(query, language='', page_token='', demo=False, include_unknown=False, order='relevance', api=youtube):
    if not isinstance(query,str) or not query.strip() or len(query)>200: raise ValueError('Вкажіть пошуковий запит до 200 символів.')
    if language not in ('','uk','en'): raise ValueError('Некоректна мова пошуку.')
    if not isinstance(include_unknown,bool): raise ValueError('Некоректний фільтр мови.')
    if not isinstance(page_token,str) or len(page_token)>500: raise ValueError('Некоректна сторінка.')
    if order not in ('relevance','date','viewCount'): raise ValueError('Некоректне сортування.')
    if demo:
        videos=[{**video,'channelTitle':channel['title'],'language':None,'languageSource':None,'viewCount':None,'commentCount':None}
                for channel in DEMO_CHANNELS for video in DEMO_CHANNEL_VIDEOS[channel['id']]]
        return {'videos':videos,'nextPageToken':'','demo':True}
    params={'part':'snippet','type':'video','q':query.strip(),'maxResults':25,'order':order}
    if language: params['relevanceLanguage']=language
    if page_token: params['pageToken']=page_token
    result=api('search',params); ids=[]; seen=set()
    for item in result.get('items',[]):
        vid=(item.get('id') or {}).get('videoId','')
        if isinstance(vid,str) and re.fullmatch(r'[A-Za-z0-9_-]{11}',vid) and vid not in seen:
            ids.append(vid); seen.add(vid)
    videos=[]
    if ids:
        details=api('videos',{'part':'snippet,statistics','id':','.join(ids)})
        by_id={v.get('id'):v for v in details.get('items',[])}
        for vid in ids:
            item=by_id.get(vid)
            if not item: continue
            snippet=item.get('snippet') or {}; stats=item.get('statistics') or {}
            video_language=snippet.get('defaultAudioLanguage') or snippet.get('defaultLanguage') or None
            source='audio' if snippet.get('defaultAudioLanguage') else ('metadata' if video_language else None)
            normalized=(video_language or '').lower().replace('_','-').split('-')[0]
            if language and normalized!=language and not (not normalized and include_unknown): continue
            thumbnails=snippet.get('thumbnails') or {}
            videos.append({'id':vid,'title':snippet.get('title',''),'description':snippet.get('description',''),
                'channelTitle':snippet.get('channelTitle',''),'published':snippet.get('publishedAt',''),
                'thumbnail':(thumbnails.get('medium') or thumbnails.get('default') or {}).get('url'),
                'language':video_language,'languageSource':source,'viewCount':stats.get('viewCount'),'commentCount':stats.get('commentCount')})
    return {'videos':videos,'nextPageToken':result.get('nextPageToken',''),'demo':False}

def discovery_videos(channel_id, page_token='', demo=False, api=youtube):
    if not isinstance(channel_id,str) or not isinstance(page_token,str) or len(page_token)>500: raise ValueError('Некоректний канал або сторінка.')
    if demo:
        if channel_id not in DEMO_CHANNEL_VIDEOS: raise ValueError('Демоканал не знайдено.')
        return {'videos':DEMO_CHANNEL_VIDEOS[channel_id],'nextPageToken':'','demo':True}
    if not re.fullmatch(r'UC[A-Za-z0-9_-]{22}',channel_id): raise ValueError('Некоректний ідентифікатор каналу.')
    channels=api('channels',{'part':'contentDetails','id':channel_id})
    items=channels.get('items',[])
    playlist=(items[0].get('contentDetails',{}).get('relatedPlaylists',{}).get('uploads','') if items else '')
    if not playlist: raise ValueError('Канал недоступний або в нього немає відкритого списку відео.')
    params={'part':'snippet,contentDetails','playlistId':playlist,'maxResults':25}
    if page_token: params['pageToken']=page_token
    result=api('playlistItems',params); videos=[]; seen=set()
    for item in result.get('items',[]):
        snippet=item.get('snippet') or {}; details=item.get('contentDetails') or {}
        vid=details.get('videoId','')
        if not re.fullmatch(r'[A-Za-z0-9_-]{11}',vid) or vid in seen or snippet.get('title') in ('Private video','Deleted video'): continue
        seen.add(vid)
        thumbnails=snippet.get('thumbnails') or {}
        videos.append({'id':vid,'title':snippet.get('title',''),'published':details.get('videoPublishedAt',snippet.get('publishedAt','')),'description':snippet.get('description',''),'thumbnail':(thumbnails.get('medium') or thumbnails.get('default') or {}).get('url')})
    if videos:
        details=api('videos',{'part':'statistics','id':','.join(v['id'] for v in videos)})
        by_id={item.get('id'):item.get('statistics',{}) for item in details.get('items',[])}
        for video in videos:
            stats=by_id.get(video['id'],{})
            video['viewCount']=stats.get('viewCount')
            video['commentCount']=stats.get('commentCount')
    return {'videos':videos,'nextPageToken':result.get('nextPageToken',''),'demo':False}

def discovery_error(error):
    if error.reason in ('quotaExceeded','dailyLimitExceeded'): return 'Квоту YouTube API вичерпано. Спробуйте після її відновлення.'
    if error.reason=='invalidPageToken': return 'Сторінка пошуку застаріла. Почніть пошук знову.'
    if error.reason in ('keyInvalid','accessNotConfigured','forbidden','ipRefererBlocked'): return 'YouTube відхилив запит. Перевірте ключ і доступ до YouTube Data API.'
    if error.reason=='network': return 'Не вдалося з’єднатися з YouTube. Спробуйте ще раз.'
    return 'YouTube не зміг виконати запит. Спробуйте ще раз.'

def save_comment(c, video, item, parent=None):
    s=item['snippet']; author_id=(s.get('authorChannelId') or {}).get('value')
    c.execute('''INSERT INTO comments VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET author=excluded.author,author_id=excluded.author_id,text=excluded.text,published=excluded.published''', (item['id'],video,parent,s.get('authorDisplayName','Невідомий автор'),author_id,s.get('textOriginal',s.get('textDisplay','')),s.get('publishedAt','')))

def import_video(vid, api=youtube):
    try:
        with db() as c:
            row=c.execute('SELECT * FROM videos WHERE id=?',(vid,)).fetchone()
            if not row or row['source']!='live': return
            if row['status']=='complete': return
            c.execute("UPDATE videos SET status='loading',error='' WHERE id=?",(vid,))
        if not row['threads_done'] and row['page_token'] is None:
            info=api('videos',{'part':'snippet','id':vid})
            if not info.get('items'): raise APIError('videoNotFound','Відео недоступне або не знайдено.')
            with db() as c: c.execute('UPDATE videos SET title=? WHERE id=?',(info['items'][0]['snippet']['title'],vid))
        while True:
            with db() as c: row=c.execute('SELECT * FROM videos WHERE id=?',(vid,)).fetchone()
            if not row: return
            if row['threads_done']: break
            params={'part':'snippet,replies','videoId':vid,'maxResults':100,'textFormat':'plainText','order':'time'}
            if row['page_token']: params['pageToken']=row['page_token']
            data=api('commentThreads',params)
            with db() as c:
                for t in data.get('items',[]):
                    root=t['snippet']['topLevelComment']; save_comment(c,vid,root)
                    replies=t.get('replies',{}).get('comments',[])
                    for reply in replies: save_comment(c,vid,reply,root['id'])
                    if t['snippet'].get('totalReplyCount',0)>len({r['id'] for r in replies}):
                        c.execute('INSERT OR IGNORE INTO reply_jobs(parent_id,video_id) VALUES (?,?)',(root['id'],vid))
                nxt=data.get('nextPageToken')
                c.execute('UPDATE videos SET page_token=?,threads_done=? WHERE id=?',(nxt,0 if nxt else 1,vid))
        while True:
            with db() as c: job=c.execute('SELECT * FROM reply_jobs WHERE video_id=? ORDER BY parent_id LIMIT 1',(vid,)).fetchone()
            if not job: break
            params={'part':'snippet','parentId':job['parent_id'],'maxResults':100,'textFormat':'plainText'}
            if job['page_token']: params['pageToken']=job['page_token']
            data=api('comments',params)
            with db() as c:
                for reply in data.get('items',[]): save_comment(c,vid,reply,job['parent_id'])
                nxt=data.get('nextPageToken')
                if nxt: c.execute('UPDATE reply_jobs SET page_token=? WHERE parent_id=?',(nxt,job['parent_id']))
                else: c.execute('DELETE FROM reply_jobs WHERE parent_id=?',(job['parent_id'],))
        with db() as c: c.execute("UPDATE videos SET status='complete',error='' WHERE id=?",(vid,))
    except Exception as e:
        reason=getattr(e,'reason','unexpected')
        status={'commentsDisabled':'disabled','videoNotFound':'unavailable','quotaExceeded':'quota','dailyLimitExceeded':'quota','network':'interrupted'}.get(reason,'interrupted')
        message={'disabled':'Коментарі вимкнено власником відео.','unavailable':'Відео недоступне або не знайдено.','quota':'Квоту YouTube API вичерпано. Дані збережено; продовжте після відновлення квоти.'}.get(status,'Завантаження перервано. Дані збережено; спробуйте продовжити.')
        with db() as c:
            if reason == 'invalidPageToken':
                # Безпечно перезапускаємо пагінацію, якщо збережений курсор застарів.
                c.execute('UPDATE videos SET page_token=NULL WHERE id=? AND threads_done=0',(vid,))
                c.execute('UPDATE reply_jobs SET page_token=NULL WHERE video_id=?',(vid,))
                message='Курсор YouTube застарів. Продовжте завантаження: сторінки повторяться без дублікатів.'
            c.execute('UPDATE videos SET status=?,error=? WHERE id=?',(status,message,vid))
    finally:
        with LOCK: ACTIVE.discard(vid)

def start_locked(vid, api=youtube):
    # Викликається лише під LOCK, як і видалення, щоб не видалити активне завантаження.
    if vid in ACTIVE: return
    ACTIVE.add(vid)
    threading.Thread(target=import_video,args=(vid,api),daemon=True).start()

def start(vid):
    with LOCK:
        start_locked(vid)

def snapshot():
    with db() as c:
        c.execute("DELETE FROM videos WHERE source='live' AND created < ?",(time.time()-29*86400,))
        videos=[dict(x) for x in c.execute('''SELECT v.id,v.title,v.source,v.status,v.error,v.threads_done,
          (SELECT count(*) FROM comments c WHERE c.video_id=v.id AND c.parent_id IS NULL) roots,
          (SELECT count(*) FROM comments c WHERE c.video_id=v.id AND c.parent_id IS NOT NULL) replies,
          (SELECT count(*) FROM reply_jobs j WHERE j.video_id=v.id) pending FROM videos v ORDER BY v.source,v.created''')]
        comments=[dict(x) for x in c.execute('''SELECT comments.*,
          EXISTS(SELECT 1 FROM manual_marks m WHERE m.comment_id=comments.id) AS starred
          FROM comments ORDER BY published''')]
    for comment in comments: comment['url']=url(comment['video_id'],comment['id'])
    return {'videos':videos,'comments':comments,'hasKey':bool(KEY)}

class Handler(BaseHTTPRequestHandler):
    def end_headers(self):
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"frame-ancestors 'none'")
        self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()
    def session_token(self):
        try:
            cookie = SimpleCookie(self.headers.get('Cookie', ''))
            return cookie['research_session'].value if 'research_session' in cookie else ''
        except CookieError:
            return ''
    def current_key(self):
        return session_key(self.session_token()) or KEY
    def valid_host(self):
        try:
            host=urllib.parse.urlsplit('//'+self.headers.get('Host',''))
            if HOSTED:
                expected=urllib.parse.urlsplit(HOSTED_ORIGIN)
                return (host.hostname==expected.hostname and not host.username and not host.password
                    and not host.path and not host.query and not host.fragment and (host.port or 443)==443)
            return (host.hostname in ('127.0.0.1','localhost') and not host.username and not host.password
                and not host.path and not host.query and not host.fragment
                and (host.port or 80)==self.server.server_port)
        except ValueError:
            return False
    def send_json(self,obj,status=200,cookie=None):
        b=json.dumps(obj,ensure_ascii=False).encode(); self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Content-Length',str(len(b)))
        if cookie is not None: self.send_header('Set-Cookie',cookie)
        self.end_headers(); self.wfile.write(b)
    def authorize(self):
        if not self.valid_host():
            self.send_json({'error':'Неприпустимий хост запиту.'},403); return False
        if not HOSTED: return True
        result=check_access(self.headers.get('Authorization',''))
        if result=='ok': return True
        self.send_response(429 if result=='limited' else 401)
        if result=='limited': self.send_header('Retry-After','60')
        else: self.send_header('WWW-Authenticate','Basic realm="YouTube Research", charset="UTF-8"')
        self.send_header('Cache-Control','no-store'); self.send_header('Content-Length','0'); self.end_headers()
        return False
    def do_GET(self):
        if not self.authorize(): return
        if self.path=='/api/state':
            result=snapshot(); own_key=bool(session_key(self.session_token()))
            result.update(hasKey=own_key or bool(KEY),keySource='session' if own_key else ('server' if KEY else 'none'),hosted=HOSTED)
            return self.send_json(result)
        files={'/':'index.html','/assets/app.js':'assets/app.js','/assets/app.css':'assets/app.css'}
        if self.path not in files: self.send_error(404); return
        p=ROOT/'static'/files[self.path]; b=p.read_bytes(); self.send_response(200); self.send_header('Content-Type',{'html':'text/html','js':'text/javascript','css':'text/css'}[p.suffix[1:]]+'; charset=utf-8'); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        try:
            if not self.authorize(): return
            if self.headers.get_content_type() != 'application/json': return self.send_json({'error':'Очікується JSON.'},415)
            origin=self.headers.get('Origin')
            if HOSTED and origin != HOSTED_ORIGIN:
                return self.send_json({'error':'Неприпустиме джерело запиту.'},403)
            if not HOSTED and origin:
                parsed=urllib.parse.urlparse(origin)
                if parsed.scheme!='http' or parsed.hostname not in ('127.0.0.1','localhost') or parsed.port != self.server.server_address[1]:
                    return self.send_json({'error':'Неприпустиме джерело запиту.'},403)
            if self.headers.get('Transfer-Encoding') or not self.headers.get('Content-Length'): raise ValueError('Некоректна довжина запиту')
            length=int(self.headers['Content-Length'])
            if length<0 or length>100000: raise ValueError('Некоректна довжина запиту')
            body=json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(body,dict): raise ValueError('Очікується об’єкт JSON')
            if self.path=='/api/key':
                key=body.get('key')
                if not isinstance(key,str) or not re.fullmatch(r'[A-Za-z0-9_-]{10,256}',key):
                    return self.send_json({'error':'Вкажіть коректний API-ключ без пробілів.'},400)
                old=self.session_token(); session_key(old)
                with SESSION_LOCK:
                    if len(SESSIONS)>=128 and old not in SESSIONS:
                        return self.send_json({'error':'Забагато активних сесій. Спробуйте пізніше.'},429)
                    SESSIONS.pop(old,None); token=secrets.token_urlsafe(32)
                    timer=SESSION_TIMERS.pop(old,None)
                    if timer: timer.cancel()
                    SESSIONS[token]=(key,time.time()+SESSION_LIFETIME)
                    timer=threading.Timer(SESSION_LIFETIME,expire_session,args=(token,)); timer.daemon=True
                    SESSION_TIMERS[token]=timer; timer.start()
                return self.send_json({'ok':True},cookie='research_session='+token+'; Path=/; HttpOnly; SameSite=Strict'+('; Secure' if HOSTED else ''))
            if self.path=='/api/key/remove':
                token=self.session_token()
                with SESSION_LOCK:
                    SESSIONS.pop(token,None)
                    timer=SESSION_TIMERS.pop(token,None)
                    if timer: timer.cancel()
                return self.send_json({'ok':True},cookie='research_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'+('; Secure' if HOSTED else ''))
            key=self.current_key()
            api=lambda endpoint,params: youtube(endpoint,params,key)
            if self.path in ('/api/discovery/search','/api/discovery/videos','/api/discovery/search-videos'):
                demo=body.get('demo',False)
                if not isinstance(demo,bool): return self.send_json({'error':'Некоректний режим пошуку.'},400)
                if not demo and not key: return self.send_json({'error':'Додайте ключ YouTube API у налаштуваннях або скористайтеся демо.'},400)
                try:
                    if self.path=='/api/discovery/search':
                        result=discovery_search(body.get('query',''),body.get('language',''),body.get('pageToken',''),demo,body.get('includeUnknown',False),api=api)
                    elif self.path=='/api/discovery/search-videos':
                        result=discovery_search_videos(body.get('query',''),body.get('language',''),body.get('pageToken',''),demo,body.get('includeUnknown',False),body.get('order','relevance'),api=api)
                    else:
                        result=discovery_videos(body.get('channelId',''),body.get('pageToken',''),demo,api=api)
                    return self.send_json(result)
                except ValueError as e: return self.send_json({'error':str(e)},400)
                except APIError as e: return self.send_json({'error':discovery_error(e)},429 if e.reason in ('quotaExceeded','dailyLimitExceeded') else 502)
            if self.path=='/api/highlight':
                comment_id=body.get('id'); marked=body.get('marked')
                if not isinstance(comment_id,str) or not isinstance(marked,bool):
                    return self.send_json({'error':'Некоректна позначка.'},400)
                with db() as c:
                    exists=c.execute('SELECT 1 FROM comments WHERE id=?',(comment_id,)).fetchone()
                    if not exists: return self.send_json({'error':'Коментар не знайдено.'},404)
                    if marked:
                        c.execute('INSERT OR IGNORE INTO manual_marks(comment_id,created) VALUES (?,?)',(comment_id,time.time()))
                    else:
                        c.execute('DELETE FROM manual_marks WHERE comment_id=?',(comment_id,))
                return self.send_json({'ok':True})
            if self.path=='/api/restore-demo':
                ids=body.get('ids')
                if not isinstance(ids,list) or not ids or any(vid not in ('demoERP0001','demoERP0002') for vid in ids):
                    return self.send_json({'error':'Некоректні демовідео.'},400)
                with db() as c:
                    c.executemany('DELETE FROM hidden_demo WHERE video_id=?',[(vid,) for vid in ids])
                    seed(c)
                return self.send_json({'ok':True})
            if self.path=='/api/import':
                if not key: return self.send_json({'error':'Додайте ключ YouTube API у налаштуваннях або скористайтеся демо.'},400)
                ids,bad=parse_urls(body.get('urls',''))
                if bad or not ids or len(ids)>10: return self.send_json({'error':'Вкажіть від 1 до 10 коректних посилань YouTube. Неправильні: '+', '.join(bad)},400)
                with LOCK:
                    with db() as c:
                        for vid in ids: c.execute("INSERT OR IGNORE INTO videos(id,title,source,status,created) VALUES (?,?,'live','queued',?)",(vid,'Відео '+vid,time.time()))
                        statuses={row['id']:row['status'] for row in c.execute('SELECT id,status FROM videos WHERE id IN (%s)' % ','.join('?' for _ in ids),ids)}
                    for vid in ids:
                        if statuses[vid]!='complete': start_locked(vid,api)
                return self.send_json({'ok':True,'ids':ids,'alreadyComplete':all(statuses[vid]=='complete' for vid in ids)})
            if self.path=='/api/resume':
                vid=body.get('id','')
                with LOCK:
                    with db() as c: row=c.execute("SELECT id FROM videos WHERE id=? AND source='live'",(vid,)).fetchone()
                    if not key or not row: return self.send_json({'error':'Відео або ключ недоступні.'},400)
                    start_locked(vid,api)
                return self.send_json({'ok':True})
            if self.path=='/api/delete-video':
                vid=body.get('id','')
                if not isinstance(vid,str) or not re.fullmatch(r'[A-Za-z0-9_-]{11}',vid): return self.send_json({'error':'Некоректний ідентифікатор відео.'},400)
                with LOCK:
                    if vid in ACTIVE: return self.send_json({'error':'Дочекайтеся завершення завантаження перед видаленням.'},409)
                    with db() as c:
                        row=c.execute('SELECT source,status FROM videos WHERE id=?',(vid,)).fetchone()
                        if not row: return self.send_json({'error':'Відео не знайдено.'},404)
                        if row['source']=='demo': c.execute('INSERT OR IGNORE INTO hidden_demo(video_id) VALUES (?)',(vid,))
                        c.execute('DELETE FROM videos WHERE id=?',(vid,))
                return self.send_json({'ok':True})
            self.send_error(404)
        except (ValueError,TypeError,json.JSONDecodeError): self.send_json({'error':'Некоректний запит.'},400)
    def log_message(self,fmt,*args): pass

if __name__=='__main__':
    if HOSTED:
        validate_hosted_config()
        port=int(os.environ.get('PORT','10000')); host='0.0.0.0'
    else:
        port=int(CONFIG.get('PORT') or os.environ.get('PORT','8000')); host='127.0.0.1'
    init(); print('YouTube Research: '+('hosted' if HOSTED else 'http://127.0.0.1:'+str(port)),flush=True)
    ThreadingHTTPServer((host,port),Handler).serve_forever()
