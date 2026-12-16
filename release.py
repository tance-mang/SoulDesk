import hashlib, os, subprocess, shutil, zipfile
from pathlib import Path

r = Path("release")
r.mkdir(exist_ok=True)
p = r / "SoulDesk-Windows.zip"
shutil.make_archive(str(p.with_suffix("")), "zip", "dist/SoulDesk")
subprocess.run(
    [
        os.environ["WINDIR"] + r"\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
        "/target:winexe",
        "/win32icon:app.ico",
        "/codepage:65001",
        "/r:System.IO.Compression.dll",
        "/r:System.IO.Compression.FileSystem.dll",
        "/resource:" + str(p) + ",portable",
        "/out:release/SoulDesk-Setup.exe",
        "Setup.cs",
    ],
    check=True,
)
with zipfile.ZipFile(r / "SoulDesk-Creator.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for x in Path("souldesk-creator").rglob("*"):
        if x.is_file() and "__pycache__" not in x.parts:
            z.write(x)
shutil.copy("examples/zixi/zixi.petpack", r)
(r / "SHA256SUMS.txt").write_text(
    "".join(
        hashlib.sha256(x.read_bytes()).hexdigest() + "  " + x.name + "\n"
        for x in r.iterdir()
        if x.suffix != ".txt"
    )
)
