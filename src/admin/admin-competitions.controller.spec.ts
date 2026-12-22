import { DataSource } from 'typeorm';
import { AdminCompetitionsController } from '@/admin/admin-competitions.controller';
import { CompetitionRepository } from '@/competition/competition.repository';

/**
 * 기대값:
 * - 검토 중(REVIEW)이고 삭제되지 않은 공고만, 최근 등록순으로 준다. 접수가 끝난 공고도 빠지지 않는다.
 * - 기본 1쪽 20건. 숫자가 아닌 page 는 1쪽으로 본다.
 */
describe('AdminCompetitionsController', () => {
  const setup = (rows: unknown[]) => {
    const query = jest.fn().mockResolvedValue(rows);
    return { query, controller: new AdminCompetitionsController(new CompetitionRepository({ query } as unknown as DataSource)) };
  };

  it('검토 중 공고를 전체 수와 함께 준다', async () => {
    const { query, controller } = setup([
      { id: 919, title: '제1회 콩쿠르', open_at: '2026-12-01', close_at: '2026-12-31', status: 'REVIEW', phase: 'OPEN', user_id: 7, total_count: 21 },
    ]);

    const result = await controller.reviews('2');

    expect(result.totalCount).toBe(21);
    expect(result.competitions).toHaveLength(1);
    expect(result.competitions[0]).toMatchObject({ id: 919, title: '제1회 콩쿠르', status: 'REVIEW', authorId: 7, closeAt: '2026-12-31' });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain(`c.deleted_at IS NULL AND c.status = 'REVIEW'`);
    expect(sql).toContain('ORDER BY c.created_at DESC, c.id DESC');
    expect(sql).not.toContain(`phase <> 'CLOSED'`);
    expect(params).toEqual([20, 20]);
  });

  it('검토할 공고가 없으면 빈 목록', async () => {
    const { query, controller } = setup([]);
    expect(await controller.reviews('abc')).toEqual({ competitions: [], totalCount: 0 });
    expect(query.mock.calls[0][1]).toEqual([20, 0]);
  });
});
