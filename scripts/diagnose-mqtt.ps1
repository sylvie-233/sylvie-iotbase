# 诊断「API 连接 EMQX 报 Not authorized」问题
# 用法：pwsh ./scripts/diagnose-mqtt.ps1
# 只读检查：容器状态、EMQX 生效认证配置、认证相关日志、容器 -> 宿主 API 回调连通性。

$ErrorActionPreference = 'Continue'
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  chcp 65001 | Out-Null
} catch {}

$compose = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'docker-compose.yml'
$payload = '{"clientid":"iotbase-api-diagnose","username":"iotbase-service","password":"iotbase-service-secret"}'

Write-Host '== 1. 容器状态 ==' -ForegroundColor Cyan
docker compose -f $compose ps

Write-Host "`n== 2. EMQX 实际生效的认证配置 ==" -ForegroundColor Cyan
$authConf = docker exec iotbase-emqx emqx ctl conf show authentication 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host '无法读取认证配置，请确认容器 iotbase-emqx 正在运行。' -ForegroundColor Red
} else {
  $authConf | Select-Object -First 60
  if ("$authConf" -match 'backend\s*=\s*http' -or "$authConf" -match 'backend = http') {
    Write-Host 'HTTP 认证源已生效。' -ForegroundColor Green
  } else {
    Write-Host '未发现 HTTP 认证源：EMQX 可能没有加载最新的 scripts/emqx/emqx.conf，请执行 restart emqx。' -ForegroundColor Yellow
  }
}

Write-Host "`n== 3. EMQX 活跃告警（认证资源是否 down） ==" -ForegroundColor Cyan
docker exec iotbase-emqx emqx ctl alarms list 2>&1 | Select-Object -First 20
Write-Host '若看到 authn:http / authz:http 的 resource down 告警，说明 EMQX 仍连不上 API 回调。'

Write-Host "`n== 4. EMQX 最近认证相关日志 ==" -ForegroundColor Cyan
docker logs iotbase-emqx --tail 300 2>&1 |
  Select-String -Pattern 'auth|refused|timeout|host\.docker\.internal|3000|resource' |
  Select-Object -Last 30

Write-Host "`n== 5. 从 EMQX 容器访问宿主 API 回调 ==" -ForegroundColor Cyan
Write-Host 'host.docker.internal 解析：'
docker exec iotbase-emqx sh -lc 'getent hosts host.docker.internal 2>/dev/null || echo RESOLVE_FAILED'

$inner = "if command -v curl >/dev/null 2>&1; then curl -sS -m 5 -X POST http://host.docker.internal:3000/internal/emqx/auth -H 'content-type: application/json' -H 'x-emqx-token: iotbase-callback' --data-binary '$payload'; echo; else echo NO_CURL_IN_CONTAINER; fi"
$result = docker exec iotbase-emqx sh -lc $inner 2>&1
Write-Host $result

Write-Host "`n== 6. 宿主机直接访问回调（对照） ==" -ForegroundColor Cyan
try {
  $hostResult = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/internal/emqx/auth' -Method Post `
    -ContentType 'application/json' `
    -Headers @{ 'x-emqx-token' = 'iotbase-callback' } `
    -Body $payload -TimeoutSec 5
  $hostResult | ConvertTo-Json -Compress
} catch {
  Write-Host "宿主机访问失败：$($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "`n== 结论参考 ==" -ForegroundColor Cyan
Write-Host '- EMQX 启动时若 API 未运行，认证资源会因 econnrefused 被标记 down，期间所有 MQTT 连接被拒；API 启动后约 15 秒内自动恢复，无需重启 EMQX。'
Write-Host '- 第 5 步返回 {"result":"allow"...} 且第 6 步正常：容器到 API 网络通畅，检查 EMQX 是否仍在用旧配置，重启 emqx 后等待 API 自动重连。'
Write-Host '- 第 5 步连接被拒/超时：Windows 防火墙或 Docker 网络问题。可尝试以管理员身份放行 3000 端口：'
Write-Host '  New-NetFirewallRule -DisplayName "IoTBase API 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private'
Write-Host '- 第 5 步返回 result=deny：查看 reason。回调令牌错误 = EMQX_CALLBACK_TOKEN 与 emqx.conf 的 x-emqx-token 不一致。'
Write-Host '- 第 5 步 NO_CURL_IN_CONTAINER：以第 3/4 步告警与日志、EMQX Dashboard「访问控制 → 认证」为准。'
