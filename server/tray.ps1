# Roda o servidor escondido, com um ícone nos ícones ocultos da barra de tarefas.
# Não abra direto: use launcher.vbs (sem janela nenhuma).
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$site = 'https://video-download-henna.vercel.app'
$log = Join-Path $dir 'server.log'

# Só uma cópia por vez
$mutex = New-Object System.Threading.Mutex($false, 'Local\video-download-tray')
if (-not $mutex.WaitOne(0)) { exit }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function New-TrayIcon {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $bg = New-Object System.Drawing.Drawing2D.GraphicsPath
  $r = 9; $bg.AddArc(0, 0, $r * 2, $r * 2, 180, 90); $bg.AddArc(31 - $r * 2, 0, $r * 2, $r * 2, 270, 90)
  $bg.AddArc(31 - $r * 2, 31 - $r * 2, $r * 2, $r * 2, 0, 90); $bg.AddArc(0, 31 - $r * 2, $r * 2, $r * 2, 90, 90)
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(10, 10, 10))), $bg)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(250, 250, 250)), 3
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
  $g.DrawLine($pen, 16, 7, 16, 19)
  $g.DrawLines($pen, [System.Drawing.Point[]]@((New-Object System.Drawing.Point 10, 14), (New-Object System.Drawing.Point 16, 20), (New-Object System.Drawing.Point 22, 14)))
  $g.DrawLine($pen, 9, 25, 23, 25)
  $g.Dispose()
  [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}

$script:proc = $null
function Start-Server {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'cmd.exe'
  $psi.Arguments = "/c node --env-file=.env index.js >> `"$log`" 2>&1"
  $psi.WorkingDirectory = $dir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $script:proc = [System.Diagnostics.Process]::Start($psi)
}
function Stop-Server {
  if ($script:proc -and -not $script:proc.HasExited) {
    & taskkill.exe /PID $script:proc.Id /T /F | Out-Null
  }
}

# Log não cresce para sempre
if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) { Remove-Item $log }
Start-Server

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = New-TrayIcon
$tray.Text = 'baixar - servidor ligado'
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.Items.Add('Abrir site', $null, { Start-Process $site }) | Out-Null
$menu.Items.Add('Ver log', $null, { Start-Process notepad.exe $log }) | Out-Null
$menu.Items.Add('Reiniciar servidor', $null, { Stop-Server; Start-Server }) | Out-Null
$menu.Items.Add('-') | Out-Null
$menu.Items.Add('Desligar', $null, {
  $timer.Stop(); Stop-Server; $tray.Visible = $false; [System.Windows.Forms.Application]::Exit()
}) | Out-Null
$tray.ContextMenuStrip = $menu
$tray.add_DoubleClick({ Start-Process $site })

# Se o servidor cair, sobe de novo
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 10000
$timer.add_Tick({ if ($script:proc.HasExited) { Start-Server } })
$timer.Start()

[System.Windows.Forms.Application]::Run()
$tray.Dispose()
$mutex.ReleaseMutex()
