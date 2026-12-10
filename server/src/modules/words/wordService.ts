import type { ListWordsQuery, WordRecord } from "@wordfloat/contracts";
import { AppError, errorMessage, isUniqueViolation } from "../../lib/errors";
import { DefinitionProviderError, type DefinitionProvider } from "../ai/definitionProvider";
import type { ListWordsResult, WordRepository } from "./wordRepository";
import { normalizeWord } from "./wordRules";

export interface AddWordResult {
  word: WordRecord;
  created: boolean;
}

/**
 * 单词业务逻辑：
 * - 同一用户重复添加直接返回已有记录，不重复调用 AI；
 * - AI 失败不落库，向上抛出 502，由桌面端保留输入并重试；
 * - 并发插入撞唯一约束时回查已有记录，保证幂等。
 */
export class WordService {
  constructor(
    private readonly words: WordRepository,
    private readonly definitionProvider: DefinitionProvider,
  ) {}

  async add(userId: number, rawWord: string): Promise<AddWordResult> {
    const normalized = normalizeWord(rawWord);

    const existing = this.words.findByUserAndWord(userId, normalized);
    if (existing) {
      return { word: existing, created: false };
    }

    let definition;
    try {
      definition = await this.definitionProvider.generate(userId, normalized);
    } catch (error) {
      if (error instanceof AppError) throw error;
      const reason =
        error instanceof DefinitionProviderError ? error.message : errorMessage(error);
      throw new AppError(502, "AI_UPSTREAM_ERROR", `生成释义失败：${reason}。请稍后重试。`);
    }

    try {
      const created = this.words.insert(
        userId,
        { ...definition, word: normalized },
        normalized,
        new Date().toISOString(),
      );
      return { word: created, created: true };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const raced = this.words.findByUserAndWord(userId, normalized);
        if (raced) {
          return { word: raced, created: false };
        }
      }
      throw error;
    }
  }

  list(userId: number, query: ListWordsQuery): ListWordsResult {
    return this.words.list(userId, {
      page: query.page,
      size: query.size,
      q: query.q,
      state: query.state,
    });
  }

  get(userId: number, id: number): WordRecord {
    const found = this.words.findById(userId, id);
    if (!found) {
      throw new AppError(404, "WORD_NOT_FOUND", "单词不存在或已被删除");
    }
    return found;
  }

  remove(userId: number, id: number): void {
    const removed = this.words.remove(userId, id);
    if (!removed) {
      throw new AppError(404, "WORD_NOT_FOUND", "单词不存在或已被删除");
    }
  }
}