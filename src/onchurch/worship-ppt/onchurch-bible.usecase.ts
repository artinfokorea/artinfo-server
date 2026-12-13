import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { UploadFile } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { BIBLE_BOOKS, BibleRange, BibleRangeResult, decodeText, findVerses, parseBible } from '@/onchurch/worship-ppt/bible-text';
import { OnchurchAiUsageRepository } from '@/onchurch/worship-ppt/onchurch-ai-usage.repository';
import { OnchurchBibleRepository } from '@/onchurch/worship-ppt/onchurch-bible.repository';

const USAGE_KIND = 'bible-verses';
const DAILY_LIMIT = 300;
const VERSION = '개역개정';

/**
 * 예배 PPT 성경 본문. 대한성서공회의 기능 확인(사용 허락 검토)을 위한 것으로,
 * 허락 전에는 테스트 교회 밖으로 열지 않는다. 마스터가 언제든 전체를 지울 수 있다.
 */
@Injectable()
export class OnchurchBibleUseCase {
  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly userRepository: IOnchurchUserRepository,
    private readonly managerResolver: OnchurchChurchManagerResolver,
    private readonly usage: OnchurchAiUsageRepository,
    private readonly repository: OnchurchBibleRepository,
  ) {}

  async findVerses(userId: number, ranges: BibleRange[]): Promise<{ version: string | null; results: BibleRangeResult[] }> {
    const church = await this.managerResolver.resolveManagedChurch(userId, 'ppt');
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    const owner = await this.userRepository.findOneOrThrowById(church.ownerId);
    if (!owner.isTest) throw new ForbiddenException('아직 준비 중인 기능입니다.');

    if ((await this.usage.countToday(church.id, USAGE_KIND)) >= DAILY_LIMIT) {
      throw new HttpException('오늘 성경 본문을 불러올 수 있는 횟수를 모두 썼어요. 내일 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const { version } = await this.repository.status();
    if (!version) return { version: null, results: [] };

    await this.usage.record(church.id, userId, USAGE_KIND);
    const results: BibleRangeResult[] = [];
    for (const range of ranges) results.push(findVerses(await this.repository.findChapters(range), range));
    return { version, results };
  }

  async status(userId: number): Promise<{ version: string | null; count: number }> {
    await this.assertMaster(userId);
    return this.repository.status();
  }

  async importFile(userId: number, file: UploadFile | undefined): Promise<{ version: string | null; count: number }> {
    await this.assertMaster(userId);
    if (!file) throw new BadRequestException('성경 txt 파일을 올려 주세요.');
    const { version, verses } = parseBible(decodeText(file.buffer));
    if (version !== VERSION) throw new BadRequestException('개역개정 파일이 아닙니다.');
    const books = new Set(verses.map(v => v.book)).size;
    if (books !== BIBLE_BOOKS.length) throw new BadRequestException(`66권이 모두 있어야 합니다. (현재 ${books}권)`);
    await this.repository.replaceAll(version, verses);
    return this.repository.status();
  }

  async clear(userId: number): Promise<{ version: string | null; count: number }> {
    await this.assertMaster(userId);
    await this.repository.clear();
    return { version: null, count: 0 };
  }

  private async assertMaster(userId: number): Promise<void> {
    const user = await this.userRepository.findOneOrThrowById(userId);
    if (user.role !== ONCHURCH_USER_ROLE.MASTER) throw new ForbiddenException('마스터 권한이 필요합니다.');
  }
}
