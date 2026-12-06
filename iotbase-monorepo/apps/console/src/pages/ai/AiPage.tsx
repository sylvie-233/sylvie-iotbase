import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import type {
  AiAgentItem,
  AiKnowledgeBaseItem,
  AiMcpServerItem,
  AiModelItem,
  AiSkillItem,
} from '@iotbase/types';
import {
  Bot,
  BookOpen,
  Cpu,
  MessageCircle,
  Plug,
  ScrollText,
  ShieldAlert,
  Wand2,
} from 'lucide-react';
import { usePermission } from '@/components/auth/AuthProvider';
import { fetcher } from '@/lib/api';
import { clsx } from 'clsx';
import { ChatPanel } from './ChatPanel';
import { ModelsPanel } from './ModelsPanel';
import { AgentsPanel } from './AgentsPanel';
import { KnowledgePanel } from './KnowledgePanel';
import { McpPanel } from './McpPanel';
import { SkillsPanel } from './SkillsPanel';
import { OpenMcpPanel } from './OpenMcpPanel';
import { AuditPanel } from './AuditPanel';

/** 仅有 ai:view 的用户：展示只读能力概览，不暴露编辑入口 */
function AiReadOnlyOverview() {
  const { data: models, error } = useSWR<AiModelItem[]>('/ai/models', fetcher);
  const { data: agents } = useSWR<AiAgentItem[]>('/ai/agents', fetcher);
  const { data: skills } = useSWR<AiSkillItem[]>('/ai/skills', fetcher);
  const { data: bases } = useSWR<AiKnowledgeBaseItem[]>('/ai/knowledge-bases', fetcher);
  const { data: mcpServers } = useSWR<AiMcpServerItem[]>('/ai/mcp-servers', fetcher);

  if (error) {
    return (
      <div className="panel px-4 py-10 text-center text-[12px] text-coral-600">
        AI 能力加载失败：{error.message}
      </div>
    );
  }

  const sections = [
    { label: '模型', icon: <Cpu size={14} />, items: (models ?? []).map((item) => item.name) },
    { label: 'Agent', icon: <Bot size={14} />, items: (agents ?? []).map((item) => item.name) },
    { label: 'Skill', icon: <Wand2 size={14} />, items: (skills ?? []).map((item) => item.name) },
    {
      label: '知识库',
      icon: <BookOpen size={14} />,
      items: (bases ?? []).map((item) => item.name),
    },
    { label: 'MCP', icon: <Plug size={14} />, items: (mcpServers ?? []).map((item) => item.name) },
  ];

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {sections.map((section) => (
        <section key={section.label} className="panel px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink-900">
            <span className="text-teal-700">{section.icon}</span>
            {section.label}
            <span className="ml-auto text-[11px] font-normal text-slate-400">
              {section.items.length} 项
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {section.items.length === 0 ? (
              <span className="text-[11px] text-slate-400">暂未配置</span>
            ) : (
              section.items.slice(0, 8).map((name) => (
                <span
                  key={name}
                  className="rounded-[2px] border border-mist-200 bg-mist-50 px-1.5 py-0.5 text-[11px] text-slate-600"
                >
                  {name}
                </span>
              ))
            )}
          </div>
        </section>
      ))}
      <p className="text-[11px] text-slate-400 md:col-span-2 xl:col-span-3">
        当前账号拥有「查看 AI 能力」权限；对话需「使用 AI 对话」，配置需「管理 AI 能力」。
      </p>
    </div>
  );
}

export function AiPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const canView = usePermission()('ai:view');
  const canChat = usePermission()('ai:chat');
  const canManage = usePermission()('ai:manage');

  const tabs = [
    ...(canChat && canView
      ? [{ key: 'chat', label: '对话', icon: <MessageCircle size={14} /> }]
      : []),
    ...(canManage
      ? [
          { key: 'models', label: '模型', icon: <Cpu size={14} /> },
          { key: 'agents', label: 'Agent', icon: <Bot size={14} /> },
          { key: 'skills', label: 'Skill', icon: <Wand2 size={14} /> },
          { key: 'knowledge', label: '知识库', icon: <BookOpen size={14} /> },
          { key: 'mcp', label: 'MCP', icon: <Plug size={14} /> },
          { key: 'openmcp', label: '开放 MCP', icon: <Plug size={14} /> },
        ]
      : []),
    ...(canManage ? [{ key: 'audit', label: '审计', icon: <ScrollText size={14} /> }] : []),
  ];
  const tabParam = searchParams.get('tab');
  const tab = tabs.some((item) => item.key === tabParam)
    ? (tabParam as string)
    : (tabs[0]?.key ?? '');

  if (tabs.length === 0 && !canView) {
    return (
      <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
        <ShieldAlert size={22} className="text-slate-300" />
        <p className="text-[14px] font-medium text-ink-900">没有 AI 访问权限</p>
        <p className="max-w-sm text-[12px] leading-relaxed text-slate-500">
          请联系管理员授予「查看 AI 能力」或「使用 AI 对话」权限。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            AI 助手
            <span className="rounded-[2px] border border-amber-100 bg-amber-100/40 px-1.5 py-0.5 text-[10px] font-normal text-amber-600">
              Beta
            </span>
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            模型配置、自然语言设备操控、Agent / SKILL、知识库、MCP 接入与操作审计。
          </p>
        </div>
        <div className="text-right text-[11px] text-slate-400">
          <p>高风险操作（设备指令 / 属性设置 / 建规则 / MCP）需人工确认</p>
          <p>模型密钥加密存储，接口仅返回脱敏值</p>
        </div>
      </div>

      {tabs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 border-b border-mist-200">
          {tabs.map((item) => (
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
                    if (item.key === tabs[0]?.key) next.delete('tab');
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
      )}

      {tabs.length === 0 && canView && <AiReadOnlyOverview />}
      {tab === 'chat' && <ChatPanel canManage={canManage} />}
      {tab === 'models' && <ModelsPanel />}
      {tab === 'agents' && <AgentsPanel />}
      {tab === 'skills' && <SkillsPanel />}
      {tab === 'knowledge' && <KnowledgePanel />}
      {tab === 'mcp' && <McpPanel />}
      {tab === 'openmcp' && <OpenMcpPanel />}
      {tab === 'audit' && <AuditPanel />}
    </div>
  );
}
