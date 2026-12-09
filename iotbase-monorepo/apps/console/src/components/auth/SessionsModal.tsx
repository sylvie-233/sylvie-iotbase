import useSWR from 'swr';
import { Laptop, LogOut, Radio, RefreshCw, Smartphone } from 'lucide-react';
import type { UserSessionItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

function isMobile(userAgent: string | null): boolean {
  return Boolean(userAgent && /Mobile|Android|iPhone|iPad/i.test(userAgent));
}

function browserLabel(userAgent: string | null): string {
  if (!userAgent) return '未知设备';
  if (/Edg\//i.test(userAgent)) return 'Microsoft Edge';
  if (/Chrome\//i.test(userAgent)) return 'Chrome';
  if (/Firefox\//i.test(userAgent)) return 'Firefox';
  if (/Safari\//i.test(userAgent)) return 'Safari';
  return userAgent.slice(0, 48);
}

export function SessionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, isLoading, error, mutate } = useSWR<UserSessionItem[]>(
    open ? '/auth/sessions' : null,
    fetcher,
    { revalidateOnFocus: false },
  );
  const sessions = data ?? [];
  const others = sessions.filter((item) => !item.current);

  async function revoke(item: UserSessionItem): Promise<void> {
    try {
      await apiRequest(`/auth/sessions/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      toast('会话已撤销');
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '撤销失败', 'error');
    }
  }

  async function revokeOthers(): Promise<void> {
    try {
      const result = await apiRequest<{ revoked: number }>('/auth/sessions/revoke-others', {
        method: 'POST',
      });
      toast(`已退出 ${result.revoked} 个其他设备`);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '操作失败', 'error');
    }
  }

  return (
    <Modal
      open={open}
      title="登录设备"
      description="查看当前账号的登录会话；撤销后该设备需要重新登录。"
      width="max-w-[720px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button
            className="btn btn-ghost text-coral-600"
            onClick={() => void revokeOthers()}
            disabled={others.length === 0}
          >
            <LogOut size={14} />
            退出其他设备
          </button>
        </>
      }
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11.5px] text-slate-500">当前共 {sessions.length} 个有效会话</span>
        <button className="btn btn-ghost h-7" onClick={() => void mutate()} disabled={isLoading}>
          <RefreshCw size={12} className={isLoading ? 'animate-spin' : undefined} />
          刷新
        </button>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <p className="text-[12px] text-coral-600">会话加载失败：{error.message}</p>
          <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="py-10 text-center text-[12px] text-slate-400">正在加载会话…</div>
      ) : sessions.length === 0 ? (
        <div className="py-10 text-center text-[12px] text-slate-400">暂无有效会话</div>
      ) : (
        <div className="divide-y divide-mist-100 rounded-xs border border-mist-200">
          {sessions.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xs border border-mist-200 bg-mist-50 text-slate-500">
                {isMobile(item.userAgent) ? <Smartphone size={16} /> : <Laptop size={16} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12.5px] font-medium text-ink-900">
                    {browserLabel(item.userAgent)}
                  </span>
                  {item.current ? (
                    <Badge tone="teal">
                      <Radio size={10} />
                      当前设备
                    </Badge>
                  ) : (
                    <Badge tone="slate">其他设备</Badge>
                  )}
                </div>
                <div
                  className="mt-0.5 truncate text-[11px] text-slate-400"
                  title={item.userAgent ?? ''}
                >
                  {item.ip ?? '未知 IP'}
                  {item.expiresAt ? ` · 有效期至 ${item.expiresAt}` : ''}
                </div>
              </div>
              <div className="text-right text-[10.5px] text-slate-400">
                <div>登录于 {item.createdAt}</div>
                <div>最近活跃 {item.lastSeenAt}</div>
              </div>
              {!item.current && (
                <button
                  className="rounded-xs px-2 py-1 text-[11.5px] text-coral-600 hover:bg-coral-100/40"
                  onClick={() => void revoke(item)}
                >
                  撤销
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
        撤销会话后，该设备下一次请求会返回 401 并要求重新登录；修改密码会自动撤销其他设备。
      </p>
    </Modal>
  );
}
