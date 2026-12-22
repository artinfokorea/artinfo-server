import { Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { RestApiController } from '@/common/decorator/rest-api';
import { ArtinfoAdminGuard } from '@/admin/guard/artinfo-admin.guard';
import { AdminInquiriesService } from '@/admin/admin-inquiries.service';
import { AdminInquiriesResponse, AdminInquiryDetailResponse } from '@/admin/dto/admin-inquiries.response';

/** 아트인포 관리자 — 문의 확인 (users.type 이 ADMIN 인 사용자만, ArtinfoAdminGuard 가 DB 로 확인) */
@RestApiController('/admin/inquiries', 'Admin')
@UseGuards(ArtinfoAdminGuard)
@ApiBearerAuth()
export class AdminInquiriesController {
  constructor(private readonly adminInquiriesService: AdminInquiriesService) {}

  @Get('/')
  @ApiOperation({ summary: '관리자 — 문의 목록 (최신순, 페이지네이션)' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: '1부터 (기본 1)' })
  @ApiQuery({ name: 'size', required: false, type: Number, description: '기본 20, 최대 100' })
  @ApiOkResponse({ type: AdminInquiriesResponse })
  list(@Query('page') page?: string, @Query('size') size?: string): Promise<AdminInquiriesResponse> {
    return this.adminInquiriesService.list({
      page: page === undefined ? undefined : Number(page),
      size: size === undefined ? undefined : Number(size),
    });
  }

  @Get('/:id')
  @ApiOperation({ summary: '관리자 — 문의 상세 (본문 전체·이메일 원문)' })
  @ApiParam({ name: 'id', type: Number })
  @ApiOkResponse({ type: AdminInquiryDetailResponse })
  detail(@Param('id', ParseIntPipe) id: number): Promise<AdminInquiryDetailResponse> {
    return this.adminInquiriesService.detail(id);
  }
}
