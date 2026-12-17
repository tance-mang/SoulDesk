"""Check a released chat Skill without installing into the user's home."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from PIL import Image

with TemporaryDirectory() as tmp, ZipFile('native-release/SoulDesk-Companion.zip') as z:
    root = Path('souldesk-companion')
    expected = {p.as_posix() for p in root.rglob('*') if p.is_file() and '__pycache__' not in p.parts}
    assert set(z.namelist()) == expected
    z.extractall(tmp)
    installed = Path(tmp) / root
    assert (installed / 'SKILL.md').read_text(encoding='utf-8').startswith('---\nname: souldesk-companion\n')
    for pose in ['avatar', 'wave', 'typing', 'thinking', 'sad', 'celebration']:
        with Image.open(installed / 'assets' / (pose + '.png')) as im:
            assert im.mode == 'RGBA'
            im.verify()
    print('Companion ZIP verified: one skill root, six RGBA images')
