import { DataSource } from 'typeorm';
import { AdminInquiriesRepository } from '@/admin/repository/admin-inquiries.repository';
import { AdminInquiriesService } from '@/admin/admin-inquiries.service';
import { AdminInquiryNotFound } from '@/admin/domain/artinfo-admin.exception';

/**
 * 기대값:
 * - 목록: 최신순, 기본 1쪽 20건, 이메일은 마스킹, 본문은 내려주지 않는다.
 * - 상세: 답장할 수 있게 이메일 원문과 본문 전체를 내려준다. 없으면 ADMIN-006 (404).
 */
describe('AdminInquiriesService', () => {
  const createdAt = new Date('2026-12-21T03:00:00.000Z');
  const setup = (...results: unknown[]) => {
    const query = jest.fn();
    results.forEach(result => query.mockResolvedValueOnce(result));
    const service = new AdminInquiriesService(new AdminInquiriesRepository({ query } as unknown as DataSource));
    return { query, service };
  };

  it('목록은 이메일을 가리고 페이지 정보를 함께 준다', async () => {
    const { query, service } = setup([{ total: 41 }], [{ id: 7, title: '등록 문의', email: 'singer@example.com', createdAt }]);

    const result = await service.list({ page: 2 });

    expect(result).toEqual({
      total: 41,
      page: 2,
      size: 20,
      totalPages: 3,
      inquiries: [{ id: 7, title: '등록 문의', email: 'si***@example.com', createdAt }],
    });
    expect(query.mock.calls[1][0]).toContain('ORDER BY created_at DESC, id DESC');
    expect(query.mock.calls[1][1]).toEqual([20, 20]);
  });

  it('문의가 없으면 빈 목록과 0쪽을 준다', async () => {
    const { service } = setup([{ total: 0 }], []);
    expect(await service.list({})).toEqual({ total: 0, page: 1, size: 20, totalPages: 0, inquiries: [] });
  });

  it('상세는 본문과 이메일 원문을 준다', async () => {
    const row = { id: 7, title: '등록 문의', email: 'singer@example.com', contents: '첫 줄\n둘째 줄', createdAt };
    const { query, service } = setup([row]);

    expect(await service.detail(7)).toEqual({ id: 7, title: '등록 문의', email: 'singer@example.com', contents: '첫 줄\n둘째 줄', createdAt });
    expect(query.mock.calls[0][1]).toEqual([7]);
  });

  it('없는 문의는 404', async () => {
    const { service } = setup([]);
    await expect(service.detail(999)).rejects.toBeInstanceOf(AdminInquiryNotFound);
  });
});
