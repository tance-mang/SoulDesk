import datetime, http.client, json, ssl, threading, urllib.parse, sqlite3
from pathlib import Path
import win32crypt


def db(root):
    c = sqlite3.connect(root / "local.db", isolation_level=None)
    c.executescript("""CREATE TABLE IF NOT EXISTS log(pet TEXT, role TEXT, body TEXT);
 CREATE TABLE IF NOT EXISTS usage(day TEXT, spent INTEGER, proactive INTEGER);""")
    return c


def today():
    return datetime.date.today().isoformat()


def usage(c):
    return c.execute(
        "select coalesce(sum(spent),0),coalesce(sum(proactive),0) from usage where day=?",
        (today(),),
    ).fetchone()


def reserve(c, messages, p, auto):
    n = sum(len(x["content"].encode()) + 16 for x in messages) + p["max"]
    spent, count = usage(c)
    if spent + n > p["budget"] or auto and (p["mode"] != 2 or count >= p["limit"]):
        raise ValueError("Daily budget / 主动次数或预算已达上限")
    return c.execute(
        "insert into usage values(?,?,?)", (today(), n, int(auto))
    ).lastrowid


def endpoint(base):
    u = urllib.parse.urlsplit(base.strip())
    if (
        not u.hostname
        or u.username
        or u.password
        or u.query
        or u.fragment
        or not (
            u.scheme == "https"
            or u.scheme == "http"
            and u.hostname in ("localhost", "127.0.0.1", "::1")
        )
    ):
        raise ValueError("HTTPS or loopback required")
    return u


def protect(text):
    return win32crypt.CryptProtectData(text.encode(), None, None, None, None, 1)


class Request:
    def __init__(self, p, messages, secret, send):
        self.stop = threading.Event()
        self.conn = None

        def run():
            actual = None
            err = ""
            got = False
            try:
                u = endpoint(p["base"])
                headers = {"Content-Type": "application/json"}
                if secret:
                    headers["Authorization"] = (
                        "Bearer "
                        + win32crypt.CryptUnprotectData(secret, None, None, None, 1)[
                            1
                        ].decode()
                    )
                self.conn = (
                    http.client.HTTPSConnection
                    if u.scheme == "https"
                    else http.client.HTTPConnection
                )(u.hostname, u.port, timeout=35)
                data = json.dumps(
                    dict(
                        model=p["model"],
                        messages=messages,
                        stream=True,
                        max_tokens=p["max"],
                        stream_options={"include_usage": True},
                    )
                )
                if self.stop.is_set():
                    return
                self.conn.request(
                    "POST", u.path.rstrip("/") + "/chat/completions", data, headers
                )
                r = self.conn.getresponse()
                if r.status != 200:
                    raise ValueError("HTTP " + str(r.status))
                size = 0
                while not self.stop.is_set():
                    line = r.readline(65536)
                    if not line or line.strip() == b"data: [DONE]":
                        break
                    size += len(line)
                    if size > 8000000:
                        raise ValueError("Response too large")
                    if not line.startswith(b"data:"):
                        continue
                    x = json.loads(line[5:])
                    if x.get("usage"):
                        actual = x["usage"].get("total_tokens")
                    for item in x.get("choices", []):
                        s = item.get("delta", {}).get("content")
                        if s:
                            got = True
                            send(s, None, None)
                if not got:
                    raise ValueError("Empty stream")
            except Exception as e:
                err = (
                    str(e)
                    if type(e) == ValueError
                    and str(e).startswith(("HTTP ", "Empty stream", "Response too"))
                    else type(e).__name__
                )
            finally:
                if self.conn:
                    self.conn.close()
                send("", "Cancelled" if self.stop.is_set() else err, actual)

        threading.Thread(target=run, daemon=True).start()

    def cancel(self):
        self.stop.set()
        if self.conn and self.conn.sock:
            try:
                self.conn.sock.shutdown(2)
            except OSError:
                pass
