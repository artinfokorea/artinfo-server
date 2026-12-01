import { BadRequestException, ForbiddenException, Header, Inject, Param, ParseIntPipe } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { AwsS3Service } from '@/aws/s3/aws-s3.service';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { RestApiController, RestApiGet } from '@/common/decorator/rest-api';
import { UserSignature } from '@/common/type/type';
import { OnchurchChurchManagerResolver } from '@/onchurch/church/application/service/onchurch-church-manager.resolver';
import { IOnchurchUserRepository, ONCHURCH_USER_REPOSITORY } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { USER_TYPE } from '@/user/entity/user.entity';

class HymnSlideResponse {
  @ApiProperty() data: string;
}

@RestApiController('/onchurch/worship-ppt', 'Onchurch Worship PPT')
export class OnchurchHymnController {
  constructor(
    private readonly s3: AwsS3Service,
    private readonly managers: OnchurchChurchManagerResolver,
    @Inject(ONCHURCH_USER_REPOSITORY) private readonly users: IOnchurchUserRepository,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(HymnSlideResponse, {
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
    const church = await this.managers.resolveManagedChurch(signature.id);
    if (!church) throw new ForbiddenException('교회 관리자만 사용할 수 있습니다.');
    const owner = await this.users.findOneOrThrowById(church.ownerId);
    if (!owner.isTest) throw new ForbiddenException('아직 준비 중인 기능입니다.');
    if (number < 1 || number > 645 || page < 1 || page > 20) throw new BadRequestException('찬송가 장 번호와 쪽수를 확인해 주세요.');
    if (edition !== '2026-04-hy' && edition !== 'getwater-background' && edition !== 'decrecendo-wide') {
      throw new BadRequestException('지원하는 찬송가 자료를 선택해 주세요.');
    }
    const folder = String(number).padStart(3, '0');
    const file = String(page).padStart(3, '0');
    const bytes = await this.s3.readObject(`prod/onchurch/hymnal/${edition}/${folder}/${file}.png`);
    return { data: `data:image/png;base64,${Buffer.from(bytes).toString('base64')}` };
  }
}
