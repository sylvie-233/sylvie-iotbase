import { streamSSE } from 'hono/streaming';
import type { App } from '../app.js';
import { streamService } from '../services/stream.service.js';

/**
 * 实时事件流（SSE）。
 * 控制台通过 fetch + ReadableStream 携带 Authorization 读取，避免把 JWT 放进 URL。
 */
export function registerStreamRoutes(app: App): void {
  app.get('/api/stream', async (c) => {
    const user = c.get('user');
    // 禁止反向代理缓冲，确保事件即时下发（nginx / Vite 代理都适用）
    c.header('X-Accel-Buffering', 'no');

    return streamSSE(c, async (stream) => {
      let clientId = '';
      const done = new Promise<void>((resolve) => {
        stream.onAbort(() => resolve());
      });

      clientId = streamService.add({
        user,
        send: (event, data) =>
          stream.writeSSE({
            event,
            data: JSON.stringify(data),
          }),
      });

      try {
        await stream.writeSSE({
          event: 'hello',
          data: JSON.stringify({ ts: Date.now(), clientId }),
        });
        // 保持连接直到客户端断开
        await done;
      } finally {
        streamService.remove(clientId);
      }
    });
  });
}
