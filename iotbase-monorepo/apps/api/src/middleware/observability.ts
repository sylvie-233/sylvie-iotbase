import type { MiddlewareHandler } from 'hono';
import { SpanKind, SpanStatusCode, context, propagation, trace } from '@opentelemetry/api';
import { getTracer, recordHttpRequest } from '@iotbase/observability';
import type { AppEnv } from '../types/context.js';

/** HTTP 请求链路 + Prometheus 指标：提取 traceparent、记录状态码与耗时 */
export const requestObservability: MiddlewareHandler<AppEnv> = async (c, next) => {
  const started = performance.now();
  const tracer = getTracer('iotbase-http');
  const parent = propagation.extract(context.active(), {
    traceparent: c.req.header('traceparent'),
    tracestate: c.req.header('tracestate'),
  });
  const span = tracer.startSpan(
    `${c.req.method} ${c.req.path}`,
    {
      kind: SpanKind.SERVER,
      attributes: {
        'http.request.method': c.req.method,
        'url.path': c.req.path,
      },
    },
    parent,
  );
  c.header('x-trace-id', span.spanContext().traceId);

  let status = 500;
  try {
    await context.with(trace.setSpan(parent, span), async () => {
      await next();
    });
    status = c.res.status;
    span.setAttribute('http.response.status_code', status);
    span.setStatus({
      code: status >= 500 ? SpanStatusCode.ERROR : SpanStatusCode.OK,
    });
  } catch (error) {
    const errorStatus = Number((error as { status?: number }).status);
    status = Number.isFinite(errorStatus) && errorStatus > 0 ? errorStatus : 500;
    span.recordException(error as Error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    const matched = c.req.routePath;
    const route =
      status === 404 && (!matched || matched === '/*')
        ? 'unmatched'
        : matched && matched !== '/*'
          ? matched
          : c.req.path;
    span.updateName(`${c.req.method} ${route}`);
    span.setAttribute('http.route', route);
    span.end();
    recordHttpRequest(c.req.method, route, status, (performance.now() - started) / 1000);
  }
};
