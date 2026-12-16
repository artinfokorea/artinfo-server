import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsInt, IsObject, IsOptional, IsString } from 'class-validator';

export class OnchurchSendBulkAlimtalkRequest {
  @IsInt()
  @ApiProperty({ type: Number, required: true, description: '저장된 알림톡 템플릿 ID (onchurch_alimtalk_templates.id)' })
  templateId: number;

  @IsObject()
  @ApiProperty({ type: Object, required: true, description: "템플릿 변수 값. 키는 '#{교회명}' 처럼 변수 표기 그대로", example: { '#{교회명}': '도양교회' } })
  variables: Record<string, string>;

  @IsOptional()
  @IsObject()
  @ApiProperty({
    type: Object,
    required: false,
    description: '번호별 변수 값(공통 값보다 우선). 키는 휴대폰 번호',
    example: { '01012345678': { '#{교회명}': '성동교회' } },
  })
  recipientVariables?: Record<string, Record<string, string>>;

  @IsArray()
  @ArrayNotEmpty({ message: '수신자를 1명 이상 입력해주세요.' })
  @IsString({ each: true })
  @ApiProperty({ type: [String], required: true, description: '수신자 휴대폰 번호 목록' })
  recipients: string[];
}
