import { HOLY365_QT_MAX_TAGS, normalizeQtTag, normalizeQtTags } from '@/holy365/qt/domain/holy365-qt-tags';

describe('normalizeQtTag — 해시태그 하나 정리', () => {
  it('앞의 # 과 앞뒤 공백을 떼고, 가운데 공백은 없앤다', () => {
    expect(normalizeQtTag('#감사')).toBe('감사');
    expect(normalizeQtTag('  ##기도 제목 ')).toBe('기도제목');
  });

  it('영문은 소문자로', () => {
    expect(normalizeQtTag('#Grace')).toBe('grace');
  });

  it('글자 · 숫자 · _ 만, 20자까지 — 아니면 null', () => {
    expect(normalizeQtTag('2026_새해')).toBe('2026_새해');
    expect(normalizeQtTag('감사!')).toBeNull();
    expect(normalizeQtTag('#')).toBeNull();
    expect(normalizeQtTag('가'.repeat(21))).toBeNull();
    expect(normalizeQtTag(3)).toBeNull();
  });
});

describe('normalizeQtTags — 목록 정리', () => {
  it('정리한 뒤 중복을 빼고 순서를 지킨다', () => {
    expect(normalizeQtTags(['#감사', '은혜', '감사', '#Grace', 'grace'])).toEqual(['감사', '은혜', 'grace']);
  });

  it('10개까지 — 넘으면 null', () => {
    expect(HOLY365_QT_MAX_TAGS).toBe(10);
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(normalizeQtTags(eleven)).toBeNull();
    expect(normalizeQtTags(eleven.slice(0, 10))).toHaveLength(10);
  });

  it('하나라도 쓸 수 없는 태그거나 배열이 아니면 null', () => {
    expect(normalizeQtTags(['감사', '감사!'])).toBeNull();
    expect(normalizeQtTags('감사')).toBeNull();
  });

  it('빈 배열은 빈 배열', () => {
    expect(normalizeQtTags([])).toEqual([]);
  });
});
