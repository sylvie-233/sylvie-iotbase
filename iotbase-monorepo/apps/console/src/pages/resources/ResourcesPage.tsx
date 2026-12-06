import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { Blocks, Boxes, Palette } from 'lucide-react';
import type { Paginated, ProductDetail } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { clsx } from 'clsx';
import { DeviceTemplatesPanel } from './DeviceTemplatesPanel';
import { ThingPartsPanel } from './ThingPartsPanel';
import { AssetsPanel } from './AssetsPanel';

const TABS = [
  { key: 'templates', label: '设备模板', icon: <Boxes size={14} /> },
  { key: 'parts', label: '部件库', icon: <Blocks size={14} /> },
  { key: 'assets', label: '素材库', icon: <Palette size={14} /> },
] as const;

type TabKey = (typeof TABS)[number]['key'];

function isTabKey(value: string | null): value is TabKey {
  return TABS.some((tab) => tab.key === value);
}

export function ResourcesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabKey = isTabKey(searchParams.get('tab'))
    ? (searchParams.get('tab') as TabKey)
    : 'templates';

  const canManage = usePermission()('resource:manage');
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?pageSize=200',
    fetcher,
  );
  // 保持引用稳定：模板 / 部件弹窗的初始化 effect 依赖 products，避免加载期间反复重置表单
  const products = useMemo(() => productsData?.list ?? [], [productsData]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">资源库</h1>
        <p className="mt-1 text-[13px] text-slate-600">
          复用设备模板、物模型部件与图片素材，快速搭建同类型产品与界面资源。
        </p>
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
                  if (item.key === 'templates') next.delete('tab');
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

      {tab === 'templates' && <DeviceTemplatesPanel products={products} canManage={canManage} />}
      {tab === 'parts' && <ThingPartsPanel products={products} canManage={canManage} />}
      {tab === 'assets' && <AssetsPanel canManage={canManage} />}
    </div>
  );
}
