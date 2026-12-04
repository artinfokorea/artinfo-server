import {
  buildQtPrompt,
  holy365BookNameKo,
  parseQtResult,
  passageLabel,
  sanitizeAnswers,
  suggestNextPassage,
  validatePassage,
} from '@/holy365/qt/domain/holy365-qt';

describe('holy365BookNameKo', () => {
  it('1 = 창세기, 40 = 마태복음, 66 = 요한계시록', () => {
    expect(holy365BookNameKo(1)).toBe('창세기');
    expect(holy365BookNameKo(40)).toBe('마태복음');
    expect(holy365BookNameKo(66)).toBe('요한계시록');
  });
});

describe('passageLabel', () => {
  it('여러 절이면 범위로, 한 절이면 그 절만', () => {
    expect(passageLabel({ book: 43, chapter: 3, verseFrom: 16, verseTo: 21 })).toBe('요한복음 3:16-21');
    expect(passageLabel({ book: 19, chapter: 23, verseFrom: 1, verseTo: 1 })).toBe('시편 23:1');
  });
});

describe('validatePassage — 절 수 제한 없음', () => {
  it('장 안의 범위면 통과', () => {
    expect(validatePassage({ book: 43, chapter: 3, verseFrom: 1, verseTo: 21 }, 36)).toBe(true);
  });

  it('한 장 전체도 통과 (시편 119편 176절)', () => {
    expect(validatePassage({ book: 19, chapter: 119, verseFrom: 1, verseTo: 176 }, 176)).toBe(true);
  });

  it('시작이 끝보다 크거나, 장을 넘거나, 0절이면 실패', () => {
    expect(validatePassage({ book: 43, chapter: 3, verseFrom: 5, verseTo: 4 }, 36)).toBe(false);
    expect(validatePassage({ book: 43, chapter: 3, verseFrom: 30, verseTo: 37 }, 36)).toBe(false);
    expect(validatePassage({ book: 43, chapter: 3, verseFrom: 0, verseTo: 3 }, 36)).toBe(false);
  });

  it('없는 권 · 장이면 실패', () => {
    expect(validatePassage({ book: 67, chapter: 1, verseFrom: 1, verseTo: 3 }, 10)).toBe(false);
    expect(validatePassage({ book: 1, chapter: 51, verseFrom: 1, verseTo: 3 }, 10)).toBe(false);
  });
});

describe('suggestNextPassage — 지난 QT 다음 본문 (15절씩)', () => {
  it('처음이면 마태복음 1:1-15', () => {
    expect(suggestNextPassage(null, 25)).toEqual({ book: 40, chapter: 1, verseFrom: 1, verseTo: 15 });
  });

  it('같은 장에 남은 절이 있으면 이어서, 장 끝을 넘지 않게', () => {
    expect(suggestNextPassage({ book: 43, chapter: 3, verseFrom: 1, verseTo: 15 }, 36, 36)).toEqual({ book: 43, chapter: 3, verseFrom: 16, verseTo: 30 });
    expect(suggestNextPassage({ book: 43, chapter: 3, verseFrom: 16, verseTo: 30 }, 36, 36)).toEqual({ book: 43, chapter: 3, verseFrom: 31, verseTo: 36 });
  });

  it('장을 다 읽었으면 다음 장 1절부터 (다음 장 절 수로 자른다)', () => {
    expect(suggestNextPassage({ book: 43, chapter: 3, verseFrom: 31, verseTo: 36 }, 36, 54)).toEqual({ book: 43, chapter: 4, verseFrom: 1, verseTo: 15 });
    expect(suggestNextPassage({ book: 19, chapter: 116, verseFrom: 1, verseTo: 19 }, 19, 2)).toEqual({ book: 19, chapter: 117, verseFrom: 1, verseTo: 2 });
  });

  it('권의 마지막 장이면 다음 권, 요한계시록 끝이면 창세기로', () => {
    expect(suggestNextPassage({ book: 40, chapter: 28, verseFrom: 16, verseTo: 20 }, 20, 45)).toEqual({ book: 41, chapter: 1, verseFrom: 1, verseTo: 15 });
    expect(suggestNextPassage({ book: 66, chapter: 22, verseFrom: 16, verseTo: 21 }, 21, 31)).toEqual({ book: 1, chapter: 1, verseFrom: 1, verseTo: 15 });
  });
});

describe('buildQtPrompt — 합동(총신) 개혁주의 관점', () => {
  const prompt = buildQtPrompt({ book: 43, chapter: 3, verseFrom: 16, verseTo: 17 }, [
    { verse: 16, text: '하나님이 세상을 이처럼 사랑하사' },
    { verse: 17, text: '하나님이 그 아들을 세상에 보내신 것은' },
  ]);

  it('신학적 기준을 시스템 프롬프트에 담는다', () => {
    expect(prompt.system).toContain('대한예수교장로회(합동)');
    expect(prompt.system).toContain('총신');
    expect(prompt.system).toContain('웨스트민스터 신앙고백');
    expect(prompt.system).toContain('JSON');
  });

  it('본문은 서버가 가진 성경 그대로 절 번호와 함께 넘긴다', () => {
    expect(prompt.user).toContain('요한복음 3:16-17');
    expect(prompt.user).toContain('16 하나님이 세상을 이처럼 사랑하사');
    expect(prompt.user).toContain('17 하나님이 그 아들을 세상에 보내신 것은');
  });
});

describe('parseQtResult — GPT 응답 검증', () => {
  it('제목 · 해설 · 질문 3~4개를 받는다 (공백 정리)', () => {
    const result = parseQtResult(JSON.stringify({ title: ' 사랑 ', commentary: ' 해설 ', questions: [' 질문1 ', '질문2', '질문3'] }));
    expect(result).toEqual({ title: '사랑', commentary: '해설', questions: ['질문1', '질문2', '질문3'] });
  });

  it('질문이 4개를 넘으면 앞의 4개만', () => {
    expect(parseQtResult(JSON.stringify({ title: 't', commentary: 'c', questions: ['1', '2', '3', '4', '5'] }))?.questions).toEqual(['1', '2', '3', '4']);
  });

  it('질문이 3개보다 적거나, 해설이 없거나, JSON 이 아니면 null', () => {
    expect(parseQtResult(JSON.stringify({ title: 't', commentary: 'c', questions: ['1', '2'] }))).toBeNull();
    expect(parseQtResult(JSON.stringify({ title: 't', commentary: ' ', questions: ['1', '2', '3'] }))).toBeNull();
    expect(parseQtResult('not json')).toBeNull();
    expect(parseQtResult(JSON.stringify({ title: 't', commentary: 'c', questions: [1, 2, 3] }))).toBeNull();
  });

  it('제목이 없으면 빈 문자열', () => {
    expect(parseQtResult(JSON.stringify({ commentary: 'c', questions: ['1', '2', '3'] }))?.title).toBe('');
  });
});

describe('sanitizeAnswers — 질문 수에 맞춰 답을 정리', () => {
  it('질문 수만큼 맞추고(모자라면 빈 칸) 문자열이 아니면 빈 칸', () => {
    expect(sanitizeAnswers(['a', 'b'], 3)).toEqual(['a', 'b', '']);
    expect(sanitizeAnswers(['a', 'b', 'c', 'd'], 3)).toEqual(['a', 'b', 'c']);
    expect(sanitizeAnswers([1, null, 'c'] as unknown[], 3)).toEqual(['', '', 'c']);
  });

  it('답 하나가 3,000자를 넘으면 null', () => {
    expect(sanitizeAnswers(['가'.repeat(3001)], 3)).toBeNull();
    expect(sanitizeAnswers(['가'.repeat(3000)], 3)).toEqual(['가'.repeat(3000), '', '']);
  });
});

describe('장을 넘는 본문 (chapterTo)', () => {
  it('passageLabel — 창세기 1:1-2:3', () => {
    expect(passageLabel({ book: 1, chapter: 1, verseFrom: 1, chapterTo: 2, verseTo: 3 })).toBe('창세기 1:1-2:3');
    expect(passageLabel({ book: 43, chapter: 3, verseFrom: 16, chapterTo: 3, verseTo: 21 })).toBe('요한복음 3:16-21');
  });

  it('validatePassage — 장마다 절 수를 받아 전체 절 수로 판단', () => {
    // 창세기 1장 31절, 2장 25절 → 1:1-2:3 = 34절
    expect(validatePassage({ book: 1, chapter: 1, verseFrom: 1, chapterTo: 2, verseTo: 3 }, [31, 25])).toBe(true);
    // 1:1-3:24 = 80절 → 통과 (제한 없음)
    expect(validatePassage({ book: 1, chapter: 1, verseFrom: 1, chapterTo: 3, verseTo: 24 }, [31, 25, 24])).toBe(true);
    // 끝 장의 절 수를 넘으면 실패
    expect(validatePassage({ book: 1, chapter: 1, verseFrom: 30, chapterTo: 2, verseTo: 26 }, [31, 25])).toBe(false);
    // 시작 절이 시작 장의 절 수를 넘으면 실패
    expect(validatePassage({ book: 1, chapter: 1, verseFrom: 32, chapterTo: 2, verseTo: 1 }, [31, 25])).toBe(false);
  });

  it('validatePassage — 끝 장이 시작 장보다 앞이거나, 권의 장 수를 넘거나, 절 수 목록이 모자라면 실패', () => {
    expect(validatePassage({ book: 1, chapter: 2, verseFrom: 1, chapterTo: 1, verseTo: 3 }, [25, 31])).toBe(false);
    expect(validatePassage({ book: 1, chapter: 50, verseFrom: 20, chapterTo: 51, verseTo: 1 }, [26, 10])).toBe(false);
    expect(validatePassage({ book: 1, chapter: 1, verseFrom: 31, chapterTo: 3, verseTo: 1 }, [31, 25])).toBe(false);
  });

  it('validatePassage — 가운데 장도 센다 (시편 117 전체 + 앞뒤)', () => {
    // 시편 116:19 ~ 118:1 = 1 + 2 + 1 = 4절
    expect(validatePassage({ book: 19, chapter: 116, verseFrom: 19, chapterTo: 118, verseTo: 1 }, [19, 2, 29])).toBe(true);
  });

  it('suggestNextPassage — 지난 QT 가 장을 넘었으면 끝 장 기준으로 이어서', () => {
    expect(suggestNextPassage({ book: 1, chapter: 1, verseFrom: 1, chapterTo: 2, verseTo: 3 }, 25, 24)).toEqual({
      book: 1,
      chapter: 2,
      verseFrom: 4,
      verseTo: 18,
    });
  });

  it('buildQtPrompt — 장을 넘으면 절 앞에 장:절', () => {
    const prompt = buildQtPrompt({ book: 1, chapter: 1, verseFrom: 31, chapterTo: 2, verseTo: 1 }, [
      { chapter: 1, verse: 31, text: '보시기에 심히 좋았더라' },
      { chapter: 2, verse: 1, text: '천지와 만물이 다 이루어지니라' },
    ]);
    expect(prompt.user).toContain('창세기 1:31-2:1');
    expect(prompt.user).toContain('1:31 보시기에 심히 좋았더라');
    expect(prompt.user).toContain('2:1 천지와 만물이 다 이루어지니라');
  });
});
