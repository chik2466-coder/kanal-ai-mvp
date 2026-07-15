param(
    [string]$Destination = [Environment]::GetFolderPath('Desktop')
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$wrapper = Join-Path $root 'launch-kanal-ai.vbs'
$proteusHome = if ($env:PROTEUS_HOME) { $env:PROTEUS_HOME } else { 'D:\123\antibrowser' }
$icon = Join-Path $proteusHome 'assets\proteus.ico'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'

if (-not (Test-Path -LiteralPath $wrapper -PathType Leaf)) {
    throw "KANAL AI launcher was not found: $wrapper"
}
if (-not (Test-Path -LiteralPath $wscript -PathType Leaf)) {
    throw "Windows Script Host was not found: $wscript"
}

New-Item -ItemType Directory -Path $Destination -Force | Out-Null
$shortcutPath = Join-Path $Destination 'KANAL AI.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $wscript
$shortcut.Arguments = '"' + $wrapper + '"'
$shortcut.WorkingDirectory = $root
$shortcut.Description = 'KANAL AI - system launcher and channel profile selector'
if (Test-Path -LiteralPath $icon -PathType Leaf) {
    $shortcut.IconLocation = "$icon,0"
}
$shortcut.Save()

Write-Output $shortcutPath
