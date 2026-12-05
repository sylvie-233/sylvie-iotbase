import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { BellRing, Download, Search } from 'lucide-react';
import type { AlarmLevel, AlarmRecordItem, AlarmStats, Paginated } from '@iotbase/types';
import { apiRequest, ApiError, downloadFile, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const PAGE_SIZE = 20;

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> = {
  critical: { label: '紧急', tone: 'coral' },
  major: { label: '重要', tone: 'amber' },
  minor: { label: '一般', tone: 'blue' },
  info: { label: '提示', tone: 'slate' },
};

const statusMeta: Record<
  string,
  { label: string; tone: 'teal' | 'amber' | 'blue' | 'slate' }
> = {
  active: { label: '待处理', tone: 'amber' },
  acknowledged: { label: '已确认', tone: 'blue' },
  cleared: { label: '已清除', tone: 'slate' },
};

export function AlarmRecordsPage() {
  const canManage = usePermission()('alarm:manage');
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [level, setLevel] = useState(searchParams.get('level') ?? '');
  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionTarget, setActionTarget] = useState<{
    record: AlarmRecordItem;
    action: 'acknowledge' | 'clear';
  } | null>(null);
  const [working, setWorking] = useState(false);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) query.set('status', status);
  if (level) query.set('level', level);
  if (keyword) query.set('keyword', keyword);

  const { data, isLoading, mutate } = useSWR<Paginated<AlarmRecordItem>>(
    `/alarms?${query.toString()}`,
    fetcher,
    { refreshInterval: 10_000 },
  );
  const { data: stats, mutate: mutateStats } = useSWR<AlarmStats>('/alarms/stats', fetcher, {
    refreshInterval: 10_000,
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setKeyword(searchInput.trim());
  }

  async function handleAction() {
    if (!actionTarget) return;
    setWorking(true);
    try {
      await apiRequest(
        `/alarms/${actionTarget.record.id}/${actionTarget.action}`,
        { method: 'POST' },
      );
      toast(actionTarget.action === 'acknowledge' ? '告警已确认' : '告警已清除');
      setActionTarget(null);
      void mutate();
      void mutateStats();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '操作失败', 'error');
    } finally {
      setWorking(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      await downloadFile('/alarms/export', {
        query: {
          status: status || undefined,
          level: level || undefined,
          keyword: keyword || undefined,
        },
        fallbackName: 'alarms.csv',
      });
      toast('CSV 已开始下载');
    } catch (error) {
      toast(error instanceof Error ? error.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">告警中心</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            阈值、事件与离线告警统一收敛台账，支持确认与清除。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost" onClick={handleExport} disabled={exporting}>
            <Download size={14} />
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
          <Link to="/alarms/rules" className="btn btn-ghost">
            管理告警规则
          </Link>
        </div>
      </div>

      <section className="panel">
        <div className="grid grid-cols-2 divide-x divide-mist-200 md:grid-cols-4">
          <div className="px-5 py-4">
            <div className="text-[12px] text-slate-600">待处理</div>
            <div className="data-num mt-2 text-[26px] leading-none font-medium text-amber-600">
              {stats?.active ?? 0}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[12px] text-slate-600">已确认</div>
            <div className="data-num mt-2 text-[26px] leading-none font-medium text-ink-700">
              {stats?.acknowledged ?? 0}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[12px] text-slate-600">已清除</div>
            <div className="data-num mt-2 text-[26px] leading-none font-medium text-slate-600">
              {stats?.cleared ?? 0}
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[12px] text-slate-600">未清除级别分布</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {(Object.entries(stats?.byLevel ?? {}) as Array<[AlarmLevel, number]>).map(
                ([key, count]) => (
                  <Badge key={key} tone={levelMeta[key]?.tone ?? 'slate'}>
                    {levelMeta[key]?.label ?? key} {count}
                  </Badge>
                ),
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-mist-200 px-4 py-3">
          <form className="flex items-center gap-2" onSubmit={submitSearch}>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[220px] pl-8"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="搜索内容或设备名称"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[120px]"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部状态</option>
            <option value="active">待处理</option>
            <option value="acknowledged">已确认</option>
            <option value="cleared">已清除</option>
          </select>
          <select
            className="input h-8 w-[120px]"
            value={level}
            onChange={(event) => {
              setLevel(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部级别</option>
            <option value="critical">紧急</option>
            <option value="major">重要</option>
            <option value="minor">一般</option>
            <option value="info">提示</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>级别</th>
                <th>告警内容</th>
                <th>设备</th>
                <th>规则</th>
                <th>状态</th>
                <th>次数</th>
                <th>最近触发</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    正在加载告警…
                  </td>
                </tr>
              )}
              {!isLoading && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={<BellRing size={16} />}
                      title="暂无告警"
                      description="配置告警规则后，设备异常会自动在此生成台账。"
                      action={
                        <Link to="/alarms/rules" className="btn btn-ghost">
                          配置告警规则
                        </Link>
                      }
                    />
                  </td>
                </tr>
              )}
              {data?.list.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Badge tone={levelMeta[item.level]?.tone ?? 'slate'}>
                      {levelMeta[item.level]?.label ?? item.level}
                    </Badge>
                  </td>
                  <td className="max-w-[320px]">
                    <div className="truncate text-[12px] text-ink-900" title={item.content}>
                      {item.content}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {item.ruleType === 'threshold'
                        ? '阈值'
                        : item.ruleType === 'event'
                          ? '事件'
                          : '离线'}
                      {item.autoCleared ? ' · 自动恢复' : ''}
                    </div>
                  </td>
                  <td>
                    <div className="text-[12px] text-ink-900">{item.deviceName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{item.deviceId}</div>
                  </td>
                  <td className="text-[12px] text-slate-600">{item.ruleName}</td>
                  <td>
                    <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                      {statusMeta[item.status]?.label ?? item.status}
                    </Badge>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{item.count}</td>
                  <td className="data-num whitespace-nowrap text-[11px] text-slate-600">
                    {item.lastAt}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                      >
                        {expanded === item.id ? '收起' : '详情'}
                      </button>
                      {canManage && item.status === 'active' && (
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                          onClick={() => setActionTarget({ record: item, action: 'acknowledge' })}
                        >
                          确认
                        </button>
                      )}
                      {canManage && item.status !== 'cleared' && (
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                          onClick={() => setActionTarget({ record: item, action: 'clear' })}
                        >
                          清除
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {expanded !== null && (
                <tr>
                  <td colSpan={8} className="bg-mist-50">
                    <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-600">
                      {JSON.stringify(
                        data?.list.find((item) => item.id === expanded) ?? {},
                        null,
                        2,
                      )}
                    </pre>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={data?.total ?? 0}
          onChange={setPage}
        />
      </div>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={actionTarget?.action === 'acknowledge' ? '确认告警' : '清除告警'}
        description={
          actionTarget?.action === 'acknowledge'
            ? '确认后告警转为「已确认」，等待恢复或人工清除。'
            : '清除后该告警归档，规则再次触发时将生成新告警。'
        }
        confirmText={actionTarget?.action === 'acknowledge' ? '确认' : '清除'}
        danger={actionTarget?.action === 'clear'}
        loading={working}
        onConfirm={handleAction}
        onClose={() => setActionTarget(null)}
      />
    </div>
  );
}
