# Polls the PDFBrick window with UI Automation for -Secs seconds; prints every distinct control whose name matches
# -Pat, and every tab (TabItem), with the second each was first seen.
param([string]$Pat = 'x^', [int]$Secs = 8)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$seen = [ordered]@{}; $sw = [Diagnostics.Stopwatch]::StartNew()
while ($sw.Elapsed.TotalSeconds -lt $Secs) {
  $p = Get-Process pdfbrick -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
  if (-not $p) { Start-Sleep -Milliseconds 500; continue }
  try {
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($e in $all) {
      try { $n = $e.Current.Name; $ty = $e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', '' } catch { continue }
      if (-not $n) { continue }
      if ($ty -eq 'TabItem' -or $n -match $Pat) { $k = "${ty}:$($n.Substring(0, [Math]::Min(200, $n.Length)))"; if (-not $seen.Contains($k)) { $seen[$k] = [int]$sw.Elapsed.TotalSeconds } }
    }
  } catch {}
  Start-Sleep -Milliseconds 300
}
$t = (Get-Process pdfbrick -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowTitle
Write-Output ("title='$t' :: " + (($seen.Keys | ForEach-Object { "[$($seen[$_])s] $_" }) -join ' | '))
