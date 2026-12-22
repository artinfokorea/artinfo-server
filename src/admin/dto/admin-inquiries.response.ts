import { ApiProperty } from '@nestjs/swagger';

export class AdminInquiryItemResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) title: string;
  @ApiProperty({ type: String, description: '마스킹된 이메일' }) email: string;
  @ApiProperty({ type: Date }) createdAt: Date;
}

export class AdminInquiriesResponse {
  @ApiProperty({ type: Number, description: '전체 문의 수' }) total: number;
  @ApiProperty({ type: Number }) page: number;
  @ApiProperty({ type: Number }) size: number;
  @ApiProperty({ type: Number }) totalPages: number;
  @ApiProperty({ type: [AdminInquiryItemResponse] }) inquiries: AdminInquiryItemResponse[];
}

export class AdminInquiryDetailResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String }) title: string;
  @ApiProperty({ type: String, description: '이메일 원문 (답장용)' }) email: string;
  @ApiProperty({ type: String, description: '문의 본문 전체' }) contents: string;
  @ApiProperty({ type: Date }) createdAt: Date;
}
