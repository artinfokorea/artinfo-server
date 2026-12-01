import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OnchurchHymnController } from './onchurch-hymn.controller';

const admin = { id: 2, name: '관리자', email: 'test@example.com' };

function setup(church: { ownerId: number } | null = { ownerId: 7 }, isTest = true) {
  const s3 = { readObject: jest.fn().mockResolvedValue(Buffer.from([1, 2, 3])) };
  const managers = { resolveManagedChurch: jest.fn().mockResolvedValue(church) };
  const users = { findOneOrThrowById: jest.fn().mockResolvedValue({ isTest }) };
  return { s3, controller: new OnchurchHymnController(s3 as any, managers as any, users as any) };
}

describe('새찬송가 악보 조회', () => {
  it('테스트 교회 관리자가 요청한 한 쪽의 이미지를 반환한다', async () => {
    const { controller, s3 } = setup();
    await expect(controller.slide(admin, 21, 6)).resolves.toEqual({ data: 'data:image/png;base64,AQID' });
    expect(s3.readObject).toHaveBeenCalledWith('prod/onchurch/hymnal/2026-04-hy/021/006.png');
  });

  it('데크레센도 판은 해당 판의 이미지 경로에서 읽는다', async () => {
    const { controller, s3 } = setup();
    await expect(controller.slide(admin, 645, 1, 'decrecendo-wide')).resolves.toEqual({ data: 'data:image/png;base64,AQID' });
    expect(s3.readObject).toHaveBeenCalledWith('prod/onchurch/hymnal/decrecendo-wide/645/001.png');
  });

  it('관리 권한이 없거나 시험 대상이 아니면 저장소를 읽지 않는다', async () => {
    for (const { controller, s3 } of [setup(null), setup({ ownerId: 7 }, false)]) {
      await expect(controller.slide(admin, 21, 1)).rejects.toThrow(ForbiddenException);
      expect(s3.readObject).not.toHaveBeenCalled();
    }
  });

  it('지원 범위 밖 번호와 쪽수를 거부한다', async () => {
    const { controller, s3 } = setup();
    for (const [number, page] of [
      [0, 1],
      [646, 1],
      [21, 0],
      [21, 21],
    ]) {
      await expect(controller.slide(admin, number, page)).rejects.toThrow(BadRequestException);
    }
    expect(s3.readObject).not.toHaveBeenCalled();
  });
});

describe('예배 PPT 기본 자료', () => {
  it('교독문 137개, 찬송가 645개와 사도신경을 반환한다', async () => {
    const { controller } = setup();
    const result = await controller.materials(admin);
    expect(result.readings).toHaveLength(137);
    expect(result.readings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ number: 99, pages: 7, paragraphs: expect.arrayContaining([expect.stringContaining('온 땅은 여호와를 두려워하며')]) }),
      ]),
    );
    expect(result.readings.every(reading => reading.paragraphs.length > 0)).toBe(true);
    expect(result.hymnPages).toHaveLength(645);
    expect(result.creed.at(-1)).toBe('아멘');
  });

  it('보충 교독문은 서버 자료에서 JPEG를 읽는다', async () => {
    const { controller } = setup();
    const { data } = await controller.readingSlide(admin, 99, 1);
    expect(data).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  });

  it('드라이브 교독문은 서버가 원본 이미지를 가져온다', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(Buffer.from([255, 216, 255]), { headers: { 'content-type': 'image/jpeg' } }));
    try {
      const { controller } = setup();
      await expect(controller.readingSlide(admin, 1, 1)).resolves.toEqual({ data: 'data:image/jpeg;base64,/9j/' });
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://drive.usercontent.google.com/download?id=1Eavy5YC6BVjRjI2ehaQ4uSQbEORCD4Eu&export=download',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('권한이 없거나 번호 및 쪽수가 잘못되면 자료를 제공하지 않는다', async () => {
    const { controller: unauthorized } = setup({ ownerId: 7 }, false);
    await expect(unauthorized.materials(admin)).rejects.toThrow(ForbiddenException);
    await expect(unauthorized.readingSlide(admin, 99, 1)).rejects.toThrow(ForbiddenException);
    const { controller } = setup();
    await expect(controller.readingSlide(admin, 99, 8)).rejects.toThrow(BadRequestException);
    await expect(controller.readingSlide(admin, 138, 1)).rejects.toThrow(BadRequestException);
  });
});
