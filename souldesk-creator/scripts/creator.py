import argparse, io, json, os, re, stat, sys, uuid, zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageSequence, ImageChops

ACTIONS = "idle blink walk run sit sleep wake wave drag fall land happy sad angry shy surprised thinking talking reading typing eating stretch celebration error offline".split()
traits = "gentle active logic shy humor curious talk".split()


def make(name):
    return dict(
        schemaVersion=1,
        id="p" + uuid.uuid4().hex,
        name=name,
        gender="",
        species="",
        style="",
        appearance="",
        persona="",
        language="auto",
        address="",
        source="Local artwork / rights unspecified",
        lines=["Hello!", "Time for a stretch?"],
        fps=5,
        **dict.fromkeys(traits, 50),
    )


def check(ok, why="Invalid petpack"):
    if not ok:
        raise ValueError(why)


def norm(im, key=False, y=504):
    check(im.width * im.height <= 24000000, "Image too large")
    im = im.convert("RGBA")
    if key or im.getchannel("A").getextrema()[0] == 255:
        for p in [
            (0, 0),
            (im.width - 1, 0),
            (0, im.height - 1),
            (im.width - 1, im.height - 1),
        ]:
            if im.getpixel(p)[3]:
                ImageDraw.floodfill(im, p, (0, 0, 0, 0), thresh=42)
    box = im.getchannel("A").point(lambda a: 255 if a > 55 else 0).getbbox()
    check(box, "Empty image")
    im = im.crop(box)
    k = min(480 / im.width, (y - 8) / im.height)
    im = im.resize(
        (max(1, round(k * im.width)), max(1, round(k * im.height))),
        Image.Resampling.LANCZOS,
    )
    out = Image.new("RGBA", (512, 512))
    out.paste(im, ((512 - im.width) // 2, y - im.height))
    return png(out)


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def frames(file, cols=1, rows=1, y=504):
    check(1 <= cols * rows <= 128 and min(rows, cols) > 0)
    with Image.open(file) as im:
        w, h = im.size
        check(w * h <= 24000000 and getattr(im, "n_frames", 1) * cols * rows <= 128)
        for f in ImageSequence.Iterator(im):
            for j in range(rows):
                for i in range(cols):
                    yield norm(
                        f.crop(
                            (
                                i * w // cols,
                                j * h // rows,
                                (i + 1) * w // cols,
                                (j + 1) * h // rows,
                            )
                        ),
                        y=y,
                    )


def validate(m, d):
    default = make("")
    check(type(m) == dict and m.keys() == default.keys(), "Wrong manifest fields")
    for k, v in default.items():
        x = m[k]
        check(type(x) == type(v), k)
        if type(v) == str:
            check(len(x) <= 1500, k)
        if k in traits:
            check(0 <= x <= 100, k)
    check(
        m["schemaVersion"] == 1
        and 1 <= m["fps"] <= 24
        and re.fullmatch("[a-z][a-z0-9_-]{0,47}", m["id"])
        and 0 < len(m["name"].strip()) <= 48
    )
    check(
        1 <= len(m["lines"]) <= 80
        and all(type(x) == str and 0 < len(x) <= 300 for x in m["lines"])
    )
    check(
        "idle-000.png" in d and len(d) <= 128 and sum(map(len, d.values())) <= 48000000
    )
    for k, b in d.items():
        a = re.fullmatch("([a-z]+)-([0-9]{3})[.]png", k)
        check(
            a
            and a[1] in ACTIONS
            and (int(a[2]) == 0 or f"{a[1]}-{int(a[2]) - 1:03}.png" in d),
            k,
        )
        im = Image.open(io.BytesIO(b))
        check(
            im.format == "PNG"
            and im.mode == "RGBA"
            and im.size == (512, 512)
            and not im.is_animated
        )
        alpha = im.getchannel("A")
        box = alpha.getbbox()
        check(
            box
            and min(box) > 0
            and max(box) < 512
            and box[3] >= 340
            and abs(box[0] + box[2] - 512) < 64
            and alpha.getextrema()[1] > 64,
            "Check alpha / anchor " + k,
        )
    return m, d


def read(file):
    check(Path(file).stat().st_size <= 50000000)
    with zipfile.ZipFile(file) as z:
        items = z.infolist()
        check(len(items) <= 129 and sum(x.file_size for x in items) <= 49000000)
        d = {}
        for x in items:
            k = x.filename
            check(
                k == x.orig_filename
                and k not in d
                and not stat.S_ISLNK(x.external_attr >> 16)
                and (k == "manifest.json" or re.fullmatch("[a-z]+-[0-9]{3}[.]png", k))
            )
            d[k] = z.read(x)
        m = json.loads(d.pop("manifest.json"))
    return validate(m, d)


def save(file, m, d):
    validate(m, d)
    p = Path(file)
    tmp = p.with_suffix(".tmp" + uuid.uuid4().hex)
    with zipfile.ZipFile(tmp, "w") as z:
        z.writestr("manifest.json", json.dumps(m, ensure_ascii=False, indent=2))
        for k, b in sorted(d.items()):
            z.writestr(k, b)
    tmp.replace(p)


def main():
    p = argparse.ArgumentParser(
        description="SoulDesk • create/import IMAGE -o FILE.petpack | animate PACK FRAMES... --action walk | customize PACK --settings JSON | preview/export/normalize/repair INPUT -o OUTPUT | install PACK | validate PACK | doctor/list"
    )
    p.add_argument(
        "cmd",
        choices="create import normalize animate preview validate pack install list customize repair export doctor".split(),
    )
    p.add_argument("files", nargs="*")
    p.add_argument("--pet", default="Companion")
    p.add_argument("--action", choices=ACTIONS, default="idle")
    p.add_argument("--settings", help="partial manifest JSON file")
    p.add_argument("--cols", type=int, default=1)
    p.add_argument("--rows", type=int, default=1)
    p.add_argument("-o", "--output")
    p.add_argument("--json", action="store_true")
    a = p.parse_intermixed_args()
    c = a.cmd
    o = a.output
    base = Path(os.getenv("LOCALAPPDATA", Path.home()))
    home = base / ("SoulDeskNative" if (base / "SoulDeskNative/settings.json").is_file() else "SoulDesk") / "pets"
    if c == "doctor":
        return dict(python=sys.version, pillow=Image.__version__, actions=ACTIONS)
    if c == "list":
        return [str(x) for x in home.glob("*.petpack")]
    check(a.files, "Missing input")
    f = Path(a.files[0])
    if c == "normalize":
        Path(o).write_bytes(next(frames(f)))
        return o
    if c in ("create", "import", "pack", "repair"):
        m = make(a.pet)
        d = {}
        if f.is_dir():
            if (f / "manifest.json").exists():
                m = json.loads((f / "manifest.json").read_text("utf8"))
            for x in f.glob("*.png"):
                d[x.name] = next(frames(x)) if c == "repair" else x.read_bytes()
        else:
            for i, b in enumerate(frames(f, a.cols, a.rows)):
                d[f"idle-{i:03}.png"] = b
    else:
        m, d = read(f)
    if c == "validate":
        return dict(
            name=m["name"],
            frames=len(d),
            missing=[x for x in ACTIONS if x + "-000.png" not in d],
        )
    if c == "install":
        home.mkdir(parents=True, exist_ok=True)
        o = home / (m["id"] + ".petpack")
        check(not o.exists(), "Already installed. Use Studio for conflicts")
    if c == "preview":
        ims = [Image.open(io.BytesIO(d[k])).resize((240, 240)) for k in sorted(d)]
        ims[0].save(
            o, save_all=True, append_images=ims[1:], duration=300, loop=0, disposal=2
        )
        return str(o)
    if c == "animate":
        check(len(a.files) > 1, "Provide frame images")
        d = {k: b for k, b in d.items() if not k.startswith(a.action + "-")}
        for i, b in enumerate(
            b for x in a.files[1:] for b in frames(x, a.cols, a.rows)
        ):
            check(i < 128)
            d[f"{a.action}-{i:03}.png"] = b
    if a.settings:
        m.update(json.loads(Path(a.settings).read_text("utf-8-sig")))
    if c in ("animate", "customize"):
        o = o or f
    check(o, "Missing -o")
    save(o, m, d)
    return str(o)


if __name__ == "__main__":
    try:
        print(json.dumps({"ok": True, "result": main()}))
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(1)
