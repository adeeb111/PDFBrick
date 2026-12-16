# Asks Windows whether the setup's card answers while the setup is busy (it showed "PDFBrick is not responding").
#   pwsh check.ps1 -MakeNsis path\to\makensis.exe [-Picture card.png]
param([Parameter(Mandatory)][string]$MakeNsis, [string]$Picture = "")
$ErrorActionPreference = "Stop"
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
}
"@
# true pixels, so the picture taken is the whole card
[void][Win]::SetProcessDPIAware()
function Look([string]$exe, [string]$shot) {
  $p = Start-Process $exe -PassThru
  $h = [IntPtr]::Zero
  foreach ($i in 1..50) { $h = [Win]::FindWindowW([NullString]::Value, "PDFBrick setup"); if ($h -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 100 }
  if ($h -eq [IntPtr]::Zero) { throw "$exe showed no card" }
  # STM_GETIMAGE: which picture is in it, now and later
  function Read-Image { $c = [Win]::FindWindowExW($h, [IntPtr]::Zero, "Static", [NullString]::Value); $i = [IntPtr]::Zero; if ($c -ne [IntPtr]::Zero) { [void][Win]::SendMessageTimeoutW($c, 0x173, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1000, [ref]$i) }; $i }
  Start-Sleep -Seconds 1; $first = Read-Image
  Start-Sleep -Seconds 7
  $r = [IntPtr]::Zero
  $answers = [Win]::SendMessageTimeoutW($h, 0, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1000, [ref]$r) -ne [IntPtr]::Zero
  $hung = [Win]::IsHungAppWindow($h); $visible = [Win]::IsWindowVisible($h)
  $child = [Win]::FindWindowExW($h, [IntPtr]::Zero, "Static", [NullString]::Value); $n = Read-Image
  # nothing else shows in the card: Banner's own icon and text lay over the picture once
  $others = 0; $c = $child
  while ($c -ne [IntPtr]::Zero) { $c = [Win]::FindWindowExW($h, $c, [NullString]::Value, [NullString]::Value); if ($c -ne [IntPtr]::Zero -and [Win]::IsWindowVisible($c)) { $others++ } }
  if ($shot) {
    Add-Type -AssemblyName System.Drawing
    $q = New-Object Win+Rect; [void][Win]::GetWindowRect($h, [ref]$q)
    $b = New-Object System.Drawing.Bitmap ($q.R - $q.L), ($q.B - $q.T); $g = [System.Drawing.Graphics]::FromImage($b)
    $g.CopyFromScreen($q.L, $q.T, 0, 0, $b.Size); $b.Save($shot); $g.Dispose(); $b.Dispose()
  }
  # it ends by itself, and the card with it
  $ended = $p.WaitForExit(20000); if (-not $ended) { $p.Kill() }
  [pscustomobject]@{ Answers = $answers; Hung = $hung; Visible = $visible; Image = $n -ne [IntPtr]::Zero; Others = $others; Moves = ($first -ne [IntPtr]::Zero -and $n -ne $first); Ended = $ended }
}
$out = Join-Path ([IO.Path]::GetTempPath()) "pdfbrick-card-check"; New-Item -ItemType Directory -Force $out | Out-Null
foreach ($x in @(@("card", @()), @("control", @("-DCONTROL")))) {
  & $MakeNsis -V2 "-DOUT=$out\$($x[0]).exe" @($x[1]) (Join-Path $PSScriptRoot "card.nsi"); if ($LASTEXITCODE) { throw "makensis failed" }
}
$control = Look "$out\control.exe" ""; "control: $control"
$card = Look "$out\card.exe" $Picture; "card:    $card"
if ($control.Answers) { throw "the control answered: this check cannot see a setup that stops answering" }
if (-not $card.Answers -or $card.Hung) { throw "the card stopped answering while the setup was busy" }
if (-not $card.Visible -or -not $card.Image) { throw "the card shows no picture" }
if ($card.Others) { throw "something lies over the card's picture ($($card.Others))" }
if (-not $card.Moves) { throw "the card stayed on its first step" }
if (-not $card.Ended) { throw "the setup did not end" }
"The card answers while the setup is busy."
