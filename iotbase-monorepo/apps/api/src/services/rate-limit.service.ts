import { recordMqttDropped, recordRateLimited } from '@iotbase/observability';
import { cache } from '../clients.js';
import { configService } from './config.service.js';

export interface RateLimits {
  enabled: boolean;
  deviceTps: number;
  productTps: number;
  ruleActionsPerMinute: number;
  breakerFailures: number;
  breakerCooldownSeconds: number;
}

const CACHE_TTL_MS = 30_000;

const DEFAULT_LIMITS: RateLimits = {
  enabled: true,
  deviceTps: 100,
  productTps: 1000,
  ruleActionsPerMinute: 120,
  breakerFailures: 5,
  breakerCooldownSeconds: 60,
};

function positiveInt(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback;
}

class RateLimitService {
  private limitsCache: { value: RateLimits; at: number } | null = null;
  private loading: Promise<RateLimits> | null = null;

  /** 配置读取结果缓存 30 秒（进程内），避免每条 MQTT 消息都查数据库；Redis 故障也不影响 */
  async getLimits(): Promise<RateLimits> {
    if (this.limitsCache && Date.now() - this.limitsCache.at < CACHE_TTL_MS) {
      return this.limitsCache.value;
    }
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const [
        enabled,
        deviceTps,
        productTps,
        ruleActionsPerMinute,
        breakerFailures,
        breakerCooldownSeconds,
      ] = await Promise.all([
        configService.getValue<boolean>('rate.enabled', true),
        configService.getValue<number>('rate.device_tps', 100),
        configService.getValue<number>('rate.product_tps', 1000),
        configService.getValue<number>('rate.rule_actions_per_minute', 120),
        configService.getValue<number>('rate.rule_breaker_failures', 5),
        configService.getValue<number>('rate.rule_breaker_cooldown_seconds', 60),
      ]);
      const value: RateLimits = {
        enabled: Boolean(enabled),
        deviceTps: positiveInt(deviceTps, 100),
        productTps: positiveInt(productTps, 1000),
        ruleActionsPerMinute: positiveInt(ruleActionsPerMinute, 120),
        breakerFailures: positiveInt(breakerFailures, 5),
        breakerCooldownSeconds: positiveInt(breakerCooldownSeconds, 60),
      };
      this.limitsCache = { value, at: Date.now() };
      this.loading = null;
      return value;
    })().catch(() => {
      this.loading = null;
      // 配置读取失败时使用默认值，并在 15 秒后重试，避免阻断消息处理
      this.limitsCache = { value: DEFAULT_LIMITS, at: Date.now() - CACHE_TTL_MS / 2 };
      return DEFAULT_LIMITS;
    });
    return this.loading;
  }

  /** 设备级 / 产品级固定窗口 TPS 限流；返回命中的维度，未限流返回 null */
  async checkMessage(productKey: string, deviceId: string): Promise<'device' | 'product' | null> {
    const limits = await this.getLimits();
    if (!limits.enabled) return null;

    const deviceResult = await cache.rateLimit(`rate:msg:device:${deviceId}`, limits.deviceTps, 1);
    if (!deviceResult.allowed) {
      recordRateLimited('device');
      recordMqttDropped('device_tps');
      return 'device';
    }

    const productResult = await cache.rateLimit(
      `rate:msg:product:${productKey}`,
      limits.productTps,
      1,
    );
    if (!productResult.allowed) {
      recordRateLimited('product');
      recordMqttDropped('product_tps');
      return 'product';
    }
    return null;
  }

  /** 规则动作频率限制（按规则，每分钟） */
  async allowRuleAction(ruleId: number): Promise<boolean> {
    const limits = await this.getLimits();
    if (!limits.enabled) return true;
    const result = await cache.rateLimit(
      `rate:rule:action:${ruleId}`,
      limits.ruleActionsPerMinute,
      60,
    );
    if (!result.allowed) {
      recordRateLimited('rule_action');
      return false;
    }
    return true;
  }
}

export const rateLimitService = new RateLimitService();
