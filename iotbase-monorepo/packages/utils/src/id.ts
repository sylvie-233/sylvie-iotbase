import { randomBytes, randomUUID, createHash } from 'node:crypto';

const HEX = '0123456789abcdef';

function randomHex(length: number): string {
  const bytes = randomBytes(Math.ceil(length / 2));
  let out = '';
  for (let i = 0; i < bytes.length && out.length < length; i++) {
    const byte = bytes[i]!;
    out += HEX[byte >> 4]! + HEX[byte & 0x0f]!;
  }
  // 每次追加 2 位，奇数长度会多出 1 位，截断保证返回值严格等长
  return out.slice(0, length);
}

/** 随机字母数字串（避免易混淆字符 0/O/1/I/l） */
const ALNUM = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomAlnum(length: number): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALNUM[bytes[i]! % ALNUM.length]!;
  }
  return out;
}

export function uuid(): string {
  return randomUUID();
}

/** 短随机 ID，默认 16 位十六进制 */
export function randomId(length = 16): string {
  return randomHex(length);
}

/** 产品 ProductKey：12 位大写字母数字，全局唯一标识产品 */
export function generateProductKey(): string {
  return randomAlnum(12);
}

/** 设备 DeviceId（MQTT clientId）：16 位十六进制，全局唯一 */
export function generateDeviceId(): string {
  return randomHex(16);
}

/** 设备密钥：32 位随机串，仅创建/重置时明文返回一次 */
export function generateDeviceSecret(): string {
  return randomAlnum(32);
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 脱敏：保留前 4 后 4 */
export function maskSecret(secret: string): string {
  if (!secret || secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}${'*'.repeat(Math.min(secret.length - 8, 12))}${secret.slice(-4)}`;
}

/** 生成可安全用于表名 / Topic 的标识符片段 */
export function safeIdentifier(input: string, maxLength = 48): string {
  const safe = input.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, maxLength);
  return safe.length > 0 ? safe : sha256(input).slice(0, 8);
}
