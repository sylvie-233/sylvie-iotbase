const TZ = 'Asia/Shanghai';

const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** 格式化为北京时间 `YYYY-MM-DD HH:mm:ss` */
export function formatDateTime(input: Date | number | string = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  const parts = Object.fromEntries(
    dateTimeFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

/** 当前北京时间字符串，用于 MySQL DATETIME 写入 */
export function nowDateTime(): string {
  return formatDateTime(new Date());
}

const dateTimeMsFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  fractionalSecondDigits: 3,
});

/** 格式化为北京时间 `YYYY-MM-DD HH:mm:ss.SSS`（TDengine 毫秒精度） */
export function formatDateTimeMs(input: Date | number | string = new Date()): string {
  const date = input instanceof Date ? input : new Date(input);
  const parts = Object.fromEntries(
    dateTimeMsFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond ?? '000'}`;
}

/** 解析为毫秒时间戳；非法返回 null */
export function parseTimestamp(input: string | number | Date | undefined | null): number | null {
  if (input === undefined || input === null || input === '') return null;
  const ms = input instanceof Date ? input.getTime() : new Date(input).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

/** 秒级时间戳（TDengine / 指纹用途） */
export function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
