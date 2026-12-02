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
function Launch([string[]]$files) {
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222'
  if ($files) { Start-Process (AppExe) -ArgumentList $files } else { Start-Process (AppExe) }
  for ($i = 0; $i -lt 60; $i++) { try { $j = Invoke-RestMethod http://127.0.0.1:9222/json -TimeoutSec 2; if ($j | Where-Object { $_.type -eq 'page' }) { Start-Sleep 4; return $true } } catch {}; Start-Sleep 1 }
  return $false
}
function Second([string[]]$files) { Start-Process (AppExe) -ArgumentList $files; Start-Sleep 6 }
function KillApp {
  Get-Process | Where-Object { $_.Path -eq (AppExe) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 2
  Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 3
}
function Cli($name, [string]$cliArgs, $expect, $secs = 240) {
  $p = Start-Process (AppExe) -ArgumentList $cliArgs -PassThru -WorkingDirectory $T -RedirectStandardOutput "$Q\cli-$name.out" -RedirectStandardError "$Q\cli-$name.err"
  $null = $p.Handle
  if (-not $p.WaitForExit($secs * 1000)) { $p.Kill(); Check "cli-$name" 'FAIL' "HUNG > $secs s: $cliArgs"; return $null }
  $out = ((Get-Content -Raw "$Q\cli-$name.out" -EA SilentlyContinue) + ' ERR: ' + (Get-Content -Raw "$Q\cli-$name.err" -EA SilentlyContinue)) -replace '\s+', ' '
  $st = if ($p.ExitCode -eq $expect) { 'PASS' } else { 'FAIL' }
  Check "cli-$name" $st "exit=$($p.ExitCode) expected=$expect :: $cliArgs :: $($out.Substring(0, [Math]::Min(500, $out.Length)))"
  return $p.ExitCode
}
