type Input = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

const maxBody = 16_000_000;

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
  if (!key) return Response.json({ error: 'Kiểm duyệt AI chưa được cấu hình.' }, { status: 503 });
  if (Number(request.headers.get('content-length')) > maxBody) {
    return Response.json({ error: 'Ảnh tải lên quá lớn.' }, { status: 413 });
  }

  let body;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error('Missing body');
    const decoder = new TextDecoder();
    let content = '';
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        await reader.cancel();
        return Response.json({ error: 'Ảnh tải lên quá lớn.' }, { status: 413 });
      }
      content += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(content + decoder.decode());
  } catch {
    return Response.json({ error: 'Dữ liệu kiểm duyệt không hợp lệ.' }, { status: 400 });
  }

  const { text, images } = body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 12_000 ||
      !Array.isArray(images) || images.length > 8 || !images.every(validImage)) {
    return Response.json({ error: 'Nội dung kiểm duyệt không hợp lệ. Kiểm tra độ dài, định dạng và số lượng ảnh.' }, { status: 400 });
  }

  try {
    const textInput: Input = { type: 'text', text };
    const inputs: Input[][] = images.length
      ? images.map((url, index) => [
        ...(index === 0 ? [textInput] : []),
        { type: 'image_url', image_url: { url } },
      ])
      : [[textInput]];
    const signal = AbortSignal.timeout(25_000);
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
      if (response.status === 401 || response.status === 403) {
        return Response.json({ error: 'OpenAI từ chối khóa API hoặc quyền truy cập kiểm duyệt. Hãy kiểm tra cấu hình trên máy chủ.' }, { status: 503 });
      }
      if (response.status === 400 || response.status === 413 || response.status === 422) {
        const detail = images.length
          ? `Hãy kiểm tra định dạng, kích thước và khả năng truy cập của ảnh số ${failedIndex + 1}.`
          : 'Hãy kiểm tra nội dung văn bản.';
        return Response.json({ error: `OpenAI không đọc được dữ liệu kiểm duyệt. ${detail}` }, { status: 422 });
      }
      if (response.status === 429) {
        return Response.json({ error: 'OpenAI đang giới hạn yêu cầu kiểm duyệt. Vui lòng thử lại sau.' }, { status: 503 });
      }
      throw new Error('Moderation request failed');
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
    if (error instanceof Error && error.name === 'TimeoutError') {
      console.warn('OpenAI moderation timed out');
      return Response.json({ error: 'OpenAI phản hồi quá lâu. Vui lòng thử lại.' }, { status: 503 });
    }
    if (error instanceof TypeError) {
      const cause = error.cause as { code?: string } | undefined;
      console.warn('OpenAI moderation connection failed', cause?.code ?? 'UNKNOWN');
      return Response.json({ error: 'Máy chủ NextShop không kết nối được với OpenAI. Hãy kiểm tra kết nối mạng của máy chạy web.' }, { status: 503 });
    }
    return Response.json({ error: 'Kiểm duyệt AI tạm thời không khả dụng. Vui lòng thử lại.' }, { status: 503 });
  }
}
