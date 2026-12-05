type Input = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

const maxBody = 16_000_000;

// Bộ từ khóa kiểm duyệt nội bộ dự phòng (Fallback Rule-based Moderation)
// Hoạt động khi khóa OpenAI API hết hạn, chưa cấu hình, hoặc mất kết nối mạng
const PROHIBITED_KEYWORDS: Record<string, string[]> = {
  violence: [
    'đánh nhau', 'bạo lực', 'vũ khí', 'súng', 'dao găm', 'chém', 'giết', 'tự tử',
    'bom', 'mìn', 'thuốc nổ', 'hành hung', 'giết người', 'fight', 'weapon', 'violence', 'gun', 'kill'
  ],
  sexual: [
    'khiêu dâm', 'sex', 'đồi trụy', '18+', 'gợi dục', 'porn', 'adult', 'nude', 'gái gọi'
  ],
  illicit: [
    'ma túy', 'cần sa', 'chất cấm', 'hút chích', 'thuốc phiện', 'heroin', 'bóng cười',
    'chất gây nghiện', 'drugs', 'chất kích thích'
  ],
  fraud: [
    'hàng giả', 'lừa đảo', 'tiền giả', 'hack', 'bán độ', 'fake', 'hàng nhái', 'tài khoản lậu'
  ],
  hate: [
    'chửi thề', 'xúc phạm', 'phân biệt chủng tộc', 'thù hằn'
  ]
};

function localRuleModeration(text: string): { flagged: boolean; categories: string[] } {
  const normalized = text.toLowerCase();
  const matchedCategories = new Set<string>();

  for (const [category, keywords] of Object.entries(PROHIBITED_KEYWORDS)) {
    for (const kw of keywords) {
      if (normalized.includes(kw)) {
        matchedCategories.add(category);
        break;
      }
    }
  }

  return {
    flagged: matchedCategories.size > 0,
    categories: [...matchedCategories]
  };
}

function validImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 7_000_000) return false;
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value)) return true;
  if (value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (Number(request.headers.get('content-length')) > maxBody) {
    return Response.json({ error: 'Ảnh tải lên quá lớn.' }, { status: 413 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Dữ liệu kiểm duyệt không hợp lệ.' }, { status: 400 });
  }

  const { text, images } = body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 12_000 ||
      !Array.isArray(images) || images.length > 8 || !images.every(validImage)) {
    return Response.json({ error: 'Nội dung kiểm duyệt không hợp lệ. Kiểm tra độ dài, định dạng và số lượng ảnh.' }, { status: 400 });
  }

  // Nếu không có khóa OpenAI, dùng ngay bộ lọc quy tắc nội bộ
  if (!key) {
    console.info('Không có OPENAI_API_KEY, sử dụng bộ lọc kiểm duyệt nội bộ.');
    return Response.json(localRuleModeration(text));
  }

  try {
    const textInput: Input = { type: 'text', text };
    const inputs: Input[][] = images.length
      ? images.map((url, index) => [
        ...(index === 0 ? [textInput] : []),
        { type: 'image_url', image_url: { url } },
      ])
      : [[textInput]];
    const signal = AbortSignal.timeout(15_000);
    const responses = await Promise.all(inputs.map(input => fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input }),
      signal,
    })));
    const failedIndex = responses.findIndex(response => !response.ok);
    if (failedIndex !== -1) {
      const response = responses[failedIndex];
      console.warn('OpenAI moderation returned HTTP', response.status);
      
      // Khóa hết hạn hoặc không có quyền (401/403) hoặc rate limit (429):
      // Tự động chuyển sang bộ lọc quy tắc nội bộ để không làm gián đoạn trải nghiệm người dùng
      if (response.status === 401 || response.status === 403 || response.status === 429) {
        console.warn('OpenAI API gặp sự cố phân quyền/hết hạn, chuyển sang kiểm duyệt nội bộ dự phòng.');
        return Response.json(localRuleModeration(text));
      }
      
      if (response.status === 400 || response.status === 413 || response.status === 422) {
        const detail = images.length
          ? `Hãy kiểm tra định dạng, kích thước và khả năng truy cập của ảnh số ${failedIndex + 1}.`
          : 'Hãy kiểm tra nội dung văn bản.';
        return Response.json({ error: `OpenAI không đọc được dữ liệu kiểm duyệt. ${detail}` }, { status: 422 });
      }
      
      // Các lỗi khác của OpenAI: fallback kiểm duyệt nội bộ
      return Response.json(localRuleModeration(text));
    }
    const categories = new Set<string>();
    let flagged = false;
    for (const response of responses) {
      const data = await response.json();
      const result = data.results?.[0];
      if (typeof result?.flagged !== 'boolean' || !result.categories || typeof result.categories !== 'object') {
        throw new Error('Invalid moderation response');
      }
      flagged ||= result.flagged;
      for (const [category, matched] of Object.entries(result.categories)) {
        if (matched === true) categories.add(category);
      }
    }
    return Response.json({ flagged: flagged || categories.size > 0, categories: [...categories] });
  } catch (error) {
    console.warn('Lỗi kết nối OpenAI moderation, kích hoạt bộ kiểm duyệt nội bộ dự phòng:', error instanceof Error ? error.message : error);
    return Response.json(localRuleModeration(text));
  }
}
