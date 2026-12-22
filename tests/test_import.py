import http.client, json, os, tempfile, threading, unittest, urllib.request
from unittest.mock import patch
import app

def item(cid, text='текст', author='a'):
    return {'id':cid,'snippet':{'authorDisplayName':author,'authorChannelId':{'value':author},'textOriginal':text,'publishedAt':'2026-01-01T00:00:00Z'}}

class ImportTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.old=app.DB; app.DB=os.path.join(self.tmp.name,'test.sqlite3'); app.init()
        with app.db() as c: c.execute("INSERT INTO videos(id,title,source,status,created) VALUES ('abcdefghijk','Test','live','queued',?)",(app.time.time(),))
    def tearDown(self): app.DB=self.old; self.tmp.cleanup()
    def test_paginated_replies_failure_resume_and_repeat(self):
        calls=[]; fail=[True]
        def api(endpoint,params):
            calls.append((endpoint,params.copy()))
            if endpoint=='videos': return {'items':[{'snippet':{'title':'Тест'}}]}
            if endpoint=='commentThreads':
                return {'items':[{'snippet':{'topLevelComment':item('root'),'totalReplyCount':205},'replies':{'comments':[item('r0')]}}]}
            token=params.get('pageToken')
            if token=='p2' and fail[0]: fail[0]=False; raise app.APIError('network','обрив')
            start={None:0,'p2':100,'p3':200}[token]; end=min(start+100,205)
            result={'items':[item('r'+str(i)) for i in range(start,end)]}
            if end<205: result['nextPageToken']='p2' if end==100 else 'p3'
            return result
        app.import_video('abcdefghijk',api)
        with app.db() as c:
            self.assertEqual(c.execute("SELECT status FROM videos WHERE id='abcdefghijk'").fetchone()[0],'interrupted')
            self.assertEqual(c.execute("SELECT count(*) FROM comments WHERE video_id='abcdefghijk'").fetchone()[0],101)
            self.assertEqual(c.execute('SELECT page_token FROM reply_jobs').fetchone()[0],'p2')
        app.import_video('abcdefghijk',api); count=len(calls); app.import_video('abcdefghijk',api)
        self.assertEqual(len(calls),count)
        with app.db() as c:
            self.assertEqual(c.execute("SELECT status FROM videos WHERE id='abcdefghijk'").fetchone()[0],'complete')
            self.assertEqual(c.execute("SELECT count(*) FROM comments WHERE video_id='abcdefghijk'").fetchone()[0],206)
            self.assertEqual(c.execute('SELECT count(*) FROM reply_jobs').fetchone()[0],0)
        self.assertEqual([p.get('pageToken') for e,p in calls if e=='comments'],[None,'p2','p2','p3'])
    def test_disabled_comments(self):
        def api(endpoint,params):
            if endpoint=='videos': return {'items':[{'snippet':{'title':'Test'}}]}
            raise app.APIError('commentsDisabled','disabled')
        app.import_video('abcdefghijk',api)
        with app.db() as c: self.assertEqual(c.execute("SELECT status FROM videos WHERE id='abcdefghijk'").fetchone()[0],'disabled')
    def test_urls_and_validation(self):
        ids,bad=app.parse_urls('https://youtube.com/watch?v=abcdefghijk https://youtu.be/abcdefghijk https://www.youtube.com/shorts/lmnopqrstuv https://evil.example/watch?v=abcdefghijk')
        self.assertEqual(ids,['abcdefghijk','lmnopqrstuv']); self.assertEqual(len(bad),1)
    def test_expired_active_video_does_not_leave_worker_running(self):
        def api(endpoint,params):
            if endpoint=='videos':
                with app.db() as c: c.execute("DELETE FROM videos WHERE id='abcdefghijk'")
                return {'items':[{'snippet':{'title':'Test'}}]}
            self.fail('Запит після видалення відео')
        with app.LOCK: app.ACTIVE.add('abcdefghijk')
        app.import_video('abcdefghijk',api)
        self.assertNotIn('abcdefghijk',app.ACTIVE)

    def test_http_rejects_foreign_host_and_invalid_json(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True); worker.start()
        def request(method,path,body=None,headers=None):
            conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
            conn.request(method,path,body,headers or {})
            response=conn.getresponse(); status=response.status; payload=json.loads(response.read()); conn.close()
            return status,payload
        try:
            status,_=request('GET','/api/state',headers={'Host':'attacker.example:'+str(server.server_port)})
            self.assertEqual(status,403)
            status,_=request('POST','/api/highlight','[]',{'Content-Type':'application/json'})
            self.assertEqual(status,400)
            status,_=request('POST','/api/highlight','{}',{'Content-Type':'application/json','Origin':'https://attacker.example'})
            self.assertEqual(status,403)
            status,result=request('GET','/api/state')
            self.assertEqual(status,200); self.assertIn('videos',result)
        finally:
            server.shutdown(); server.server_close(); worker.join(timeout=5)
    def test_empty_and_unavailable(self):
        def empty(endpoint,params):
            if endpoint=='videos': return {'items':[{'snippet':{'title':'Test'}}]}
            return {'items':[]}
        app.import_video('abcdefghijk',empty)
        with app.db() as c:
            self.assertEqual(c.execute("SELECT status FROM videos WHERE id='abcdefghijk'").fetchone()[0],'complete')
            c.execute("UPDATE videos SET status='queued',threads_done=0 WHERE id='abcdefghijk'")
        app.import_video('abcdefghijk',lambda endpoint,params:{'items':[]})
        with app.db() as c: self.assertEqual(c.execute("SELECT status FROM videos WHERE id='abcdefghijk'").fetchone()[0],'unavailable')
    def test_manual_marks_persist_and_follow_comment_deletion(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True); worker.start()
        def mark(comment_id,marked):
            req=urllib.request.Request('http://127.0.0.1:'+str(server.server_port)+'/api/highlight',
                data=json.dumps({'id':comment_id,'marked':marked}).encode(),
                headers={'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=5) as response:
                self.assertTrue(json.load(response)['ok'])
        try:
            mark('d4',True); mark('d4',True); mark('d6',True)
            marks={c['id']:c['starred'] for c in app.snapshot()['comments']}
            self.assertTrue(marks['d4']); self.assertTrue(marks['d6'])
            mark('d4',False)
            marks={c['id']:c['starred'] for c in app.snapshot()['comments']}
            self.assertFalse(marks['d4']); self.assertTrue(marks['d6'])
            with app.db() as c:
                c.execute("DELETE FROM videos WHERE id='demoERP0001'")
                self.assertEqual(c.execute('SELECT count(*) FROM manual_marks').fetchone()[0],0)
        finally:
            server.shutdown(); server.server_close(); worker.join(timeout=5)

    def test_import_response_identifies_existing_completed_video(self):
        with app.db() as c:
            c.execute("UPDATE videos SET status='complete' WHERE id='abcdefghijk'")
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True); worker.start()
        try:
            req=urllib.request.Request('http://127.0.0.1:'+str(server.server_port)+'/api/import',
                data=json.dumps({'urls':'https://youtu.be/abcdefghijk https://youtube.com/watch?v=abcdefghijk'}).encode(),
                headers={'Content-Type':'application/json'})
            with patch.object(app,'KEY','test-key'), patch.object(app,'start') as start, urllib.request.urlopen(req,timeout=5) as response:
                result=json.load(response)
            self.assertEqual(result['ids'],['abcdefghijk'])
            self.assertTrue(result['alreadyComplete'])
            start.assert_not_called()
        finally:
            server.shutdown(); server.server_close(); worker.join(timeout=5)

    def test_api_keys_are_scoped_to_session_and_import_worker(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True); worker.start()
        def request(method,path,body=None,cookie=None):
            conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
            headers={}
            if body is not None: headers['Content-Type']='application/json'; body=json.dumps(body)
            if cookie: headers['Cookie']=cookie
            conn.request(method,path,body,headers)
            response=conn.getresponse(); result=(response.status,json.loads(response.read()),response.getheader('Set-Cookie')); conn.close()
            return result
        calls=[]
        def mock_youtube(endpoint,params,key=None):
            calls.append((endpoint,key)); return {'items':[]}
        def mock_start(vid,api): api('videos',{'id':vid})
        try:
            with patch.object(app,'KEY',''), patch.object(app,'youtube',side_effect=mock_youtube), patch.object(app,'start_locked',side_effect=mock_start):
                self.assertEqual(request('GET','/api/state')[1]['keySource'],'none')
                self.assertEqual(request('POST','/api/key',{'key':'bad key'})[0],400)
                _,result,cookie_a=request('POST','/api/key',{'key':'key_aaaaaaaaaa'})
                self.assertTrue(result['ok']); self.assertIn('HttpOnly',cookie_a); self.assertIn('SameSite=Strict',cookie_a); self.assertNotIn('key_aaaaaaaaaa',cookie_a)
                cookie_a=cookie_a.split(';')[0]
                _,_,cookie_b=request('POST','/api/key',{'key':'key_bbbbbbbbbb'}); cookie_b=cookie_b.split(';')[0]
                self.assertEqual(request('GET','/api/state',cookie=cookie_a)[1]['keySource'],'session')
                self.assertFalse(request('GET','/api/state')[1]['hasKey'])
                for cookie in (cookie_a,cookie_b):
                    status,_,_=request('POST','/api/discovery/search',{'query':'business'},cookie)
                    self.assertEqual(status,200)
                self.assertEqual(calls,[('search','key_aaaaaaaaaa'),('search','key_bbbbbbbbbb')])
                status,_,_=request('POST','/api/import',{'urls':'https://youtu.be/abcdefghijk'},cookie_a)
                self.assertEqual(status,200); self.assertEqual(calls[-1],('videos','key_aaaaaaaaaa'))
                status,_,_=request('POST','/api/resume',{'id':'abcdefghijk'},cookie_b)
                self.assertEqual(status,200); self.assertEqual(calls[-1],('videos','key_bbbbbbbbbb'))
                self.assertNotIn('key_aaaaaaaaaa',json.dumps(request('GET','/api/state',cookie=cookie_a)[1]))
                self.assertEqual(request('POST','/api/key/remove',{},cookie_a)[0],200)
                self.assertFalse(request('GET','/api/state',cookie=cookie_a)[1]['hasKey'])
                self.assertTrue(request('GET','/api/state',cookie=cookie_b)[1]['hasKey'])
                app.expire_session(cookie_b.split('=',1)[1])
                self.assertFalse(request('GET','/api/state',cookie=cookie_b)[1]['hasKey'])
                with patch.object(app,'KEY','server-key'):
                    self.assertEqual(request('GET','/api/state',cookie=cookie_a)[1]['keySource'],'server')
        finally:
            with app.SESSION_LOCK:
                for timer in app.SESSION_TIMERS.values(): timer.cancel()
                app.SESSION_TIMERS.clear(); app.SESSIONS.clear()
            server.shutdown(); server.server_close(); worker.join(timeout=5)

    def test_delete_is_local_persistent_and_active_import_is_protected(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        worker=threading.Thread(target=server.serve_forever,daemon=True); worker.start()
        def request(path,body):
            req=urllib.request.Request('http://127.0.0.1:'+str(server.server_port)+path,data=json.dumps(body).encode(),headers={'Content-Type':'application/json'})
            return urllib.request.urlopen(req,timeout=5)
        try:
            with app.db() as c:
                c.execute("INSERT INTO comments VALUES ('live-comment','abcdefghijk',NULL,'Автор','channel','Текст','2026-01-01')")
                c.execute("INSERT INTO manual_marks VALUES ('live-comment',?)",(app.time.time(),))
                c.execute("INSERT INTO reply_jobs VALUES ('live-comment','abcdefghijk',NULL)")
            with app.LOCK: app.ACTIVE.add('abcdefghijk')
            try:
                with self.assertRaises(urllib.error.HTTPError) as err: request('/api/delete-video',{'id':'abcdefghijk'})
                self.assertEqual(err.exception.code,409)
            finally:
                with app.LOCK: app.ACTIVE.discard('abcdefghijk')
            with request('/api/delete-video',{'id':'abcdefghijk'}) as response: self.assertTrue(json.load(response)['ok'])
            with app.db() as c:
                self.assertIsNone(c.execute("SELECT id FROM videos WHERE id='abcdefghijk'").fetchone())
                self.assertEqual(c.execute("SELECT count(*) FROM comments WHERE video_id='abcdefghijk'").fetchone()[0],0)
                self.assertEqual(c.execute("SELECT count(*) FROM reply_jobs WHERE video_id='abcdefghijk'").fetchone()[0],0)
                self.assertEqual(c.execute("SELECT count(*) FROM manual_marks WHERE comment_id='live-comment'").fetchone()[0],0)
            with request('/api/delete-video',{'id':'demoERP0001'}) as response: self.assertTrue(json.load(response)['ok'])
            app.init()
            self.assertFalse(any(v['id']=='demoERP0001' for v in app.snapshot()['videos']))
            with request('/api/restore-demo',{'ids':['demoERP0001']}) as response: self.assertTrue(json.load(response)['ok'])
            self.assertTrue(any(v['id']=='demoERP0001' for v in app.snapshot()['videos']))
        finally:
            server.shutdown(); server.server_close(); worker.join(timeout=5)

if __name__=='__main__': unittest.main()
