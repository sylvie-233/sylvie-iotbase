import { useState } from 'react';
import useSWR from 'swr';
import { RefreshCw, ScrollText } from 'lucide-react';
import type { AiAuditItem, Paginated } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { clsx } from 'clsx';

const PAGE_SIZE = 50;

export function AuditPanel() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error, mutate, isValidating } = useSWR<Paginated<AiAuditItem>>(
    `/ai/audit?page=${page}&pageSize=${PAGE_SIZE}`,
    fetcher,
    { refreshInterval: 10_000 },
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-500">
          记录 AI 对话、模型调用、工具执行与人工确认；高风险操作的参数与结果可追溯。
        </p>
        <button className="btn btn-ghost h-8" onClick={() => void mutate()} disabled={isValidating}>
          <RefreshCw size={13} className={isValidating ? 'animate-spin' : undefined} />
          刷新
        </button>
      </div>

      <div className="panel">
        {error ? (
          <div className="px-4 py-6 text-center text-[12px] text-coral-600">
            审计加载失败：{error.message}
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载审计…</div>
        ) : (data?.list.length ?? 0) === 0 ? (
          <EmptyState
            icon={<ScrollText size={16} />}
            title="暂无 AI 审计记录"
            description="使用 AI 对话或工具后将在这里留下记录。"
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="hairline-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>用户</th>
                    <th>动作</th>
                    <th>工具 / 对话</th>
                    <th>状态</th>
                    <th>耗时</th>
                    <th>详情</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.list.map((item) => (
                    <tr key={item.id}>
                      <td className="data-num text-[11px] text-slate-600">{item.createdAt}</td>
                      <td className="text-[12px] text-ink-900">{item.username ?? '—'}</td>
                      <td>
                        <Badge
                          tone={
                            item.action === 'tool'
                              ? 'blue'
                              : item.action === 'approval'
                                ? 'amber'
                                : 'slate'
                          }
                        >
                          {item.action}
                        </Badge>
                      </td>
                      <td className="max-w-[220px]">
                        <div className="truncate font-mono text-[11px] text-slate-600">
                          {item.toolKey ?? '—'}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {item.conversationId ? `对话 #${item.conversationId}` : ''}
                        </div>
                      </td>
                      <td>
                        <Badge
                          tone={
                            item.status === 'ok'
                              ? 'teal'
                              : item.status === 'failed'
                                ? 'coral'
                                : 'slate'
                          }
                        >
                          {item.status}
                        </Badge>
                      </td>
                      <td className="data-num text-[11px] text-slate-500">
                        {item.durationMs !== null ? `${item.durationMs}ms` : '—'}
                      </td>
                      <td className="max-w-[280px]">
                        {item.error ? (
                          <span
                            className={clsx('truncate text-[11px] text-coral-600')}
                            title={item.error}
                          >
                            {item.error}
                          </span>
                        ) : (
                          <details>
                            <summary className="cursor-pointer text-[11px] text-slate-400">
                              JSON
                            </summary>
                            <pre className="mt-1 max-h-[100px] overflow-auto font-mono text-[10px] text-slate-500">
                              {JSON.stringify(item.args, null, 2)}
                            </pre>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={data?.total ?? 0}
              onChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
