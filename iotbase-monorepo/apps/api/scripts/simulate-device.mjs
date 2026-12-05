#!/usr/bin/env node
/**
 * 设备模拟器：使用一机一密凭证通过 MQTT 接入平台。
 *
 * 用法（在 apps/api 目录执行，确保已安装依赖）：
 *   PRODUCT_KEY=XXX DEVICE_ID=XXX DEVICE_SECRET=XXX node scripts/simulate-device.mjs
 *   node scripts/simulate-device.mjs <productKey> <deviceId> <secret> [broker]
 *
 * 行为：每 5 秒上报 temperature / humidity 属性；响应 property/set 与 service call。
 */
import mqtt from 'mqtt';

const [, , argProductKey, argDeviceId, argSecret, argBroker] = process.argv;

const productKey = argProductKey || process.env.PRODUCT_KEY;
const deviceId = argDeviceId || process.env.DEVICE_ID;
const deviceSecret = argSecret || process.env.DEVICE_SECRET;
const broker = argBroker || process.env.BROKER || 'mqtt://localhost:1883';

if (!productKey || !deviceId || !deviceSecret) {
  console.error('缺少参数：productKey / deviceId / deviceSecret');
  console.error(
    '用法：node scripts/simulate-device.mjs <productKey> <deviceId> <secret> [broker]',
  );
  process.exit(1);
}

const prefix = `iot/${productKey}/${deviceId}/thing`;
const client = mqtt.connect(broker, {
  clientId: deviceId,
  username: productKey,
  password: deviceSecret,
  clean: true,
  reconnectPeriod: 3000,
  // EMQX 认证资源短暂不可用时继续重试，避免一次 Not authorized 后永久断线
  reconnectOnConnackError: true,
});

let temperature = 24.5;
let humidity = 52;

client.on('connect', () => {
  console.log(`[simulator] 已连接 ${broker}（clientId=${deviceId}）`);
  client.subscribe([`${prefix}/property/set`, `${prefix}/service/+/call`], { qos: 1 }, (err) => {
    if (err) console.error('[simulator] 订阅下行失败', err.message);
  });
  client.publish(
    `${prefix}/property/post`,
    JSON.stringify({
      id: `boot-${Date.now()}`,
      version: '1.0',
      params: { temperature, humidity },
      ts: Date.now(),
    }),
    { qos: 1 },
  );
});

client.on('error', (error) => {
  console.error('[simulator] 连接错误：', error.message);
});

client.on('message', (topic, payload) => {
  let body = {};
  try {
    body = JSON.parse(payload.toString());
  } catch {
    body = {};
  }
  console.log(`[simulator] 收到下行 ${topic}:`, body);

  if (topic === `${prefix}/property/set`) {
    const params = body.params ?? body;
    if (typeof params.temperature === 'number') temperature = params.temperature;
    if (typeof params.humidity === 'number') humidity = params.humidity;
    console.log('[simulator] 应用期望值：', { temperature, humidity });
    client.publish(
      `${prefix}/property/set_reply`,
      JSON.stringify({ id: body.id ?? null, code: 200, data: { temperature, humidity } }),
      { qos: 1 },
    );
  } else if (topic.includes('/service/')) {
    const serviceId = topic.split('/thing/service/')[1]?.replace('/call', '') ?? 'unknown';
    console.log(`[simulator] 执行服务 ${serviceId}`);
    client.publish(
      `${prefix}/service/${serviceId}/reply`,
      JSON.stringify({ id: body.id ?? null, code: 200, data: { ok: true, serviceId } }),
      { qos: 1 },
    );
  }
});

const timer = setInterval(() => {
  if (!client.connected) return;
  temperature = Math.round((temperature + (Math.random() - 0.5) * 0.6) * 10) / 10;
  humidity = Math.round(humidity + (Math.random() - 0.5) * 2);
  client.publish(
    `${prefix}/property/post`,
    JSON.stringify({
      id: `report-${Date.now()}`,
      version: '1.0',
      params: { temperature, humidity },
      ts: Date.now(),
    }),
    { qos: 1 },
  );
  console.log(`[simulator] 上报 temperature=${temperature} humidity=${humidity}`);
}, 5000);

process.on('SIGINT', () => {
  clearInterval(timer);
  client.end(true, () => process.exit(0));
});
