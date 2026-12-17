$ErrorActionPreference='Stop'
$target = if ($env:CARGO_TARGET_DIR) {$env:CARGO_TARGET_DIR} else {'src-tauri/target'}
$out = New-Item -ItemType Directory -Force 'native-release'
$setup = Get-ChildItem "$target/release/bundle/nsis/SoulDesk Native_*_x64-setup.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$setup) {throw 'NSIS installer missing'}
Copy-Item -LiteralPath $setup.FullName -Destination "$out/SoulDesk-Setup.exe"
Compress-Archive -Path "$target/release/souldesk-native.exe" -DestinationPath "$out/SoulDesk-Windows.zip" -Force
Copy-Item examples/zixi/zixi.petpack $out
python -c "from pathlib import Path;from zipfile import ZipFile,ZIP_DEFLATED;z=ZipFile('native-release/SoulDesk-Creator.zip','w',ZIP_DEFLATED);[z.write(p) for p in Path('souldesk-creator').rglob('*') if p.is_file() and '__pycache__' not in p.parts];z.close()"
if ($LASTEXITCODE) { throw 'Skill packaging failed' }
python -c "from pathlib import Path;from zipfile import ZipFile,ZIP_DEFLATED;z=ZipFile('native-release/SoulDesk-Companion.zip','w',ZIP_DEFLATED);[z.write(p) for p in Path('souldesk-companion').rglob('*') if p.is_file() and '__pycache__' not in p.parts];z.close()"
if ($LASTEXITCODE) { throw 'Skill packaging failed' }
Get-ChildItem $out -File | Where-Object {$_.Extension -ne '.txt'} | Sort-Object Name | ForEach-Object { (Get-FileHash $_.FullName).Hash.ToLowerInvariant()+'  '+$_.Name } | Set-Content "$out/SHA256SUMS.txt" -Encoding ascii
