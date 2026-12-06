import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { History, UploadCloud } from 'lucide-react';
import type { Paginated, ProductDetail } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { clsx } from 'clsx';
import { FirmwarePanel } from './FirmwarePanel';
import { OtaTasksPanel } from './OtaTasksPanel';

const TABS = [
  { key: 'firmwares', label: '固件包', icon: <UploadCloud size={14} /> },
  { key: 'tasks', label: '升级任务', icon: <History size={14} /> },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export function OtaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabKey = searchParams.get('tab') === 'tasks' ? 'tasks' : 'firmwares';
  const canManage = usePermission()('ota:manage');

  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?pageSize=200',
    fetcher,
  );
  const products = useMemo(() => productsData?.list ?? [], [productsData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">固件升级</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            管理产品固件包，按产品或指定设备批量下发，实时跟踪下载与安装进度，支持失败重试与回滚。
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-mist-200">
        {TABS.map((item) => (
          <button
            key={item.key}
            className={clsx(
              'flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors',
              tab === item.key
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-ink-900',
            )}
            onClick={() =>
              setSearchParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  if (item.key === 'firmwares') next.delete('tab');
                  else next.set('tab', item.key);
                  return next;
                },
                { replace: true },
              )
            }
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'firmwares' ? (
        <FirmwarePanel products={products} canManage={canManage} />
      ) : (
        <OtaTasksPanel canManage={canManage} />
      )}
    </div>
  );
}
