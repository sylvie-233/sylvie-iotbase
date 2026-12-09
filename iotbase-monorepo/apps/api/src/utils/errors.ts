export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
    readonly code: number = status * 10,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(message, 400, 4000, details);
}

export function unauthorized(message = '未登录或登录已过期'): AppError {
  return new AppError(message, 401, 4010);
}

export function forbidden(message = '没有权限执行该操作'): AppError {
  return new AppError(message, 403, 4030);
}

export function notFound(message = '资源不存在'): AppError {
  return new AppError(message, 404, 4040);
}

export function conflict(message: string): AppError {
  return new AppError(message, 409, 4090);
}

export function tooManyRequests(message = '请求过于频繁'): AppError {
  return new AppError(message, 429, 4290);
}
