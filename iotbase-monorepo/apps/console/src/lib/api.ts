export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TOKEN_KEY = 'iotbase_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  // 只把 /api 或 /api/ 开头的路径视为完整地址；/api-keys 这类前端路由仍需加 /api 前缀
  const isAbsoluteApi = path === '/api' || path.startsWith('/api/');
  const url = isAbsoluteApi ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

function handleUnauthorized(path: string, status: number): void {
  if (status === 401 && !path.includes('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new Event('iotbase:unauthorized'));
  }
}

function readEnvelope<T>(raw: unknown, status: number): ApiEnvelope<T> {
  if (!raw || typeof raw !== 'object' || typeof (raw as ApiEnvelope<T>).code !== 'number') {
    throw new ApiError(`服务响应异常（HTTP ${status}）`, -1, status);
  }
  return raw as ApiEnvelope<T>;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, query, headers, ...rest } = options;
  const token = getToken();
  const response = await fetch(buildUrl(path, query), {
    ...rest,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`服务响应异常（HTTP ${response.status}）`, -1, response.status);
  }
  const envelope = readEnvelope<T>(payload, response.status);

  if (!response.ok || envelope.code !== 200) {
    handleUnauthorized(path, response.status);
    throw new ApiError(envelope.message || '请求失败', envelope.code, response.status);
  }
  return envelope.data;
}

/** multipart 上传（FormData），与 apiRequest 共享响应解包与 401 处理 */
export async function apiUpload<T>(
  path: string,
  formData: FormData,
  options: Omit<RequestOptions, 'body' | 'query'> = {},
): Promise<T> {
  const token = getToken();
  const response = await fetch(buildUrl(path), {
    ...options,
    method: options.method ?? 'POST',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    body: formData,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`上传失败（HTTP ${response.status}）`, -1, response.status);
  }
  const envelope = readEnvelope<T>(payload, response.status);
  if (!response.ok || envelope.code !== 200) {
    handleUnauthorized(path, response.status);
    throw new ApiError(envelope.message || '上传失败', envelope.code, response.status);
  }
  return envelope.data;
}

/** 带鉴权下载文件（如 CSV 导出） */
export async function downloadFile(
  path: string,
  options: { query?: RequestOptions['query']; fallbackName?: string } = {},
): Promise<void> {
  const token = getToken();
  const response = await fetch(buildUrl(path, options.query), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    handleUnauthorized(path, response.status);
    let message = `导出失败（HTTP ${response.status}）`;
    try {
      const envelope = (await response.json()) as ApiEnvelope<unknown>;
      if (envelope.message) message = envelope.message;
    } catch {
      // ignore
    }
    throw new ApiError(message, -1, response.status);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const filename = match?.[1] ?? options.fallbackName ?? 'export.csv';
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const fetcher = <T>(path: string): Promise<T> => apiRequest<T>(path);
