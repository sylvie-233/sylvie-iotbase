import { describe, expect, it } from 'vitest';
import { buildPaginated, normalizePage } from '@iotbase/utils';

describe('pagination helpers', () => {
  it('归一化分页参数并收敛越界值', () => {
    expect(normalizePage({ page: 2, pageSize: 10 })).toEqual({ page: 2, pageSize: 10, offset: 10 });
    expect(normalizePage({ page: -3, pageSize: 500 }).page).toBe(1);
    expect(normalizePage({ pageSize: 500 }).pageSize).toBe(200);
    expect(normalizePage({ page: 1, pageSize: 0 }).pageSize).toBe(1);
  });

  it('构建分页结构', () => {
    expect(buildPaginated([1, 2], 21, 2, 10)).toEqual({
      list: [1, 2],
      total: 21,
      page: 2,
      pageSize: 10,
      totalPages: 3,
    });
    expect(buildPaginated([], 0, 1, 20).totalPages).toBe(0);
  });
});
