param($name)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds
$i=New-Object Drawing.Bitmap $b.Width,$b.Height
[Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size)
$i.Save("$PWD\$name.png")
