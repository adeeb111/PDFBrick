# Builds PDFBrick's Microsoft Store package from a pdfbrick.exe that `npx tauri build --no-bundle` already built, and the
# parts of Ask that `npm run bundle:fetch` got:
#   msix\out\PDFBrick-<version>-x64.msix   upload this in Partner Center (Microsoft signs it after review)
# The manifest's file types and right-click entries are made from the lists in src-tauri\src\files.rs, so the Store copy
# offers the same ones the installed copy writes for itself.
# Needs the Windows SDK's makeappx / makepri (GitHub's windows-latest machines have them).
# Usage: msix\pack.ps1 [-Exe path\to\pdfbrick.exe]
#   A local test install: -Publisher "<the signing certificate's subject>" -Sign <its thumbprint>, then Add-AppxPackage.
param(
  [string]$Exe = "src-tauri\target\release\pdfbrick.exe",
  # from Partner Center > Product management > Product identity (Package/Identity/Name, .../Publisher, PublisherDisplayName)
  [string]$Name = "AdeebKhan.PDFBrickPro",
  [string]$Publisher = "CN=0FFED5C5-A469-4C68-9855-2168DBCE607F",
  [string]$PublisherName = "Adeeb Khan",
  [string]$Sign = ""
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root
if (-not (Test-Path $Exe)) { throw "$Exe not found - run npx tauri build --no-bundle first" }
# without these the app works, and Ask quietly knows less: such a package is not made
foreach ($part in "meaning\tokenizer.json", "meaning\model.safetensors", "packs\linux.json") {
  if (-not (Test-Path "src-tauri\resources\$part")) { throw "src-tauri\resources\$part not found - run npm run bundle:fetch first" }
}

$v = (Get-Content -Raw "src-tauri\tauri.conf.json" | ConvertFrom-Json).version
if ($v -notmatch '^\d+\.\d+\.\d+$') { throw "Version '$v' isn't x.y.z - the Store takes only a released version (no -beta)" }
$ver = "$v.0"
$exeVer = (Get-Item $Exe).VersionInfo.ProductVersion
if ($exeVer -ne $v) { throw "$Exe says version '$exeVer', but tauri.conf.json says $v - build it again first" }
# (the manifest says x64: the kind of processor a program is for stands in its header, after "PE")
$head = New-Object byte[] 4096; $f = [IO.File]::OpenRead((Resolve-Path $Exe).Path); try { [void]$f.Read($head, 0, 4096) } finally { $f.Dispose() }
$pe = [BitConverter]::ToInt32($head, 60)
if ($pe -lt 0 -or $pe -gt 4090 -or [BitConverter]::ToUInt32($head, $pe) -ne 0x4550 -or [BitConverter]::ToUInt16($head, $pe + 4) -ne 0x8664) { throw "$Exe is not a program for x64 Windows" }
Write-Host "Store package $ver"

# --- file types and right-click entries, from files.rs ---
$rs = Get-Content -Raw "src-tauri\src\files.rs"
function Read-List([string]$const) {
  $m = [regex]::Match($rs, "pub const $const\s*:\s*&\[[^\]]*\]\s*=\s*&\[(.*?)\];", 'Singleline')
  if (-not $m.Success) { throw "$const not found in files.rs" }
  return @([regex]::Matches($m.Groups[1].Value, '"([a-z0-9]+)"') | ForEach-Object { $_.Groups[1].Value })
}
$opens = Read-List "OPENS"; $combines = Read-List "COMBINES"; $converts = Read-List "CONVERTS"; $studio = Read-List "STUDIO"; $markdowns = Read-List "MARKDOWNS"
$m = [regex]::Match($rs, 'pub const BACKUP_OPENS\s*:[^=]*=\s*&\[(.*?)\];', 'Singleline')
if (-not $m.Success) { throw "BACKUP_OPENS not found in files.rs" }
$backup = @([regex]::Matches($m.Groups[1].Value, '\("([a-z0-9]+)",') | ForEach-Object { $_.Groups[1].Value })
if ($opens.Count -lt 10 -or $backup.Count -lt 5) { throw "files.rs lists look wrong ($($opens.Count) opens, $($backup.Count) backup)" }
# the kind of file, for its name and icon in Windows (as files.rs reader::file_icon)
$kinds = @{ pdf = "pdf"; docx = "docx"; pptx = "pptx"; xlsx = "xlsx"; xlsm = "xlsx"; csv = "csv"; tsv = "csv"; md = "md"; markdown = "md";
  sqlite = "db"; sqlite3 = "db"; db3 = "db"; brick = "brick"; brickweb = "brickweb"; html = "html"; htm = "html"; xhtml = "html";
  png = "image"; jpg = "image"; jpeg = "image"; webp = "image"; gif = "image"; bmp = "image"; avif = "image";
  heic = "image"; heif = "image"; hif = "image" }
$names = @{ pdf = "PDF document"; docx = "Word document"; pptx = "PowerPoint presentation"; xlsx = "Excel workbook"; csv = "CSV table";
  md = "Markdown document"; db = "SQLite database"; brick = "PDFBrick project"; brickweb = "WebBrick website"; html = "Web page"; image = "Picture"; other = "Document" }
# (a kind without a picture of its own that has another's)
$icons = @{ brickweb = "brick" }
$verbText = [ordered]@{ open = "Open with PDFBrick"; combine = "Combine into one PDF with PDFBrick"; convert = "Convert to PDF with PDFBrick"; markdown = "Markdown with PDFBrick"; studio = "Edit with PDFBrick Web Studio" }
$verbFlag = @{ open = ""; combine = "--combine "; convert = "--convert "; markdown = "--markdown "; studio = "--studio " }
$groups = [ordered]@{}
# (types that run as programs: Windows refuses a package that asks for one. They still open from inside PDFBrick)
$reserved = "bat", "cmd", "com", "exe", "msi", "reg", "ps1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta", "scr", "pif", "lnk", "url", "inf", "cpl", "dll"
foreach ($ext in ($opens + $backup + $combines + $converts + $markdowns + $studio | Select-Object -Unique | Where-Object { $reserved -notcontains $_ })) {
  $verbs = @(); if ($opens -contains $ext) { $verbs += "open" }
  if ($combines -contains $ext) { $verbs += "combine" }; if ($converts -contains $ext) { $verbs += "convert" }; if ($markdowns -contains $ext) { $verbs += "markdown" }; if ($studio -contains $ext) { $verbs += "studio" }
  $kind = if ($kinds.ContainsKey($ext)) { $kinds[$ext] } else { "other" }
  $key = ($(@($kind) + $verbs) -join "-")
  if (-not $groups.Contains($key)) { $groups[$key] = [pscustomobject]@{ Kind = $kind; Verbs = $verbs; Exts = @() } }
  $groups[$key].Exts += $ext
}
$xml = New-Object Text.StringBuilder
foreach ($g in $groups.Values) {
  $id = ($(@($g.Kind) + ($g.Verbs | ForEach-Object { $_.Substring(0, 2) })) -join "-")
  [void]$xml.AppendLine("        <uap3:Extension Category=""windows.fileTypeAssociation"">")
  [void]$xml.AppendLine("          <uap3:FileTypeAssociation Name=""$id"">")
  [void]$xml.AppendLine("            <uap:DisplayName>$($names[$g.Kind])</uap:DisplayName>")
  $icon = if ($icons.ContainsKey($g.Kind)) { $icons[$g.Kind] } else { $g.Kind }
  if (Test-Path "msix\images\files\$icon.png") { [void]$xml.AppendLine("            <uap:Logo>images\files\$icon.png</uap:Logo>") }
  [void]$xml.AppendLine("            <uap:SupportedFileTypes>")
  foreach ($e in $g.Exts) { [void]$xml.AppendLine("              <uap:FileType>.$e</uap:FileType>") }
  [void]$xml.AppendLine("            </uap:SupportedFileTypes>")
  if ($g.Verbs.Count) {
    [void]$xml.AppendLine("            <uap2:SupportedVerbs>")
    foreach ($verb in $verbText.Keys) {
      if ($g.Verbs -contains $verb) { [void]$xml.AppendLine("              <uap3:Verb Id=""pdfbrick$verb"" Parameters=""$($verbFlag[$verb])&quot;%1&quot;"">$($verbText[$verb])</uap3:Verb>") }
    }
    [void]$xml.AppendLine("            </uap2:SupportedVerbs>")
  }
  [void]$xml.AppendLine("          </uap3:FileTypeAssociation>")
  [void]$xml.AppendLine("        </uap3:Extension>")
}
Write-Host "$($groups.Count) file-type groups, $(($groups.Values | ForEach-Object { $_.Exts.Count } | Measure-Object -Sum).Sum) types"

# --- the package ---
$kits = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
$tool = Get-ChildItem $kits -Recurse -Filter makeappx.exe -ErrorAction SilentlyContinue | Where-Object FullName -like "*\x64\*" |
  Sort-Object @{ Expression = { $m = [regex]::Match($_.FullName, '\\(\d+\.\d+\.\d+\.\d+)\\').Groups[1].Value; if ($m) { [version]$m } else { [version]'0.0' } } } -Descending | Select-Object -First 1
if (-not $tool) { throw "makeappx.exe not found - install the Windows SDK" }
$bin = Split-Path $tool.FullName

$out = Join-Path $root "msix\out"; $stage = Join-Path $root "msix\obj\pkg"
foreach ($d in $out, $stage) { if (Test-Path $d) { Remove-Item -Recurse -Force $d }; New-Item -ItemType Directory -Force $d | Out-Null }
Copy-Item $Exe (Join-Path $stage "pdfbrick.exe")
Copy-Item "src-tauri\resources\meaning" (Join-Path $stage "meaning") -Recurse
Copy-Item "src-tauri\resources\packs" (Join-Path $stage "packs") -Recurse
# (what a fetch that was cut short left behind)
Get-ChildItem (Join-Path $stage "meaning"), (Join-Path $stage "packs") -Filter *.part -Recurse -File | Remove-Item
Copy-Item "msix\images" (Join-Path $stage "images") -Recurse
Copy-Item "LICENSE" (Join-Path $stage "LICENSE.txt"); Copy-Item "NOTICE" (Join-Path $stage "NOTICE.txt"); Copy-Item "THIRD-PARTY-NOTICES.md" $stage
$esc = { param($s) [Security.SecurityElement]::Escape($s) }
$man = (Get-Content -Raw "msix\AppxManifest.xml").Replace("__NAME__", (& $esc $Name)).Replace("__PUBLISHER_NAME__", (& $esc $PublisherName)).Replace("__PUBLISHER__", (& $esc $Publisher)).Replace("__VERSION__", $ver).Replace("__FILETYPES__", $xml.ToString().TrimEnd())
[IO.File]::WriteAllText((Join-Path $stage "AppxManifest.xml"), $man, (New-Object Text.UTF8Encoding $false))
# resources.pri lets Windows pick the right icon size (taskbar, Start, Settings)
$cfg = Join-Path $root "msix\obj\priconfig.xml"
& "$bin\makepri.exe" createconfig /cf $cfg /dq en-US /pv 10.0.0 /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw "makepri createconfig failed" }
& "$bin\makepri.exe" new /pr $stage /cf $cfg /mn (Join-Path $stage "AppxManifest.xml") /of (Join-Path $stage "resources.pri") /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw "makepri new failed" }
$pkg = Join-Path $out "PDFBrick-$v-x64.msix"
& "$bin\makeappx.exe" pack /d $stage /p $pkg /o | Where-Object { $_ -match 'error|succe' }
if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed" }
if ($Sign) {
  & "$bin\signtool.exe" sign /sha1 $Sign /fd sha256 /tr http://time.certum.pl /td sha256 $pkg | Select-Object -Last 1
  if ($LASTEXITCODE -ne 0) { throw "signing failed" }
}
Remove-Item -Recurse -Force (Join-Path $root "msix\obj")
Get-Item $pkg | Format-Table Name, Length -AutoSize
