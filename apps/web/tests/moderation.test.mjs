import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const PROHIBITED_KEYWORDS = {
  violence: ['đánh nhau', 'bạo lực', 'vũ khí', 'súng', 'dao găm', 'chém', 'giết'],
  sexual: ['khiêu dâm', 'sex', 'đồi trụy', '18+'],
  illicit: ['ma túy', 'cần sa', 'chất cấm', 'hút chích'],
  fraud: ['hàng giả', 'lừa đảo', 'tiền giả', 'hack', 'fake'],
  hate: ['chửi thề', 'xúc phạm', 'phân biệt chủng tộc']
};

function localRuleModeration(text) {
  const normalized = text.toLowerCase();
  const matchedCategories = new Set();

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

describe('2. Kiểm thử Bộ lọc kiểm duyệt nội dung (Content Moderation)', () => {
  it('Phát hiện chính xác từ khóa bạo lực', () => {
    const res = localRuleModeration('Sản phẩm này để đánh nhau tự vệ');
    assert.equal(res.flagged, true);
    assert.ok(res.categories.includes('violence'));
  });

  it('Phát hiện chính xác từ khóa gian lận / hàng giả', () => {
    const res = localRuleModeration('Tai nghe bluetooth fake 1:1 cao cấp');
    assert.equal(res.flagged, true);
    assert.ok(res.categories.includes('fraud'));
  });

  it('Cho phép nội dung sản phẩm hợp lệ thông thường', () => {
    const res = localRuleModeration('Nồi chiên không dầu điện tử Philips 6.5L chính hãng bảo hành 24 tháng');
    assert.equal(res.flagged, false);
    assert.equal(res.categories.length, 0);
  });
});
