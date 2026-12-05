import { Holy365QtUseCase, kstTodayStartUtc } from '@/holy365/qt/application/holy365-qt.usecase';
import { Holy365QtRepository, Holy365QtRow } from '@/holy365/qt/infrastructure/holy365-qt.repository';
import { Holy365BibleRepository } from '@/holy365/bible/infrastructure/holy365-bible.repository';
import { Holy365QtGenerator } from '@/holy365/qt/infrastructure/holy365-qt-generator.service';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';

const GOOD = JSON.stringify({ title: '사랑', commentary: '해설', questions: ['q1', 'q2', 'q3'] });

function setup(options: { reply?: string | null; configured?: boolean; todayCount?: number } = {}) {
  const rows: Holy365QtRow[] = [];
  const prompts: string[] = [];
  const qtRepository = {
    create: async (creator: Omit<Holy365QtRow, 'id' | 'answers' | 'reflection' | 'createdAt' | 'updatedAt'>) => {
      const row = {
        ...creator,
        id: rows.length + 1,
        answers: creator.questions.map(() => ''),
        reflection: '',
        images: [] as string[],
        tags: [] as string[],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      rows.push(row);
      return row;
    },
    findMine: async (userId: number, id: number) => rows.find(row => row.id === id && row.userId === userId) ?? null,
    list: async (userId: number, _limit: number, _before?: number, tag?: string) =>
      rows.filter(row => row.userId === userId && (!tag || row.tags.includes(tag))).reverse(),
    tags: async (userId: number) => {
      const counts = new Map<string, number>();
      rows.filter(row => row.userId === userId).forEach(row => row.tags.forEach(tag => counts.set(tag, (counts.get(tag) ?? 0) + 1)));
      return [...counts].map(([tag, count]) => ({ tag, count }));
    },
    latest: async (userId: number) => rows.filter(row => row.userId === userId).at(-1) ?? null,
    countSince: async () => options.todayCount ?? 0,
    saveAnswers: async (userId: number, id: number, answers: string[], reflection: string, images: string[], tags: string[]) => {
      Object.assign(rows.find(row => row.id === id && row.userId === userId)!, { answers, reflection, images, tags });
    },
    delete: async (userId: number, id: number) => {
      const index = rows.findIndex(row => row.id === id && row.userId === userId);
      if (index >= 0) rows.splice(index, 1);
    },
  } as unknown as Holy365QtRepository;
  const bibleRepository = {
    verseCountOf: async (_: string, book: number, chapter: number) => (book === 43 && chapter === 3 ? 36 : 25),
    verses: async (_: string, book: number, chapter: number) =>
      Array.from({ length: book === 43 && chapter === 3 ? 36 : 25 }, (_, i) => ({ verse: i + 1, text: `본문 ${chapter}:${i + 1}` })),
  } as unknown as Holy365BibleRepository;
  const generator = {
    isConfigured: () => options.configured ?? true,
    complete: async (_: string, user: string) => {
      prompts.push(user);
      return options.reply === undefined ? GOOD : options.reply;
    },
  } as unknown as Holy365QtGenerator;

  const deleted: string[] = [];
  const awsS3Service = {
    deleteByUrls: async (urls: string[]) => {
      deleted.push(...urls);
    },
  } as unknown as AwsS3Service;

  return { useCase: new Holy365QtUseCase(qtRepository, bibleRepository, generator, awsS3Service), rows, prompts, deleted };
}

const codeOf = (promise: Promise<unknown>) => promise.then(() => null).catch(e => e.getResponse?.().code);
const JOHN_3 = { book: 43, chapter: 3, verseFrom: 16, verseTo: 18 };

describe('Holy365QtUseCase.create', () => {
  it('고른 절만 GPT 에 넘기고, 본문 · 해설 · 질문과 빈 답을 저장한다', async () => {
    const { useCase, prompts } = setup();
    const qt = await useCase.create(1, JOHN_3);

    expect(prompts[0]).toContain('요한복음 3:16-18');
    expect(prompts[0]).toContain('16 본문 3:16');
    expect(prompts[0]).not.toContain('19 본문 3:19');
    expect(qt.verses.map(v => v.verse)).toEqual([16, 17, 18]);
    expect(qt.questions).toEqual(['q1', 'q2', 'q3']);
    expect(qt.answers).toEqual(['', '', '']);
    expect(qt.versionCode).toBe('NKRV');
  });

  it('범위가 틀리면 HOLY365-QT-001 (GPT 를 부르지 않는다)', async () => {
    const { useCase, prompts } = setup();
    expect(await codeOf(useCase.create(1, { book: 43, chapter: 3, verseFrom: 30, verseTo: 40 }))).toBe('HOLY365-QT-001');
    expect(prompts).toHaveLength(0);
  });

  it('GPT 응답이 형식에 맞지 않거나 실패하면 HOLY365-QT-002, 저장하지 않는다', async () => {
    for (const reply of ['{"commentary":"c","questions":["1"]}', null]) {
      const { useCase, rows } = setup({ reply });
      expect(await codeOf(useCase.create(1, JOHN_3))).toBe('HOLY365-QT-002');
      expect(rows).toHaveLength(0);
    }
  });

  it('오늘 10개를 만들었으면 HOLY365-QT-005', async () => {
    const { useCase } = setup({ todayCount: 10 });
    expect(await codeOf(useCase.create(1, JOHN_3))).toBe('HOLY365-QT-005');
  });

  it('OPENAI 키가 없으면 HOLY365-QT-006', async () => {
    const { useCase } = setup({ configured: false });
    expect(await codeOf(useCase.create(1, JOHN_3))).toBe('HOLY365-QT-006');
  });
});

describe('Holy365QtUseCase.save — 내 답과 생각 정리', () => {
  it('답과 생각을 저장한다 (질문 수에 맞춰)', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    const saved = await useCase.save(1, qt.id, { answers: ['a1', 'a2'], reflection: '오늘 느낀 것' });
    expect(saved.answers).toEqual(['a1', 'a2', '']);
    expect(saved.reflection).toBe('오늘 느낀 것');
  });

  it('남의 QT 는 읽지도 저장하지도 못한다 (HOLY365-QT-003)', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    expect(await codeOf(useCase.get(2, qt.id))).toBe('HOLY365-QT-003');
    expect(await codeOf(useCase.save(2, qt.id, { answers: ['x'], reflection: '' }))).toBe('HOLY365-QT-003');
    expect(await codeOf(useCase.delete(2, qt.id))).toBe('HOLY365-QT-003');
  });

  it('생각 정리가 5,000자를 넘으면 HOLY365-QT-004', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    expect(await codeOf(useCase.save(1, qt.id, { answers: [], reflection: '가'.repeat(5001) }))).toBe('HOLY365-QT-004');
  });
});

describe('Holy365QtUseCase.suggestion', () => {
  it('처음이면 마태복음 1:1-15', async () => {
    const { useCase } = setup();
    expect(await useCase.suggestion(1)).toEqual({ book: 40, chapter: 1, verseFrom: 1, verseTo: 15, verseCount: 25 });
  });

  it('지난 QT 다음 절부터', async () => {
    const { useCase } = setup();
    await useCase.create(1, JOHN_3);
    expect(await useCase.suggestion(1)).toEqual({ book: 43, chapter: 3, verseFrom: 19, verseTo: 33, verseCount: 36 });
  });
});

describe('kstTodayStartUtc', () => {
  it('한국 시간 오늘 0시 = 전날 UTC 15시', () => {
    expect(kstTodayStartUtc(new Date('2026-12-03T05:00:00Z'))).toBe('2026-12-02 15:00:00');
    expect(kstTodayStartUtc(new Date('2026-12-03T16:00:00Z'))).toBe('2026-12-03 15:00:00');
  });
});

const IMG = (userId: number, name: string) => `https://artinfo.s3.ap-northeast-2.amazonaws.com/upload/holy365/qt/${userId}/${name}.1.webp`;

describe('Holy365QtUseCase.save — 사진', () => {
  it('사진 주소를 함께 저장하고, 빠진 사진은 S3 에서 지운다', async () => {
    const { useCase, deleted } = setup();
    const qt = await useCase.create(1, JOHN_3);

    await useCase.save(1, qt.id, { answers: [], reflection: '', images: [IMG(1, 'a'), IMG(1, 'b')] });
    const saved = await useCase.save(1, qt.id, { answers: [], reflection: '', images: [IMG(1, 'b')] });

    expect(saved.images).toEqual([IMG(1, 'b')]);
    expect(deleted).toEqual([IMG(1, 'a')]);
  });

  it('images 를 보내지 않으면 기존 사진을 그대로 둔다 (구버전 화면 호환)', async () => {
    const { useCase, deleted } = setup();
    const qt = await useCase.create(1, JOHN_3);
    await useCase.save(1, qt.id, { answers: [], reflection: '', images: [IMG(1, 'a')] });

    const saved = await useCase.save(1, qt.id, { answers: ['답'], reflection: '' });

    expect(saved.images).toEqual([IMG(1, 'a')]);
    expect(deleted).toEqual([]);
  });

  it('남의 사진 주소는 HOLY365-QT-007', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    expect(await codeOf(useCase.save(1, qt.id, { answers: [], reflection: '', images: [IMG(2, 'a')] }))).toBe('HOLY365-QT-007');
  });

  it('QT 를 지우면 사진도 지운다', async () => {
    const { useCase, deleted } = setup();
    const qt = await useCase.create(1, JOHN_3);
    await useCase.save(1, qt.id, { answers: [], reflection: '', images: [IMG(1, 'a')] });

    await useCase.delete(1, qt.id);

    expect(deleted).toEqual([IMG(1, 'a')]);
  });
});

describe('Holy365QtUseCase.create — 장을 넘는 본문', () => {
  it('두 장의 절을 장 정보와 함께 저장하고, chapterTo 를 남긴다', async () => {
    const { useCase, prompts } = setup();
    // 테스트 성경: 요한복음 3장 36절, 그 밖의 장은 25절
    const qt = await useCase.create(1, { book: 43, chapter: 3, verseFrom: 35, chapterTo: 4, verseTo: 2 });

    expect(qt.verses).toEqual([
      { chapter: 3, verse: 35, text: '본문 3:35' },
      { chapter: 3, verse: 36, text: '본문 3:36' },
      { chapter: 4, verse: 1, text: '본문 4:1' },
      { chapter: 4, verse: 2, text: '본문 4:2' },
    ]);
    expect(qt.chapterTo).toBe(4);
    expect(prompts[0]).toContain('요한복음 3:35-4:2');
  });

  it('절 수 제한 없이 여러 장을 고를 수 있다 (요한복음 3:1-5:25 = 36 + 25 + 25 = 86절)', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, { book: 43, chapter: 3, verseFrom: 1, chapterTo: 5, verseTo: 25 });
    expect(qt.verses).toHaveLength(86);
    expect(qt.verses.at(-1)).toEqual({ chapter: 5, verse: 25, text: '본문 5:25' });
  });

  it('끝 장이 권의 장 수를 넘으면 HOLY365-QT-001 (요한복음은 21장)', async () => {
    const { useCase } = setup();
    expect(await codeOf(useCase.create(1, { book: 43, chapter: 20, verseFrom: 1, chapterTo: 22, verseTo: 1 }))).toBe('HOLY365-QT-001');
  });

  it('다음 추천은 끝 장에서 이어진다', async () => {
    const { useCase } = setup();
    await useCase.create(1, { book: 43, chapter: 3, verseFrom: 35, chapterTo: 4, verseTo: 2 });
    expect(await useCase.suggestion(1)).toEqual({ book: 43, chapter: 4, verseFrom: 3, verseTo: 17, verseCount: 25 });
  });
});

describe('Holy365QtUseCase — 해시태그', () => {
  it('태그를 정리해 저장한다 (# 떼기 · 중복 빼기)', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    const saved = await useCase.save(1, qt.id, { answers: [], reflection: '', tags: ['#감사', '은혜', '감사'] });
    expect(saved.tags).toEqual(['감사', '은혜']);
  });

  it('tags 를 보내지 않으면 기존 태그를 그대로 둔다', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    await useCase.save(1, qt.id, { answers: [], reflection: '', tags: ['감사'] });
    const saved = await useCase.save(1, qt.id, { answers: ['답'], reflection: '' });
    expect(saved.tags).toEqual(['감사']);
  });

  it('쓸 수 없는 태그나 10개 초과는 HOLY365-QT-009', async () => {
    const { useCase } = setup();
    const qt = await useCase.create(1, JOHN_3);
    expect(await codeOf(useCase.save(1, qt.id, { answers: [], reflection: '', tags: ['감사!'] }))).toBe('HOLY365-QT-009');
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(await codeOf(useCase.save(1, qt.id, { answers: [], reflection: '', tags: eleven }))).toBe('HOLY365-QT-009');
  });

  it('목록을 태그로 거른다 (#Grace 로 찾아도 grace)', async () => {
    const { useCase } = setup();
    const a = await useCase.create(1, JOHN_3);
    await useCase.create(1, JOHN_3);
    await useCase.save(1, a.id, { answers: [], reflection: '', tags: ['grace'] });

    expect((await useCase.list(1, undefined, '#Grace')).map(row => row.id)).toEqual([a.id]);
    expect(await useCase.list(1, undefined, '감사!')).toEqual([]);
  });

  it('내 태그 목록 — 많이 쓴 순, 같으면 가나다순', async () => {
    const { useCase } = setup();
    const a = await useCase.create(1, JOHN_3);
    const b = await useCase.create(1, JOHN_3);
    await useCase.save(1, a.id, { answers: [], reflection: '', tags: ['은혜', '감사'] });
    await useCase.save(1, b.id, { answers: [], reflection: '', tags: ['감사', '기도'] });

    expect(await useCase.tags(1)).toEqual([
      { tag: '감사', count: 2 },
      { tag: '기도', count: 1 },
      { tag: '은혜', count: 1 },
    ]);
  });
});
