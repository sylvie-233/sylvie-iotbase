import { chunkText, searchChunks, tokenize } from '@iotbase/ai';
import type { AiCitation, AiDocumentItem, AiKnowledgeBaseItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import { env } from '../config/env.js';
import {
  sqlDeleteAiChunksByDocument,
  sqlDeleteAiChunksByKb,
  sqlDeleteAiDocument,
  sqlDeleteKnowledgeBase,
  sqlInsertAiChunks,
  sqlInsertAiDocument,
  sqlInsertKnowledgeBase,
  sqlRefreshKnowledgeCounts,
  sqlSelectAiChunks,
  sqlSelectAiDocumentById,
  sqlSelectAiDocuments,
  sqlSelectKnowledgeBaseById,
  sqlSelectKnowledgeBases,
  type AiChunkRow,
  type AiDocumentRow,
  type AiKnowledgeBaseRow,
} from '../sql/ai.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

function toBase(row: AiKnowledgeBaseRow): AiKnowledgeBaseItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    documentCount: Number(row.document_count),
    chunkCount: Number(row.chunk_count),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDocument(row: AiDocumentRow): AiDocumentItem {
  return {
    id: row.id,
    knowledgeBaseId: row.knowledge_base_id,
    title: row.title,
    chunkCount: Number(row.chunk_count),
    createdAt: row.created_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

interface IndexedChunk {
  id: number;
  documentId: number;
  title: string;
  content: string;
}

class AiKnowledgeService {
  private cacheKey(kbId: number): string {
    return `ai:kb:index:${kbId}`;
  }

  private async invalidate(kbId: number): Promise<void> {
    await cache.del(this.cacheKey(kbId));
  }

  async list(): Promise<AiKnowledgeBaseItem[]> {
    const rows = await db.rows<AiKnowledgeBaseRow>(sqlSelectKnowledgeBases().sql);
    return rows.map(toBase);
  }

  async get(id: number): Promise<AiKnowledgeBaseItem> {
    const row = await db.first<AiKnowledgeBaseRow>(...toArgs(sqlSelectKnowledgeBaseById(id)));
    if (!row) throw notFound('知识库不存在');
    return toBase(row);
  }

  async create(
    input: { name: string; description?: string | null },
    operatorId: number,
  ): Promise<AiKnowledgeBaseItem> {
    const name = input.name.trim();
    if (!name) throw badRequest('请输入知识库名称');
    const at = nowDateTime();
    const fragment = sqlInsertKnowledgeBase({
      name,
      description: input.description?.slice(0, 255) ?? null,
      createdBy: operatorId,
      at,
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('知识库名称已存在');
      throw error;
    }
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await db.transaction(async (conn) => {
      await conn.query((sqlDeleteAiChunksByKb(id) as { sql: string }).sql, [id]);
      await conn.query('DELETE FROM iot_ai_document WHERE knowledge_base_id = ?', [id]);
      await conn.query(
        'UPDATE iot_ai_agent SET knowledge_base_id = NULL WHERE knowledge_base_id = ?',
        [id],
      );
      const fragment = sqlDeleteKnowledgeBase(id);
      await conn.query(fragment.sql, fragment.params);
    });
    await this.invalidate(id);
  }

  async listDocuments(kbId: number): Promise<AiDocumentItem[]> {
    await this.get(kbId);
    const fragment = sqlSelectAiDocuments(kbId);
    const rows = await db.rows<AiDocumentRow>(fragment.sql, fragment.params);
    return rows.map(toDocument);
  }

  async addDocument(
    kbId: number,
    input: { title: string; content: string },
    operatorId: number,
  ): Promise<AiDocumentItem> {
    await this.get(kbId);
    const content = input.content.trim().slice(0, 300_000);
    if (!input.title.trim()) throw badRequest('请输入文档标题');
    if (!content) throw badRequest('文档内容不能为空');
    const chunks = chunkText(content);
    if (chunks.length === 0) throw badRequest('文档没有可索引内容');
    const at = nowDateTime();
    const documentId = await db.transaction(async (conn) => {
      const documentFragment = sqlInsertAiDocument({
        kbId,
        title: input.title.trim().slice(0, 128),
        content,
        chunkCount: chunks.length,
        createdBy: operatorId,
        at,
      });
      const [result] = await conn.query(documentFragment.sql, documentFragment.params);
      const newId = (result as { insertId: number }).insertId;
      for (let offset = 0; offset < chunks.length; offset += 100) {
        const batch = chunks.slice(offset, offset + 100);
        const fragment = sqlInsertAiChunks(
          batch.map((chunk, index) => ({
            kbId,
            documentId: newId,
            idx: offset + index,
            content: chunk,
            tokens: tokenize(chunk),
          })),
          at,
        );
        await conn.query(fragment.sql, fragment.params);
      }
      return newId;
    });
    const refresh = sqlRefreshKnowledgeCounts(kbId);
    await db.execute(refresh.sql, refresh.params);
    await this.invalidate(kbId);
    const row = await db.first<AiDocumentRow>(...toArgs(sqlSelectAiDocumentById(documentId)));
    if (!row) throw notFound('文档不存在');
    return toDocument(row);
  }

  async removeDocument(kbId: number, documentId: number): Promise<void> {
    const row = await db.first<AiDocumentRow>(...toArgs(sqlSelectAiDocumentById(documentId)));
    if (!row || row.knowledge_base_id !== kbId) throw notFound('文档不存在');
    await db.transaction(async (conn) => {
      const chunks = sqlDeleteAiChunksByDocument(documentId);
      await conn.query(chunks.sql, chunks.params);
      const document = sqlDeleteAiDocument(documentId);
      await conn.query(document.sql, document.params);
    });
    const refresh = sqlRefreshKnowledgeCounts(kbId);
    await db.execute(refresh.sql, refresh.params);
    await this.invalidate(kbId);
  }

  private async loadIndex(kbId: number): Promise<IndexedChunk[]> {
    const cached = await cache.getJson<IndexedChunk[]>(this.cacheKey(kbId));
    if (cached) return cached;
    const [chunkRows, documentRows] = await Promise.all([
      db.rows<AiChunkRow>(...toArgs(sqlSelectAiChunks(kbId))),
      db.rows<AiDocumentRow>(...toArgs(sqlSelectAiDocuments(kbId))),
    ]);
    const titles = new Map(documentRows.map((row) => [row.id, row.title]));
    const chunks = chunkRows.slice(0, 5000).map((row) => ({
      id: row.id,
      documentId: row.document_id,
      title: titles.get(row.document_id) ?? '知识库文档',
      content: row.content,
    }));
    await cache.setJson(this.cacheKey(kbId), chunks, 3600);
    return chunks;
  }

  /** BM25 检索，返回带引用信息的 Top K 片段 */
  async search(kbId: number, query: string, topK = env.ai.knowledgeTopK): Promise<AiCitation[]> {
    await this.get(kbId);
    const index = await this.loadIndex(kbId);
    return searchChunks(query, index, Math.min(10, Math.max(1, topK))).map((item) => ({
      documentId: item.documentId,
      title: item.title,
      content: item.content,
      score: Math.round(item.score * 1000) / 1000,
    }));
  }
}

export const aiKnowledgeService = new AiKnowledgeService();
