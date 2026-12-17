$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
foreach ($place in 'DesktopDirectory','Programs') {
    $file = Join-Path ([Environment]::GetFolderPath($place)) 'SoulDesk Native.lnk'
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { continue }
    $link = $shell.CreateShortcut($file)
    $icon = "$env:SOUL_ICON,0"
    if ($link.TargetPath -eq $env:SOUL_EXE -and $link.IconLocation -ne $icon) {
        $link.IconLocation = $icon
        $link.Save()
    }
}
