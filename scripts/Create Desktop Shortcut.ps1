param([switch]$DoNotLaunch)

$ErrorActionPreference = "Stop"

$scriptFolder = Split-Path -Parent $MyInvocation.MyCommand.Path
$appFolder = Split-Path -Parent $scriptFolder
$appPage = Join-Path $appFolder "index.html"
$appIcon = Join-Path $appFolder "assets\icons\daymark-icon.ico"

$browserCandidates = @(
  (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),
  (Join-Path ${env:ProgramFiles(x86)} "Google\Chrome\Application\chrome.exe"),
  (Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe"),
  (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe"),
  (Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe")
)

$browser = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $browser) {
  throw "Google Chrome or Microsoft Edge could not be found. Install one of them, then run this file again."
}

$appUri = ([System.Uri]::new($appPage)).AbsoluteUri
$desktop = [Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktop "Daymark.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $browser
$shortcut.Arguments = "--app=`"$appUri`""
$shortcut.WorkingDirectory = $appFolder
$shortcut.IconLocation = "$appIcon,0"
$shortcut.Description = "Open the private Daymark to-do list"
$shortcut.Save()

Write-Host "Daymark shortcut created on the Desktop."
if (-not $DoNotLaunch) {
  Start-Process -FilePath $shortcutPath
}
