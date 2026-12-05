#!/usr/bin/env node
/**
 * MQTT 接入自检：定位「API 连 EMQX 报 Not authorized」这类问题。
 *
 * 用法（在 iotbase-monorepo 下，API 需已启动）：
 *   pnpm --filter @iotbase/api diagnose:mqtt
 *
 * 依次检查：
 *   1. API 健康检查
 *   2. 平台侧 /internal/emqx/auth 回调（用服务账号模拟 EMQX 的请求）
 *   3. 用服务账号直连 MQTT Broker
 */
import 'dotenv/config';
import mqtt from 'mqtt';

const apiPort = process.env.API_PORT ?? '3000';
const apiBase = `http://127.0.0.1:${apiPort}`;
const brokerUrl = process.env.MQTT_URL ?? 'mqtt://127.0.0.1:1883';
const username = process.env.MQTT_USERNAME ?? 'iotbase-service';
const password = process.env.MQTT_PASSWORD ?? 'iotbase-service-secret';
const callbackToken = process.env.EMQX_CALLBACK_TOKEN ?? 'iotbase-callback';

let failed = false;

function ok(label, detail = '') {
  console.log(`✓ ${label}${detail ? `  ${detail}` : ''}`);
}

function bad(label, detail = '') {
  failed = true;
  console.error(`✗ ${label}${detail ? `  ${detail}` : ''}`);
}

async function checkHealth() {
  try {
    const response = await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(5000) });
    const body = await response.json();
    const mqttService = body?.data?.services?.mqtt;
    if (response.ok) {
      ok('API 可访问', `status=${body?.data?.status}`);
      if (mqttService && mqttService.ok === false) {
        bad('API 自身的 MQTT 连接未建立', `原因：${mqttService.error ?? '未知'}`);
      }
    } else {
      bad('API 健康检查异常', `HTTP ${response.status}`);
    }
  } catch (error) {
    bad('API 不可访问', `${apiBase}（${error.message}）`);
  }
}

async function checkAuthCallback() {
  try {
    const response = await fetch(`${apiBase}/internal/emqx/auth`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-emqx-token': callbackToken,
      },
      body: JSON.stringify({
        clientid: 'iotbase-api-diagnose',
        username,
        password,
      }),
      signal: AbortSignal.timeout(5000),
    });
    const body = await response.json().catch(() => ({}));
    if (body?.result === 'allow') {
      ok('认证回调放行服务账号', `is_superuser=${body.is_superuser}`);
    } else {
      bad(
        '认证回调拒绝了服务账号',
        `result=${body?.result ?? '?'} reason=${body?.reason ?? '?'}` +
          '（检查 apps/api/.env 中 MQTT_USERNAME/MQTT_PASSWORD 是否与服务端一致）',
      );
    }
  } catch (error) {
    bad('认证回调请求失败', error.message);
  }
}

function checkBroker() {
  return new Promise((resolve) => {
    const clientId = `iotbase-api-diagnose`;
    const client = mqtt.connect(brokerUrl, {
      clientId,
      username,
      password,
      clean: true,
      reconnectPeriod: 0,
      connectTimeout: 5000,
    });
    const timer = setTimeout(() => {
      bad('连接 MQTT Broker 超时', brokerUrl);
      client.end(true);
      resolve();
    }, 7000);
    client.on('connect', () => {
      clearTimeout(timer);
      ok('连接 MQTT Broker 成功', `${brokerUrl}（clientId=${clientId}）`);
      client.end(true, () => resolve());
    });
    client.on('error', (error) => {
      clearTimeout(timer);
      if (error.code === 5) {
        bad(
          'Broker 拒绝认证（Not authorized）',
          '常见原因：EMQX 未按最新 emqx.conf 重启；EMQX 无法访问回调地址 http://host.docker.internal:3000；EMQX_CALLBACK_TOKEN 与 emqx.conf 不一致；Windows 防火墙拦截容器访问宿主 3000 端口',
        );
      } else {
        bad('连接 MQTT Broker 失败', error.message);
      }
      client.end(true);
      resolve();
    });
  });
}

async function main() {
  console.log('== IoTBase MQTT 接入自检 ==');
  console.log(`API       ${apiBase}`);
  console.log(`Broker    ${brokerUrl}`);
  console.log(`Service   ${username}`);
  console.log('');

  await checkHealth();
  await checkAuthCallback();
  await checkBroker();

  console.log('');
  if (failed) {
    console.log('存在失败项，请按提示与 docs/项目使用说明.md「FAQ Q15」排查。');
    process.exitCode = 1;
  } else {
    console.log('全部通过：API 服务账号与 Broker 认证正常。');
  }
}

void main();
