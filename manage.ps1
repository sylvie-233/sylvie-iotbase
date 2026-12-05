param(
  [Parameter(Position = 0)]
  [ValidateSet('up', 'stack', 'down', 'reset', 'status', 'logs', 'dev', 'init', 'mq')]
  [string]$Command = 'up',
  [string]$Service = ''
)

$ErrorActionPreference = 'Stop'

# 统一使用 UTF-8，避免 pino 中文日志在 PowerShell 5.1 下乱码
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  chcp 65001 | Out-Null
} catch {
  # 忽略：部分受限环境不允许修改控制台编码
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$compose = Join-Path $root 'scripts/docker-compose.yml'
$monorepo = Join-Path $root 'iotbase-monorepo'

function Invoke-Compose {
  param([string[]]$Arguments)
  & docker compose -f $compose @Arguments
  if ($LASTEXITCODE -ne 0) { throw "docker compose 执行失败" }
}

switch ($Command) {
  'up' {
    Invoke-Compose @('up', '-d')
    Write-Host ''
    Write-Host '中间件已启动：'
    Write-Host '  MySQL      localhost:3306'
    Write-Host '  Redis      localhost:6379'
    Write-Host '  EMQX       localhost:1883 (Dashboard http://localhost:18083)'
    Write-Host '  TDengine   localhost:6041 (REST)'
    Write-Host ''
    Write-Host '下一步：cd iotbase-monorepo; pnpm install; pnpm db:init; pnpm dev'
    Write-Host '或全栈容器化运行（含 API / 控制台 / 模拟器）：pwsh ./manage.ps1 stack'
  }
  'mq' {
    Invoke-Compose @('--profile', 'mq', 'up', '-d')
    Write-Host ''
    Write-Host '消息中间件已启动：'
    Write-Host '  RabbitMQ   localhost:5672 (管理台 http://localhost:15672，iotbase / iotbase123)'
    Write-Host '  Kafka      localhost:29092（容器内 kafka:9092）'
    Write-Host ''
    Write-Host '本机 pnpm dev 使用 apps/api/.env 中的 KAFKA_BROKERS=127.0.0.1:29092。'
  }
  'stack' {
    Invoke-Compose @('--profile', 'apps', 'up', '-d', '--build')
    Write-Host ''
    Write-Host '全栈容器已启动（首次构建需要几分钟）：'
    Write-Host '  控制台     http://localhost:3001'
    Write-Host '  模拟器     http://localhost:3002'
    Write-Host '  API 文档   http://localhost:3000/api/docs'
  }
  'down' {
    Invoke-Compose @('down')
  }
  'reset' {
    $answer = Read-Host '将删除全部中间件数据卷，确认继续？输入 yes'
    if ($answer -eq 'yes') {
      Invoke-Compose @('down', '-v')
    } else {
      Write-Host '已取消'
    }
  }
  'status' {
    Invoke-Compose @('ps')
  }
  'logs' {
    if ($Service) {
      Invoke-Compose @('logs', '-f', '--tail', '200', $Service)
    } else {
      Invoke-Compose @('logs', '-f', '--tail', '200')
    }
  }
  'init' {
    Push-Location $monorepo
    try { & pnpm db:init } finally { Pop-Location }
  }
  'dev' {
    Invoke-Compose @('up', '-d')
    Push-Location $monorepo
    try { & pnpm dev } finally { Pop-Location }
  }
}
