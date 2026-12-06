import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { BellRing, Download, Search, X } from 'lucide-react';
import type { AlarmLevel, AlarmRecordItem, AlarmStats, Paginated } from '@iotbase/types';
import { apiRequest, ApiError, downloadFile, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const PAGE_SIZE = 20;

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> =
  {
    critical: { label: '紧急', tone: 'coral' },
    major: { label: '重要', tone: 'amber' },
    minor: { label: '一般', tone: 'blue' },
    info: { label: '提示', tone: 'slate' },
  };

const statusMeta: Record<string, { label: string; tone: 'teal' | 'amber' | 'blue' | 'slate' }> = {
  active: { label: '待处理', tone: 'amber' },
  acknowledged: { label: '已确认', tone: 'blue' },
  cleared: { label: '已清除', tone: 'slate' },
};

export function AlarmRecordsPage() {
  const canManage = usePermission()('alarm:manage');
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  // 筛选直接由 URL 驱动：大盘 KPI 深链、浏览器前进后退与分享链接都能还原
  const status = searchParams.get('status') ?? '';
  const level = searchParams.get('level') ?? '';
  const keyword = searchParams.get('keyword') ?? '';
  const [searchInput, setSearchInput] = useState(keyword);
  useEffect(() => setSearchInput(keyword), [keyword]);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionTarget, setActionTarget] = useState<{
    record: AlarmRecordItem;
    action: 'acknowledge' | 'clear';
  } | null>(null);
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchAction, setBatchAction] = useState<'acknowledge' | 'clear' | null>(null);
  const [batchWorking, setBatchWorking] = useState(false);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) query.set('status', status);
  if (level) query.set('level', level);
  if (keyword) query.set('keyword', keyword);

  const { data, isLoading, error, mutate } = useSWR<Paginated<AlarmRecordItem>>(
    `/alarms?${query.toString()}`,
    fetcher,
    { refreshInterval: 60_000 },
  );
  const { data: stats, mutate: mutateStats } = useSWR<AlarmStats>('/alarms/stats', fetcher, {
    refreshInterval: 10_000,
  });

  const records = data?.list ?? [];
  const allSelected = records.length > 0 && records.every((item) => selected.has(item.id));
  const trend = stats?.trend ?? [];
  const trendMax = Math.max(1, ...trend.map((point) => point.total));
  const trendTotal = trend.reduce((sum, point) => sum + point.total, 0);

  function clearSelection(): void {
    setSelected(new Set());
  }

  function toggleAll(): void {
    setSelected(allSelected ? new Set() : new Set(records.map((item) => item.id)));
  }

  function toggleOne(id: number): void {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function updateFilter(key: 'status' | 'level' | 'keyword', value: string): void {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
    setPage(1);
    clearSelection();
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    updateFilter('keyword', searchInput.trim());
  }

  // 深链切换筛选条件时收起旧的详情行
  useEffect(() => {
    setExpanded(null);
    setPage(1);
    clearSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  async function handleAction() {
    if (!actionTarget) return;
    setWorking(true);
    try {
      await apiRequest(`/alarms/${actionTarget.record.id}/${actionTarget.action}`, {
        method: 'POST',
      });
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

  async function handleBatchAction() {
    if (!batchAction || selected.size === 0) return;
    setBatchWorking(true);
    try {
      const result = await apiRequest<{ updated: number }>('/alarms/batch', {
        method: 'POST',
        body: { ids: [...selected], action: batchAction },
      });
      toast(
        batchAction === 'acknowledge'
          ? `已确认 ${result.updated} 条告警`
          : `已清除 ${result.updated} 条告警`,
      );
      setBatchAction(null);
      clearSelection();
      void mutate();
      void mutateStats();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '批量操作失败', 'error');
    } finally {
      setBatchWorking(false);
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">告警中心</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            阈值、事件与离线告警统一收敛台账，支持确认、清除与批量处置。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost" onClick={handleExport} disabled={exporting}>
            <Download size={14} />
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
          {canManage && (
            <Link to="/alarms/channels" className="btn btn-ghost">
              通知渠道
            </Link>
          )}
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

      <section className="panel px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="panel-title">近 7 天新增告警</div>
            <div className="mt-0.5 text-[11px] text-slate-400">按首次触发日期统计</div>
          </div>
          <div className="text-[12px] text-slate-500">
            共 <span className="data-num font-medium text-ink-900">{trendTotal}</span> 条
          </div>
        </div>
        <div className="mt-4 flex items-end gap-1.5">
          {(trend.length > 0
            ? trend
            : Array.from({ length: 7 }, (_, index) => ({
                date: `--${index}`,
                total: 0,
              }))
          ).map((point) => {
            const height =
              point.total === 0 ? 2 : Math.max(8, Math.round((point.total / trendMax) * 100));
            return (
              <div
                key={point.date}
                className="group flex flex-1 flex-col items-center gap-1"
                title={`${point.date}：${point.total} 条`}
              >
                <span className="text-[10px] text-slate-400 opacity-0 transition-opacity group-hover:opacity-100">
                  {point.total}
                </span>
                <div className="flex h-20 w-full items-end">
                  <div
                    className="w-full rounded-t-[2px] bg-teal-500/75 transition-colors group-hover:bg-teal-600"
                    style={{ height: `${height}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400">
                  {point.date.startsWith('--') ? '' : point.date.slice(5)}
                </span>
              </div>
            );
          })}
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
                placeholder="搜索内容 / 设备名称 / DeviceId"
                aria-label="搜索告警"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[120px]"
            value={status}
            onChange={(event) => updateFilter('status', event.target.value)}
            aria-label="筛选告警状态"
          >
            <option value="">全部状态</option>
            <option value="active">待处理</option>
            <option value="acknowledged">已确认</option>
            <option value="cleared">已清除</option>
          </select>
          <select
            className="input h-8 w-[120px]"
            value={level}
            onChange={(event) => updateFilter('level', event.target.value)}
            aria-label="筛选告警级别"
          >
            <option value="">全部级别</option>
            <option value="critical">紧急</option>
            <option value="major">重要</option>
            <option value="minor">一般</option>
            <option value="info">提示</option>
          </select>
        </div>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/50 px-4 py-2">
            <span className="text-[12px] text-teal-800">
              已选 <span className="data-num font-semibold">{selected.size}</span> 条告警
            </span>
            <div className="flex items-center gap-2">
              {canManage && (
                <>
                  <button
                    className="btn btn-ghost h-7"
                    onClick={() => setBatchAction('acknowledge')}
                  >
                    批量确认
                  </button>
                  <button
                    className="btn btn-ghost h-7 text-coral-600"
                    onClick={() => setBatchAction('clear')}
                  >
                    批量清除
                  </button>
                </>
              )}
              <button className="btn btn-ghost h-7" onClick={clearSelection}>
                <X size={13} />
                取消选择
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th className="w-10">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="全选当前页告警"
                  />
                </th>
                <th>级别</th>
                <th>告警内容</th>
                <th>设备</th>
                <th className="hidden lg:table-cell">规则</th>
                <th>状态</th>
                <th className="hidden md:table-cell">次数</th>
                <th>最近触发</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    正在加载告警…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={9}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      告警加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && records.length === 0 && (
                <tr>
                  <td colSpan={9}>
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
              {records.map((item) => (
                <Fragment key={item.id}>
                  <tr className={selected.has(item.id) ? 'bg-teal-50/40' : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={selected.has(item.id)}
                        onChange={() => toggleOne(item.id)}
                        aria-label={`选择告警 ${item.content}`}
                      />
                    </td>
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
                    <td className="hidden text-[12px] text-slate-600 lg:table-cell">
                      {item.ruleName}
                    </td>
                    <td>
                      <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                        {statusMeta[item.status]?.label ?? item.status}
                      </Badge>
                    </td>
                    <td className="data-num hidden text-[12px] text-slate-600 md:table-cell">
                      {item.count}
                    </td>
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
                  {expanded === item.id && (
                    <tr>
                      <td colSpan={9} className="bg-mist-50">
                        <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-600">
                          {JSON.stringify(item, null, 2)}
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
          onChange={(next) => {
            setPage(next);
            clearSelection();
          }}
        />
      </div>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={actionTarget?.action === 'acknowledge' ? '确认告警' : '清除告警'}
        description={
          actionTarget?.action === 'acknowledge'
            ? '确认后告警转为「已确认」，等待恢复或人工清除。'
            : '清除后该告警归档；规则在静默窗口内再次触发时会重新打开同一条告警。'
        }
        confirmText={actionTarget?.action === 'acknowledge' ? '确认' : '清除'}
        danger={actionTarget?.action === 'clear'}
        loading={working}
        onConfirm={handleAction}
        onClose={() => setActionTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(batchAction)}
        title={batchAction === 'acknowledge' ? '批量确认告警' : '批量清除告警'}
        description={`将对选中的 ${selected.size} 条告警执行「${
          batchAction === 'acknowledge' ? '确认' : '清除'
        }」操作。`}
        confirmText={batchAction === 'acknowledge' ? '批量确认' : '批量清除'}
        danger={batchAction === 'clear'}
        loading={batchWorking}
        onConfirm={handleBatchAction}
        onClose={() => setBatchAction(null)}
      />
    </div>
  );
}
