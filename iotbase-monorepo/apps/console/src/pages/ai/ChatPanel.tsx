import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AiAgentItem,
  AiApprovalItem,
  AiChatResult,
  AiConversationItem,
  AiMessageItem,
  AiToolCallInfo,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const SUGGESTIONS = [
  '查询当前在线设备',
  '最近 24 小时有哪些未清除告警？',
  '列出所有产品及其设备数量',
  '把某台设备的温度上报间隔改为 30 秒',
];

const RISK_META = {
  read: { label: '只读', tone: 'teal' as const },
  write: { label: '写入', tone: 'amber' as const },
  danger: { label: '高风险', tone: 'coral' as const },
};

function formatTime(value: string): string {
  return value?.slice(11, 16) ?? '';
}

function ToolCallCard({ call }: { call: AiToolCallInfo }) {
  return (
    <details className="mt-1 rounded-xs border border-mist-200 bg-mist-50/70 px-2.5 py-1.5">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[11.5px] text-slate-600">
        <Wrench size={12} className="text-slate-400" />
        <span className="font-mono">{call.name}</span>
        <Badge
          tone={
            call.status === 'success'
              ? 'teal'
              : call.status === 'failed'
                ? 'coral'
                : call.status === 'skipped'
                  ? 'slate'
                  : 'amber'
          }
        >
          {call.status === 'success'
            ? '成功'
            : call.status === 'failed'
              ? '失败'
              : call.status === 'skipped'
                ? '跳过'
                : '待确认'}
        </Badge>
        <ChevronDown size={12} className="ml-auto text-slate-400" />
      </summary>
      <pre className="mt-1.5 max-h-[160px] overflow-auto rounded-xs bg-white px-2 py-1.5 font-mono text-[10.5px] text-slate-600">
        {JSON.stringify(call.arguments, null, 2)}
        {call.error ? `\n// ${call.error}` : ''}
        {call.result !== undefined ? `\n// 结果\n${JSON.stringify(call.result, null, 2)}` : ''}
      </pre>
    </details>
  );
}

function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="rounded p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          })
          .catch(() => undefined);
      }}
      aria-label="复制回复"
      title={copied ? '已复制' : '复制回复'}
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
    </button>
  );
}

function MessageBubble({ message }: { message: AiMessageItem }) {
  if (message.role === 'tool') {
    return (
      <details className="ml-10 rounded-xs border border-dashed border-mist-200 bg-mist-50/60 px-3 py-2">
        <summary className="cursor-pointer list-none text-[11px] text-slate-400">
          工具结果 · {message.content ? `${message.content.slice(0, 80)}…` : '空'}
        </summary>
        <pre className="mt-1 max-h-[180px] overflow-auto whitespace-pre-wrap font-mono text-[10.5px] text-slate-500">
          {message.content}
        </pre>
      </details>
    );
  }
  if (message.role === 'system') return null;
  const user = message.role === 'user';
  return (
    <div className={clsx('ai-message-in flex gap-2.5', user ? 'justify-end' : 'justify-start')}>
      {!user && (
        <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
          <Bot size={14} />
        </span>
      )}
      <div
        className={clsx(
          'max-w-[78%] rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed',
          user
            ? 'bg-teal-600 text-white shadow-sm'
            : 'border border-mist-200 bg-white text-ink-900 shadow-sm',
        )}
      >
        {user ? (
          <div className="whitespace-pre-wrap break-words">{message.content}</div>
        ) : (
          <div className="ai-markdown break-words">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {message.content || (message.toolCalls?.length ? '（正在调用工具…）' : '')}
            </ReactMarkdown>
          </div>
        )}
        {message.toolCalls?.map((call) => (
          <ToolCallCard key={call.id} call={call} />
        ))}
        {message.citations && message.citations.length > 0 && (
          <div className="mt-2 space-y-1.5 border-t border-mist-100 pt-2">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <BookOpen size={11} />
              引用资料
            </div>
            {message.citations.map((citation, index) => (
              <details
                key={`${citation.documentId}-${index}`}
                className="rounded-xs border border-teal-100 bg-teal-50/40 px-2 py-1.5"
              >
                <summary className="cursor-pointer list-none text-[11.5px] text-teal-800">
                  [{index + 1}] {citation.title}
                  <span className="ml-1 text-[10px] text-teal-600/70">
                    {citation.score.toFixed(2)}
                  </span>
                </summary>
                <p className="mt-1 line-clamp-4 text-[11px] leading-relaxed text-slate-600">
                  {citation.content}
                </p>
              </details>
            ))}
          </div>
        )}
        <div
          className={clsx(
            'mt-1 flex items-center gap-1 text-[10px]',
            user ? 'justify-end text-white/60' : 'text-slate-400',
          )}
        >
          <span>{formatTime(message.createdAt)}</span>
          {!user && message.content && <CopyMessageButton text={message.content} />}
        </div>
      </div>
      {user && (
        <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-800 text-white">
          <User size={14} />
        </span>
      )}
    </div>
  );
}

function ApprovalCard({
  approval,
  deciding,
  onDecide,
}: {
  approval: AiApprovalItem;
  deciding: boolean;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  return (
    <div className="rounded-md border border-amber-200 bg-amber-100/40 p-3">
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-amber-700">
        <ShieldAlert size={14} />
        需要确认的高风险操作
      </div>
      <p className="mt-1 text-[11.5px] text-slate-600">{approval.summary}</p>
      <div className="mt-2 space-y-1.5">
        {approval.toolCalls.map((call) => (
          <div key={call.id} className="rounded-xs bg-white/70 px-2.5 py-1.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11.5px] text-ink-900">{call.name}</span>
              <Badge tone={RISK_META[call.risk]?.tone ?? 'coral'}>
                {RISK_META[call.risk]?.label ?? '高风险'}
              </Badge>
            </div>
            <pre className="mt-1 max-h-[100px] overflow-auto font-mono text-[10.5px] text-slate-500">
              {JSON.stringify(call.arguments, null, 2)}
            </pre>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <button
          className="btn btn-primary h-8"
          disabled={deciding}
          onClick={() => onDecide('approve')}
        >
          {deciding ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          批准执行
        </button>
        <button
          className="btn btn-ghost h-8"
          disabled={deciding}
          onClick={() => onDecide('reject')}
        >
          <X size={13} />
          拒绝
        </button>
        <span className="text-[10.5px] text-slate-400">批准后将立即执行工具并继续生成回复</span>
      </div>
    </div>
  );
}

export function ChatPanel({ canManage }: { canManage: boolean }) {
  const { data: conversations, mutate: mutateConversations } = useSWR<AiConversationItem[]>(
    '/ai/conversations',
    fetcher,
    { refreshInterval: 15_000 },
  );
  const { data: agents } = useSWR<AiAgentItem[]>('/ai/agents', fetcher);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [agentId, setAgentId] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [deleting, setDeleting] = useState<AiConversationItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [conversationQuery, setConversationQuery] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeId && conversations && conversations.length > 0) {
      setActiveId(conversations[0]!.id);
    }
  }, [activeId, conversations]);

  const activeConversation = conversations?.find((item) => item.id === activeId) ?? null;
  const filteredConversations = (conversations ?? []).filter((item) =>
    conversationQuery ? item.title.toLowerCase().includes(conversationQuery.toLowerCase()) : true,
  );
  const {
    data: messages,
    isLoading: messagesLoading,
    error: messagesError,
    mutate: mutateMessages,
  } = useSWR<AiMessageItem[]>(activeId ? `/ai/conversations/${activeId}/messages` : null, fetcher, {
    refreshInterval: 5000,
  });
  const { data: pendingApproval, mutate: mutateApproval } = useSWR<AiApprovalItem | null>(
    activeId ? `/ai/conversations/${activeId}/approval` : null,
    fetcher,
    { refreshInterval: 3000 },
  );

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, pendingApproval]);

  async function createConversation(): Promise<void> {
    try {
      const conversation = await apiRequest<AiConversationItem>('/ai/conversations', {
        method: 'POST',
        body: { agentId: agentId ? Number(agentId) : null },
      });
      await mutateConversations();
      setActiveId(conversation.id);
      toast('已创建新对话');
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '创建对话失败', 'error');
    }
  }

  async function sendMessage(text?: string): Promise<void> {
    const content = (text ?? input).trim();
    if (!activeId || !content || sending) return;
    setSending(true);
    try {
      const result = await apiRequest<AiChatResult>(`/ai/conversations/${activeId}/chat`, {
        method: 'POST',
        body: { content },
      });
      setInput('');
      await Promise.all([mutateMessages(), mutateConversations(), mutateApproval()]);
      if (result.status === 'approval_required') {
        toast('AI 请求执行高风险操作，请在对话中确认');
      }
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'AI 请求失败', 'error');
    } finally {
      setSending(false);
    }
  }

  async function decide(decision: 'approve' | 'reject'): Promise<void> {
    if (!pendingApproval) return;
    setDeciding(true);
    try {
      await apiRequest<AiChatResult>(`/ai/approvals/${pendingApproval.id}`, {
        method: 'POST',
        body: { decision },
      });
      await Promise.all([mutateMessages(), mutateConversations(), mutateApproval()]);
      toast(decision === 'approve' ? '已批准并执行' : '已拒绝该操作');
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '操作失败', 'error');
    } finally {
      setDeciding(false);
    }
  }

  async function removeConversation(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/conversations/${deleting.id}`, { method: 'DELETE' });
      if (activeId === deleting.id) setActiveId(null);
      setDeleting(null);
      await mutateConversations();
      toast('对话已删除');
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <div className="grid gap-3 xl:grid-cols-[280px_1fr]">
        <aside className="panel flex max-h-[calc(100vh-230px)] min-h-[520px] flex-col overflow-hidden">
          <div className="border-b border-mist-200 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-900">
                <MessageCircle size={14} className="text-teal-600" />
                对话
              </div>
              <button className="btn btn-ghost h-7" onClick={() => void createConversation()}>
                <Plus size={13} />
                新对话
              </button>
            </div>
            {agents && agents.length > 0 && (
              <select
                className="input mt-2 h-8 text-[12px]"
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
              >
                <option value="">默认 Agent</option>
                {agents
                  .filter((agent) => agent.enabled)
                  .map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          <div className="border-b border-mist-100 px-3 py-2">
            <input
              className="input h-7 text-[11.5px]"
              value={conversationQuery}
              onChange={(event) => setConversationQuery(event.target.value)}
              placeholder="搜索对话…"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {(conversations?.length ?? 0) === 0 && (
              <div className="px-3 py-8 text-center text-[12px] text-slate-400">
                还没有对话，点击「新对话」开始
              </div>
            )}
            {filteredConversations.map((conversation) => (
              <div
                key={conversation.id}
                className={clsx(
                  'group flex cursor-pointer items-start gap-2 border-b border-mist-100 px-3 py-2.5 transition-colors',
                  activeId === conversation.id ? 'bg-teal-50/70' : 'hover:bg-mist-50',
                )}
                onClick={() => setActiveId(conversation.id)}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] text-ink-900">{conversation.title}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                    <span>{conversation.messageCount} 条</span>
                    <span>·</span>
                    <span>{conversation.updatedAt.slice(5, 16)}</span>
                    {conversation.status === 'waiting_approval' && (
                      <Badge tone="amber">待确认</Badge>
                    )}
                  </div>
                </div>
                <button
                  className="rounded p-1 text-slate-300 transition-colors hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={(event) => {
                    event.stopPropagation();
                    setDeleting(conversation);
                  }}
                  aria-label="删除对话"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <section className="panel flex min-h-[520px] flex-col overflow-hidden xl:max-h-[calc(100vh-230px)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-amber-500" />
              <span className="text-[13px] font-semibold text-ink-900">
                {activeConversation?.title ?? 'AI 助手'}
              </span>
              {activeConversation?.agentName && (
                <Badge tone="blue">{activeConversation.agentName}</Badge>
              )}
            </div>
            <span className="text-[10.5px] text-slate-400">
              工具调用会按你的权限执行，高风险操作需确认
            </span>
          </div>

          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            {activeId && messagesLoading && !messages ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-slate-400">
                <Loader2 size={16} className="animate-spin text-teal-600" />
                正在加载对话…
              </div>
            ) : activeId && messagesError ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-coral-600">
                对话加载失败：{messagesError.message}
                <button className="btn btn-ghost h-7" onClick={() => void mutateMessages()}>
                  重试
                </button>
              </div>
            ) : !activeId ? (
              <EmptyState
                icon={<Sparkles size={16} />}
                title="开始与 AI 助手对话"
                description="可以查询设备、遥测、告警，或在确认后下发指令与创建规则。"
              />
            ) : (messages?.length ?? 0) === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 py-10">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                  <Sparkles size={22} />
                </span>
                <div className="text-center">
                  <p className="text-[14px] font-medium text-ink-900">有什么可以帮你？</p>
                  <p className="mt-1 text-[12px] text-slate-500">
                    试试下面的问题，或直接输入自然语言指令。
                  </p>
                </div>
                <div className="flex max-w-[520px] flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      className="rounded-full border border-mist-200 bg-white px-3 py-1.5 text-[11.5px] text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
                      onClick={() => void sendMessage(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages?.map((message) => <MessageBubble key={message.id} message={message} />)
            )}
            {pendingApproval && (
              <ApprovalCard
                approval={pendingApproval}
                deciding={deciding}
                onDecide={(decision) => void decide(decision)}
              />
            )}
            {sending && (
              <div className="ai-message-in flex items-center gap-2 pl-10 text-[12px] text-slate-400">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-600 text-white">
                  <Bot size={14} />
                </span>
                <span className="flex items-center gap-1">
                  AI 正在思考
                  <span className="ai-dot" />
                  <span className="ai-dot" style={{ animationDelay: '120ms' }} />
                  <span className="ai-dot" style={{ animationDelay: '240ms' }} />
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-mist-200 p-3">
            <form
              className="flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage();
              }}
            >
              <textarea
                className="input min-h-[44px] flex-1 resize-none py-2.5 text-[13px]"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={
                  activeId ? '描述你的问题，例如：最近 24 小时有哪些告警？' : '请先创建或选择对话'
                }
                disabled={!activeId || sending}
                rows={1}
                onKeyDown={(event) => {
                  // 中文输入法用 Enter 确认候选词时不要发送消息
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <button
                className="btn btn-primary h-[44px] px-4"
                type="submit"
                disabled={!activeId || sending || !input.trim()}
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                发送
              </button>
            </form>
            <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-400">
              <span>Enter 发送 · Shift + Enter 换行</span>
              {!canManage && <span>模型与 Agent 配置需要「管理 AI 能力」权限</span>}
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="删除对话"
        description={`确认删除「${deleting?.title ?? ''}」及其全部消息？`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void removeConversation()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
