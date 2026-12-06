/** 知识库切分与 BM25 检索（Redis / MySQL 均可复用，不依赖向量库） */

export interface KnowledgeChunkInput {
  id: number;
  documentId: number;
  title: string;
  content: string;
}

export interface ScoredChunk extends KnowledgeChunkInput {
  score: number;
}

const CJK_RE = /[一-鿿]/;
const CJK_RUN_RE = /[一-鿿]+/g;
const LATIN_RE = /[a-z0-9_]+/g;

/** 中英文混合分词：英文/数字按词，中文生成单字与二元组 */
export function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = lower.match(LATIN_RE) ?? [];
  for (const run of text.match(CJK_RUN_RE) ?? []) {
    for (let index = 0; index < run.length; index += 1) {
      tokens.push(run[index]!);
      if (index + 1 < run.length) tokens.push(run.slice(index, index + 2));
    }
  }
  return tokens;
}

/** 按句子/段落切分，控制块大小并保留少量重叠，避免切断上下文 */
export function chunkText(text: string, maxChars = 600, overlap = 80): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const sentences = normalized
    .split(/(?<=[。！？!?；;\n])/)
    .map((item) => item.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim());
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      pushCurrent();
      current = '';
      for (let start = 0; start < sentence.length; start += maxChars - overlap) {
        chunks.push(sentence.slice(start, start + maxChars));
      }
      continue;
    }
    if (current.length + sentence.length > maxChars && current) {
      pushCurrent();
      current = current.slice(Math.max(0, current.length - overlap));
    }
    current += sentence;
  }
  pushCurrent();
  return chunks.filter((item) => item.length > 0).slice(0, 5000);
}

/** BM25 检索：返回得分最高的 topK 个块 */
export function searchChunks(
  query: string,
  chunks: KnowledgeChunkInput[],
  topK = 5,
): ScoredChunk[] {
  if (chunks.length === 0) return [];
  const queryTokens = [...new Set(tokenize(query))].filter(
    (token) => token.length > 1 || CJK_RE.test(token),
  );
  if (queryTokens.length === 0) return [];

  const tokenized = chunks.map((chunk) => {
    const tokens = tokenize(`${chunk.title}\n${chunk.content}`);
    const frequencies = new Map<string, number>();
    for (const token of tokens) {
      frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
    }
    return { chunk, frequencies, length: tokens.length };
  });

  const averageLength =
    tokenized.reduce((sum, item) => sum + item.length, 0) / tokenized.length || 1;
  const k1 = 1.5;
  const b = 0.75;
  const documentFrequency = new Map<string, number>();
  for (const token of queryTokens) {
    let count = 0;
    for (const item of tokenized) {
      if (item.frequencies.has(token)) count += 1;
    }
    documentFrequency.set(token, count);
  }

  const scored = tokenized.map((item) => {
    let score = 0;
    for (const token of queryTokens) {
      const frequency = item.frequencies.get(token) ?? 0;
      if (frequency === 0) continue;
      const df = documentFrequency.get(token) ?? 0;
      const idf = Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5));
      const denominator = frequency + k1 * (1 - b + (b * item.length) / averageLength);
      score += idf * ((frequency * (k1 + 1)) / (denominator || 1));
    }
    return { ...item.chunk, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
