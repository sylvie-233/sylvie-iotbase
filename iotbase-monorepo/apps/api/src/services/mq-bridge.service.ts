import amqp, { type ConfirmChannel, type RecoveringChannelModel } from 'amqplib';
import { Kafka, type Producer } from 'kafkajs';
import { moduleLogger } from '@iotbase/logger';

const log = moduleLogger('mq-bridge');

const CONNECT_TIMEOUT_MS = 8_000;
const SEND_TIMEOUT_MS = 8_000;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function kafkaBrokers(): string[] {
  return (process.env.KAFKA_BROKERS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function kafkaSasl():
  | { mechanism: 'plain'; username: string; password: string }
  | undefined {
  const username = process.env.KAFKA_USERNAME?.trim();
  if (!username) return undefined;
  return {
    mechanism: 'plain',
    username,
    password: process.env.KAFKA_PASSWORD ?? '',
  };
}

/**
 * Kafka / RabbitMQ 出站桥接。
 * 客户端按需惰性连接；未配置环境变量时动作直接失败并写入执行记录，不影响其他动作。
 */
class MqBridgeService {
  private kafkaProducer: Producer | null = null;
  private kafkaPending: Promise<Producer> | null = null;
  private amqpConnection: RecoveringChannelModel | null = null;
  private amqpChannel: ConfirmChannel | null = null;
  private amqpPending: Promise<ConfirmChannel> | null = null;

  private async getKafkaProducer(): Promise<Producer> {
    const brokers = kafkaBrokers();
    if (brokers.length === 0) throw new Error('未配置 KAFKA_BROKERS');
    if (this.kafkaProducer) return this.kafkaProducer;
    if (!this.kafkaPending) {
      this.kafkaPending = (async () => {
        const kafka = new Kafka({
          clientId: process.env.KAFKA_CLIENT_ID?.trim() || 'iotbase-api',
          brokers,
          ssl: process.env.KAFKA_SSL === 'true',
          sasl: kafkaSasl(),
          connectionTimeout: 5_000,
          requestTimeout: 10_000,
          retry: { retries: 2 },
        });
        const producer = kafka.producer({ allowAutoTopicCreation: true });
        await withTimeout(producer.connect(), CONNECT_TIMEOUT_MS, 'Kafka 连接超时');
        this.kafkaProducer = producer;
        log.info({ brokers }, 'Kafka producer 已连接');
        return producer;
      })().finally(() => {
        this.kafkaPending = null;
      });
    }
    return this.kafkaPending;
  }

  async publishKafka(input: { topic: string; key?: string; payload: string }): Promise<void> {
    const producer = await this.getKafkaProducer();
    try {
      await withTimeout(
        producer.send({
          topic: input.topic,
          messages: [{ key: input.key || undefined, value: input.payload }],
        }),
        SEND_TIMEOUT_MS,
        'Kafka 发送超时',
      );
    } catch (error) {
      const stale = this.kafkaProducer;
      this.kafkaProducer = null;
      await stale?.disconnect().catch(() => undefined);
      throw error;
    }
  }

  private async getAmqpChannel(): Promise<ConfirmChannel> {
    const url = process.env.RABBITMQ_URL?.trim();
    if (!url) throw new Error('未配置 RABBITMQ_URL');
    if (this.amqpChannel) return this.amqpChannel;
    if (!this.amqpPending) {
      this.amqpPending = (async () => {
        const connection = await withTimeout(
          amqp.connect(url, { recovery: true }),
          CONNECT_TIMEOUT_MS,
          'RabbitMQ 连接超时',
        );
        connection.on('error', (error) => {
          log.warn({ err: error }, 'RabbitMQ 连接错误');
        });
        connection.on('close', () => {
          this.amqpConnection = null;
          this.amqpChannel = null;
        });
        const channel = await connection.createConfirmChannel();
        this.amqpConnection = connection;
        this.amqpChannel = channel;
        log.info('RabbitMQ confirm channel 已建立');
        return channel;
      })().finally(() => {
        this.amqpPending = null;
      });
    }
    return this.amqpPending;
  }

  async publishRabbit(input: {
    exchange?: string;
    routingKey?: string;
    queue?: string;
    payload: string;
  }): Promise<void> {
    const channel = await this.getAmqpChannel();
    const content = Buffer.from(input.payload);
    const options = {
      persistent: true,
      contentType: 'application/json',
      contentEncoding: 'utf-8',
    };
    try {
      if (input.queue) {
        await channel.assertQueue(input.queue, { durable: true });
        channel.sendToQueue(input.queue, content, options);
      } else if (input.exchange) {
        await channel.assertExchange(input.exchange, 'topic', { durable: true });
        channel.publish(input.exchange, input.routingKey || '', content, options);
      } else {
        throw new Error('RabbitMQ 动作需要 queue 或 exchange');
      }
      await withTimeout(channel.waitForConfirms(), SEND_TIMEOUT_MS, 'RabbitMQ 发送超时');
    } catch (error) {
      const stale = this.amqpConnection;
      this.amqpChannel = null;
      this.amqpConnection = null;
      await stale?.close().catch(() => undefined);
      throw error;
    }
  }

  /** 进程退出时关闭长连接 */
  async close(): Promise<void> {
    const producer = this.kafkaProducer;
    const connection = this.amqpConnection;
    this.kafkaProducer = null;
    this.amqpChannel = null;
    this.amqpConnection = null;
    await Promise.allSettled([
      producer?.disconnect() ?? Promise.resolve(),
      connection?.close() ?? Promise.resolve(),
    ]);
  }
}

export const mqBridgeService = new MqBridgeService();
