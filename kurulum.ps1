# Ajan Ofisi kurulumu: piksel ikonu üretir ve masaüstüne kısayol koyar.
# Yeniden çalıştırmak güvenlidir (ikonu ve kısayolu yeniler).
Add-Type -AssemblyName System.Drawing
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path

# 16x16 piksel çizim; her harf bir renk
$art = @(
  '................',
  '....HHHHHH......',
  '...HHHHHHHH.....',
  '...HSSSSSSH.....',
  '...SSKSSKSS.MMMM',
  '...SSSSSSSS.MGGM',
  '....SSSSSS..MGGM',
  '...OOOOOOOO.MMMM',
  '..OOOOOOOOOO..M.',
  '..OOOOOOOOOO..M.',
  'WWWWWWWWWWWWWWWW',
  'EEEEEEEEEEEEEEEE',
  '.D............D.',
  '.D............D.',
  '.D............D.',
  '................'
)
$colors = @{
  'H' = '#5a3a22'; 'S' = '#f2c9a0'; 'K' = '#1a1a1a'; 'O' = '#ffb86b'
  'M' = '#8a7fa3'; 'G' = '#5ad08a'; 'W' = '#9a6b45'; 'E' = '#74502f'; 'D' = '#74502f'
}

function New-IconPng([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $bg = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#2a2433'))
  $g.FillRectangle($bg, 0, 0, $size, $size)
  $cell = $size / 18.0   # 1 hücre kenar boşluğu
  for ($y = 0; $y -lt 16; $y++) {
    for ($x = 0; $x -lt 16; $x++) {
      $ch = [string]$art[$y][$x]
      if ($colors.ContainsKey($ch)) {
        $b = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($colors[$ch]))
        $g.FillRectangle($b, [single](($x + 1) * $cell), [single](($y + 1) * $cell), [single]([math]::Ceiling($cell)), [single]([math]::Ceiling($cell)))
        $b.Dispose()
      }
    }
  }
  $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return ,$ms.ToArray()
}

# Birden çok boyutta PNG içeren .ico dosyası
$sizes = 16, 32, 48, 256
$pngs = foreach ($s in $sizes) { ,(New-IconPng $s) }
$out = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $out
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]; $len = $pngs[$i].Length
  $w.Write([byte]($(if ($s -ge 256) { 0 } else { $s }))); $w.Write([byte]($(if ($s -ge 256) { 0 } else { $s })))
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32)
  $w.Write([uint32]$len); $w.Write([uint32]$offset)
  $offset += $len
}
foreach ($p in $pngs) { $w.Write($p) }
$w.Flush()
$icoPath = Join-Path $dir 'ajan-ofisi.ico'
[System.IO.File]::WriteAllBytes($icoPath, $out.ToArray())

# Masaüstü kısayolu: wscript ile başlatıcıyı penceresiz çalıştırır
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut((Join-Path $desktop 'Ajan Ofisi.lnk'))
$lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$lnk.Arguments = '"' + (Join-Path $dir 'Ajan Ofisi.vbs') + '"'
$lnk.WorkingDirectory = $dir
$lnk.IconLocation = $icoPath + ',0'
$lnk.Description = 'Ajan Ofisi panelini acar'
$lnk.Save()
Write-Output "Ikon: $icoPath"
Write-Output "Kisayol: $(Join-Path $desktop 'Ajan Ofisi.lnk')"
