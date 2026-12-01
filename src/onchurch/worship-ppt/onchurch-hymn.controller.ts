import { BadGatewayException, BadRequestException, ForbiddenException, Header, Inject, Param, ParseIntPipe } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ApiProperty } from '@nestjs/swagger';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { RestApiController, RestApiGet } from '@/common/decorator/rest-api';
import { UserSignature } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { USER_TYPE } from '@/user/entity/user.entity';

import { RESPONSIVE_READING_TEXT } from './responsive-reading-text';
import { CREED, DRIVE_READING_SLIDES, HYMN_PAGES, READING_CATALOG, SUPPLEMENTAL_READING_PAGES } from './worship-material-catalog';

class SlideImageResponse {
  @ApiProperty() data: string;
}

class ReadingCatalogEntry {
  @ApiProperty() number: number;
  @ApiProperty() pages: number;
  @ApiProperty({ type: [String] }) paragraphs: string[];
}

class WorshipMaterialCatalogResponse {
  @ApiProperty({ type: [ReadingCatalogEntry] }) readings: ReadingCatalogEntry[];
  @ApiProperty({ type: [Number] }) hymnPages: number[];
  @ApiProperty({ type: [String] }) creed: string[];
}

@RestApiController('/onchurch/worship-ppt', 'Onchurch Worship PPT')
export class OnchurchHymnController {
  constructor(
    private readonly s3: AwsS3Service,
    private readonly managers: OnchurchChurchManagerResolver,
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly users: IOnchurchUserRepository,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(SlideImageResponse, {
    path: '/hymns/:edition/:number/:page',
    description: '예배 PPT에 넣을 새찬송가 악보 한 장 (테스트 교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async slide(
    @AuthSignature() signature: UserSignature,
    @Param('number', ParseIntPipe) number: number,
    @Param('page', ParseIntPipe) page: number,
    @Param('edition') edition = '2026-04-hy',
  ) {
    await this.requireTestChurchAdmin(signature.id);
    if (number < 1 || number > 645 || page < 1 || page > 20) throw new BadRequestException('찬송가 장 번호와 쪽수를 확인해 주세요.');
    if (edition !== '2026-04-hy' && edition !== 'getwater-background' && edition !== 'decrecendo-wide') {
      throw new BadRequestException('지원하는 찬송가 자료를 선택해 주세요.');
    }
    const folder = String(number).padStart(3, '0');
    const file = String(page).padStart(3, '0');
    const bytes = await this.s3.readObject(`prod/onchurch/hymnal/${edition}/${folder}/${file}.png`);
    return { data: `data:image/png;base64,${Buffer.from(bytes).toString('base64')}` };
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(WorshipMaterialCatalogResponse, {
    path: '/materials',
    description: '예배 PPT 기본 교독문 목록, 찬송가 쪽수와 사도신경 (테스트 교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async materials(@AuthSignature() signature: UserSignature): Promise<WorshipMaterialCatalogResponse> {
    await this.requireTestChurchAdmin(signature.id);
    return {
      readings: READING_CATALOG.map(entry => ({ ...entry, paragraphs: RESPONSIVE_READING_TEXT[entry.number] })),
      hymnPages: HYMN_PAGES,
      creed: CREED,
    };
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(SlideImageResponse, {
    path: '/readings/:number/:page',
    description: '예배 PPT 교독문 이미지 한 장 (테스트 교회 관리자)',
    auth: [USER_TYPE.CLIENT],
  })
  async readingSlide(
    @AuthSignature() signature: UserSignature,
    @Param('number', ParseIntPipe) number: number,
    @Param('page', ParseIntPipe) page: number,
  ): Promise<SlideImageResponse> {
    await this.requireTestChurchAdmin(signature.id);
    const reading = READING_CATALOG.find(entry => entry.number === number);
    if (!reading || page < 1 || page > reading.pages) throw new BadRequestException('교독문 번호와 쪽수를 확인해 주세요.');

    let bytes: Buffer;
    try {
      if (SUPPLEMENTAL_READING_PAGES[number]) {
        bytes = await readFile(resolve(__dirname, '../../../assets/worship-ppt/worship-reading-slides', String(number), `${page}.jpg`));
      } else {
        const id = DRIVE_READING_SLIDES[number]?.[page - 1];
        if (!id) throw new Error();
        const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download`, {
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok || res.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') throw new Error();
        bytes = Buffer.from(await res.arrayBuffer());
      }
    } catch {
      throw new BadGatewayException('교독문 이미지를 불러오지 못했습니다.');
    }
    return { data: `data:image/jpeg;base64,${bytes.toString('base64')}` };
  }

  private async requireTestChurchAdmin(userId: number): Promise<void> {
    const church = await this.managers.resolveManagedChurch(userId);
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    const owner = await this.users.findOneOrThrowById(church.ownerId);
    if (!owner.isTest) throw new ForbiddenException('아직 준비 중인 기능입니다.');
  }
}
