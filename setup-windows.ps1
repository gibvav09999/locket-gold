#Requires -Version 5.1
<#
.SYNOPSIS
    Bootstrap mot may Windows bat ky de cai IPA len iPhone bang Sideloadly.
    Tu dong: cai driver Apple -> cai Sideloadly -> cai Python -> kiem tra iPhone -> bao loi.

.DESCRIPTION
    Chay tren Windows 10/11 64-bit. Script tu xin quyen Administrator.
    Chay lai nhieu lan duoc (idempotent) - cai roi thi bo qua.

.PARAMETER DoctorOnly
    Chi kiem tra va bao cao, KHONG cai gi.

.PARAMETER IpaPath
    Duong dan file .ipa - neu co, script se soi IPA sau khi cai xong.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1 -DoctorOnly

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1 -IpaPath "C:\Users\me\Downloads\Locket.ipa"
#>
[CmdletBinding()]
param(
    [switch]$DoctorOnly,
    [switch]$SkipDriver,
    [switch]$SkipSideloadly,
    [switch]$SkipPython,
    [string]$IpaPath = '',
    [string]$LogPath = (Join-Path $env:TEMP 'locket-setup.log')
)

$ErrorActionPreference = 'Continue'
$script:Fail = 0
$script:Fixed = 0

# ------------------------------------------------------------------ helpers
function Write-Step {
    param([string]$Text)
    Write-Host ''
    Write-Host ('=' * 66) -ForegroundColor DarkCyan
    Write-Host "  $Text" -ForegroundColor Cyan
    Write-Host ('=' * 66) -ForegroundColor DarkCyan
}

function Write-Log {
    param([string]$Text, [string]$Color = 'Gray')
    $line = '{0}  {1}' -f (Get-Date -Format 'HH:mm:ss'), $Text
    Write-Host $Text -ForegroundColor $Color
    try { Add-Content -Path $LogPath -Value $line -Encoding UTF8 } catch { }
}

function Write-Ok    { param([string]$T) Write-Log "  [OK]   $T" 'Green' }
function Write-Warn2 { param([string]$T) Write-Log "  [!]    $T" 'Yellow' }
function Write-Err   { param([string]$T) Write-Log "  [X]    $T" 'Red'; $script:Fail++ }
function Write-Info  { param([string]$T) Write-Log "         $T" 'DarkGray' }

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $p = New-Object Security.Principal.WindowsPrincipal($id)
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Invoke-Elevate {
    Write-Host ''
    Write-Host 'Can quyen Administrator -> dang mo lai script voi UAC...' -ForegroundColor Yellow
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath))
    if ($DoctorOnly) { $argList += '-DoctorOnly' }
    if ($SkipDriver) { $argList += '-SkipDriver' }
    if ($SkipSideloadly) { $argList += '-SkipSideloadly' }
    if ($SkipPython) { $argList += '-SkipPython' }
    if ($IpaPath) { $argList += @('-IpaPath', ('"{0}"' -f $IpaPath)) }
    try {
        Start-Process -FilePath 'powershell.exe' -ArgumentList $argList -Verb RunAs | Out-Null
        Write-Host 'Da mo cua so moi. Bam Yes tren hop thoai UAC.' -ForegroundColor Yellow
    } catch {
        Write-Host 'Ban da tu choi UAC. Khong the cai driver Apple ma khong co quyen admin.' -ForegroundColor Red
    }
    exit
}

function Test-Winget { return [bool](Get-Command winget -ErrorAction SilentlyContinue) }

function Install-WingetPackage {
    param([string]$Id, [string]$Source = 'winget')
    if (-not (Test-Winget)) { return $false }
    Write-Info "winget install $Id (source=$Source) ..."
    $a = @('install', '--id', $Id, '--source', $Source, '--accept-package-agreements',
           '--accept-source-agreements', '--disable-interactivity', '-h')
    try {
        $out = & winget @a 2>&1
        $code = $LASTEXITCODE
        $out | Where-Object { $_ -match '\S' } | Select-Object -Last 4 | ForEach-Object { Write-Info ($_ -as [string]) }
        return ($code -eq 0)
    } catch {
        Write-Info "winget loi: $($_.Exception.Message)"
        return $false
    }
}

# ------------------------------------------------------------------ checks
function Get-AppleDriverService {
    return Get-Service -Name 'Apple Mobile Device Service' -ErrorAction SilentlyContinue
}

function Get-SideloadlyExe {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Sideloadly\sideloadly.exe'),
        (Join-Path $env:ProgramFiles 'Sideloadly\sideloadly.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Sideloadly\sideloadly.exe')
    )
    foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
    $cmd = Get-Command sideloadly.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Get-ConnectedAppleDevice {
    try {
        return @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
            Where-Object { $_.FriendlyName -match 'iPhone|iPad|Apple Mobile Device' -and $_.Status -eq 'OK' })
    } catch { return @() }
}

function Get-PythonExe {
    foreach ($n in @('python', 'py')) {
        $c = Get-Command $n -ErrorAction SilentlyContinue
        if ($c) {
            try {
                $v = & $c.Source --version 2>&1
                if ($v -match 'Python 3') { return $c.Source }
            } catch { }
        }
    }
    return $null
}

# ------------------------------------------------------------------ steps
function Step-Driver {
    Write-Step '1/4  Driver Apple (Apple Mobile Device Service)'

    $svc = Get-AppleDriverService
    if ($svc) {
        Write-Ok "Da co service '$($svc.Name)' - trang thai: $($svc.Status)"
        if ($svc.Status -ne 'Running') {
            Write-Info 'Dang start service...'
            try { Start-Service $svc.Name -ErrorAction Stop; Write-Ok 'Service da chay.'; $script:Fixed++ }
            catch { Write-Warn2 "Khong start duoc: $($_.Exception.Message). Thu restart Windows." }
        }
        return $true
    }

    if ($DoctorOnly) { Write-Err 'Thieu Apple Mobile Device Service (driver chua cai).'; return $false }

    Write-Warn2 'Chua co driver Apple -> dang cai...'
    $ok = $false

    # 1) goi driver rieng (nhe nhat)
    if (Install-WingetPackage -Id 'Apple.AppleMobileDeviceSupport') { $ok = $true }

    # 2) iTunes day du
    if (-not $ok -and (Get-AppleDriverService) -eq $null) {
        Write-Info 'Thu iTunes...'
        if (Install-WingetPackage -Id 'Apple.iTunes') { $ok = $true }
    }

    # 3) Apple Devices (Microsoft Store)
    if (-not $ok -and (Get-AppleDriverService) -eq $null) {
        Write-Info 'Thu Apple Devices (Microsoft Store)...'
        if (Install-WingetPackage -Id '9NP83LWLPZ9K' -Source 'msstore') { $ok = $true }
    }

    $svc = Get-AppleDriverService
    if ($svc) {
        Write-Ok "Driver OK - service '$($svc.Name)' ($($svc.Status))"
        $script:Fixed++
        if ($svc.Status -ne 'Running') { try { Start-Service $svc.Name } catch { } }
        return $true
    }

    Write-Err 'Cai driver that bai.'
    Write-Info 'Cach sua tay: tai iTunes64Setup.exe tu apple.com/itunes/download/win64, cai, restart Windows, chay lai script.'
    return $false
}

function Step-Sideloadly {
    Write-Step '2/4  Sideloadly'

    $exe = Get-SideloadlyExe
    if ($exe) {
        Write-Ok "Da cai: $exe"
        return $true
    }
    if ($DoctorOnly) { Write-Err 'Chua cai Sideloadly.'; return $false }

    $url = 'https://sideloadly.io/SideloadlySetup64.exe'
    $tmp = Join-Path $env:TEMP 'SideloadlySetup64.exe'
    Write-Info "Tai $url ..."
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing -TimeoutSec 300
        $mb = [math]::Round((Get-Item $tmp).Length / 1MB, 1)
        Write-Ok "Da tai ($mb MB)"
    } catch {
        Write-Err "Tai that bai: $($_.Exception.Message)"
        Write-Info 'Tai tay tai sideloadly.io roi chay lai script voi -SkipSideloadly.'
        return $false
    }

    # go Mark-of-the-Web de SmartScreen khong chan
    try { Unblock-File -Path $tmp -ErrorAction Stop; Write-Ok 'Da bo Mark-of-the-Web (SmartScreen).' } catch { }

    Write-Info 'Dang cai silent (/S) ...'
    try {
        $p = Start-Process -FilePath $tmp -ArgumentList '/S' -PassThru -Wait -ErrorAction Stop
        Write-Info "Installer exit code: $($p.ExitCode)"
    } catch {
        Write-Warn2 "Cai silent loi: $($_.Exception.Message) - mo installer bang tay."
        Start-Process -FilePath $tmp | Out-Null
    }

    Start-Sleep -Seconds 3
    $exe = Get-SideloadlyExe
    if ($exe) {
        Write-Ok "Sideloadly OK: $exe"
        $script:Fixed++
        return $true
    }
    Write-Err 'Khong thay sideloadly.exe sau khi cai.'
    Write-Info 'Mo installer bang tay: chuot phai -> Run as administrator -> More info -> Run anyway.'
    return $false
}

function Step-Python {
    Write-Step '3/4  Python (de soi IPA bang check_ipa.py)'

    $py = Get-PythonExe
    if ($py) { Write-Ok "Python: $py"; return $true }
    if ($DoctorOnly) { Write-Warn2 'Chua co Python (chi can khi muon soi IPA).'; return $false }

    if (Install-WingetPackage -Id 'Python.Python.3.12') {
        $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                    [Environment]::GetEnvironmentVariable('Path', 'User')
        $py = Get-PythonExe
        if ($py) { Write-Ok "Python OK: $py"; $script:Fixed++; return $true }
    }
    Write-Warn2 'Khong cai duoc Python - bo qua, khong anh huong viec sideload.'
    return $false
}

function Step-Device {
    Write-Step '4/4  iPhone'

    $devs = Get-ConnectedAppleDevice
    if ($devs.Count -gt 0) {
        foreach ($d in $devs) { Write-Ok "$($d.FriendlyName)  [$($d.Status)]" }
        return $true
    }

    Write-Warn2 'Chua thay iPhone nao dang cam.'
    Write-Info 'Checklist:'
    Write-Info '  1. Cap USB co truyen du lieu (khong phai cap sac).'
    Write-Info '  2. Cam lai, doi cong USB khac (uu tien cong sau mainboard).'
    Write-Info '  3. Tren iPhone bam "Tin cay may tinh nay" + nhap mat khau.'
    Write-Info '  4. iOS 16+: Cai dat > Quyen rieng tu & Bao mat > Che do nha phat trien > BAT > restart.'
    return $false
}

function Step-Ipa {
    if (-not $IpaPath) { return }
    Write-Step 'Soi IPA'

    if (-not (Test-Path $IpaPath)) { Write-Err "Khong thay file: $IpaPath"; return }

    $py = Get-PythonExe
    $checker = Join-Path $PSScriptRoot 'check_ipa.py'
    if (-not (Test-Path $checker)) {
        Write-Warn2 "Khong thay check_ipa.py canh script - bo qua."
        return
    }
    if (-not $py) { Write-Warn2 'Can Python de soi IPA - bo qua.'; return }

    $env:PYTHONIOENCODING = 'utf-8'
    & $py $checker $IpaPath
}

function Show-Doctor {
    Write-Step 'KET QUA'

    $svc = Get-AppleDriverService
    $exe = Get-SideloadlyExe
    $py = Get-PythonExe
    $devs = Get-ConnectedAppleDevice

    $rows = @(
        [pscustomobject]@{ Muc = 'Quyen Administrator'; TrangThai = $(if (Test-Admin) { 'OK' } else { 'THIEU' }) }
        [pscustomobject]@{ Muc = 'Apple Mobile Device Service'; TrangThai = $(if ($svc) { "$($svc.Status)" } else { 'THIEU' }) }
        [pscustomobject]@{ Muc = 'Sideloadly'; TrangThai = $(if ($exe) { 'OK' } else { 'THIEU' }) }
        [pscustomobject]@{ Muc = 'Python'; TrangThai = $(if ($py) { 'OK' } else { 'khong co (tuy chon)' }) }
        [pscustomobject]@{ Muc = 'iPhone ket noi'; TrangThai = $(if ($devs.Count -gt 0) { "$($devs.Count) thiet bi" } else { 'chua cam' }) }
    )
    $rows | Format-Table -AutoSize | Out-String | Write-Host

    $blockers = @()
    if (-not $svc) { $blockers += 'Thieu driver Apple -> cai iTunes MSI + restart' }
    if (-not $exe) { $blockers += 'Thieu Sideloadly -> chay lai script' }
    if ($devs.Count -eq 0) { $blockers += 'Chua thay iPhone -> kiem tra cap/Trust/Developer Mode' }

    if ($blockers.Count -eq 0) {
        Write-Host '  SAN SANG. Mo Sideloadly, keo IPA vao, nhap Apple ID, bam Start.' -ForegroundColor Green
        if ($exe) { Write-Host "  $exe" -ForegroundColor DarkGray }
    } else {
        Write-Host '  CON THIEU:' -ForegroundColor Yellow
        foreach ($b in $blockers) { Write-Host "   - $b" -ForegroundColor Yellow }
    }

    Write-Host ''
    Write-Host "  Log: $LogPath" -ForegroundColor DarkGray
    Write-Host '  Huong dan day du: SIDELOAD-WINDOWS.md' -ForegroundColor DarkGray
    Write-Host ''
}

# ------------------------------------------------------------------ main
Write-Host ''
Write-Host '  LOCKET GOLD - BOOTSTRAP WINDOWS' -ForegroundColor Magenta
Write-Host '  Sideloadly + Apple driver + Python + kiem tra iPhone' -ForegroundColor DarkGray
Write-Host ''

if (-not (Test-Admin)) {
    if ($DoctorOnly) {
        Write-Warn2 'Dang chay KHONG co quyen admin - ket qua driver co the sai.'
    } else {
        Invoke-Elevate
    }
}

if (Get-Command Get-ComputerInfo -ErrorAction SilentlyContinue) {
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Info ("Windows: {0} (build {1})  {2}" -f $os.Caption, $os.BuildNumber, $os.OSArchitecture)
}
if (-not [Environment]::Is64BitOperatingSystem) {
    Write-Err 'Can Windows 64-bit.'
}

if (-not $SkipDriver)     { Step-Driver     | Out-Null }
if (-not $SkipSideloadly) { Step-Sideloadly | Out-Null }
if (-not $SkipPython)     { Step-Python     | Out-Null }
Step-Device | Out-Null
Step-Ipa

Show-Doctor

if ($script:Fail -gt 0) { exit 1 } else { exit 0 }
