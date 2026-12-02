# Helpers for qa-desktop.yml steps (dot-sourced).
$ErrorActionPreference = 'Continue'
$Q = "$env:GITHUB_WORKSPACE\qa-out"; New-Item -ItemType Directory -Force $Q, "$Q\shots", "$Q\thumbs" | Out-Null
$T = "C:\qa-files"
function Check($name, $status, $detail) { (@{ name = $name; status = $status; detail = "$detail" } | ConvertTo-Json -Compress) | Add-Content -Encoding utf8 "$Q\checks.jsonl"; Write-Host "CHECK $name $status $detail" }
function Cdp($name, $script, $arg, $ms = 120000) {
  $env:T_MS = "$ms"
  if ($null -ne $arg) { $o = & node tools/e2e/cdp.mjs $script $arg 2>&1 | Out-String } else { $o = & node tools/e2e/cdp.mjs $script 2>&1 | Out-String }
  Set-Content -Encoding utf8 "$Q\$name.json" $o; Write-Host "== $name"; Write-Host ($o.Substring(0, [Math]::Min(3000, $o.Length))); return $o
}
function Shot($name) { & node tools/e2e/cdp.mjs --shot "$Q\shots\$name.png" | Out-Null; & node qa/thumb.mjs "$Q\thumbs\$name.b64" | Out-Null }
function AppExe { (Get-Content "$Q\exe.txt" -Raw).Trim() }
function Port { try { $c = [Net.Sockets.TcpClient]::new(); $ok = $c.ConnectAsync('127.0.0.1', 9222).Wait(800); $c.Dispose(); return $ok } catch { return $false } }
function Diag($tag) {
  $procs = Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'pdfbrick|msedgewebview2' } | ForEach-Object { "$($_.ProcessId) $($_.Name) $(([string]$_.CommandLine).Substring(0, [Math]::Min(220, ([string]$_.CommandLine).Length)))" }
  $titles = Get-Process pdfbrick -ErrorAction SilentlyContinue | ForEach-Object { "pid $($_.Id) title='$($_.MainWindowTitle)' resp=$($_.Responding)" }
  $listen = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -gt 1024 -and $_.LocalPort -lt 20000 } | ForEach-Object { "$($_.LocalPort):$($_.OwningProcess)" }
  $wv = (Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -ErrorAction SilentlyContinue).pv
  $o = ((Get-Content -Raw "$Q\app-$tag.out" -EA SilentlyContinue) + ' | ' + (Get-Content -Raw "$Q\app-$tag.err" -EA SilentlyContinue)) -replace '\s+', ' '
  Check "diag-$tag" 'INFO' "webview2=$wv; env=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS; titles: $($titles -join ' ; '); listen: $($listen -join ','); out: $o; procs: $($procs -join ' || ')"
}
function Screen($name) {
  try {
    Add-Type -AssemblyName System.Drawing, System.Windows.Forms
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = [System.Drawing.Bitmap]::new($b.Width, $b.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $bmp.Save("$Q\shots\screen-$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
    $w = [int]($b.Width * 0.6); $h = [int]($b.Height * 0.6); $sm = [System.Drawing.Bitmap]::new($bmp, $w, $h)
    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
    $ep = [System.Drawing.Imaging.EncoderParameters]::new(1); $ep.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]40)
    $ms = [IO.MemoryStream]::new(); $sm.Save($ms, $enc, $ep); Set-Content -NoNewline "$Q\thumbs\screen-$name.b64" ([Convert]::ToBase64String($ms.ToArray()))
    $g.Dispose(); $bmp.Dispose(); $sm.Dispose()
  } catch { Write-Host "screen failed $_" }
}
function Launch([string[]]$files, $tag = 'l') {
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222'
  $sp = @{ FilePath = (AppExe); RedirectStandardOutput = "$Q\app-$tag.out"; RedirectStandardError = "$Q\app-$tag.err"; PassThru = $true }
  if ($files) { $sp.ArgumentList = $files }
  $p = Start-Process @sp
  for ($i = 0; $i -lt 20; $i++) { if (Port) { Start-Sleep 5; return $true }; Start-Sleep 1 }
  Diag $tag; Screen "nolaunch-$tag"
  return $false
}
function Second([string[]]$files) { Start-Process (AppExe) -ArgumentList $files; Start-Sleep 6 }
function KillApp {
  Get-Process pdfbrick -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Get-Process | Where-Object { $_.Path -eq (AppExe) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2
  Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 3
}
function RunCli($name, [string]$cliArgs, $expect, $secs = 240) {
  $p = Start-Process (AppExe) -ArgumentList $cliArgs -PassThru -WorkingDirectory $T -RedirectStandardOutput "$Q\cli-$name.out" -RedirectStandardError "$Q\cli-$name.err"
  $null = $p.Handle
  if (-not $p.WaitForExit($secs * 1000)) { $p.Kill(); Check "cli-$name" 'FAIL' "HUNG > $secs s: $cliArgs"; return $null }
  $out = ((Get-Content -Raw "$Q\cli-$name.out" -EA SilentlyContinue) + ' ERR: ' + (Get-Content -Raw "$Q\cli-$name.err" -EA SilentlyContinue)) -replace '\s+', ' '
  $st = if ($p.ExitCode -eq $expect) { 'PASS' } else { 'FAIL' }
  Check "cli-$name" $st "exit=$($p.ExitCode) expected=$expect :: $cliArgs :: $($out.Substring(0, [Math]::Min(500, $out.Length)))"
  return $p.ExitCode
}

function Uia($name, $mode = 'dump', $pat = '') { $o = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File qa/uia.ps1 -Mode $mode -Pat $pat 2>&1 | Out-String) -replace '\s+', ' '; Check "uia-$name" 'INFO' $o.Substring(0, [Math]::Min(6000, $o.Length)); return $o }
function Title { (Get-Process pdfbrick -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowTitle }
function Start2([string[]]$files) { if ($files) { Start-Process (AppExe) -ArgumentList $files } else { Start-Process (AppExe) }; for ($i = 0; $i -lt 40; $i++) { if (Title) { Start-Sleep 8; return $true }; Start-Sleep 1 }; return $false }
function Screen51($name) { $o = & powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". .\qa\shot51.ps1 '$Q' '$name'" 2>&1 | Out-String; Write-Host "screen $name $o" }
