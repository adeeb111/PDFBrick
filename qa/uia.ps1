# Windows UI Automation on the PDFBrick window (the release build's WebView2 has no DevTools port).
# -Mode dump : names of visible controls ; -Mode invoke -Pat regex : invokes the first control whose name matches
param([string]$Mode = 'dump', [string]$Pat = '')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$p = Get-Process pdfbrick -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
if (-not $p) { Write-Output 'NO WINDOW'; exit 0 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
if ($Mode -eq 'dump') {
  $seen = @{}; $out = @()
  foreach ($e in $all) { try { $n = $e.Current.Name; if ($n -and -not $e.Current.IsOffscreen -and -not $seen[$n]) { $seen[$n] = 1; $out += ($e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', '') + ':' + $n.Substring(0, [Math]::Min(90, $n.Length)) } } catch {} }
  Write-Output ("title='" + $p.MainWindowTitle + "' n=" + $all.Count + ' :: ' + (($out | Select-Object -First 160) -join ' | '))
} else {
  foreach ($e in $all) {
    try { $n = $e.Current.Name } catch { continue }
    if ($n -and $n -match $Pat -and -not $e.Current.IsOffscreen) {
      $o = $null
      if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$o)) { $o.Invoke(); Write-Output "invoked $($e.Current.ControlType.ProgrammaticName) '$n'"; exit 0 }
      if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$o)) { $o.Select(); Write-Output "selected '$n'"; exit 0 }
    }
  }
  Write-Output "NOT FOUND $Pat"
}
