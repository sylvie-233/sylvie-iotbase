import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Braces, Library, Plus, Server, Trash2, Zap } from 'lucide-react';
import type {
  DataType,
  ThingEvent,
  ThingModel,
  ThingParam,
  ThingPart,
  ThingProperty,
  ThingService,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { usePermission } from '@/components/auth/AuthProvider';
import { ThingPartPickerModal } from './ThingPartPickerModal';

const dataTypes: Array<{ value: DataType; label: string }> = [
  { value: 'int', label: '整数' },
  { value: 'float', label: '单精度浮点' },
  { value: 'double', label: '双精度浮点' },
  { value: 'bool', label: '布尔' },
  { value: 'text', label: '文本' },
  { value: 'date', label: '时间' },
  { value: 'struct', label: '结构体' },
  { value: 'array', label: '数组' },
];

const identifierPattern = /^[a-zA-Z][a-zA-Z0-9_]*$/;

function validateIdentifier(identifier: string, taken: string[]): string | null {
  if (!identifierPattern.test(identifier)) return '标识符需以字母开头，仅含字母、数字与下划线';
  if (taken.includes(identifier)) return `标识符 ${identifier} 已存在`;
  return null;
}

function emptyParam(): ThingParam {
  return { identifier: '', name: '', dataType: 'double', required: false };
}

function paramError(param: ThingParam, params: ThingParam[], index: number): string | null {
  const identifier = param.identifier.trim();
  if (!identifier) return '标识符必填';
  if (!identifierPattern.test(identifier)) return '需以字母开头，仅含字母、数字与下划线';
  if (params.some((item, current) => current !== index && item.identifier.trim() === identifier)) {
    return '同一列表内标识符重复';
  }
  if (!param.name.trim()) return '名称必填';
  return null;
}

/** 参数标识符最终由服务端校验，这里提前拦截，避免整份物模型保存失败 */
function collectParamIssues(model: ThingModel): string[] {
  const issues: string[] = [];
  const check = (owner: string, params: ThingParam[]) => {
    params.forEach((param, index) => {
      const error = paramError(param, params, index);
      if (error) issues.push(`${owner} · 参数 ${index + 1}：${error}`);
    });
  };
  for (const service of model.services) {
    check(`服务 ${service.name || service.identifier || '未命名'}`, service.inputParams ?? []);
    check(`服务 ${service.name || service.identifier || '未命名'}`, service.outputParams ?? []);
  }
  for (const event of model.events) {
    check(`事件 ${event.name || event.identifier || '未命名'}`, event.outputParams ?? []);
  }
  return issues;
}

function ParamEditor({
  label,
  params,
  onChange,
}: {
  label: string;
  params: ThingParam[];
  onChange: (params: ThingParam[]) => void;
}) {
  function update(index: number, patch: Partial<ThingParam>) {
    onChange(params.map((item, current) => (current === index ? { ...item, ...patch } : item)));
  }
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="label mb-0">{label}</label>
        <button
          type="button"
          className="text-[12px] text-teal-700 hover:text-teal-600"
          onClick={() => onChange([...params, emptyParam()])}
        >
          + 添加参数
        </button>
      </div>
      {params.length === 0 ? (
        <div className="rounded-xs border border-dashed border-mist-200 px-3 py-2 text-[11px] text-slate-400">
          无参数
        </div>
      ) : (
        <div className="space-y-1.5">
          {params.map((param, index) => {
            const error = paramError(param, params, index);
            return (
              <div key={index} className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <input
                    className="input h-8 flex-1 font-mono text-[12px]"
                    placeholder="identifier"
                    value={param.identifier}
                    onChange={(event) => update(index, { identifier: event.target.value })}
                    aria-label={`参数 ${index + 1} 标识符`}
                    aria-invalid={Boolean(error)}
                  />
                  <input
                    className="input h-8 w-28 text-[12px]"
                    placeholder="名称"
                    value={param.name}
                    onChange={(event) => update(index, { name: event.target.value })}
                    aria-label={`参数 ${index + 1} 名称`}
                  />
                  <select
                    className="input h-8 w-32 text-[12px]"
                    value={param.dataType}
                    onChange={(event) =>
                      update(index, { dataType: event.target.value as DataType })
                    }
                    aria-label={`参数 ${index + 1} 数据类型`}
                  >
                    {dataTypes.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex shrink-0 items-center gap-1 text-[11px] text-slate-600">
                    <input
                      type="checkbox"
                      className="accent-teal-600"
                      checked={Boolean(param.required)}
                      onChange={(event) => update(index, { required: event.target.checked })}
                    />
                    必填
                  </label>
                  <button
                    type="button"
                    className="rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-coral-600"
                    onClick={() => onChange(params.filter((_, current) => current !== index))}
                    aria-label="删除参数"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {error && <p className="pl-1 text-[10.5px] text-coral-600">{error}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PropertyModal({
  open,
  initial,
  taken,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial: ThingProperty | null;
  taken: string[];
  onClose: () => void;
  onSubmit: (property: ThingProperty) => void;
}) {
  const [form, setForm] = useState<ThingProperty>({
    identifier: '',
    name: '',
    dataType: 'double',
    accessMode: 'r',
    specs: { unit: '' },
    description: '',
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      initial ?? {
        identifier: '',
        name: '',
        dataType: 'double',
        accessMode: 'r',
        specs: { unit: '' },
        description: '',
      },
    );
  }, [open, initial]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const message = validateIdentifier(form.identifier, taken);
    if (message) {
      setError(message);
      return;
    }
    onSubmit({ ...form, id: initial?.id });
  }

  return (
    <Modal
      open={open}
      title={initial ? '编辑属性' : '新增属性'}
      description="属性描述设备状态，如温度、开关量；读写模式决定平台是否可下发期望值。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" form="property-form" type="submit">
            确定
          </button>
        </>
      }
    >
      <form id="property-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">标识符</label>
            <input
              className="input font-mono"
              value={form.identifier}
              onChange={(event) => setForm({ ...form, identifier: event.target.value })}
              placeholder="temperature"
              required
            />
          </div>
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="温度"
              required
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">数据类型</label>
            <select
              className="input"
              value={form.dataType}
              onChange={(event) => setForm({ ...form, dataType: event.target.value as DataType })}
            >
              {dataTypes.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">读写模式</label>
            <select
              className="input"
              value={form.accessMode}
              onChange={(event) =>
                setForm({ ...form, accessMode: event.target.value as ThingProperty['accessMode'] })
              }
            >
              <option value="r">只读</option>
              <option value="rw">读写</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <div>
            <label className="label">单位</label>
            <input
              className="input"
              value={form.specs?.unit ?? ''}
              onChange={(event) =>
                setForm({ ...form, specs: { ...form.specs, unit: event.target.value } })
              }
              placeholder="℃"
            />
          </div>
          <div>
            <label className="label">最小值</label>
            <input
              className="input"
              type="number"
              value={form.specs?.min ?? ''}
              onChange={(event) =>
                setForm({
                  ...form,
                  specs: {
                    ...form.specs,
                    min: event.target.value === '' ? undefined : Number(event.target.value),
                  },
                })
              }
            />
          </div>
          <div>
            <label className="label">最大值</label>
            <input
              className="input"
              type="number"
              value={form.specs?.max ?? ''}
              onChange={(event) =>
                setForm({
                  ...form,
                  specs: {
                    ...form.specs,
                    max: event.target.value === '' ? undefined : Number(event.target.value),
                  },
                })
              }
            />
          </div>
          <div>
            <label className="label">步长</label>
            <input
              className="input"
              type="number"
              value={form.specs?.step ?? ''}
              onChange={(event) =>
                setForm({
                  ...form,
                  specs: {
                    ...form.specs,
                    step: event.target.value === '' ? undefined : Number(event.target.value),
                  },
                })
              }
            />
          </div>
        </div>
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description ?? ''}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填"
          />
        </div>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

function ServiceModal({
  open,
  initial,
  taken,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial: ThingService | null;
  taken: string[];
  onClose: () => void;
  onSubmit: (service: ThingService) => void;
}) {
  const [form, setForm] = useState<ThingService>({
    identifier: '',
    name: '',
    callType: 'sync',
    inputParams: [],
    outputParams: [],
    description: '',
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      initial ?? {
        identifier: '',
        name: '',
        callType: 'sync',
        inputParams: [],
        outputParams: [],
        description: '',
      },
    );
  }, [open, initial]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const message = validateIdentifier(form.identifier, taken);
    if (message) {
      setError(message);
      return;
    }
    onSubmit({ ...form, id: initial?.id });
  }

  return (
    <Modal
      open={open}
      title={initial ? '编辑服务' : '新增服务'}
      description="服务是平台可下发的指令，如重启、校准；入参在调用时由平台传入。"
      width="max-w-[620px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" form="service-form" type="submit">
            确定
          </button>
        </>
      }
    >
      <form id="service-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">标识符</label>
            <input
              className="input font-mono"
              value={form.identifier}
              onChange={(event) => setForm({ ...form, identifier: event.target.value })}
              placeholder="reboot"
              required
            />
          </div>
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="重启设备"
              required
            />
          </div>
          <div>
            <label className="label">调用方式</label>
            <select
              className="input"
              value={form.callType}
              onChange={(event) =>
                setForm({ ...form, callType: event.target.value as ThingService['callType'] })
              }
            >
              <option value="sync">同步</option>
              <option value="async">异步</option>
            </select>
          </div>
        </div>
        <ParamEditor
          label="输入参数"
          params={form.inputParams}
          onChange={(params) => setForm({ ...form, inputParams: params })}
        />
        <ParamEditor
          label="输出参数"
          params={form.outputParams}
          onChange={(params) => setForm({ ...form, outputParams: params })}
        />
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description ?? ''}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填"
          />
        </div>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

function EventModal({
  open,
  initial,
  taken,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial: ThingEvent | null;
  taken: string[];
  onClose: () => void;
  onSubmit: (event: ThingEvent) => void;
}) {
  const [form, setForm] = useState<ThingEvent>({
    identifier: '',
    name: '',
    eventLevel: 'info',
    outputParams: [],
    description: '',
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      initial ?? {
        identifier: '',
        name: '',
        eventLevel: 'info',
        outputParams: [],
        description: '',
      },
    );
  }, [open, initial]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const message = validateIdentifier(form.identifier, taken);
    if (message) {
      setError(message);
      return;
    }
    onSubmit({ ...form, id: initial?.id });
  }

  return (
    <Modal
      open={open}
      title={initial ? '编辑事件' : '新增事件'}
      description="事件由设备主动上报，如高温告警、故障码；级别用于告警分级。"
      width="max-w-[560px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" form="event-form" type="submit">
            确定
          </button>
        </>
      }
    >
      <form id="event-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">标识符</label>
            <input
              className="input font-mono"
              value={form.identifier}
              onChange={(event) => setForm({ ...form, identifier: event.target.value })}
              placeholder="high_temperature"
              required
            />
          </div>
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="高温告警"
              required
            />
          </div>
          <div>
            <label className="label">事件级别</label>
            <select
              className="input"
              value={form.eventLevel}
              onChange={(event) =>
                setForm({ ...form, eventLevel: event.target.value as ThingEvent['eventLevel'] })
              }
            >
              <option value="info">信息</option>
              <option value="warn">警告</option>
              <option value="error">错误</option>
            </select>
          </div>
        </div>
        <ParamEditor
          label="输出参数"
          params={form.outputParams}
          onChange={(params) => setForm({ ...form, outputParams: params })}
        />
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description ?? ''}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填"
          />
        </div>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function ThingModelEditor({
  productId,
  onSaved,
}: {
  productId: number;
  onSaved?: () => void;
}) {
  const canEdit = usePermission()('product:update');
  const { data, isLoading, error, mutate } = useSWR<ThingModel>(
    `/products/${productId}/thing-model`,
    fetcher,
  );
  const [draft, setDraft] = useState<ThingModel | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data && !dirty) setDraft(data);
  }, [data, dirty]);

  const model = draft ?? { properties: [], services: [], events: [] };

  // 刷新 / 关闭标签页时提示未保存的物模型修改
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const [propertyOpen, setPropertyOpen] = useState(false);
  const [propertyIndex, setPropertyIndex] = useState<number | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceIndex, setServiceIndex] = useState<number | null>(null);
  const [eventOpen, setEventOpen] = useState(false);
  const [eventIndex, setEventIndex] = useState<number | null>(null);
  const [partPickerOpen, setPartPickerOpen] = useState(false);

  function update(partial: Partial<ThingModel>) {
    setDraft({ ...model, ...partial });
    setDirty(true);
  }

  function takenIdentifiers(
    kind: 'property' | 'service' | 'event',
    index: number | null,
  ): string[] {
    const lists: string[][] = [
      model.properties.map((item) => item.identifier),
      model.services.map((item) => item.identifier),
      model.events.map((item) => item.identifier),
    ];
    const ownKindIndex = kind === 'property' ? 0 : kind === 'service' ? 1 : 2;
    if (index !== null) {
      lists[ownKindIndex] = lists[ownKindIndex]!.filter((_, current) => current !== index);
    }
    return lists.flat();
  }

  function handleImportParts(parts: ThingPart[]) {
    if (parts.length === 0) return;
    const properties = [...model.properties];
    const services = [...model.services];
    const events = [...model.events];
    const used = new Set<string>([
      ...properties.map((item) => item.identifier),
      ...services.map((item) => item.identifier),
      ...events.map((item) => item.identifier),
    ]);
    let added = 0;
    for (const part of parts) {
      if (used.has(part.identifier)) continue;
      if (part.kind === 'property') properties.push(part.definition as ThingProperty);
      else if (part.kind === 'service') services.push(part.definition as ThingService);
      else events.push(part.definition as ThingEvent);
      used.add(part.identifier);
      added += 1;
    }
    if (added === 0) {
      toast('所选部件与现有物模型标识符冲突', 'error');
      return;
    }
    update({ properties, services, events });
    setPartPickerOpen(false);
    toast(`已导入 ${added} 个部件，保存物模型后生效`);
  }

  async function handleSave() {
    const paramIssues = collectParamIssues(model);
    if (paramIssues.length > 0) {
      toast(
        `${paramIssues[0]}${paramIssues.length > 1 ? `（共 ${paramIssues.length} 处）` : ''}`,
        'error',
      );
      return;
    }
    setSaving(true);
    try {
      const saved = await apiRequest<ThingModel>(`/products/${productId}/thing-model`, {
        method: 'PUT',
        body: {
          properties: model.properties.map(({ id, ...rest }) => rest),
          services: model.services.map(({ id, ...rest }) => rest),
          events: model.events.map(({ id, ...rest }) => rest),
        },
      });
      // 先把最新数据写入 SWR 缓存再清 dirty，避免下面的 effect 用旧 data 覆盖刚保存的 draft
      await mutate(saved, { revalidate: false });
      setDraft(saved);
      setDirty(false);
      toast('物模型已保存');
      void mutate();
      onSaved?.();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (error && !draft) {
    // 加载失败时禁止进入编辑态：保存是全量替换，空模型保存会清空已有物模型
    return (
      <div className="panel flex flex-col items-center gap-2 px-4 py-10 text-center">
        <p className="text-[13px] text-coral-600">物模型加载失败：{error.message}</p>
        <button className="btn btn-ghost" onClick={() => void mutate()}>
          重试
        </button>
      </div>
    );
  }

  if (isLoading && !draft) {
    return (
      <div className="panel px-4 py-10 text-center text-[13px] text-slate-400">正在加载物模型…</div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-ink-900">物模型</h2>
          {dirty && <Badge tone="amber">有未保存的修改</Badge>}
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost" onClick={() => setPartPickerOpen(true)}>
              <Library size={14} />
              从部件库导入
            </button>
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={saving || !dirty || !draft}
            >
              {saving ? '保存中…' : '保存物模型'}
            </button>
          </div>
        )}
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="flex items-center gap-2">
            <Braces size={15} className="text-teal-600" />
            <span className="panel-title">属性</span>
            <span className="text-[11px] text-slate-400">{model.properties.length} 项</span>
          </div>
          {canEdit && (
            <button
              className="btn btn-ghost h-7"
              onClick={() => {
                setPropertyIndex(null);
                setPropertyOpen(true);
              }}
            >
              <Plus size={13} />
              添加属性
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>标识符</th>
                <th>名称</th>
                <th>数据类型</th>
                <th>读写</th>
                <th>单位</th>
                <th>范围</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {model.properties.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[12px] text-slate-400">
                    暂无属性，添加设备可上报的状态量。
                  </td>
                </tr>
              )}
              {model.properties.map((item, index) => (
                <tr key={`${item.identifier}-${index}`}>
                  <td className="font-mono text-[12px] text-ink-900">{item.identifier}</td>
                  <td className="text-[12px]">{item.name}</td>
                  <td className="text-[12px] text-slate-600">
                    {dataTypes.find((type) => type.value === item.dataType)?.label ?? item.dataType}
                  </td>
                  <td>
                    <Badge tone={item.accessMode === 'rw' ? 'teal' : 'slate'}>
                      {item.accessMode === 'rw' ? '读写' : '只读'}
                    </Badge>
                  </td>
                  <td className="text-[12px] text-slate-600">{item.specs?.unit || '—'}</td>
                  <td className="data-num text-[12px] text-slate-600">
                    {item.specs?.min !== undefined || item.specs?.max !== undefined
                      ? `${item.specs?.min ?? '−∞'} ~ ${item.specs?.max ?? '∞'}`
                      : '—'}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setPropertyIndex(index);
                              setPropertyOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                            onClick={() =>
                              update({
                                properties: model.properties.filter(
                                  (_, current) => current !== index,
                                ),
                              })
                            }
                          >
                            删除
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-mist-200 px-4 py-2 text-[11px] text-slate-400">
          属性上报 Topic：
          <span className="font-mono">
            iot/&#123;productKey&#125;/&#123;deviceId&#125;/thing/property/post
          </span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="flex items-center gap-2">
            <Zap size={15} className="text-teal-600" />
            <span className="panel-title">服务</span>
            <span className="text-[11px] text-slate-400">{model.services.length} 项</span>
          </div>
          {canEdit && (
            <button
              className="btn btn-ghost h-7"
              onClick={() => {
                setServiceIndex(null);
                setServiceOpen(true);
              }}
            >
              <Plus size={13} />
              添加服务
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>标识符</th>
                <th>名称</th>
                <th>调用方式</th>
                <th>入参</th>
                <th>出参</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {model.services.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[12px] text-slate-400">
                    暂无服务，添加平台可下发的控制指令。
                  </td>
                </tr>
              )}
              {model.services.map((item, index) => (
                <tr key={`${item.identifier}-${index}`}>
                  <td className="font-mono text-[12px] text-ink-900">{item.identifier}</td>
                  <td className="text-[12px]">{item.name}</td>
                  <td>
                    <Badge tone={item.callType === 'sync' ? 'teal' : 'slate'}>
                      {item.callType === 'sync' ? '同步' : '异步'}
                    </Badge>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{item.inputParams.length}</td>
                  <td className="data-num text-[12px] text-slate-600">
                    {item.outputParams.length}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setServiceIndex(index);
                              setServiceOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                            onClick={() =>
                              update({
                                services: model.services.filter((_, current) => current !== index),
                              })
                            }
                          >
                            删除
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="flex items-center gap-2">
            <Server size={15} className="text-teal-600" />
            <span className="panel-title">事件</span>
            <span className="text-[11px] text-slate-400">{model.events.length} 项</span>
          </div>
          {canEdit && (
            <button
              className="btn btn-ghost h-7"
              onClick={() => {
                setEventIndex(null);
                setEventOpen(true);
              }}
            >
              <Plus size={13} />
              添加事件
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>标识符</th>
                <th>名称</th>
                <th>级别</th>
                <th>参数</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {model.events.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[12px] text-slate-400">
                    暂无事件，添加设备主动上报的告警或信息。
                  </td>
                </tr>
              )}
              {model.events.map((item, index) => (
                <tr key={`${item.identifier}-${index}`}>
                  <td className="font-mono text-[12px] text-ink-900">{item.identifier}</td>
                  <td className="text-[12px]">{item.name}</td>
                  <td>
                    <Badge
                      tone={
                        item.eventLevel === 'error'
                          ? 'coral'
                          : item.eventLevel === 'warn'
                            ? 'amber'
                            : 'slate'
                      }
                    >
                      {item.eventLevel === 'error'
                        ? '错误'
                        : item.eventLevel === 'warn'
                          ? '警告'
                          : '信息'}
                    </Badge>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">
                    {item.outputParams.length}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setEventIndex(index);
                              setEventOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                            onClick={() =>
                              update({
                                events: model.events.filter((_, current) => current !== index),
                              })
                            }
                          >
                            删除
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <PropertyModal
        open={propertyOpen}
        initial={propertyIndex !== null ? (model.properties[propertyIndex] ?? null) : null}
        taken={takenIdentifiers('property', propertyIndex)}
        onClose={() => setPropertyOpen(false)}
        onSubmit={(property) => {
          const properties = [...model.properties];
          if (propertyIndex === null) properties.push(property);
          else properties[propertyIndex] = property;
          update({ properties });
          setPropertyOpen(false);
        }}
      />

      <ServiceModal
        open={serviceOpen}
        initial={serviceIndex !== null ? (model.services[serviceIndex] ?? null) : null}
        taken={takenIdentifiers('service', serviceIndex)}
        onClose={() => setServiceOpen(false)}
        onSubmit={(service) => {
          const services = [...model.services];
          if (serviceIndex === null) services.push(service);
          else services[serviceIndex] = service;
          update({ services });
          setServiceOpen(false);
        }}
      />

      <EventModal
        open={eventOpen}
        initial={eventIndex !== null ? (model.events[eventIndex] ?? null) : null}
        taken={takenIdentifiers('event', eventIndex)}
        onClose={() => setEventOpen(false)}
        onSubmit={(event) => {
          const events = [...model.events];
          if (eventIndex === null) events.push(event);
          else events[eventIndex] = event;
          update({ events });
          setEventOpen(false);
        }}
      />

      <ThingPartPickerModal
        open={partPickerOpen}
        model={model}
        onClose={() => setPartPickerOpen(false)}
        onImport={handleImportParts}
      />
    </div>
  );
}
