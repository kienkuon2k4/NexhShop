import { serviceUnavailable } from '@nextshop/platform/http';
import { INDEX_SETTINGS, type SearchDocument } from '../domain/documents.ts';

type Task = { taskUid: number };
type TaskState = { status: 'enqueued' | 'processing' | 'succeeded' | 'failed' | 'canceled'; error?: { message: string } };

export type MeiliSearchParams = {
  q: string;
  filter?: string[];
  sort?: string[];
  limit: number;
  offset: number;
};

/**
 * Client HTTP tối giản cho Meilisearch (không cần SDK).
 * Meilisearch không trả lời hoặc lỗi 5xx thì ném 503 "tìm kiếm": API báo tạm gián đoạn, consumer thử lại sau.
 */
export class Meili {
  private readonly url: string;
  private readonly key: string;
  readonly index: string;
  private ready: Promise<void> | null = null;

  constructor(options: { url: string; key: string; index: string }) {
    this.url = options.url;
    this.key = options.key;
    this.index = options.index;
  }

  private async call<T>(method: string, path: string, body?: unknown, allow404 = false): Promise<T | null> {
    let response: Response;
    try {
      response = await fetch(`${this.url}${path}`, {
        method,
        headers: { authorization: `Bearer ${this.key}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      throw Object.assign(serviceUnavailable('tìm kiếm'), { cause: error });
    }
    if (allow404 && response.status === 404) return null;
    const data = await response.json().catch(() => null) as T & { message?: string } | null;
    if (response.status >= 500 || data === null) throw serviceUnavailable('tìm kiếm');
    if (!response.ok) throw new Error(`Meilisearch ${method} ${path}: ${response.status} ${data.message ?? ''}`);
    return data;
  }

  /** Chờ tác vụ ghi của Meilisearch xong; lỗi thì ném ra để consumer thử lại. */
  async wait(task: Task | null, timeoutMs = 30_000) {
    if (!task) return;
    const end = Date.now() + timeoutMs;
    for (;;) {
      const state = await this.call<TaskState>('GET', `/tasks/${task.taskUid}`);
      if (state?.status === 'succeeded') return;
      if (state?.status === 'failed' || state?.status === 'canceled') {
        throw new Error(`Meilisearch: tác vụ ${task.taskUid} lỗi: ${state.error?.message ?? state.status}`);
      }
      if (Date.now() > end) throw serviceUnavailable('tìm kiếm');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  async healthy() {
    try {
      return (await this.call<{ status: string }>('GET', '/health'))?.status === 'available';
    } catch {
      return false;
    }
  }

  private async createIndex(uid: string) {
    if (!await this.call('GET', `/indexes/${uid}`, undefined, true)) {
      await this.wait(await this.call<Task>('POST', '/indexes', { uid, primaryKey: 'id' }));
    }
    await this.wait(await this.call<Task>('PATCH', `/indexes/${uid}/settings`, INDEX_SETTINGS));
  }

  /** Tạo index và áp cấu hình (một lần mỗi tiến trình; lỗi thì lần sau thử lại). */
  ensureIndex() {
    this.ready ??= this.createIndex(this.index).catch(error => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  async count() {
    await this.ensureIndex();
    return (await this.call<{ numberOfDocuments: number }>('GET', `/indexes/${this.index}/stats`))?.numberOfDocuments ?? 0;
  }

  async upsert(documents: SearchDocument[]) {
    if (!documents.length) return;
    await this.ensureIndex();
    await this.wait(await this.call<Task>('POST', `/indexes/${this.index}/documents?primaryKey=id`, documents));
  }

  async remove(ids: string[]) {
    if (!ids.length) return;
    await this.ensureIndex();
    await this.wait(await this.call<Task>('POST', `/indexes/${this.index}/documents/delete-batch`, ids));
  }

  /**
   * Dựng lại toàn bộ index mà không làm gián đoạn tìm kiếm: nạp vào index tạm rồi hoán đổi.
   */
  async replaceAll(documents: SearchDocument[]) {
    await this.ensureIndex();
    const staging = `${this.index}_staging`;
    await this.dropIndex(staging);
    await this.createIndex(staging);
    for (let start = 0; start < documents.length; start += 1000) {
      await this.wait(await this.call<Task>('POST', `/indexes/${staging}/documents?primaryKey=id`, documents.slice(start, start + 1000)));
    }
    await this.wait(await this.call<Task>('POST', '/swap-indexes', [{ indexes: [this.index, staging] }]));
    await this.dropIndex(staging);
  }

  private async dropIndex(uid: string) {
    if (await this.call('GET', `/indexes/${uid}`, undefined, true)) {
      await this.wait(await this.call<Task>('DELETE', `/indexes/${uid}`));
    }
  }

  async search(params: MeiliSearchParams) {
    await this.ensureIndex();
    const result = await this.call<{
      hits: Array<{ id: string }>;
      estimatedTotalHits?: number;
      facetDistribution?: { category?: Record<string, number> };
    }>('POST', `/indexes/${this.index}/search`, {
      q: params.q,
      filter: params.filter,
      sort: params.sort,
      limit: params.limit,
      offset: params.offset,
      facets: ['category'],
      attributesToRetrieve: ['id'],
    });
    return {
      ids: result?.hits.map(hit => hit.id) ?? [],
      total: result?.estimatedTotalHits ?? 0,
      categories: result?.facetDistribution?.category ?? {},
    };
  }
}
