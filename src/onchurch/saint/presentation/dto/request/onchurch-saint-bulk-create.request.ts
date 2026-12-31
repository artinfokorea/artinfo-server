import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested } from 'class-validator';
import { OnchurchSaintWriteRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-write.request';

export class OnchurchSaintBulkCreateRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => OnchurchSaintWriteRequest)
  @ApiProperty({ type: [OnchurchSaintWriteRequest], description: '등록할 성도 목록(최대 2000명)' })
  saints: OnchurchSaintWriteRequest[];
}
