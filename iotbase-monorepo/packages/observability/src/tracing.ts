import {
  SpanKind,
  SpanStatusCode,
  context,
  propagation,
  trace,
  type Span,
  type Tracer,
} from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

export interface TracingOptions {
  serviceName: string;
  serviceVersion?: string;
  /** OTLP HTTP 基地址，例如 http://localhost:4318 */
  endpoint?: string;
  enabled?: boolean;
}

let sdk: NodeSDK | null = null;
let tracer: Tracer = trace.getTracer('iotbase');

/** 初始化 OpenTelemetry（幂等）。手工埋点 + OTLP HTTP 导出，避免依赖自动注入。 */
export function initTracing(options: TracingOptions): void {
  if (sdk || options.enabled === false) return;
  try {
    const endpoint = (options.endpoint ?? 'http://localhost:4318').replace(/\/+$/, '');
    sdk = new NodeSDK({
      resource: resourceFromAttributes({
        [ATTR_SERVICE_NAME]: options.serviceName,
        [ATTR_SERVICE_VERSION]: options.serviceVersion ?? '0.1.0',
      }),
      traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
    });
    // NodeSDK.start() 在新版本返回 void 或 Promise，两种都兼容
    const started = sdk.start() as unknown;
    if (started && typeof (started as Promise<void>).catch === 'function') {
      void (started as Promise<void>).catch(() => undefined);
    }
    tracer = trace.getTracer(options.serviceName);
  } catch {
    // 观测性不可用不能阻断业务启动
    sdk = null;
  }
}

export function getTracer(name?: string): Tracer {
  return name ? trace.getTracer(name) : tracer;
}

export interface SpanAttributes {
  [key: string]: string | number | boolean | undefined;
}

function cleanAttributes(attributes?: SpanAttributes): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}

/** 包裹一段异步逻辑并生成内部 span；异常会记录到 span 后继续抛出 */
export async function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T> | T,
  attributes?: SpanAttributes,
  kind: SpanKind = SpanKind.INTERNAL,
): Promise<T> {
  return tracer.startActiveSpan(
    name,
    { kind, attributes: cleanAttributes(attributes) },
    async (span) => {
      try {
        const result = await fn(span);
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (error) {
        span.recordException(error as Error);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      } finally {
        span.end();
      }
    },
  );
}

/** 从请求头提取 W3C traceparent，并返回可继续的上下文与当前 traceId */
export function extractTraceContext(headers: Record<string, string | undefined>): {
  traceContext: ReturnType<typeof context.active>;
  traceId: string | undefined;
  parentSpan?: Span;
} {
  const carrier: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) carrier[key.toLowerCase()] = value;
  }
  const extracted = propagation.extract(context.active(), carrier);
  const spanContext = trace.getSpanContext(extracted);
  return {
    traceContext: extracted,
    traceId: spanContext?.traceId,
  };
}

export function currentTraceId(): string | undefined {
  return trace.getSpan(context.active())?.spanContext().traceId;
}

export async function shutdownTracing(): Promise<void> {
  if (!sdk) return;
  const current = sdk;
  sdk = null;
  await current.shutdown().catch(() => undefined);
}

export { SpanKind, SpanStatusCode };
