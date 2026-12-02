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
  $node = (Get-Command node).Source
  $action = New-ScheduledTaskAction -Execute $node -Argument '--env-file=.env index.js' -WorkingDirectory $dir
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName $task
  Write-Host 'Pronto: o servidor inicia sozinho quando você entrar no Windows (rodando agora em segundo plano).'
  return
}

Set-Location $dir
node --env-file=.env index.js
