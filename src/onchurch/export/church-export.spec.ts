import { buildExportCsv, collectFileUrls, fileZipPath, signExportTicket, verifyExportTicket } from '@/onchurch/export/church-export';

describe('교회 자료 내보내기', () => {
  describe('buildExportCsv', () => {
    it('엑셀이 한글을 읽도록 BOM 을 붙이고, 머리글은 한국어로 바꾼다', () => {
      const csv = buildExportCsv([{ name: '홍길동', phone: '010-1234-5678' }]);
      expect(csv).toBe('﻿이름,전화번호\r\n홍길동,010-1234-5678\r\n');
    });

    it('쉼표·따옴표·줄바꿈이 든 값은 따옴표로 감싼다', () => {
      const csv = buildExportCsv([{ memo: 'a,b "c"\n둘째 줄' }]);
      expect(csv).toBe('﻿메모\r\n"a,b ""c""\n둘째 줄"\r\n');
    });

    it('날짜는 한국 시간, 객체·배열은 JSON, null 은 빈 칸', () => {
      const csv = buildExportCsv([{ created_at: new Date('2026-12-04T01:02:03Z'), tags: ['a'], memo: null }]);
      expect(csv).toBe('﻿등록일,tags,메모\r\n2026-12-04 10:02:03,"[""a""]",\r\n');
    });

    it('수식으로 실행될 수 있는 값은 앞에 작은따옴표를 붙인다', () => {
      const csv = buildExportCsv([{ name: '=HYPERLINK("x")' }]);
      expect(csv).toBe('﻿이름\r\n"\'=HYPERLINK(""x"")"\r\n');
    });

    it('행이 없으면 빈 파일 대신 안내 문구', () => {
      expect(buildExportCsv([])).toBe('﻿자료 없음\r\n');
    });
  });

  describe('collectFileUrls', () => {
    it('우리 S3 주소만 모으고 중복은 한 번만, 문자열 속 JSON 안의 주소도 찾는다', () => {
      const rows = [
        { photo_url: 'https://artinfo.s3.ap-northeast-2.amazonaws.com/production/a.webp', video_url: 'https://youtu.be/x' },
        { blocks: [{ src: 'https://artinfo.s3.ap-northeast-2.amazonaws.com/production/b.png' }] },
        { content: '<img src="https://artinfo.s3.ap-northeast-2.amazonaws.com/production/a.webp">' },
      ];
      expect(collectFileUrls(rows)).toEqual([
        'https://artinfo.s3.ap-northeast-2.amazonaws.com/production/a.webp',
        'https://artinfo.s3.ap-northeast-2.amazonaws.com/production/b.png',
      ]);
    });
  });

  describe('fileZipPath', () => {
    it('표 폴더 아래 파일 이름으로, 이름이 겹치면 번호를 붙인다', () => {
      const used = new Set<string>();
      expect(fileZipPath('갤러리', 'https://artinfo.s3.ap-northeast-2.amazonaws.com/x/%ED%95%9C.jpg', used)).toBe('첨부파일/갤러리/한.jpg');
      expect(fileZipPath('갤러리', 'https://artinfo.s3.ap-northeast-2.amazonaws.com/y/%ED%95%9C.jpg', used)).toBe('첨부파일/갤러리/한 (2).jpg');
    });
  });

  describe('내려받기 티켓', () => {
    const secret = 'test-secret';
    const now = 1_800_000_000_000;

    it('발급한 티켓은 5분 안에 같은 교회·사용자로 풀린다', () => {
      const ticket = signExportTicket({ churchId: 12, userId: 34 }, secret, now);
      expect(verifyExportTicket(ticket, secret, now + 4 * 60_000)).toEqual({ churchId: 12, userId: 34 });
    });

    it('5분이 지나거나, 다른 키거나, 내용을 바꾸면 거절한다', () => {
      const ticket = signExportTicket({ churchId: 12, userId: 34 }, secret, now);
      expect(verifyExportTicket(ticket, secret, now + 6 * 60_000)).toBeNull();
      expect(verifyExportTicket(ticket, 'other', now)).toBeNull();
      const [, sig] = ticket.split('.');
      const forged = `${Buffer.from(JSON.stringify({ c: 99, u: 34, e: now + 60_000 })).toString('base64url')}.${sig}`;
      expect(verifyExportTicket(forged, secret, now)).toBeNull();
      expect(verifyExportTicket('garbage', secret, now)).toBeNull();
    });
  });
});
