import { Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { RestApiController } from '@/common/decorator/rest-api';
import { ArtinfoAdminGuard } from '@/admin/guard/artinfo-admin.guard';
import { clampPage, clampSize } from '@/admin/domain/admin-users.policy';
import { CompetitionRepository } from '@/competition/competition.repository';
import { CompetitionsResponse } from '@/competition/dto/competition.response';

/** 아트인포 관리자 — 콩쿠르 검토 목록. 승인은 기존 POST /competitions/:id/publish 를 쓴다 */
@RestApiController('/admin/competitions', 'Admin')
@UseGuards(ArtinfoAdminGuard)
@ApiBearerAuth()
export class AdminCompetitionsController {
  constructor(private readonly competitionRepository: CompetitionRepository) {}

  @Get('/reviews')
  @ApiOperation({ summary: '관리자 — 승인을 기다리는 콩쿠르 공고 (최근 등록순, 접수가 끝난 공고 포함)' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: '1부터 (기본 1)' })
  @ApiQuery({ name: 'size', required: false, type: Number, description: '기본 20, 최대 100' })
  @ApiOkResponse({ type: CompetitionsResponse })
  async reviews(@Query('page') page?: string, @Query('size') size?: string): Promise<CompetitionsResponse> {
    const { items, totalCount } = await this.competitionRepository.findReviewPage(
      clampPage(page === undefined ? undefined : Number(page)),
      clampSize(size === undefined ? undefined : Number(size)),
    );
    return new CompetitionsResponse(items, totalCount);
  }
}
