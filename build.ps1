$ErrorActionPreference = "Stop"
$env:PYTHONUTF8=1
python -m PyInstaller -y --windowed --name SoulDesk --paths souldesk-creator/scripts --add-data "examples:examples" --add-data "app.ico:." --icon app.ico --exclude-module numpy --exclude-module tkinter desktop.py
if ($LASTEXITCODE) {throw "Build failed"}
python release.py
if ($LASTEXITCODE) {throw "Packaging failed"}
