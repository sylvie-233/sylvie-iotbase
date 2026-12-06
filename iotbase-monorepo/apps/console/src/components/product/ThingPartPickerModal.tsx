import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { Search } from 'lucide-react';
import type { Paginated, ThingModel, ThingPart, ThingPartKind } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';

const KIND_META: Record<ThingPartKind, { label: string; tone: 'teal' | 'blue' | 'amber' }> = {
  property: { label: '属性', tone: 'teal' },
  service: { label: '服务', tone: 'blue' },
  event: { label: '事件', tone: 'amber' },
};

export function ThingPartPickerModal({
  open,
  model,
  onClose,
  onImport,
}: {
  open: boolean;
  model: ThingModel;
  onClose: () => void;
  onImport: (parts: ThingPart[]) => void;
}) {
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [kind, setKind] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setKeywordInput('');
    setKeyword('');
    setKind('');
    setSelected(new Set());
  }, [open]);

  const query = new URLSearchParams({ pageSize: '200' });
  if (keyword) query.set('keyword', keyword);
  if (kind) query.set('kind', kind);

  const { data, isLoading } = useSWR<Paginated<ThingPart>>(
    open ? `/thing-parts?${query.toString()}` : null,
    fetcher,
  );
  const parts = data?.list ?? [];

  const taken = useMemo(
    () =>
      new Set([
        ...model.properties.map((item) => item.identifier),
        ...model.services.map((item) => item.identifier),
        ...model.events.map((item) => item.identifier),
      ]),
    [model],
  );

  function toggle(partId: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(partId)) next.delete(partId);
      else next.add(partId);
      return next;
    });
  }

  return (
    <Modal
      open={open}
      title="从部件库导入"
      description="部件会追加到当前物模型，保存后生效；标识符冲突的部件不可选择。"
      width="max-w-[640px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={() => onImport(parts.filter((part) => selected.has(part.id)))}
            disabled={selected.size === 0}
          >
            导入 {selected.size} 个部件
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setKeyword(keywordInput.trim());
            }}
          >
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[220px] pl-8"
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                placeholder="搜索部件名称或标识符"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[120px]"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="部件类型"
          >
            <option value="">全部类型</option>
            <option value="property">属性</option>
            <option value="service">服务</option>
            <option value="event">事件</option>
          </select>
        </div>

        <div className="max-h-[340px] overflow-y-auto rounded-xs border border-mist-200">
          {isLoading ? (
            <div className="px-4 py-8 text-center text-[12px] text-slate-400">正在加载部件…</div>
          ) : parts.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-slate-400">
              部件库为空，可先在「资源库 → 部件库」从产品提取部件。
            </div>
          ) : (
            <ul className="divide-y divide-mist-100">
              {parts.map((part) => {
                const conflict = taken.has(part.identifier);
                return (
                  <li key={part.id}>
                    <label
                      className={
                        conflict
                          ? 'flex cursor-not-allowed items-center gap-3 px-3 py-2 opacity-50'
                          : 'flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-mist-50'
                      }
                    >
                      <input
                        type="checkbox"
                        className="accent-teal-600"
                        checked={selected.has(part.id)}
                        disabled={conflict}
                        onChange={() => toggle(part.id)}
                      />
                      <Badge tone={KIND_META[part.kind].tone}>{KIND_META[part.kind].label}</Badge>
                      <span className="text-[13px] text-ink-900">{part.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {part.identifier}
                      </span>
                      {conflict && (
                        <span className="ml-auto text-[11px] text-coral-600">标识符已存在</span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
