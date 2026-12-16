import { ApiProperty } from '@nestjs/swagger';
import { AlimtalkTemplateWithDetail } from '@/onchurch/master/application/usecase/onchurch-alimtalk-template.usecase';

export class OnchurchAlimtalkTemplateResponse {
  @ApiProperty({ type: Number }) id: number;
  @ApiProperty({ type: String, description: '템플릿 제목' }) title: string;
  @ApiProperty({ type: String, description: 'CoolSMS 알림톡 템플릿 ID' }) templateId: string;
  @ApiProperty({ type: String, nullable: true, description: '템플릿 본문 (CoolSMS 조회 실패 시 null)' }) content: string | null;
  @ApiProperty({ type: [String], description: "템플릿 변수 목록 (예: '#{교회명}')" }) variables: string[];
  @ApiProperty({ type: String, nullable: true, description: '카카오 검수 상태 (APPROVED 등, 조회 실패 시 null)' }) status: string | null;
  @ApiProperty({ type: String, description: '생성 일시 (ISO)' }) createdAt: string;

  constructor(template: AlimtalkTemplateWithDetail) {
    this.id = template.id;
    this.title = template.title;
    this.templateId = template.templateId;
    this.content = template.detail?.content ?? null;
    this.variables = template.detail?.variables ?? [];
    this.status = template.detail?.status ?? null;
    this.createdAt = template.createdAt.toISOString();
  }
}

export class OnchurchAlimtalkTemplateListResponse {
  @ApiProperty({ type: [OnchurchAlimtalkTemplateResponse] }) items: OnchurchAlimtalkTemplateResponse[];

  constructor(templates: AlimtalkTemplateWithDetail[]) {
    this.items = templates.map(t => new OnchurchAlimtalkTemplateResponse(t));
  }
}
