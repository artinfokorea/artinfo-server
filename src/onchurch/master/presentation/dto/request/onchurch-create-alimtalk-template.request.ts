import { ApiProperty } from '@nestjs/swagger';
import { MaxLength } from 'class-validator';
import { NotBlank } from '@/common/decorator/validator';

export class OnchurchCreateAlimtalkTemplateRequest {
  @NotBlank()
  @MaxLength(100)
  @ApiProperty({ type: String, required: true, description: '템플릿 제목 (마스터 화면 표시용)', example: '입금 확인 (1개월)' })
  title: string;

  @NotBlank()
  @MaxLength(64)
  @ApiProperty({ type: String, required: true, description: 'CoolSMS 알림톡 템플릿 ID', example: 'KA01TP261216081918315z4zorJ8NjGj' })
  templateId: string;
}
