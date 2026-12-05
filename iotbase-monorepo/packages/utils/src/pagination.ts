import type { PageQuery, Paginated } from '@iotbase/types';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 200;

export interface NormalizedPage {
  page: number;
  pageSize: number;
  offset: number;
}

/** 解析分页参数，越界值收敛到合法范围 */
export function normalizePage(query: PageQuery): NormalizedPage {
  const rawPage = Number(query.page ?? 1);
  const rawSize = Number(query.pageSize ?? DEFAULT_PAGE_SIZE);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(Math.max(Math.floor(rawSize), 1), MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function buildPaginated<T>(
  list: T[],
  total: number,
  page: number,
  pageSize: number,
): Paginated<T> {
  return {
    list,
    total,
    page,
    pageSize,
    totalPages: pageSize > 0 ? Math.ceil(total / pageSize) : 0,
  };
}

/** LIKE 查询转义，配合 `LIKE ? ESCAPE '\\\\'` 使用 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
