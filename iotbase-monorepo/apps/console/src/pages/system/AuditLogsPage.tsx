import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { ScrollText, Search } from 'lucide-react';
import type { AuditLogItem, Paginated } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';

const PAGE_SIZE = 20;

const actionLabels: Record<string, string> = {
  create: '创建',
  update: '更新',
  update_status: '变更状态',
  delete: '删除',
  command: '下发指令',
  reset_password: '重置密码',
  'auth.login': '登录',
  'auth.login_failed': '登录失败',
};

// 与审计中间件从请求路径中提取的 resource 保持一致
const resourceLabels: Record<string, string> = {
  auth: '认证',
  users: '用户',
  roles: '角色',
  products: '产品与物模型',
  devices: '设备',
  'device-groups': '设备分组',
  'device-templates': '设备模板',
  'thing-parts': '部件库',
  assets: '素材库',
  scenes: '数字孪生',
  alarms: '告警',
  'alarm-rules': '告警规则',
  'notify-channels': '通知渠道',
  ota: '固件升级',
  ai: 'AI 能力',
  mcp: '开放 MCP',
  system: '系统配置',
  telemetry: '时序数据',
  observability: '可观测性',
};

export function AuditLogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const username = searchParams.get('username') ?? '';
  const action = searchParams.get('action') ?? '';
  const resource = searchParams.get('resource') ?? '';
  const [usernameInput, setUsernameInput] = useState(username);
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => setUsernameInput(username), [username]);
  useEffect(() => setExpanded(null), [searchParams.toString()]);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (username) query.set('username', username);
  if (action) query.set('action', action);
  if (resource) query.set('resource', resource);

  const { data, isLoading, error, mutate } = useSWR<Paginated<AuditLogItem>>(
    `/audit-logs?${query.toString()}`,
    fetcher,
  );

  function updateFilter(patch: Record<string, string | null>): void {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    // 翻页时保留 page；修改筛选条件时回到第一页
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next, { replace: true });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    updateFilter({ username: usernameInput.trim() || null });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">审计日志</h1>
        <p className="mt-1 text-[13px] text-slate-600">
          记录登录与所有写操作，支持按操作人、动作与资源检索。
        </p>
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-mist-200 px-4 py-3">
          <form className="flex items-center gap-2" onSubmit={submitSearch}>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[200px] pl-8"
                value={usernameInput}
                onChange={(event) => setUsernameInput(event.target.value)}
                placeholder="操作人用户名"
                aria-label="操作人用户名"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[132px]"
            value={action}
            onChange={(event) => updateFilter({ action: event.target.value || null })}
            aria-label="筛选动作"
          >
            <option value="">全部动作</option>
            {Object.entries(actionLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            className="input h-8 w-[120px]"
            value={resource}
            onChange={(event) => updateFilter({ resource: event.target.value || null })}
            aria-label="筛选资源"
          >
            <option value="">全部资源</option>
            {Object.entries(resourceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作人</th>
                <th>动作</th>
                <th>资源</th>
                <th>状态</th>
                <th>来源</th>
                <th className="text-right">详情</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    正在加载审计日志…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={7}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      审计日志加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={<ScrollText size={16} />}
                      title="暂无审计记录"
                      description="登录与写操作发生后会在这里留下记录。"
                    />
                  </td>
                </tr>
              )}
              {data?.list.map((item) => (
                <Fragment key={item.id}>
                  <tr>
                    <td className="data-num whitespace-nowrap text-[12px] text-slate-600">
                      {item.createdAt}
                    </td>
                    <td>
                      <span className="text-[12px] text-ink-900">{item.username ?? '匿名'}</span>
                    </td>
                    <td>
                      <Badge tone={item.action === 'delete' ? 'coral' : 'slate'}>
                        {actionLabels[item.action] ?? item.action}
                      </Badge>
                    </td>
                    <td className="text-[12px] text-slate-600">
                      {resourceLabels[item.resource] ?? item.resource}
                      {item.resourceId ? ` #${item.resourceId}` : ''}
                    </td>
                    <td>
                      <Badge tone={item.status < 400 ? 'teal' : 'coral'}>{item.status}</Badge>
                    </td>
                    <td>
                      <div className="font-mono text-[11px] text-slate-600">{item.ip ?? '—'}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {item.method} {item.path}
                      </div>
                    </td>
                    <td className="text-right">
                      {item.detail ? (
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                          onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                          aria-expanded={expanded === item.id}
                        >
                          {expanded === item.id ? '收起' : '查看'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                  {expanded === item.id && (
                    <tr>
                      <td colSpan={7} className="bg-mist-50">
                        <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-600">
                          {JSON.stringify(item.detail ?? {}, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={data?.total ?? 0}
          onChange={(next) => updateFilter({ page: next > 1 ? String(next) : null })}
        />
      </div>
    </div>
  );
}
