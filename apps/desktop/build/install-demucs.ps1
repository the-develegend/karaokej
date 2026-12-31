#Requires -Version 5.1
<#
.SYNOPSIS
  Download and install an offline CPU Demucs runtime for Karaokej (Python embed + PyTorch CPU + demucs).
.PARAMETER TargetDir
  Install folder (e.g. $INSTDIR\demucs-runtime).
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$TargetDir
)

$ErrorActionPreference = 'Stop'

$PythonVersion = '3.11.9'
$EmbedZipName = "python-$PythonVersion-embed-amd64.zip"
$EmbedUrl = "https://www.python.org/ftp/python/$PythonVersion/$EmbedZipName"
$GetPipUrl = 'https://bootstrap.pypa.io/get-pip.py'
$TorchIndex = 'https://download.pytorch.org/whl/cpu'
$MinFreeBytes = 3GB
$MarkerName = 'karaokej-demucs.ok'

function Write-Log {
  param([string]$Message)
  $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
  Write-Host $line
  if ($script:LogPath) {
    Add-Content -LiteralPath $script:LogPath -Value $line -Encoding utf8
  }
}

function Test-Network {
  try {
    $null = Invoke-WebRequest -Uri 'https://www.python.org/' -Method Head -UseBasicParsing -TimeoutSec 30
    return $true
  } catch {
    return $false
  }
}

function Get-FreeBytesOnDrive {
  param([string]$Path)
  $root = [System.IO.Path]::GetPathRoot((Resolve-Path -LiteralPath $Path).Path)
  $drive = Get-PSDrive -Name ($root.TrimEnd('\').TrimEnd(':')) -ErrorAction SilentlyContinue
  if ($drive) {
    return [long]$drive.Free
  }
  $item = New-Object System.IO.DriveInfo($root)
  return $item.AvailableFreeSpace
}

function Invoke-LoggedNative {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$ArgumentList
  )
  $output = & $FilePath @ArgumentList 2>&1
  foreach ($item in $output) {
    Write-Log ("  " + $item.ToString())
  }
  if ($LASTEXITCODE -ne 0) {
    throw "$FilePath $($ArgumentList -join ' ') failed with exit code $LASTEXITCODE"
  }
}

function Test-PipAvailable {
  param([string]$PythonExe)
  & $PythonExe -m pip --version 1>$null 2>$null
  return ($LASTEXITCODE -eq 0)
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
$script:LogPath = Join-Path (Split-Path -Parent $TargetDir) 'demucs-install.log'
Set-Content -LiteralPath $script:LogPath -Value "Karaokej Demucs install started" -Encoding utf8

Write-Log "Target: $TargetDir"

$marker = Join-Path $TargetDir $MarkerName
if (Test-Path -LiteralPath $marker) {
  Remove-Item -LiteralPath $marker -Force
}

if (-not (Test-Network)) {
  Write-Error 'No internet connection (could not reach python.org). Demucs download requires network access.'
  exit 1
}

$free = Get-FreeBytesOnDrive -Path $TargetDir
if ($free -lt $MinFreeBytes) {
  $gb = [math]::Round($MinFreeBytes / 1GB, 1)
  Write-Error "Not enough free disk space. Need at least ${gb} GB free on the install drive."
  exit 1
}

$staging = Join-Path $env:TEMP "karaokej-demucs-staging-$([Guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Force -Path $staging | Out-Null

try {
  $python = Join-Path $TargetDir 'python.exe'
  if (-not (Test-Path -LiteralPath $python)) {
    $zipPath = Join-Path $staging $EmbedZipName
    Write-Log "Downloading Python $PythonVersion embed..."
    Invoke-WebRequest -Uri $EmbedUrl -OutFile $zipPath -UseBasicParsing

    Write-Log 'Extracting Python embed...'
    Expand-Archive -LiteralPath $zipPath -DestinationPath $TargetDir -Force
  } else {
    Write-Log 'Reusing existing Python embed in target folder.'
  }

  $pth = Join-Path $TargetDir 'python311._pth'
  if (Test-Path -LiteralPath $pth) {
    $lines = Get-Content -LiteralPath $pth | Where-Object { $_ -notmatch '^#\s*import site' }
    if ($lines -notcontains 'import site') {
      $lines += 'import site'
    }
    Set-Content -LiteralPath $pth -Value $lines -Encoding ascii
  }

  if (-not (Test-Path -LiteralPath $python)) {
    throw "python.exe missing after extract: $python"
  }

  # Embeddable CPython does not ship ensurepip; bootstrap pip with get-pip.py.
  if (-not (Test-PipAvailable -PythonExe $python)) {
    $getPip = Join-Path $staging 'get-pip.py'
    Write-Log 'Downloading get-pip.py...'
    Invoke-WebRequest -Uri $GetPipUrl -OutFile $getPip -UseBasicParsing
    Write-Log 'Installing pip...'
    Invoke-LoggedNative -FilePath $python -ArgumentList @($getPip, '--no-warn-script-location')
  } else {
    Write-Log 'pip already available.'
  }

  Write-Log 'Installing PyTorch (CPU) and Demucs; this can take several minutes...'
  Invoke-LoggedNative -FilePath $python -ArgumentList @('-m', 'pip', 'install', '--upgrade', 'pip', '--no-warn-script-location')
  Invoke-LoggedNative -FilePath $python -ArgumentList @(
    '-m', 'pip', 'install', 'torch', 'torchvision', 'torchaudio',
    '--index-url', $TorchIndex, '--no-warn-script-location'
  )
  Invoke-LoggedNative -FilePath $python -ArgumentList @('-m', 'pip', 'install', 'demucs', '--no-warn-script-location')

  Write-Log 'Verifying demucs module...'
  Invoke-LoggedNative -FilePath $python -ArgumentList @('-c', "import demucs; print('demucs ok')")

  Set-Content -LiteralPath $marker -Value (Get-Date -Format 'o') -Encoding ascii
  Write-Log "Demucs installed successfully to $TargetDir"
}
catch {
  Write-Log "ERROR: $($_.Exception.Message)"
  Write-Error $_.Exception.Message
  exit 1
}
finally {
  if (Test-Path -LiteralPath $staging) {
    Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
  }
}

exit 0
