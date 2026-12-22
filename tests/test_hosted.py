import base64
import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

import app


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_db = app.DB
        app.DB = os.path.join(self.tmp.name, 'test.sqlite3')
        app.init()
        self.password = 'a' * 64
        self.origin = 'https://test-research.onrender.com'
        self.patches = [patch.object(app, 'HOSTED', True), patch.object(app, 'HOSTED_ORIGIN', self.origin),
                        patch.object(app, 'HOSTED_PASSWORD', self.password), patch.object(app, 'KEY', '')]
        for item in self.patches: item.start()
        with app.AUTH_LOCK: app.AUTH_FAILURES.clear()
        self.server = app.ThreadingHTTPServer(('127.0.0.1', 0), app.Handler)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.worker.join(timeout=5)
        with app.SESSION_LOCK:
            for timer in app.SESSION_TIMERS.values(): timer.cancel()
            app.SESSION_TIMERS.clear(); app.SESSIONS.clear()
        with app.AUTH_LOCK: app.AUTH_FAILURES.clear()
        for item in reversed(self.patches): item.stop()
        app.DB = self.old_db
        self.tmp.cleanup()

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        headers = {'Host': 'test-research.onrender.com', **(headers or {})}
        if body is not None:
            headers['Content-Type'] = 'application/json'
            body = json.dumps(body)
        conn.request(method, path, body, headers)
        response = conn.getresponse(); payload = response.read()
        result = response.status, dict(response.getheaders()), payload
        conn.close()
        return result

    def credentials(self, password=None):
        encoded = base64.b64encode(('tester:' + (password or self.password)).encode()).decode()
        return {'Authorization': 'Basic ' + encoded}

    def test_requires_authentication_and_exact_host(self):
        status, headers, body = self.request('GET', '/api/state')
        self.assertEqual(status, 401); self.assertIn('Basic', headers['WWW-Authenticate'])
        self.assertEqual(headers['X-Frame-Options'], 'DENY')
        self.assertNotIn(b'comments', body)
        self.assertEqual(self.request('GET', '/api/state', headers=self.credentials('wrong'))[0], 401)
        self.assertEqual(self.request('GET', '/api/state', headers={**self.credentials(), 'Host':'evil.example'})[0], 403)
        status, _, body = self.request('GET', '/api/state', headers=self.credentials())
        self.assertEqual(status, 200); self.assertIn('comments', json.loads(body)); self.assertTrue(json.loads(body)['hosted'])

    def test_origin_required_and_cookie_secure(self):
        headers = self.credentials()
        self.assertEqual(self.request('POST', '/api/key', {'key':'test_123456789'}, headers)[0], 403)
        self.assertEqual(self.request('POST', '/api/key', {'key':'test_123456789'}, {**headers,'Origin':'https://evil.example'})[0], 403)
        status, response_headers, _ = self.request('POST', '/api/key', {'key':'test_123456789'}, {**headers,'Origin':self.origin})
        self.assertEqual(status, 200)
        self.assertIn('Secure', response_headers['Set-Cookie'])
        self.assertIn('HttpOnly', response_headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', response_headers['Set-Cookie'])
        self.assertNotIn('test_123456789', response_headers['Set-Cookie'])
        cookie = response_headers['Set-Cookie'].split(';')[0]
        status, _, data = self.request('GET', '/api/state', headers={**headers, 'Cookie':cookie})
        self.assertEqual(status, 200); self.assertEqual(json.loads(data)['keySource'], 'session')

    def test_rate_limit_and_fail_closed_configuration(self):
        for _ in range(20):
            self.assertEqual(self.request('GET', '/', headers=self.credentials('wrong'))[0], 401)
        self.assertEqual(self.request('GET', '/', headers=self.credentials('wrong'))[0], 429)
        app.validate_hosted_config()
        for bad_origin in ('http://test-research.onrender.com','https://evil.example','https://test-research.onrender.com/path'):
            with patch.object(app, 'HOSTED_ORIGIN', bad_origin), self.assertRaises(ValueError):
                app.validate_hosted_config()
        with patch.object(app, 'HOSTED_PASSWORD', 'short'), self.assertRaises(ValueError):
            app.validate_hosted_config()

    def test_render_without_password_does_not_start_or_create_database(self):
        path = os.path.join(self.tmp.name, 'should-not-exist.sqlite3')
        env = os.environ.copy()
        env.update(RENDER='true', RENDER_EXTERNAL_URL=self.origin, RESEARCH_DB=path)
        env.pop('RESEARCH_WEB_PASSWORD', None)
        env.pop('RESEARCH_PUBLIC_ORIGIN', None)
        result = subprocess.run([sys.executable, str(app.ROOT / 'app.py')], env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=5)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(os.path.exists(path))


if __name__ == '__main__':
    unittest.main()
