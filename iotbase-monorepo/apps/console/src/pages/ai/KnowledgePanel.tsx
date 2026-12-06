import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { BookOpen, FileText, Plus, Search, Trash2 } from 'lucide-react';
import type { AiCitation, AiDocumentItem, AiKnowledgeBaseItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

function CreateBaseModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setError(null);
  }, [open]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/ai/knowledge-bases', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() || null },
      });
      toast('知识库已创建');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="新建知识库"
      description="文档会切分为约 600 字的片段，并在 Redis 中建立 BM25 索引。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="kb-form" type="submit" disabled={submitting}>
            {submitting ? '创建中…' : '创建'}
          </button>
        </>
      }
    >
      <form id="kb-form" className="space-y-3.5" onSubmit={submit}>
        <div>
          <label className="label">名称</label>
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="如：设备运维手册"
            required
          />
        </div>
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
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

function AddDocumentModal({
  open,
  kbId,
  onClose,
  onSaved,
}: {
  open: boolean;
  kbId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setContent('');
    setError(null);
  }, [open]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/ai/knowledge-bases/${kbId}/documents`, {
        method: 'POST',
        body: { title: title.trim(), content },
      });
      toast('文档已添加并完成索引');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '添加失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="添加知识文档"
      description="粘贴纯文本内容，系统会自动切分并建立检索索引；单篇最多 30 万字符。"
      width="max-w-[700px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="doc-form" type="submit" disabled={submitting}>
            {submitting ? '索引中…' : '添加并索引'}
          </button>
        </>
      }
    >
      <form id="doc-form" className="space-y-3.5" onSubmit={submit}>
        <div>
          <label className="label">文档标题</label>
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="如：设备离线排查指南"
            required
          />
        </div>
        <div>
          <label className="label">文档内容</label>
          <textarea
            className="input h-[260px] resize-y py-2 text-[12px]"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="粘贴纯文本内容…"
            required
          />
          <p className="mt-1 text-[11px] text-slate-400">{content.length} 字符</p>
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

export function KnowledgePanel() {
  const {
    data: bases,
    isLoading,
    error,
    mutate: mutateBases,
  } = useSWR<AiKnowledgeBaseItem[]>('/ai/knowledge-bases', fetcher);
  const [activeId, setActiveId] = useState<number | null>(null);
  useEffect(() => {
    if (!activeId && bases && bases.length > 0) setActiveId(bases[0]!.id);
  }, [activeId, bases]);

  const activeBase = bases?.find((item) => item.id === activeId) ?? null;
  const {
    data: documents,
    isLoading: documentsLoading,
    error: documentsError,
    mutate: mutateDocuments,
  } = useSWR<AiDocumentItem[]>(
    activeId ? `/ai/knowledge-bases/${activeId}/documents` : null,
    fetcher,
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [deletingBase, setDeletingBase] = useState<AiKnowledgeBaseItem | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<AiDocumentItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [citations, setCitations] = useState<AiCitation[] | null>(null);

  async function removeBase(): Promise<void> {
    if (!deletingBase) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/knowledge-bases/${deletingBase.id}`, { method: 'DELETE' });
      if (activeId === deletingBase.id) setActiveId(null);
      setDeletingBase(null);
      await mutateBases();
      toast('知识库已删除');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  async function removeDoc(): Promise<void> {
    if (!deletingDoc || !activeId) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/knowledge-bases/${activeId}/documents/${deletingDoc.id}`, {
        method: 'DELETE',
      });
      setDeletingDoc(null);
      await Promise.all([mutateDocuments(), mutateBases()]);
      toast('文档已删除');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  async function search(): Promise<void> {
    if (!activeId || !query.trim()) return;
    setSearching(true);
    try {
      const result = await apiRequest<AiCitation[]>(`/ai/knowledge-bases/${activeId}/search`, {
        method: 'POST',
        body: { query: query.trim(), topK: 5 },
      });
      setCitations(result);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '检索失败', 'error');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-500">
          纯文本知识库：自动切分 + Redis BM25 检索，Agent 回答时注入引用资料。
        </p>
        <button className="btn btn-primary h-8" onClick={() => setCreateOpen(true)}>
          <Plus size={14} />
          新建知识库
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          知识库加载失败：{error.message}
        </div>
      ) : isLoading && !bases ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">
          正在加载知识库…
        </div>
      ) : (bases?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<BookOpen size={16} />}
            title="还没有知识库"
            description="把运维手册、设备说明等文档放入知识库，Agent 回答时会引用相关内容。"
            action={
              <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                新建知识库
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-[260px_1fr]">
          <div className="panel max-h-[600px] overflow-y-auto">
            {bases!.map((base) => (
              <div
                key={base.id}
                className={clsx(
                  'group flex cursor-pointer items-start gap-2 border-b border-mist-100 px-3 py-2.5 last:border-0',
                  activeId === base.id ? 'bg-teal-50/70' : 'hover:bg-mist-50',
                )}
                onClick={() => {
                  setActiveId(base.id);
                  setCitations(null);
                }}
              >
                <BookOpen size={14} className="mt-0.5 shrink-0 text-teal-600" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] text-ink-900">{base.name}</div>
                  <div className="mt-0.5 text-[10.5px] text-slate-400">
                    {base.documentCount} 篇 · {base.chunkCount} 块
                  </div>
                </div>
                <button
                  className="rounded p-1 text-slate-300 transition-colors hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={(event) => {
                    event.stopPropagation();
                    setDeletingBase(base);
                  }}
                  aria-label="删除知识库"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[14px] font-semibold text-ink-900">
                    {activeBase?.name ?? '选择知识库'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {activeBase ? `Redis 索引 · ${activeBase.chunkCount} 个片段` : ''}
                  </div>
                </div>
                <button
                  className="btn btn-primary h-8"
                  onClick={() => setDocOpen(true)}
                  disabled={!activeId}
                >
                  <Plus size={13} />
                  添加文档
                </button>
              </div>

              <form
                className="mt-3 flex items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void search();
                }}
              >
                <div className="relative flex-1">
                  <Search
                    size={14}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    className="input h-8 pl-8 text-[12px]"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="输入问题进行检索预览…"
                  />
                </div>
                <button
                  className="btn btn-ghost h-8"
                  type="submit"
                  disabled={searching || !query.trim()}
                >
                  {searching ? '检索中…' : '检索'}
                </button>
              </form>

              {citations && (
                <div className="mt-3 space-y-2">
                  {citations.length === 0 ? (
                    <p className="text-[11.5px] text-slate-400">没有匹配片段</p>
                  ) : (
                    citations.map((citation, index) => (
                      <div
                        key={`${citation.documentId}-${index}`}
                        className="rounded-xs border border-teal-100 bg-teal-50/40 px-3 py-2"
                      >
                        <div className="flex items-center gap-2 text-[11.5px] text-teal-800">
                          <FileText size={12} />[{index + 1}] {citation.title}
                          <span className="text-[10px] text-teal-600/70">
                            score {citation.score.toFixed(2)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                          {citation.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="panel">
              <div className="panel-head">
                <div className="panel-title">文档</div>
                <span className="text-[11px] text-slate-400">
                  {documentsLoading && !documents ? '加载中…' : `${documents?.length ?? 0} 篇`}
                </span>
              </div>
              {documentsError ? (
                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                  <p className="text-[12px] text-coral-600">
                    文档加载失败：{documentsError.message}
                  </p>
                  <button className="btn btn-ghost h-7" onClick={() => void mutateDocuments()}>
                    重试
                  </button>
                </div>
              ) : documentsLoading && !documents ? (
                <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                  正在加载文档…
                </div>
              ) : (documents?.length ?? 0) === 0 ? (
                <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                  暂无文档，点击「添加文档」粘贴内容
                </div>
              ) : (
                <ul className="divide-y divide-mist-100">
                  {documents!.map((document) => (
                    <li key={document.id} className="flex items-center gap-2 px-4 py-2.5">
                      <FileText size={13} className="shrink-0 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] text-ink-900">{document.title}</div>
                        <div className="mt-0.5 text-[10.5px] text-slate-400">
                          {document.chunkCount} 块 · {document.createdAt}
                        </div>
                      </div>
                      <Badge tone="slate">已索引</Badge>
                      <button
                        className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                        onClick={() => setDeletingDoc(document)}
                        aria-label="删除文档"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <CreateBaseModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => void mutateBases()}
      />
      {activeId && (
        <AddDocumentModal
          open={docOpen}
          kbId={activeId}
          onClose={() => setDocOpen(false)}
          onSaved={() => {
            void mutateDocuments();
            void mutateBases();
          }}
        />
      )}
      <ConfirmDialog
        open={deletingBase !== null}
        title="删除知识库"
        description={`确认删除「${deletingBase?.name ?? ''}」及全部文档？使用该知识库的 Agent 将自动解除关联。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void removeBase()}
        onClose={() => setDeletingBase(null)}
      />
      <ConfirmDialog
        open={deletingDoc !== null}
        title="删除文档"
        description={`确认删除「${deletingDoc?.title ?? ''}」并重建索引？`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void removeDoc()}
        onClose={() => setDeletingDoc(null)}
      />
    </div>
  );
}
