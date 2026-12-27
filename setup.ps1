# Installs what the Kubernetes labs need on Windows 10/11, starts minikube and opens the site.
# Safe to run again: anything that is already installed or running is skipped.
#   SETUP.bat              install what is missing, start minikube, open the site
#   SETUP.bat -CheckOnly   only show what is installed and what is missing, change nothing
# Works in Windows PowerShell 5.1. Keep this file ASCII: 5.1 misreads UTF-8 without a BOM.
param([switch]$CheckOnly)

$Root = $PSScriptRoot
$Web = Join-Path $Root 'web'

function Say($text)  { Write-Host "`n== $text" -ForegroundColor Cyan }
function Ok($text)   { Write-Host "  [OK]      $text" -ForegroundColor Green }
function Miss($text) { Write-Host "  [MISSING] $text" -ForegroundColor Yellow }
function Warn($text) { Write-Host "  [!]       $text" -ForegroundColor Yellow }
function Stop-Setup($lines) {
  Write-Host ''
  foreach ($l in $lines) { Write-Host "  $l" -ForegroundColor Red }
  exit 1
}

# Runs a command silently and returns $true when its exit code is 0.
function Test-Run($commandLine) {
  & cmd.exe /c "$commandLine >nul 2>nul"
  return ($LASTEXITCODE -eq 0)
}

# Tools installed a moment ago are not in this window's PATH until it is read again.
function Update-Path {
  $parts = @($env:Path, [Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'))
  $env:Path = ($parts | Where-Object { $_ }) -join ';'
}

function Find-File($paths) {
  foreach ($p in $paths) { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
  return $null
}
function Find-Bash {
  # Same places web\server.js looks in
  $found = Find-File @($env:GIT_BASH, "$env:ProgramFiles\Git\bin\bash.exe", "${env:ProgramFiles(x86)}\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe")
  if ($found) { return $found }
  $git = Get-Command git.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($git) { return Find-File @((Join-Path (Split-Path (Split-Path $git.Source)) 'bin\bash.exe')) }
  return $null
}
function Find-Docker {
  return Find-File @("$env:ProgramFiles\Docker\Docker\Docker Desktop.exe", "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe")
}
function Has($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

$Tools = @(
  @{ Name = 'Git Bash';       Id = 'Git.Git';              Url = 'https://git-scm.com/download/win';                       Test = { [bool](Find-Bash) } }
  @{ Name = 'Node.js';        Id = 'OpenJS.NodeJS.LTS';    Url = 'https://nodejs.org';                                     Test = { (Has 'node.exe') -and (Has 'npm.cmd') } }
  @{ Name = 'Docker Desktop'; Id = 'Docker.DockerDesktop'; Url = 'https://www.docker.com/products/docker-desktop/';       Test = { [bool](Find-Docker) } }
  @{ Name = 'kubectl';        Id = 'Kubernetes.kubectl';   Url = 'https://kubernetes.io/docs/tasks/tools/install-kubectl-windows/'; Test = { Has 'kubectl.exe' } }
  @{ Name = 'minikube';       Id = 'Kubernetes.minikube';  Url = 'https://minikube.sigs.k8s.io/docs/start/';               Test = { Has 'minikube.exe' } }
  @{ Name = 'Helm';           Id = 'Helm.Helm';            Url = 'https://helm.sh/docs/intro/install/';                    Test = { Has 'helm.exe' } }
)
function Get-Missing {
  foreach ($t in $Tools) { if (-not (& $t.Test)) { $t } }
}
function Test-Wsl { return (Test-Run 'wsl.exe --status') }

if (-not (Test-Path -LiteralPath (Join-Path $Web 'server.js'))) {
  Stop-Setup @('web\server.js is missing. Extract the whole ZIP (or clone the repo again) and run SETUP.bat from there.')
}

# ---------- 1. computer ----------
Say 'Checking the computer'
Update-Path
$pc = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
$cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
if ($pc) {
  $ram = [math]::Round($pc.TotalPhysicalMemory / 1GB)
  if ($ram -lt 8) { Warn "Memory: $ram GB. Docker Desktop asks for at least 8 GB." } else { Ok "Memory: $ram GB" }
}
$virtOff = $pc -and $cpu -and -not $pc.HypervisorPresent -and -not $cpu.VirtualizationFirmwareEnabled
if ($virtOff) { Warn 'Virtualization is turned off in the BIOS/UEFI. Docker cannot run without it.' }
$wslReady = Test-Wsl
if ($wslReady) { Ok 'WSL' } else { Miss 'WSL (Windows feature that Docker needs)' }

$missing = @(Get-Missing)
foreach ($t in $Tools) {
  if ($missing -contains $t) { Miss $t.Name } else { Ok $t.Name }
}

if ($CheckOnly) {
  if ($missing.Count -or -not $wslReady -or $virtOff) { exit 1 }
  exit 0
}

if ($virtOff) {
  Stop-Setup @('Turn on virtualization first: restart into the BIOS/UEFI and enable "Intel VT-x", "Intel Virtualization Technology" or "SVM Mode".',
    'Then run SETUP.bat again. See "Troubleshooting" in README.md.')
}

# ---------- 2. install ----------
if ($missing.Count -or -not $wslReady) {
  Say 'What will be installed'
  if (-not $wslReady) { Write-Host '  - WSL (from Microsoft)' }
  foreach ($t in $missing) { Write-Host "  - $($t.Name)" }
  Write-Host "`n  Windows will ask for permission (Yes/No) a few times."
  Write-Host '  By continuing you accept the license terms of these programs.'
  Write-Host '  Docker Desktop is free for personal use, learning and small businesses. Large companies need a paid plan.'
  $answer = Read-Host "`n  Continue? (Y/N)"
  if ($answer -notmatch '^\s*[yY]') { Write-Host '  Nothing was installed.'; exit 1 }
}

if ($missing.Count) {
  if (-not (Has 'winget.exe')) {
    Stop-Setup (@('winget is missing. Install "App Installer" from the Microsoft Store and run SETUP.bat again,', 'or install these yourself:') + @($missing | ForEach-Object { "$($_.Name): $($_.Url)" }))
  }
  foreach ($t in $missing) {
    Say "Installing $($t.Name)"
    & winget.exe install --exact --id $t.Id --source winget --accept-package-agreements --accept-source-agreements
    Update-Path
  }
  # winget also returns an error code for "already installed", so look for the program itself.
  $failed = @(Get-Missing)
  if ($failed.Count) {
    Stop-Setup (@('These are still missing. Close this window, open SETUP.bat again, and if it repeats install them by hand:') + @($failed | ForEach-Object { "$($_.Name): $($_.Url)" }))
  }
}

if (-not $wslReady) {
  Say 'Installing WSL'
  try {
    Start-Process wsl.exe -ArgumentList '--install', '--no-distribution' -Verb RunAs -Wait -ErrorAction Stop
  } catch {
    Stop-Setup @('WSL was not installed, because permission was not given. Run SETUP.bat again and choose Yes.')
  }
  Write-Host "`n  Almost there. RESTART the computer now, then run SETUP.bat again. It continues from here." -ForegroundColor Yellow
  Write-Host '  If you already restarted and see this again, open "Troubleshooting" in README.md.'
  exit 0
}

# ---------- 3. docker ----------
Say 'Starting Docker'
if (Test-Run 'docker info') {
  Ok 'Docker is running'
} else {
  Start-Process -FilePath (Find-Docker)
  Write-Host '  Docker Desktop is opening. If it shows a window: accept the terms. You can skip signing in.'
  Write-Host '  Waiting (up to 10 minutes)' -NoNewline
  $deadline = (Get-Date).AddMinutes(10)
  $up = $false
  while (-not $up -and (Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    Write-Host '.' -NoNewline
    Update-Path
    $up = Test-Run 'docker info'
  }
  Write-Host ''
  if (-not $up) {
    Stop-Setup @('Docker did not start. Look at the Docker Desktop window for a message.',
      'If it asks for a restart, restart the computer. Then run SETUP.bat again.')
  }
  Ok 'Docker is running'
}

# ---------- 4. minikube ----------
Say 'Starting minikube (the first time takes a few minutes)'
if (Test-Run 'minikube status') {
  Ok 'minikube is already running'
} else {
  $mkHome = if ($env:MINIKUBE_HOME) { $env:MINIKUBE_HOME } else { Join-Path $env:USERPROFILE '.minikube' }
  $exists = Find-File @((Join-Path $mkHome 'profiles\minikube\config.json'), (Join-Path $mkHome '.minikube\profiles\minikube\config.json'))
  # An existing cluster keeps its own settings, so choose the driver only for a new one.
  if ($exists) { & minikube.exe start } else { & minikube.exe start --driver=docker }
  if ($LASTEXITCODE -ne 0) {
    Stop-Setup @('minikube did not start. The reason is in the lines above. See "Troubleshooting" in README.md.')
  }
  Ok 'minikube is running'
}
# The labs create and delete things in the current kubectl context, so make sure it is minikube.
if (-not (Test-Run 'kubectl config use-context minikube')) {
  Stop-Setup @('kubectl has no "minikube" context. Run: minikube update-context   and then SETUP.bat again.')
}
Ok 'kubectl points to minikube'

# ---------- 5. site ----------
Say 'Preparing the site'
if (Test-Path -LiteralPath (Join-Path $Web 'node_modules\ws')) {
  Ok 'Packages are already installed'
} else {
  Push-Location -LiteralPath $Web
  & npm.cmd ci --no-audit --no-fund
  $npmCode = $LASTEXITCODE
  Pop-Location
  if ($npmCode -ne 0) { Stop-Setup @('npm could not install the packages. Check the internet connection and run SETUP.bat again.') }
  Ok 'Packages installed'
}

Say 'Done'
$listening = Get-NetTCPConnection -LocalPort 7681 -State Listen -ErrorAction SilentlyContinue
if ($listening) {
  Write-Host '  The site is already running: http://localhost:7681'
  Start-Process 'http://localhost:7681'
} else {
  Write-Host '  Opening the site in a new window. Next time, just run START-LABS.bat.'
  Start-Process -FilePath (Join-Path $Root 'START-LABS.bat') -WorkingDirectory $Root
}
exit 0
