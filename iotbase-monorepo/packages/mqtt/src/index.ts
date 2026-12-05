import mqtt, { type IClientOptions, type MqttClient } from 'mqtt';

/** MQTT QoS 等级 */
export type QoS = 0 | 1 | 2;

export interface MqttConfig {
  url: string;
  username?: string;
  password?: string;
  clientId?: string;
  clean?: boolean;
  keepalive?: number;
  reconnectPeriod?: number;
  connectTimeout?: number;
}

export interface PublishOptions {
  qos?: QoS;
  retain?: boolean;
}

export type MessageHandler = (topic: string, payload: Buffer) => void | Promise<void>;

/**
 * 轻量 MQTT 客户端封装：连接 Promise 化、订阅恢复、JSON 发布。
 */
export class MqttService {
  private readonly client: MqttClient;

  constructor(config: MqttConfig) {
    const options: IClientOptions = {
      username: config.username,
      password: config.password,
      clientId: config.clientId ?? `iotbase-api-${process.pid}`,
      clean: config.clean ?? true,
      keepalive: config.keepalive ?? 60,
      reconnectPeriod: config.reconnectPeriod ?? 3000,
      connectTimeout: config.connectTimeout ?? 10_000,
      protocolVersion: 4,
    };
    this.client = mqtt.connect(config.url, options);
  }

  get raw(): MqttClient {
    return this.client;
  }

  connect(timeoutMs = 10_000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.client.connected) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('MQTT 连接超时'));
      }, timeoutMs);
      const onConnect = () => {
        cleanup();
        resolve();
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };
      const cleanup = () => {
        clearTimeout(timer);
        this.client.off('connect', onConnect);
        this.client.off('error', onError);
      };
      this.client.once('connect', onConnect);
      this.client.once('error', onError);
    });
  }

  subscribe(topics: string | string[], handler: MessageHandler, qos: QoS = 1): Promise<void> {
    const list = Array.isArray(topics) ? topics : [topics];
    return new Promise((resolve, reject) => {
      this.client.subscribe(list, { qos }, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  onMessage(handler: MessageHandler): void {
    this.client.on('message', (topic, payload) => {
      void handler(topic, payload);
    });
  }

  publish(topic: string, payload: string | object, options: PublishOptions = {}): Promise<void> {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return new Promise((resolve, reject) => {
      this.client.publish(topic, body, { qos: options.qos ?? 1, retain: options.retain ?? false }, (error) =>
        error ? reject(error) : resolve(),
      );
    });
  }

  isConnected(): boolean {
    return this.client.connected;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.client.end(false, {}, () => resolve());
    });
  }
}

export { mqtt };
export * from './topics.js';
