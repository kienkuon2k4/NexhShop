import type { ContentCheck } from '@nextshop/contracts';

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

export function keywordCheck(text: string): ContentCheck {
  const normalized = text.toLowerCase();
  const categories = Object.entries(PROHIBITED_KEYWORDS)
    .filter(([, keywords]) => keywords.some(keyword => normalized.includes(keyword)))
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

export type ContentChecker = (content: { text: string; images?: string[] }) => Promise<ContentCheck>;

/**
 * Kiểm duyệt bằng OpenAI omni-moderation (chữ và tối đa 8 ảnh). Lỗi mạng, khóa hết hạn hay kết quả lạ đều chuyển sang
 * bộ từ khóa: kiểm duyệt không bao giờ làm hỏng việc đăng nội dung, và nội dung không bao giờ lọt qua mà không kiểm.
 */
export function createContentChecker(apiKey: string | null, log: Log, fetchImpl: typeof fetch = fetch): ContentChecker {
  return async ({ text, images = [] }) => {
    const fallback = keywordCheck(text);
    if (!apiKey) return fallback;
    const usable = images.filter(usableImage).slice(0, 8);
    const textInput: Input = { type: 'text', text: text.slice(0, 12_000) };
    const inputs: Input[][] = usable.length
      ? usable.map((url, index) => [...(index === 0 ? [textInput] : []), { type: 'image_url', image_url: { url } }])
      : [[textInput]];
    try {
      const signal = AbortSignal.timeout(15_000);
      const responses = await Promise.all(inputs.map(input => fetchImpl('https://api.openai.com/v1/moderations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'omni-moderation-latest', input }),
        signal,
      })));
      const failed = responses.find(response => !response.ok);
      if (failed) {
        log.warn({ status: failed.status }, 'OpenAI moderation lỗi, dùng bộ từ khóa');
        return fallback;
      }
      const categories = new Set<string>();
      let flagged = false;
      for (const response of responses) {
        const result = (await response.json() as { results?: Array<{ flagged?: unknown; categories?: unknown }> }).results?.[0];
        if (typeof result?.flagged !== 'boolean' || !result.categories || typeof result.categories !== 'object') {
          throw new Error('Kết quả kiểm duyệt không hợp lệ');
        }
        flagged ||= result.flagged;
        for (const [category, matched] of Object.entries(result.categories)) if (matched === true) categories.add(category);
      }
      return { flagged: flagged || categories.size > 0, categories: [...categories] };
    } catch (error) {
      log.warn({ err: error instanceof Error ? error.message : error }, 'Không gọi được OpenAI moderation, dùng bộ từ khóa');
      return fallback;
    }
  };
}
