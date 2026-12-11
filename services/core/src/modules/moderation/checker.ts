import type { ContentCheck } from '@nextshop/contracts';
import { serviceUnavailable } from '../../http/errors.ts';

// Bộ từ khóa dự phòng khi không có khóa OpenAI, khóa hết hạn hoặc mất kết nối.
const PROHIBITED_KEYWORDS: Record<string, string[]> = {
  violence: [
    'đánh nhau', 'bạo lực', 'vũ khí', 'súng', 'dao găm', 'chém', 'giết', 'tự tử',
    'bom', 'mìn', 'thuốc nổ', 'hành hung', 'giết người', 'fight', 'weapon', 'violence', 'gun', 'kill',
  ],
  sexual: ['khiêu dâm', 'sex', 'đồi trụy', '18+', 'gợi dục', 'porn', 'adult', 'nude', 'gái gọi'],
  illicit: [
    'ma túy', 'cần sa', 'chất cấm', 'hút chích', 'thuốc phiện', 'heroin', 'bóng cười',
    'chất gây nghiện', 'drugs', 'chất kích thích',
  ],
  fraud: ['hàng giả', 'lừa đảo', 'tiền giả', 'hack', 'bán độ', 'fake', 'hàng nhái', 'tài khoản lậu'],
  hate: ['chửi thề', 'xúc phạm', 'phân biệt chủng tộc', 'thù hằn'],
};

// Chỉ khớp nguyên từ: "mìn" không được khớp "mình", "sex" không được khớp "unisex".
const PATTERNS = Object.entries(PROHIBITED_KEYWORDS).map(([category, keywords]) => [category, new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${keywords.map(word => word.replace(/[+]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'u')] as const);

export function keywordCheck(text: string): ContentCheck {
  const normalized = text.normalize('NFC').toLowerCase();
  const categories = PATTERNS
    .filter(([, pattern]) => pattern.test(normalized))
    .map(([category]) => category);
  return { flagged: categories.length > 0, categories };
}

/** Ảnh OpenAI đọc được: data URL ảnh, hoặc URL https không kèm thông tin đăng nhập. */
function usableImage(value: string) {
  if (value.length > 7_000_000) return false;
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value)) return true;
  if (value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

type Log = { warn: (obj: object, msg: string) => void };
type Input = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export type Content = { text: string; images?: string[] };
export type ContentChecker = (content: Content) => Promise<ContentCheck>;

/** OpenAI không kiểm được nội dung này (sai khóa, yêu cầu bị từ chối, kết quả lạ): thử lại cũng không khác. */
export class ModerationUnavailableError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ModerationUnavailableError';
    this.status = status;
  }
}

/**
 * Gọi OpenAI omni-moderation cho chữ và tối đa 8 ảnh (mỗi ảnh một lần gọi, chữ đi kèm lần đầu).
 * Mạng lỗi, 429 hay 5xx ném lỗi 503 (tạm gián đoạn, thử lại được); lỗi khác ném ModerationUnavailableError.
 */
export async function openAiModerate(apiKey: string, { text, images = [] }: Content, fetchImpl: typeof fetch = fetch)
  : Promise<ContentCheck> {
  const usable = images.filter(usableImage).slice(0, 8);
  const textInput: Input = { type: 'text', text: text.slice(0, 12_000) };
  const inputs: Input[][] = usable.length
    ? usable.map((url, index) => [...(index === 0 ? [textInput] : []), { type: 'image_url', image_url: { url } }])
    : [[textInput]];
  let responses: Response[];
  try {
    const signal = AbortSignal.timeout(15_000);
    responses = await Promise.all(inputs.map(input => fetchImpl('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input }),
      signal,
    })));
  } catch (error) {
    throw Object.assign(serviceUnavailable('kiểm duyệt AI'), { cause: error });
  }
  const failed = responses.find(response => !response.ok);
  if (failed) {
    if (failed.status === 429 || failed.status >= 500) throw serviceUnavailable('kiểm duyệt AI');
    throw new ModerationUnavailableError(`OpenAI moderation trả ${failed.status}`, failed.status);
  }
  const categories = new Set<string>();
  let flagged = false;
  for (const response of responses) {
    const body = await response.json().catch(() => null) as { results?: Array<{ flagged?: unknown; categories?: unknown }> } | null;
    const result = body?.results?.[0];
    if (typeof result?.flagged !== 'boolean' || !result.categories || typeof result.categories !== 'object') {
      throw new ModerationUnavailableError('Kết quả kiểm duyệt không hợp lệ');
    }
    flagged ||= result.flagged;
    for (const [category, matched] of Object.entries(result.categories)) if (matched === true) categories.add(category);
  }
  return { flagged: flagged || categories.size > 0, categories: [...categories] };
}

async function resolveImages(images: string[] = [], resolve: (url: string) => Promise<string | null>) {
  const resolved = await Promise.all([...new Set(images)].slice(0, 8).map(resolve));
  return resolved.filter((url): url is string => !!url);
}

/**
 * Kiểm duyệt đồng bộ (đánh giá): OpenAI nếu có khóa, lỗi gì cũng quay về bộ từ khóa — kiểm duyệt không bao giờ làm
 * hỏng việc đăng nội dung, và nội dung không bao giờ lọt qua mà không kiểm.
 */
export function createContentChecker(apiKey: string | null, log: Log, fetchImpl: typeof fetch = fetch,
  resolveImage: (url: string) => Promise<string | null> = async url => url): ContentChecker {
  return async content => {
    const fallback = keywordCheck(content.text);
    if (!apiKey) return fallback;
    try {
      return await openAiModerate(apiKey, { text: content.text, images: await resolveImages(content.images, resolveImage) }, fetchImpl);
    } catch (error) {
      log.warn({ err: error instanceof Error ? error.message : error }, 'Không dùng được OpenAI moderation, dùng bộ từ khóa');
      return fallback;
    }
  };
}

// Ảnh tải lên service media: URL tương đối, OpenAI không tải được nên core đọc thumbnail và gửi dạng data URL.
const MEDIA_IMAGE = /^\/(?:[\w.-]+\/)*media\/files\/([0-9a-f-]{36})\/(?:display|thumb)\.webp$/;

/**
 * Chuyển ảnh của service media thành data URL (bản thumbnail ≤400px là đủ để kiểm duyệt). Ảnh đã bị xóa thì bỏ qua;
 * service media không trả lời thì ném 503 để thử lại sau. URL khác giữ nguyên.
 */
export function createImageResolver(mediaUrl: string, fetchImpl: typeof fetch = fetch) {
  return async (url: string): Promise<string | null> => {
    const match = MEDIA_IMAGE.exec(url);
    if (!match) return url;
    let response: Response;
    try {
      response = await fetchImpl(`${mediaUrl}/media/files/${match[1]}/thumb.webp`, { signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      throw Object.assign(serviceUnavailable('ảnh'), { cause: error });
    }
    if (response.status === 404) return null;
    if (!response.ok) throw serviceUnavailable('ảnh');
    return `data:image/webp;base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`;
  };
}

/** Kiểm duyệt AI chạy nền cho sản phẩm; null khi không bật AI (không có khóa OpenAI). */
export type ProductReviewer = ContentChecker | null;

export function createProductReviewer(apiKey: string | null, mediaUrl: string, fetchImpl: typeof fetch = fetch): ProductReviewer {
  if (!apiKey) return null;
  const resolve = createImageResolver(mediaUrl, fetchImpl);
  return async ({ text, images = [] }) => {
    return openAiModerate(apiKey, { text, images: await resolveImages(images, resolve) }, fetchImpl);
  };
}
