import { Inject, Injectable } from '@nestjs/common';
import { ONCHURCH_SAINT_REPOSITORY, IOnchurchSaintRepository } from '@/onchurch/saint/domain/repository/onchurch-saint.repository.interface';
import { ONCHURCH_SAINT_TAG_REPOSITORY, IOnchurchSaintTagRepository } from '@/onchurch/saint/domain/repository/onchurch-saint-tag.repository.interface';
import {
  ONCHURCH_SAINT_TAG_LINK_REPOSITORY,
  IOnchurchSaintTagLinkRepository,
} from '@/onchurch/saint/domain/repository/onchurch-saint-tag-link.repository.interface';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { OnchurchSaintWriteCommand } from '@/onchurch/saint/application/command/onchurch-saint-write.command';
import { OnchurchSaintChurchNotConfigured } from '@/onchurch/saint/domain/exception/onchurch-saint.exception';

export interface OnchurchSaintBulkItem {
  command: OnchurchSaintWriteCommand;
  tagIds: number[];
}

// 엑셀 명부에서 읽은 성도 여러 명을 한 번에 등록한다. 등록한 수를 돌려준다.
@Injectable()
export class OnchurchBulkCreateMySaintsUseCase {
  constructor(
    @Inject(ONCHURCH_SAINT_REPOSITORY) private readonly repo: IOnchurchSaintRepository,
    @Inject(ONCHURCH_SAINT_TAG_REPOSITORY) private readonly tagRepo: IOnchurchSaintTagRepository,
    @Inject(ONCHURCH_SAINT_TAG_LINK_REPOSITORY) private readonly linkRepo: IOnchurchSaintTagLinkRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
  ) {}

  async execute(userId: number, items: OnchurchSaintBulkItem[]): Promise<number> {
    const church = await this.managerResolver.resolveManagedChurch(userId, 'saints');
    if (!church) throw new OnchurchSaintChurchNotConfigured();

    const created = await this.repo.createMany(
      church.id,
      items.map(i => i.command),
    );

    // 우리 교회 태그만 허용(존재하는 것만 반영).
    const allTagIds = Array.from(new Set(items.flatMap(i => i.tagIds)));
    if (allTagIds.length) {
      const valid = new Set((await this.tagRepo.findByIds(church.id, allTagIds)).map(t => t.id));
      const links = items.flatMap((item, idx) =>
        Array.from(new Set(item.tagIds))
          .filter(tagId => valid.has(tagId))
          .map(tagId => ({ saintId: created[idx].id, tagId })),
      );
      if (links.length) await this.linkRepo.createMany(church.id, links);
    }
    return created.length;
  }
}
