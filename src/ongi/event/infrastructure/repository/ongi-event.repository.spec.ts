import { Repository } from 'typeorm';
import { OngiEvent } from '@/ongi/event/domain/entity/ongi-event.entity';
import { OngiEventRepository } from '@/ongi/event/infrastructure/repository/ongi-event.repository';
import { OngiEventReminderService } from '@/ongi/event/application/service/ongi-event-reminder.service';
import { OngiPushService } from '@/ongi/push/application/service/ongi-push.service';
import { SchedulerLockService } from '@/common/scheduler/scheduler-lock.service';

/**
 * TypeORM(postgres) 는 UPDATE ... RETURNING 결과를 [행들, 바뀐 수] 로 준다.
 * 이걸 행 목록으로 읽으면 받는 사람이 빈 목록이 돼, 발송됨으로 표시만 되고 푸시는 아무에게도 가지 않는다.
 */
const row = {
  id: 7,
  group_id: 3,
  title: '할머니 생신',
  event_time: '19:30',
  notify_user_ids: [11, 12],
  next_occurrence: '2026-12-25',
};

const repositoryReturning = (...results: unknown[]) => {
  const query = jest.fn();
  results.forEach(result => query.mockResolvedValueOnce(result));
  const typeorm = { query, create: (value: Partial<OngiEvent>) => value, find: jest.fn().mockResolvedValue([]) };

  return new OngiEventRepository(typeorm as unknown as Repository<OngiEvent>);
};

describe('일정 리마인드 점유', () => {
  it('하루 전 — 점유한 일정과 받는 사람을 그대로 돌려준다', async () => {
    const events = await repositoryReturning([[row], 1]).claimDueDayReminders(new Date());

    expect(events).toEqual([{ id: 7, groupId: 3, title: '할머니 생신', eventTime: '19:30', notifyUserIds: [11, 12], nextOccurrence: '2026-12-25' }]);
  });

  it('1시간 전 — 여러 건이면 모두 돌려준다', async () => {
    const events = await repositoryReturning([[row, { ...row, id: 8, notify_user_ids: [13] }], 2]).claimDueHourReminders(new Date());

    expect(events.map(e => [e.id, e.notifyUserIds])).toEqual([
      [7, [11, 12]],
      [8, [13]],
    ]);
  });

  it('보낼 것이 없으면 빈 목록', async () => {
    expect(await repositoryReturning([[], 0]).claimDueDayReminders(new Date())).toEqual([]);
  });
});

describe('일정 리마인더 틱', () => {
  it('하루 전·1시간 전 푸시를 알림 대상에게 한 번씩 보낸다', async () => {
    const notifyUsers = jest.fn();
    const lock = { runExclusive: (_name: string, _ttl: number, task: () => Promise<void>) => task() };
    const service = new OngiEventReminderService(
      repositoryReturning([[row], 1], [[row], 1]),
      { notifyUsers } as unknown as OngiPushService,
      lock as unknown as SchedulerLockService,
    );

    await service.tick();

    const data = { type: 'event_reminder', groupId: '3', eventId: '7' };
    expect(notifyUsers.mock.calls).toEqual([
      [[11, 12], { title: '온기', body: "내일 '할머니 생신' 일정이 있어요 (오후 7:30) ⏰", data, category: 'event' }],
      [[11, 12], { title: '온기', body: "1시간 뒤 '할머니 생신' 일정이 있어요 ⏰", data, category: 'event' }],
    ]);
  });
});
