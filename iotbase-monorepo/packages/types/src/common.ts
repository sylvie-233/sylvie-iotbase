/** 统一响应体：成功时 code = 200 */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

export interface PageQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
}

/** 统一分页结构 */
export interface Paginated<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface IdName {
  id: number;
  name: string;
}

export interface TimeRangeQuery {
  startTime?: string;
  endTime?: string;
}

/** 排序方向 */
export type SortOrder = 'asc' | 'desc';
