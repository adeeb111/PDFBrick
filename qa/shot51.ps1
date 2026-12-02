param()
$Q = $args[0]; $name = $args[1]
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save("$Q\shots\screen-$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
$sm = New-Object System.Drawing.Bitmap $bmp, ([int]($b.Width * 0.55)), ([int]($b.Height * 0.55))
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1; $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]35)
$ms = New-Object IO.MemoryStream; $sm.Save($ms, $enc, $ep); $t = [Convert]::ToBase64String($ms.ToArray())
[IO.File]::WriteAllText("$Q\thumbs\screen-$name.b64", $t); Write-Output "$($b.Width)x$($b.Height) b64=$($t.Length)"
