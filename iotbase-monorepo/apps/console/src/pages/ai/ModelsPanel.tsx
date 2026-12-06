import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Cpu, Pencil, Plus, Server, Trash2 } from 'lucide-react';
import type { AiModelInput, AiModelItem, AiProvider } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

const PROVIDERS: Array<{ value: AiProvider; label: string; baseUrl: string; model: string }> = [
  {
    value: 'deepseek',
    label: 'DeepSeek（OpenAI 兼容）',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    value: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  { value: 'custom', label: '自定义 OpenAI 兼容网关', baseUrl: '', model: '' },
];

interface ModelForm {
  name: string;
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: string;
  maxTokens: string;
  enabled: boolean;
  isDefault: boolean;
}

function emptyForm(): ModelForm {
  return {
    name: '',
    provider: 'deepseek',
    baseUrl: PROVIDERS[0]!.baseUrl,
    model: PROVIDERS[0]!.model,
    apiKey: '',
    temperature: '0.3',
    maxTokens: '1024',
    enabled: true,
    isDefault: false,
  };
}

function ModelModal({
  open,
  model,
  onClose,
  onSaved,
}: {
  open: boolean;
  model: AiModelItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ModelForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      model
        ? {
            name: model.name,
            provider: model.provider,
            baseUrl: model.baseUrl,
            model: model.model,
            apiKey: '',
            temperature: String(model.temperature),
            maxTokens: String(model.maxTokens),
            enabled: model.enabled,
            isDefault: model.isDefault,
          }
        : emptyForm(),
    );
  }, [open, model]);

  function changeProvider(provider: AiProvider): void {
    const preset = PROVIDERS.find((item) => item.value === provider)!;
    // 切换供应商时始终使用该供应商的默认地址与模型，避免把新 Key 发往旧供应商
    setForm((current) => ({
      ...current,
      provider,
      baseUrl: preset.baseUrl,
      model: preset.model,
    }));
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const body: AiModelInput = {
        name: form.name.trim(),
        provider: form.provider,
        baseUrl: form.baseUrl.trim(),
        model: form.model.trim(),
        apiKey: form.apiKey.trim() || undefined,
        temperature: Number(form.temperature),
        maxTokens: Number(form.maxTokens),
        enabled: form.enabled,
        isDefault: form.isDefault,
      };
      if (model) {
        await apiRequest(`/ai/models/${model.id}`, { method: 'PUT', body });
        toast('模型已更新');
      } else {
        await apiRequest('/ai/models', { method: 'POST', body });
        toast('模型已创建');
      }
      onSaved();
      onClose();
    } catch (error) {
      setError(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={model ? `编辑模型 · ${model.name}` : '新增 AI 模型'}
      description="支持 DeepSeek、OpenAI 与任意 OpenAI 兼容网关；API Key 使用 AES-256-GCM 加密保存。"
      width="max-w-[560px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="ai-model-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="ai-model-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：DeepSeek Chat"
              required
            />
          </div>
          <div>
            <label className="label">供应商</label>
            <select
              className="input"
              value={form.provider}
              onChange={(event) => changeProvider(event.target.value as AiProvider)}
            >
              {PROVIDERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label">Base URL</label>
          <input
            className="input font-mono text-[12px]"
            value={form.baseUrl}
            onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
            placeholder="https://api.deepseek.com/v1"
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">模型名称</label>
            <input
              className="input font-mono text-[12px]"
              value={form.model}
              onChange={(event) => setForm({ ...form, model: event.target.value })}
              placeholder="deepseek-chat"
              required
            />
          </div>
          <div>
            <label className="label">API Key</label>
            <input
              className="input font-mono text-[12px]"
              type="password"
              value={form.apiKey}
              onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
              placeholder={
                model?.apiKeyMasked ? `已保存 ${model.apiKeyMasked}，留空不修改` : 'sk-...'
              }
              required={!model}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Temperature（0-2）</label>
            <input
              className="input"
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={form.temperature}
              onChange={(event) => setForm({ ...form, temperature: event.target.value })}
            />
          </div>
          <div>
            <label className="label">Max Tokens</label>
            <input
              className="input"
              type="number"
              min={64}
              max={8192}
              value={form.maxTokens}
              onChange={(event) => setForm({ ...form, maxTokens: event.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-slate-600">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-teal-600"
              checked={form.enabled}
              onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
            />
            启用
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-teal-600"
              checked={form.isDefault}
              onChange={(event) => setForm({ ...form, isDefault: event.target.checked })}
            />
            设为默认模型
          </label>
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

export function ModelsPanel() {
  const { data, isLoading, error, mutate } = useSWR<AiModelItem[]>('/ai/models', fetcher);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AiModelItem | null>(null);
  const [deleting, setDeleting] = useState<AiModelItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/models/${deleting.id}`, { method: 'DELETE' });
      toast('模型已删除');
      setDeleting(null);
      void mutate();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-500">
          模型密钥加密保存，接口只返回脱敏值；可配置多个供应商并指定默认模型。
        </p>
        <button
          className="btn btn-primary h-8"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus size={14} />
          新增模型
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          模型加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">正在加载模型…</div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Cpu size={16} />}
            title="还没有 AI 模型"
            description="添加 DeepSeek / OpenAI 或自定义 OpenAI 兼容网关后即可开始对话。"
            action={
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditing(null);
                  setOpen(true);
                }}
              >
                <Plus size={14} />
                新增模型
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data!.map((model) => (
            <div key={model.id} className="panel flex flex-col p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-mist-200 bg-mist-50 text-teal-600">
                  <Server size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink-900">
                      {model.name}
                    </span>
                    {model.isDefault && <Badge tone="teal">默认</Badge>}
                    {!model.enabled && <Badge tone="slate">停用</Badge>}
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
                    {model.model}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-400">
                    {model.baseUrl}
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1 text-[10.5px] text-slate-500">
                <span>Temp {model.temperature}</span>
                <span>Max {model.maxTokens}</span>
                <span className="truncate">Key {model.apiKeyMasked ?? '—'}</span>
              </div>
              <div className="mt-auto flex items-center justify-end gap-1 border-t border-mist-100 pt-2">
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                  onClick={() => {
                    setEditing(model);
                    setOpen(true);
                  }}
                >
                  <Pencil size={12} className="mr-1 inline" />
                  编辑
                </button>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={() => setDeleting(model)}
                  aria-label="删除模型"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ModelModal
        open={open}
        model={editing}
        onClose={() => setOpen(false)}
        onSaved={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除模型"
        description={`确认删除「${deleting?.name ?? ''}」？仍被 Agent 引用时无法删除。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
