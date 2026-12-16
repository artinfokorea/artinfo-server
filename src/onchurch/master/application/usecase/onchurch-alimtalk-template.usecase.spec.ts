import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  OnchurchCreateAlimtalkTemplateUseCase,
  OnchurchListAlimtalkTemplatesUseCase,
} from '@/onchurch/master/application/usecase/onchurch-alimtalk-template.usecase';

const MASTER = { id: 1, role: 'master' };
const APPROVED = {
  templateId: 'KA01TP261215115409421yFUxR00bW3D',
  name: '회원가입-2',
  content: '#{교회명}, 온교회에 가입해 주셔서 감사합니다.',
  variables: ['#{교회명}'],
  status: 'APPROVED',
  channelId: 'KA01PF261215114020641DrWzaH9uF02',
};

function make(role = 'master') {
  const userRepository = { findOneOrThrowById: jest.fn().mockResolvedValue({ ...MASTER, role }) };
  const rows: any[] = [];
  const templateRepository = {
    create: jest.fn(async (p: any) => {
      const row = { id: rows.length + 1, createdAt: new Date('2026-12-16T00:00:00Z'), ...p };
      rows.push(row);
      return row.id;
    }),
    findAll: jest.fn(async () => rows),
    findById: jest.fn(async (id: number) => rows.find(r => r.id === id) ?? null),
    findByTemplateId: jest.fn(async (t: string) => rows.find(r => r.templateId === t) ?? null),
    deleteById: jest.fn(),
  };
  const systemService = { getKakaoAlimtalkTemplate: jest.fn().mockResolvedValue(APPROVED) };
  const create = new OnchurchCreateAlimtalkTemplateUseCase(userRepository as any, templateRepository as any, systemService as any);
  const list = new OnchurchListAlimtalkTemplatesUseCase(userRepository as any, templateRepository as any, systemService as any);
  return { create, list, templateRepository, systemService };
}

describe('알림톡 템플릿 저장', () => {
  it('마스터가 아니면 저장할 수 없다', async () => {
    const { create } = make('admin');
    await expect(create.execute(1, { title: '가입', templateId: 'KA01TP261215115409421yFUxR00bW3D' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('CoolSMS 에 없는 템플릿 ID 는 저장하지 않는다', async () => {
    const { create, systemService, templateRepository } = make();
    systemService.getKakaoAlimtalkTemplate.mockResolvedValue(null);
    await expect(create.execute(1, { title: '가입', templateId: 'KA01TP_NOPE' })).rejects.toThrow(
      'CoolSMS에서 템플릿을 찾을 수 없습니다. 템플릿 ID를 확인해주세요.',
    );
    expect(templateRepository.create).not.toHaveBeenCalled();
  });

  it('제목·템플릿 ID 를 저장하고 CoolSMS 의 본문·변수·승인 상태를 함께 돌려준다', async () => {
    const { create, templateRepository } = make();
    const saved = await create.execute(1, { title: '가입 안내', templateId: 'KA01TP261215115409421yFUxR00bW3D' });
    expect(templateRepository.create).toHaveBeenCalledWith({ ownerId: 1, title: '가입 안내', templateId: 'KA01TP261215115409421yFUxR00bW3D' });
    expect(saved.title).toBe('가입 안내');
    expect(saved.detail?.status).toBe('APPROVED');
    expect(saved.detail?.variables).toEqual(['#{교회명}']);
  });

  it('같은 템플릿 ID 를 두 번 저장할 수 없다', async () => {
    const { create } = make();
    await create.execute(1, { title: '가입 안내', templateId: 'KA01TP261215115409421yFUxR00bW3D' });
    await expect(create.execute(1, { title: '또', templateId: 'KA01TP261215115409421yFUxR00bW3D' })).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('알림톡 템플릿 목록', () => {
  it('CoolSMS 조회가 실패한 템플릿은 detail 을 null 로 두고 목록은 그대로 돌려준다', async () => {
    const { create, list, systemService } = make();
    await create.execute(1, { title: '가입 안내', templateId: 'KA01TP261215115409421yFUxR00bW3D' });
    systemService.getKakaoAlimtalkTemplate.mockRejectedValue(new Error('network'));
    const items = await list.execute(1);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('가입 안내');
    expect(items[0].detail).toBeNull();
  });
});
