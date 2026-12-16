import sys, unittest, tempfile, threading, zipfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, "souldesk-creator/scripts")
import creator as c
import engine


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.file = self.dir / "out.petpack"
        self.db = engine.db(self.dir)
        self.addCleanup(self.db.close)

    def test_roundtrip(self):
        m, d = c.read("examples/zixi/zixi.petpack")
        self.assertTrue(all(a + "-000.png" in d for a in c.ACTIONS))
        m["logic"] = 90
        c.save(self.file, m, d)
        self.assertEqual((m, d), c.read(self.file))

    def test_cat(self):
        data = next(c.frames("examples/miso.png"))
        c.save(self.file, c.make("Cat"), {"idle-000.png": data})
        self.assertEqual(len(c.read(self.file)[1]), 1)

    def test_permissions(self):
        m, d = c.read("examples/miso.petpack")
        with self.assertRaises(ValueError):
            c.save(self.file, dict(m, apiKey="no"), d)
        for path in ("../evil", "x.exe", "/idle-000.png", "a/b"):
            c.save(self.file, m, d)
            with zipfile.ZipFile(self.file, "a") as z:
                z.writestr(path, b"x")
            with self.assertRaises(ValueError):
                c.read(self.file)

    def test_budget(self):
        p = dict(mode=0, max=100, budget=150, limit=1)
        with self.assertRaises(ValueError):
            engine.reserve(self.db, [], p, True)
        engine.reserve(self.db, [], p, False)
        with self.assertRaises(ValueError):
            engine.reserve(self.db, [], p, False)
        with self.assertRaises(ValueError):
            engine.endpoint("http://example.org")

    def test_stream(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(
                    b'data: {"choices":[{"delta":{"content":"Hi"}}],"usage":{"total_tokens":17}}\n\ndata: [DONE]\n'
                )

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.handle_request, daemon=True).start()
        self.addCleanup(server.server_close)
        done = threading.Event()
        out = []

        def receive(s, e, n):
            out.append((s, e, n))
            if e is not None:
                done.set()

        engine.Request(
            dict(
                model="test", base=f"http://127.0.0.1:{server.server_port}/v1", max=100
            ),
            [],
            engine.protect("fake"),
            receive,
        )
        self.assertTrue(done.wait(10))
        self.assertEqual(out, [("Hi", None, None), ("", "", 17)])
