import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/utils/csv.js';

describe('toCsv', () => {
  it('输出带 BOM 的 CRLF 表格', () => {
    const csv = toCsv([
      ['名称', '数值'],
      ['温度', 26.5],
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('名称,数值');
    expect(csv).toContain('温度,26.5');
    expect(csv.split('\r\n')).toHaveLength(2);
  });

  it('转义逗号、引号与换行', () => {
    const csv = toCsv([['a,b', 'say "hi"', 'line1\nline2', null]]);
    expect(csv).toContain('"a,b"');
    expect(csv).toContain('"say ""hi"""');
    expect(csv).toContain('"line1\nline2"');
  });
});
