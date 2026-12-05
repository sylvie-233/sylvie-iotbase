import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';

describe('password utils', () => {
  it('生成可校验的 scrypt 哈希', async () => {
    const hash = await hashPassword('Admin@123456');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(hash.split('$')).toHaveLength(3);
    await expect(verifyPassword('Admin@123456', hash)).resolves.toBe(true);
  });

  it('拒绝错误密码', async () => {
    const hash = await hashPassword('correct-password');
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });

  it('拒绝未知格式的哈希', async () => {
    await expect(verifyPassword('anything', 'plain-text')).resolves.toBe(false);
    await expect(verifyPassword('anything', 'md5$abc$def')).resolves.toBe(false);
  });

  it('同一密码两次哈希结果不同（随机盐）', async () => {
    const first = await hashPassword('same-password');
    const second = await hashPassword('same-password');
    expect(first).not.toBe(second);
  });
});
