import mqtt, { type MqttClient } from 'mqtt';
import { getPreset, type PresetDefinition } from './presets';
import { useEmulatorStore } from './store';
import type { VirtualDevice } from './types';

const META_KEYS = new Set(['id', 'method', 'version', 'ts', 'timestamp']);

function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parsePayload(payload: Buffer): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payload.toString());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function cleanParams(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(input).filter(([key]) => !META_KEYS.has(key)));
}

function compact(value: unknown): string {
  const raw = JSON.stringify(value);
  return raw.length > 160 ? `${raw.slice(0, 157)}…` : raw;
}

interface Connection {
  client: MqttClient;
  timer: ReturnType<typeof setInterval> | null;
}

class EmulatorEngine {
  private conns = new Map<string, Connection>();
  private reportTimers = new Map<string, number>();
  private otaTimers = new Map<string, Array<ReturnType<typeof setTimeout>>>();

  private device(key: string): VirtualDevice | undefined {
    return useEmulatorStore.getState().devices.find((item) => item.key === key);
  }

  private base(device: VirtualDevice): string {
    return `iot/${device.productKey}/${device.deviceId}/thing`;
  }

  private log(key: string, dir: 'in' | 'out' | 'sys', topic: string, text: string): void {
    useEmulatorStore.getState().pushLog(key, { dir, topic, text });
  }

  private publish(key: string, topic: string, payload: unknown, note: string): boolean {
    const conn = this.conns.get(key);
    if (!conn || !conn.client.connected) {
      this.log(key, 'sys', 'publish', `MQTT 未连接，${note} 未发送`);
      return false;
    }
    conn.client.publish(topic, JSON.stringify(payload), { qos: 1 });
    this.log(key, 'out', topic, note);
    useEmulatorStore.getState().bumpCounter(key, 'out');
    return true;
  }

  connectAll(): void {
    for (const device of useEmulatorStore.getState().devices) {
      if (device.secret) this.connect(device.key);
    }
  }

  connect(key: string): void {
    const device = this.device(key);
    if (!device || !device.secret || this.conns.has(key)) return;

    const settings = useEmulatorStore.getState().settings;
    useEmulatorStore.getState().patchDevice(key, { status: 'connecting', lastError: null });
    this.log(key, 'sys', 'connect', `连接 ${settings.brokerUrl}`);

    let client: MqttClient;
    try {
      client = mqtt.connect(settings.brokerUrl, {
        clientId: device.deviceId,
        username: device.productKey,
        password: device.secret,
        clean: true,
        protocolVersion: 4,
        keepalive: 30,
        reconnectPeriod: 4000,
        connectTimeout: 8000,
        // EMQX 重启或认证资源短暂 down 时会返回 Not authorized；
        // 默认行为是放弃重连，这里必须开启才能自动恢复。
        reconnectOnConnackError: true,
      });
    } catch (error) {
      // mqtt.connect 对非法 URL 会同步抛错（如空串 / 缺少协议），不能让它中断批量重连
      const message = error instanceof Error ? error.message : 'Broker 地址不合法';
      useEmulatorStore.getState().patchDevice(key, { status: 'error', lastError: message });
      this.log(key, 'sys', 'error', `连接失败：${message}`);
      return;
    }
    const conn: Connection = { client, timer: null };
    this.conns.set(key, conn);

    client.on('connect', () => {
      const current = this.device(key);
      if (!current) return;
      useEmulatorStore.getState().patchDevice(key, {
        status: 'online',
        lastError: null,
        lastInboundAt: null,
      });
      this.log(key, 'sys', 'connect', 'MQTT 已连接，开始周期上报');
      const base = this.base(current);
      void client.subscribe(
        [`${base}/property/set`, `${base}/service/+/call`, `${base}/ota/upgrade`],
        { qos: 1 },
      );
      if (conn.timer) clearInterval(conn.timer);
      this.reportNow(key);
      conn.timer = setInterval(
        () => this.reportNow(key),
        Math.max(2, useEmulatorStore.getState().settings.reportIntervalSec) * 1000,
      );
    });

    client.on('reconnect', () => {
      useEmulatorStore.getState().patchDevice(key, { status: 'connecting' });
      this.log(key, 'sys', 'connect', '连接中断，正在重连…');
    });

    client.on('close', () => {
      // 断线后停止周期上报，避免“未发送”日志刷屏与错误的最近上报时间
      if (conn.timer) {
        clearInterval(conn.timer);
        conn.timer = null;
      }
      const current = this.device(key);
      if (current && current.status !== 'idle') {
        useEmulatorStore.getState().patchDevice(key, { status: 'offline' });
      }
    });

    client.on('error', (error) => {
      useEmulatorStore.getState().patchDevice(key, {
        status: 'error',
        lastError: error.message,
      });
      this.log(key, 'sys', 'error', `连接错误：${error.message}`);
    });

    client.on('message', (topic, payload) => {
      this.handleMessage(key, topic, payload);
    });
  }

  disconnect(key: string): void {
    const conn = this.conns.get(key);
    if (!conn) return;
    if (conn.timer) clearInterval(conn.timer);
    const pending = this.reportTimers.get(key);
    if (pending) {
      clearTimeout(pending);
      this.reportTimers.delete(key);
    }
    for (const timer of this.otaTimers.get(key) ?? []) clearTimeout(timer);
    this.otaTimers.delete(key);
    // 不要 removeAllListeners：会连带移除 mqtt.js 内部监听，导致其状态不同步/抛未捕获 error
    conn.client.end(true);
    this.conns.delete(key);
    useEmulatorStore.getState().patchDevice(key, { status: 'idle', lastError: null });
    this.log(key, 'sys', 'disconnect', '已断开连接');
  }

  /** 防抖的补报：本地连续拖动滑杆时只上报一次 */
  private scheduleReport(key: string, delay = 500): void {
    const previous = this.reportTimers.get(key);
    if (previous) clearTimeout(previous);
    const timer = window.setTimeout(() => {
      this.reportTimers.delete(key);
      this.reportNow(key);
    }, delay);
    this.reportTimers.set(key, timer);
  }

  reconnectAll(): void {
    for (const key of [...this.conns.keys()]) this.disconnect(key);
    this.connectAll();
  }

  reportNow(key: string): void {
    const device = this.device(key);
    if (!device) return;
    const preset = getPreset(device.type);
    let state = device.state;
    if (preset?.onTick) {
      const patch = preset.onTick(state);
      if (Object.keys(patch).length > 0) {
        useEmulatorStore.getState().updateState(key, patch);
        state = { ...state, ...patch };
      }
    }
    const params = preset ? preset.report(state) : this.genericReport(device, state);
    const sent = this.publish(
      key,
      `${this.base(device)}/property/post`,
      { id: `report-${randomId()}`, version: '1.0', params, ts: Date.now() },
      `上报 ${previewParams(params)}`,
    );
    if (sent) useEmulatorStore.getState().patchDevice(key, { lastReportAt: Date.now() });
  }

  /** 控制台/卡片的本地操作：立即应用到状态并上报（模拟物理按键） */
  setLocal(key: string, patch: Record<string, unknown>, note = '本地面板操作'): void {
    const device = this.device(key);
    if (!device) return;
    const preset = getPreset(device.type);
    const applied = preset ? preset.onSet(device.state, patch) : this.genericPatch(device, patch);
    useEmulatorStore.getState().updateState(key, applied);
    this.log(key, 'sys', 'local', `${note} ${compact(applied)}`);
    this.scheduleReport(key, 450);
  }

  private genericReport(
    device: VirtualDevice,
    state: Record<string, unknown>,
  ): Record<string, unknown> {
    const params: Record<string, unknown> = {};
    for (const property of device.model.properties) {
      params[property.identifier] = state[property.identifier] ?? null;
    }
    return params;
  }

  private genericPatch(
    device: VirtualDevice,
    params: Record<string, unknown>,
  ): Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    for (const property of device.model.properties) {
      if (!(property.identifier in params)) continue;
      const value = params[property.identifier];
      switch (property.dataType) {
        case 'bool':
          // Boolean("false") === true，必须显式判断
          patch[property.identifier] =
            value === true || value === 1 || value === '1' || value === 'true';
          break;
        case 'int':
        case 'float':
        case 'double': {
          const numeric = Number(value);
          if (Number.isFinite(numeric)) {
            const min = property.specs?.min ?? -Infinity;
            const max = property.specs?.max ?? Infinity;
            patch[property.identifier] = Math.min(max, Math.max(min, numeric));
          }
          break;
        }
        default:
          patch[property.identifier] = String(value ?? '');
      }
    }
    return patch;
  }

  private handleMessage(key: string, topic: string, payload: Buffer): void {
    const device = this.device(key);
    if (!device) return;
    const body = parsePayload(payload);
    if (!body) return;
    useEmulatorStore.getState().patchDevice(key, { lastInboundAt: Date.now() });
    useEmulatorStore.getState().bumpCounter(key, 'in');

    const base = this.base(device);
    if (topic === `${base}/property/set`) {
      this.log(key, 'in', topic, `属性设置 ${compact(cleanParams(bodyParams(body)))}`);
      this.applyPropertySet(key, device, body);
      return;
    }
    const serviceMatch = new RegExp(`^${escapeRegExp(base)}/service/([^/]+)/call$`).exec(topic);
    if (serviceMatch) {
      const serviceId = serviceMatch[1]!;
      const params = cleanParams(bodyParams(body));
      this.log(key, 'in', topic, `服务调用 ${serviceId} ${compact(params)}`);
      this.applyServiceCall(key, device, serviceId, body, params);
      return;
    }
    if (topic === `${base}/ota/upgrade`) {
      this.applyOtaUpgrade(key, device, body);
    }
  }

  /** 模拟 OTA：接收升级通知后按下载 / 安装阶段上报进度，最终升级成功 */
  private applyOtaUpgrade(key: string, device: VirtualDevice, body: Record<string, unknown>): void {
    const existing = this.otaTimers.get(key);
    if (existing) {
      for (const timer of existing) clearTimeout(timer);
      this.otaTimers.delete(key);
    }

    const taskId = Number(body.taskId);
    const taskDeviceId = Number(body.taskDeviceId);
    const version = String(body.version ?? '');
    const rollback = Boolean(body.rollback);
    if (!Number.isInteger(taskId) || !version) {
      this.log(key, 'in', 'ota', '收到无效的升级通知');
      return;
    }
    this.log(
      key,
      'in',
      `${this.base(device)}/ota/upgrade`,
      `${rollback ? '回滚' : '升级'}固件 v${version}（任务 #${taskId}）`,
    );

    const report = (
      status: 'downloading' | 'installing' | 'success' | 'failed',
      progress: number,
      error?: string,
    ) => {
      this.publish(
        key,
        `${this.base(device)}/ota/progress`,
        {
          taskId,
          taskDeviceId: Number.isInteger(taskDeviceId) ? taskDeviceId : undefined,
          status,
          progress,
          version,
          error: error ?? null,
          ts: Date.now(),
        },
        `OTA ${status} ${progress}%`,
      );
    };

    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const schedule = (delay: number, run: () => void) => {
      timers.push(setTimeout(run, delay));
    };

    schedule(800, () => report('downloading', 10));
    schedule(2200, () => report('downloading', 55));
    schedule(3600, () => report('installing', 80));
    schedule(5200, () => {
      report('success', 100);
      this.log(key, 'sys', 'ota', `固件已${rollback ? '回滚' : '升级'}到 v${version}`);
      this.otaTimers.delete(key);
    });
    this.otaTimers.set(key, timers);
  }

  private applyPropertySet(
    key: string,
    device: VirtualDevice,
    body: Record<string, unknown>,
  ): void {
    const params = cleanParams(bodyParams(body));
    const preset: PresetDefinition | null = getPreset(device.type);
    const patch = preset ? preset.onSet(device.state, params) : this.genericPatch(device, params);
    const merged = { ...device.state, ...patch };
    if (Object.keys(patch).length > 0) {
      useEmulatorStore.getState().updateState(key, patch);
    }
    const data: Record<string, unknown> = {};
    for (const name of Object.keys(params)) {
      if (name in merged) data[name] = merged[name];
    }
    this.publish(
      key,
      `${this.base(device)}/property/set_reply`,
      { id: body.id ?? null, code: 200, data },
      `回执属性设置 ${compact(data)}`,
    );
    this.scheduleReport(key, 700);
  }

  private applyServiceCall(
    key: string,
    device: VirtualDevice,
    serviceId: string,
    body: Record<string, unknown>,
    params: Record<string, unknown>,
  ): void {
    const preset = getPreset(device.type);
    const result = preset?.onService?.(device.state, serviceId, params) ?? {
      data: { ok: true, serviceId },
      code: 200,
    };
    if (result.patch) {
      useEmulatorStore.getState().updateState(key, result.patch);
    }
    this.publish(
      key,
      `${this.base(device)}/service/${serviceId}/reply`,
      { id: body.id ?? null, code: result.code ?? 200, data: result.data },
      `回执服务 ${serviceId} ${compact(result.data)}`,
    );
    this.scheduleReport(key, 500);
  }

  isOnline(key: string): boolean {
    return this.conns.get(key)?.client.connected ?? false;
  }
}

function bodyParams(body: Record<string, unknown>): Record<string, unknown> {
  const params = body.params;
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    return params as Record<string, unknown>;
  }
  return body;
}

function previewParams(params: Record<string, unknown>): string {
  return Object.entries(params)
    .slice(0, 6)
    .map(([key, value]) => `${key}=${typeof value === 'object' ? '…' : String(value)}`)
    .join(' ');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const engine = new EmulatorEngine();
