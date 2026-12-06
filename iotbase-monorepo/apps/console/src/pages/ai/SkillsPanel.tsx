import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { AiSkillInput, AiSkillItem, AiToolInfo } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

const RISK_TONE = {
  read: 'teal' as const,
  write: 'amber' as const,
  danger: 'coral' as const,
};

interface SkillForm {
  name: string;
  category: string;
  description: string;
  prompt: string;
  toolKeys: string[];
  enabled: boolean;
}

function emptyForm(): SkillForm {
  return {
    name: '',
    category: '',
    description: '',
    prompt: '',
    toolKeys: [],
    enabled: true,
  };
}

function SkillModal({
  open,
  skill,
  tools,
  onClose,
  onSaved,
}: {
  open: boolean;
  skill: AiSkillItem | null;
  tools: AiToolInfo[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<SkillForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      skill
        ? {
            name: skill.name,
            category: skill.category ?? '',
            description: skill.description ?? '',
            prompt: skill.prompt,
            toolKeys: skill.toolKeys,
            enabled: skill.enabled,
          }
        : emptyForm(),
    );
  }, [open, skill]);

  function toggleTool(key: string): void {
    setForm((current) => ({
      ...current,
      toolKeys: current.toolKeys.includes(key)
        ? current.toolKeys.filter((item) => item !== key)
        : [...current.toolKeys, key],
    }));
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const body: AiSkillInput = {
        name: form.name.trim(),
        category: form.category.trim() || null,
        description: form.description.trim() || null,
        prompt: form.prompt.trim(),
        toolKeys: form.toolKeys,
        enabled: form.enabled,
      };
      if (skill) {
        await apiRequest(`/ai/skills/${skill.id}`, { method: 'PUT', body });
        toast('Skill 已更新');
      } else {
        await apiRequest('/ai/skills', { method: 'POST', body });
        toast('Skill 已创建');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={skill ? `编辑 Skill · ${skill.name}` : '新建 Skill'}
      description="Skill = 可复用的提示词 + 工具集；Agent 可以组合多个 Skill。高风险工具仍需人工确认。"
      width="max-w-[720px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="ai-skill-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="ai-skill-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：设备巡检"
              required
            />
          </div>
          <div>
            <label className="label">分类</label>
            <input
              className="input"
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
              placeholder="如：运维 / 告警 / 控制"
            />
          </div>
        </div>
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填，说明 Skill 的用途"
          />
        </div>
        <div>
          <label className="label">提示词（会追加到 Agent 系统提示词）</label>
          <textarea
            className="input h-[120px] resize-y py-2 text-[12px]"
            value={form.prompt}
            onChange={(event) => setForm({ ...form, prompt: event.target.value })}
            placeholder="描述执行步骤、输出格式与注意事项…"
            required
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label mb-0">Skill 可用工具</label>
            <button
              type="button"
              className="text-[11px] text-teal-700 hover:text-teal-600"
              onClick={() =>
                setForm((current) => ({
                  ...current,
                  toolKeys: tools.map((tool) => tool.key),
                }))
              }
            >
              全选
            </button>
          </div>
          <div className="max-h-[190px] overflow-y-auto rounded-xs border border-mist-200">
            {tools.map((tool) => (
              <label
                key={tool.key}
                className="flex cursor-pointer items-start gap-2 border-b border-mist-100 px-3 py-2 last:border-0 hover:bg-mist-50"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-teal-600"
                  checked={form.toolKeys.includes(tool.key)}
                  onChange={() => toggleTool(tool.key)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] text-ink-900">{tool.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">{tool.key}</span>
                    <Badge tone={RISK_TONE[tool.risk]}>{tool.risk}</Badge>
                  </div>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                    {tool.description}
                  </p>
                </div>
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-slate-600">
          <input
            type="checkbox"
            className="accent-teal-600"
            checked={form.enabled}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
          />
          启用该 Skill
        </label>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function SkillsPanel() {
  const { data, isLoading, error, mutate } = useSWR<AiSkillItem[]>('/ai/skills', fetcher);
  const { data: tools } = useSWR<AiToolInfo[]>('/ai/tools', fetcher);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AiSkillItem | null>(null);
  const [deleting, setDeleting] = useState<AiSkillItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/skills/${deleting.id}`, { method: 'DELETE' });
      toast('Skill 已删除');
      setDeleting(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-500">
          Skill 是可复用的提示词 + 工具组合；Agent 选择多个 Skill 后会自动合并提示词与工具集。
        </p>
        <button
          className="btn btn-primary h-8"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus size={14} />
          新建 Skill
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          Skill 加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">
          正在加载 Skill…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Sparkles size={16} />}
            title="还没有 Skill"
            description="把常用操作流程整理为 Skill，例如设备巡检、告警分析、设备控制。"
            action={
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditing(null);
                  setOpen(true);
                }}
              >
                <Plus size={14} />
                新建 Skill
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data!.map((skill) => (
            <div key={skill.id} className="panel flex flex-col p-4">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-amber-100/50 text-amber-600">
                  <Sparkles size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink-900">
                      {skill.name}
                    </span>
                    {skill.category && <Badge tone="blue">{skill.category}</Badge>}
                    {!skill.enabled && <Badge tone="slate">停用</Badge>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">
                    {skill.description || skill.prompt.slice(0, 80)}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1">
                {skill.toolKeys.slice(0, 4).map((key) => (
                  <span
                    key={key}
                    className="rounded-[2px] border border-mist-200 bg-mist-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500"
                  >
                    {key}
                  </span>
                ))}
                {skill.toolKeys.length > 4 && (
                  <Badge tone="slate">+{skill.toolKeys.length - 4}</Badge>
                )}
              </div>
              <div className="mt-auto flex items-center justify-end gap-1 border-t border-mist-100 pt-2">
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                  onClick={() => {
                    setEditing(skill);
                    setOpen(true);
                  }}
                >
                  <Pencil size={12} className="mr-1 inline" />
                  编辑
                </button>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={() => setDeleting(skill)}
                  aria-label="删除 Skill"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <SkillModal
        open={open}
        skill={editing}
        tools={tools ?? []}
        onClose={() => setOpen(false)}
        onSaved={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除 Skill"
        description={`确认删除「${deleting?.name ?? ''}」？Agent 引用的 Skill 会自动失效。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
