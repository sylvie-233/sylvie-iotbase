import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Bot, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  AiAgentInput,
  AiAgentItem,
  AiKnowledgeBaseItem,
  AiMcpServerItem,
  AiModelItem,
  AiSkillItem,
  AiToolInfo,
} from '@iotbase/types';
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

interface AgentForm {
  name: string;
  description: string;
  systemPrompt: string;
  modelId: string;
  toolKeys: string[];
  skillIds: number[];
  mcpServerIds: number[];
  knowledgeBaseId: string;
  enabled: boolean;
}

function emptyForm(models: AiModelItem[]): AgentForm {
  return {
    name: '',
    description: '',
    systemPrompt:
      '你是 IoTBase 物联网平台助手。帮助用户查询设备、遥测、告警，并在用户确认后执行设备指令或创建规则。回答简洁准确，不编造数据。',
    modelId: String(models.find((model) => model.isDefault)?.id ?? models[0]?.id ?? ''),
    toolKeys: [],
    skillIds: [],
    mcpServerIds: [],
    knowledgeBaseId: '',
    enabled: true,
  };
}

function AgentModal({
  open,
  agent,
  models,
  tools,
  skills,
  bases,
  mcpServers,
  onClose,
  onSaved,
}: {
  open: boolean;
  agent: AiAgentItem | null;
  models: AiModelItem[];
  tools: AiToolInfo[];
  skills: AiSkillItem[];
  bases: AiKnowledgeBaseItem[];
  mcpServers: AiMcpServerItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<AgentForm>(() => emptyForm(models));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      agent
        ? {
            name: agent.name,
            description: agent.description ?? '',
            systemPrompt: agent.systemPrompt,
            modelId: String(agent.modelId),
            toolKeys: agent.toolKeys,
            skillIds: agent.skillIds,
            mcpServerIds: agent.mcpServerIds,
            knowledgeBaseId: agent.knowledgeBaseId ? String(agent.knowledgeBaseId) : '',
            enabled: agent.enabled,
          }
        : emptyForm(models),
    );
  }, [open, agent, models]);

  function toggleTool(key: string): void {
    setForm((current) => ({
      ...current,
      toolKeys: current.toolKeys.includes(key)
        ? current.toolKeys.filter((item) => item !== key)
        : [...current.toolKeys, key],
    }));
  }

  function toggleSkill(id: number): void {
    setForm((current) => ({
      ...current,
      skillIds: current.skillIds.includes(id)
        ? current.skillIds.filter((item) => item !== id)
        : [...current.skillIds, id],
    }));
  }

  function toggleMcp(id: number): void {
    setForm((current) => ({
      ...current,
      mcpServerIds: current.mcpServerIds.includes(id)
        ? current.mcpServerIds.filter((item) => item !== id)
        : [...current.mcpServerIds, id],
    }));
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const body: AiAgentInput = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        systemPrompt: form.systemPrompt.trim(),
        modelId: Number(form.modelId),
        toolKeys: form.toolKeys,
        skillIds: form.skillIds,
        mcpServerIds: form.mcpServerIds,
        knowledgeBaseId: form.knowledgeBaseId ? Number(form.knowledgeBaseId) : null,
        enabled: form.enabled,
      };
      if (agent) {
        await apiRequest(`/ai/agents/${agent.id}`, { method: 'PUT', body });
        toast('Agent 已更新');
      } else {
        await apiRequest('/ai/agents', { method: 'POST', body });
        toast('Agent 已创建');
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
      title={agent ? `编辑 Agent · ${agent.name}` : '新建 Agent'}
      description="Agent 决定模型、系统提示词、可用工具、MCP 服务器与知识库。"
      width="max-w-[760px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="ai-agent-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="ai-agent-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：运维助手"
              required
            />
          </div>
          <div>
            <label className="label">模型</label>
            <select
              className="input"
              value={form.modelId}
              onChange={(event) => setForm({ ...form, modelId: event.target.value })}
              required
            >
              {models.length === 0 && <option value="">请先配置模型</option>}
              {models
                .filter((model) => model.enabled)
                .map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}（{model.model}）
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填，用于说明 Agent 的职责"
          />
        </div>
        <div>
          <label className="label">系统提示词</label>
          <textarea
            className="input h-[110px] resize-y py-2 text-[12px]"
            value={form.systemPrompt}
            onChange={(event) => setForm({ ...form, systemPrompt: event.target.value })}
            placeholder="定义 Agent 的角色、语气与边界"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">知识库</label>
            <select
              className="input"
              value={form.knowledgeBaseId}
              onChange={(event) => setForm({ ...form, knowledgeBaseId: event.target.value })}
            >
              <option value="">不启用</option>
              {bases.map((base) => (
                <option key={base.id} value={base.id}>
                  {base.name}（{base.chunkCount} 块）
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 text-[12px] text-slate-600">
              <input
                type="checkbox"
                className="accent-teal-600"
                checked={form.enabled}
                onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
              />
              启用 Agent
            </label>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label mb-0">可用内置工具</label>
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

        {skills.length > 0 && (
          <div>
            <label className="label">引用的 Skill（提示词与工具集自动合并）</label>
            <div className="rounded-xs border border-mist-200">
              {skills.map((skill) => (
                <label
                  key={skill.id}
                  className="flex cursor-pointer items-start gap-2 border-b border-mist-100 px-3 py-2 last:border-0 hover:bg-mist-50"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-teal-600"
                    checked={form.skillIds.includes(skill.id)}
                    onChange={() => toggleSkill(skill.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] text-ink-900">{skill.name}</span>
                      {skill.category && <Badge tone="blue">{skill.category}</Badge>}
                      {!skill.enabled && <Badge tone="slate">停用</Badge>}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                      {skill.description || skill.prompt.slice(0, 80)}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {mcpServers.length > 0 && (
          <div>
            <label className="label">MCP 服务器（其工具默认需要人工确认）</label>
            <div className="rounded-xs border border-mist-200">
              {mcpServers.map((server) => (
                <label
                  key={server.id}
                  className="flex cursor-pointer items-center gap-2 border-b border-mist-100 px-3 py-2 last:border-0 hover:bg-mist-50"
                >
                  <input
                    type="checkbox"
                    className="accent-teal-600"
                    checked={form.mcpServerIds.includes(server.id)}
                    onChange={() => toggleMcp(server.id)}
                  />
                  <span className="text-[12px] text-ink-900">{server.name}</span>
                  <span className="truncate font-mono text-[10.5px] text-slate-400">
                    {server.transport} · {server.url}
                  </span>
                  {!server.enabled && <Badge tone="slate">停用</Badge>}
                </label>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function AgentsPanel() {
  const { data, isLoading, error, mutate } = useSWR<AiAgentItem[]>('/ai/agents', fetcher);
  const { data: models } = useSWR<AiModelItem[]>('/ai/models', fetcher);
  const { data: tools } = useSWR<AiToolInfo[]>('/ai/tools', fetcher);
  const { data: skills } = useSWR<AiSkillItem[]>('/ai/skills', fetcher);
  const { data: bases } = useSWR<AiKnowledgeBaseItem[]>('/ai/knowledge-bases', fetcher);
  const { data: mcpServers } = useSWR<AiMcpServerItem[]>('/ai/mcp-servers', fetcher);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AiAgentItem | null>(null);
  const [deleting, setDeleting] = useState<AiAgentItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/agents/${deleting.id}`, { method: 'DELETE' });
      toast('Agent 已删除');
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
          为不同场景配置 Agent：模型、提示词、工具集、知识库与 MCP 服务器。
        </p>
        <button
          className="btn btn-primary h-8"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
          disabled={(models?.length ?? 0) === 0}
        >
          <Plus size={14} />
          新建 Agent
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          Agent 加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">
          正在加载 Agent…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Bot size={16} />}
            title="还没有 Agent"
            description={
              (models?.length ?? 0) === 0
                ? '请先在「模型」标签页配置模型，再创建 Agent。'
                : '创建 Agent 并选择可用工具，对话时会按 Agent 配置执行。'
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data!.map((agent) => (
            <div key={agent.id} className="panel flex flex-col p-4">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-800 text-white">
                  <Bot size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink-900">
                      {agent.name}
                    </span>
                    {!agent.enabled && <Badge tone="slate">停用</Badge>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">
                    {agent.description || agent.systemPrompt.slice(0, 80)}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10.5px]">
                <Badge tone="blue">{agent.modelName ?? `模型 #${agent.modelId}`}</Badge>
                <Badge tone="slate">{agent.toolKeys.length} 个工具</Badge>
                {agent.skillIds.length > 0 && (
                  <Badge tone="amber">{agent.skillIds.length} 个 Skill</Badge>
                )}
                {agent.knowledgeBaseName && <Badge tone="teal">{agent.knowledgeBaseName}</Badge>}
                {agent.mcpServerIds.length > 0 && (
                  <Badge tone="amber">{agent.mcpServerIds.length} 个 MCP</Badge>
                )}
              </div>
              <div className="mt-auto flex items-center justify-end gap-1 border-t border-mist-100 pt-2">
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                  onClick={() => {
                    setEditing(agent);
                    setOpen(true);
                  }}
                >
                  <Pencil size={12} className="mr-1 inline" />
                  编辑
                </button>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={() => setDeleting(agent)}
                  aria-label="删除 Agent"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <AgentModal
        open={open}
        agent={editing}
        models={models ?? []}
        tools={tools ?? []}
        skills={skills ?? []}
        bases={bases ?? []}
        mcpServers={mcpServers ?? []}
        onClose={() => setOpen(false)}
        onSaved={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除 Agent"
        description={`确认删除「${deleting?.name ?? ''}」？历史对话会保留。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
