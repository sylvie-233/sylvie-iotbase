import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { Radio, Send, TerminalSquare } from 'lucide-react';
import type {
  CommandLogItem,
  DataType,
  DeviceItem,
  Paginated,
  ThingModel,
  ThingParam,
  ThingService,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { usePermission } from '@/components/auth/AuthProvider';
import { clsx } from 'clsx';

const statusMeta: Record<
  string,
  { label: string; tone: 'teal' | 'amber' | 'coral' | 'slate' | 'blue' }
> = {
  pending: { label: '等待下发', tone: 'slate' },
  sent: { label: '已下发', tone: 'blue' },
  success: { label: '成功', tone: 'teal' },
  failed: { label: '失败', tone: 'coral' },
  timeout: { label: '超时', tone: 'amber' },
};

function isNumeric(dataType: DataType): boolean {
  return dataType === 'int' || dataType === 'float' || dataType === 'double';
}

function parseParamValue(param: ThingParam, raw: string | boolean | undefined): unknown {
  if (param.dataType === 'bool') return Boolean(raw);
  if (isNumeric(param.dataType)) {
    if (raw === undefined || raw === '') {
      if (param.required) throw new Error(`请填写参数 ${param.name}`);
      return 0;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`参数 ${param.name} 需要合法数字`);
    return value;
  }
  if (param.dataType === 'struct' || param.dataType === 'array') {
    if ((raw === undefined || raw === '') && param.required) {
      throw new Error(`请填写参数 ${param.name}`);
    }
    try {
      return JSON.parse(String(raw ?? '{}'));
    } catch {
      throw new Error(`参数 ${param.name} 需要合法 JSON`);
    }
  }
  if (param.required && (raw === undefined || raw === '')) {
    throw new Error(`请填写参数 ${param.name}`);
  }
  return String(raw ?? '');
}

function ParamInput({
  param,
  value,
  onChange,
}: {
  param: ThingParam;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
}) {
  if (param.dataType === 'bool') {
    return (
      <label className="flex items-center gap-2 text-[12px] text-slate-600">
        <input
          type="checkbox"
          className="accent-teal-600"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        开启
      </label>
    );
  }
  if (param.dataType === 'struct' || param.dataType === 'array') {
    return (
      <textarea
        className="input h-[52px] resize-y py-1.5 font-mono text-[11px]"
        value={String(value ?? '')}
        onChange={(event) => onChange(event.target.value)}
        placeholder='{"key": "value"}'
      />
    );
  }
  return (
    <input
      className="input h-8"
      type={isNumeric(param.dataType) ? 'number' : 'text'}
      value={String(value ?? '')}
      onChange={(event) => onChange(event.target.value)}
      placeholder={param.required ? '必填' : '选填'}
    />
  );
}

export function CommandPanel({ device }: { device: DeviceItem }) {
  const canCommand = usePermission()('device:command');
  const online = device.status === 'online';
  const {
    data: model,
    error: modelError,
    mutate: mutateModel,
  } = useSWR<ThingModel>(`/products/${device.productId}/thing-model`, fetcher);
  const {
    data: logs,
    error: logsError,
    mutate: mutateLogs,
  } = useSWR<Paginated<CommandLogItem>>(`/devices/${device.id}/commands?pageSize=15`, fetcher, {
    refreshInterval: 15_000,
    revalidateOnFocus: false,
  });

  const [tab, setTab] = useState<'service' | 'property'>('service');
  const [serviceId, setServiceId] = useState('');
  const [serviceValues, setServiceValues] = useState<Record<string, string | boolean>>({});
  const [propertyId, setPropertyId] = useState('');
  const [propertyValue, setPropertyValue] = useState('');
  const [sending, setSending] = useState(false);

  const services = model?.services ?? [];
  const writableProperties = useMemo(
    () => (model?.properties ?? []).filter((item) => item.accessMode === 'rw'),
    [model],
  );

  const selectedService: ThingService | undefined = services.find(
    (item) => item.identifier === serviceId,
  );
  const selectedProperty = writableProperties.find((item) => item.identifier === propertyId);

  useEffect(() => {
    if (!serviceId && services.length > 0) setServiceId(services[0]!.identifier);
  }, [services, serviceId]);

  useEffect(() => {
    if (!propertyId && writableProperties.length > 0) {
      setPropertyId(writableProperties[0]!.identifier);
    }
  }, [writableProperties, propertyId]);

  useEffect(() => {
    setServiceValues({});
  }, [serviceId]);

  async function sendService() {
    if (!selectedService) return;
    setSending(true);
    try {
      const params: Record<string, unknown> = {};
      for (const param of selectedService.inputParams) {
        params[param.identifier] = parseParamValue(param, serviceValues[param.identifier]);
      }
      await apiRequest(`/devices/${device.id}/commands/service`, {
        method: 'POST',
        body: { serviceId: selectedService.identifier, params },
      });
      toast('指令已下发，等待设备应答', 'info');
      void mutateLogs();
    } catch (error) {
      toast(
        error instanceof ApiError || error instanceof Error ? error.message : '下发失败',
        'error',
      );
    } finally {
      setSending(false);
    }
  }

  async function sendProperty() {
    if (!selectedProperty) return;
    if (propertyValue === '') {
      toast('请输入属性值', 'error');
      return;
    }
    setSending(true);
    try {
      let value: unknown = propertyValue;
      if (isNumeric(selectedProperty.dataType)) value = Number(propertyValue);
      else if (selectedProperty.dataType === 'bool') value = propertyValue === 'true';
      const result = await apiRequest<{ command: CommandLogItem | null }>(
        `/devices/${device.id}/commands/property-set`,
        { method: 'POST', body: { params: { [selectedProperty.identifier]: value } } },
      );
      toast(result.command ? '属性设置已下发' : '设备离线，期望值已保存', 'info');
      void mutateLogs();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '下发失败', 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div className="panel-title">指令调试</div>
        <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Radio size={12} className={online ? 'text-teal-500' : 'text-slate-300'} />
          {online ? '设备在线，可实时下发' : '设备离线，仅可保存期望值'}
        </span>
      </div>

      <div className="flex items-center gap-1 border-b border-mist-200 px-4 py-2">
        {[
          { key: 'service' as const, label: '服务调用' },
          { key: 'property' as const, label: '属性设置' },
        ].map((item) => (
          <button
            key={item.key}
            className={clsx(
              'rounded-xs px-2.5 py-1.5 text-[12px] transition-colors',
              tab === item.key ? 'bg-ink-900 text-white' : 'text-slate-600 hover:bg-mist-50',
            )}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 px-4 py-3">
        {modelError ? (
          <div className="flex items-center justify-between gap-3 rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            <span>物模型加载失败：{modelError.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutateModel()}>
              重试
            </button>
          </div>
        ) : tab === 'service' ? (
          services.length === 0 ? (
            <div className="rounded-xs border border-dashed border-mist-200 px-3 py-4 text-center text-[12px] text-slate-400">
              物模型尚未定义服务，请先在产品物模型中添加。
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="label">服务</label>
                  <select
                    className="input h-8"
                    value={serviceId}
                    onChange={(event) => setServiceId(event.target.value)}
                  >
                    {services.map((service) => (
                      <option key={service.identifier} value={service.identifier}>
                        {service.name}（{service.identifier}）
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end justify-end">
                  <button
                    className="btn btn-primary h-8"
                    disabled={!canCommand || !online || sending}
                    onClick={sendService}
                  >
                    <Send size={13} />
                    {sending ? '下发中…' : '下发服务调用'}
                  </button>
                </div>
              </div>

              {selectedService && selectedService.inputParams.length > 0 && (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {selectedService.inputParams.map((param) => (
                    <div key={param.identifier}>
                      <label className="label">
                        {param.name}
                        {param.required && <span className="ml-0.5 text-coral-500">*</span>}
                        <span className="ml-1 font-mono text-[10px] text-slate-400">
                          {param.identifier}
                        </span>
                      </label>
                      <ParamInput
                        param={param}
                        value={serviceValues[param.identifier]}
                        onChange={(value) =>
                          setServiceValues((previous) => ({
                            ...previous,
                            [param.identifier]: value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
              {selectedService && selectedService.description && (
                <p className="text-[11px] text-slate-400">{selectedService.description}</p>
              )}
            </>
          )
        ) : writableProperties.length === 0 ? (
          <div className="rounded-xs border border-dashed border-mist-200 px-3 py-4 text-center text-[12px] text-slate-400">
            物模型中没有可写（读写模式）属性。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="label">属性</label>
              <select
                className="input h-8"
                value={propertyId}
                onChange={(event) => {
                  setPropertyId(event.target.value);
                  setPropertyValue('');
                }}
              >
                {writableProperties.map((property) => (
                  <option key={property.identifier} value={property.identifier}>
                    {property.name}（{property.identifier}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">
                目标值
                {selectedProperty?.specs?.unit ? `（${selectedProperty.specs.unit}）` : ''}
              </label>
              {selectedProperty?.dataType === 'bool' ? (
                <select
                  className="input h-8"
                  value={propertyValue}
                  onChange={(event) => setPropertyValue(event.target.value)}
                >
                  <option value="">请选择</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input
                  className="input h-8"
                  type={
                    selectedProperty && isNumeric(selectedProperty.dataType) ? 'number' : 'text'
                  }
                  value={propertyValue}
                  onChange={(event) => setPropertyValue(event.target.value)}
                  placeholder="输入目标值"
                />
              )}
            </div>
            <div className="md:col-span-2 flex items-center justify-between">
              <p className="text-[11px] text-slate-400">
                设置值会合并进影子期望值，设备在线时立即下发 property/set。
              </p>
              <button
                className="btn btn-primary h-8"
                // 设备离线时后端仍会保存影子期望值，因此属性设置不要求在线
                disabled={!canCommand || sending}
                onClick={sendProperty}
              >
                <Send size={13} />
                {sending ? '下发中…' : '下发属性设置'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-mist-200">
        <div className="flex items-center gap-2 px-4 py-2.5">
          <TerminalSquare size={13} className="text-slate-400" />
          <span className="text-[12px] font-medium text-ink-900">下发记录</span>
          <span className="text-[11px] text-slate-400">最近 15 条 · 实时更新 · 15 秒兜底</span>
        </div>
        <div className="max-h-[300px] overflow-y-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th>标识</th>
                <th>状态</th>
                <th>应答 / 错误</th>
              </tr>
            </thead>
            <tbody>
              {logsError && (
                <tr>
                  <td colSpan={5}>
                    <div className="flex items-center justify-center gap-3 py-6 text-[12px] text-coral-600">
                      指令记录加载失败：{logsError.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutateLogs()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!logsError && (logs?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={<TerminalSquare size={16} />}
                      title="暂无指令记录"
                      description="下发服务调用或属性设置后，指令状态会实时更新。"
                    />
                  </td>
                </tr>
              )}
              {logs?.list.map((item) => (
                <tr key={item.id}>
                  <td className="data-num whitespace-nowrap text-[11px] text-slate-600">
                    {item.createdAt}
                  </td>
                  <td className="text-[12px] text-slate-600">
                    {item.commandType === 'service' ? '服务' : '属性'}
                  </td>
                  <td className="font-mono text-[11px] text-ink-900">{item.identifier}</td>
                  <td>
                    <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                      {statusMeta[item.status]?.label ?? item.status}
                    </Badge>
                  </td>
                  <td className="max-w-[260px] truncate text-[11px] text-slate-500">
                    {item.error ??
                      (item.result === null || item.result === undefined
                        ? '—'
                        : JSON.stringify(item.result))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
