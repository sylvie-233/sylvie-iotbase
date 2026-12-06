import { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  // 删除末页最后一条或筛选后总数变少时，自动回退到最后一个有效页，
  // 避免停留在空页并显示「5 / 1」。total=0 时可能是首次加载，
  // 不能据此把 URL 中的深链页码重置为 1。
  useEffect(() => {
    if (total > 0 && page > totalPages) onChange(totalPages);
  }, [page, total, totalPages, onChange]);

  return (
    <div className="flex items-center justify-between border-t border-mist-200 px-4 py-3">
      <span className="text-[12px] text-slate-600">
        共 <span className="data-num text-ink-900">{total}</span> 条，当前 {start}-{end}
      </span>
      <div className="flex items-center gap-1">
        <button
          className="flex h-7 w-7 items-center justify-center rounded-xs border border-mist-200 text-slate-600 hover:bg-mist-50 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="上一页"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="data-num min-w-14 text-center text-[12px] text-slate-600">
          {page} / {totalPages}
        </span>
        <button
          className="flex h-7 w-7 items-center justify-center rounded-xs border border-mist-200 text-slate-600 hover:bg-mist-50 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          aria-label="下一页"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
