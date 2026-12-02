# Sobe o servidor de download.
#   .\start.ps1            -> roda agora
#   .\start.ps1 -Install   -> também inicia sozinho quando você entra no Windows
#   .\start.ps1 -Uninstall -> remove o início automático
param([switch]$Install, [switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$task = 'video-download-server'

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host 'Início automático removido.'
  return
}

if (-not (Test-Path "$dir\.env")) { throw "Crie $dir\.env a partir de .env.example primeiro." }

if ($Install) {
  # wscript + launcher.vbs: nenhuma janela; o servidor fica com um ícone nos ícones ocultos
  $action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$dir\launcher.vbs`"" -WorkingDirectory $dir
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName $task
  Write-Host 'Pronto: o servidor inicia escondido quando você entrar no Windows (ícone nos ícones ocultos).'
  return
}

Set-Location $dir
node --env-file=.env index.js
