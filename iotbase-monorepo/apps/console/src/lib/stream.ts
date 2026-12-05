export type LiveStreamStatus = 'connecting' | 'open' | 'closed';

export interface LiveStreamHandlers {
  onEvent?: (event: string, data: unknown) => void;
  onStatus?: (status: LiveStreamStatus) => void;
}

function parseChunk(chunk: string, handlers: LiveStreamHandlers): void {
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of chunk.split('\n')) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  if (dataLines.length === 0) return;
  const raw = dataLines.join('\n');
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // 保留纯文本
  }
  handlers.onEvent?.(event, data);
}

/**
 * 通过 fetch + ReadableStream 读取 SSE（可携带 Authorization 头，避免 JWT 出现在 URL）。
 * 断线自动重连（1s 起指数退避，最长 30s）；401 交由全局登出处理。
 */
export function openEventStream(token: string, handlers: LiveStreamHandlers): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  async function connect(): Promise<void> {
    while (!stopped) {
      controller = new AbortController();
      handlers.onStatus?.('connecting');
      try {
        const response = await fetch('/api/stream', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        });
        if (response.status === 401) {
          window.dispatchEvent(new Event('iotbase:unauthorized'));
          return;
        }
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);

        handlers.onStatus?.('open');
        attempt = 0;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf('\n\n');
          while (boundary >= 0) {
            parseChunk(buffer.slice(0, boundary), handlers);
            buffer = buffer.slice(boundary + 2);
            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch {
        // 网络错误 / 主动 abort：进入重连或退出
      } finally {
        handlers.onStatus?.('closed');
      }
      if (stopped) break;

      attempt += 1;
      const delay = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
      await new Promise<void>((resolve) => {
        reconnectTimer = window.setTimeout(resolve, delay);
      });
    }
  }

  void connect();

  return () => {
    stopped = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    controller?.abort();
  };
}
