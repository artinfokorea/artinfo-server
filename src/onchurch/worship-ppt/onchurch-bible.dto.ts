import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { BibleRange, BibleRangeResult } from '@/onchurch/worship-ppt/bible-text';

export class OnchurchBibleRangeDto implements BibleRange {
  @IsInt() @Min(0) @Max(65) @ApiProperty({ description: '책 순번(창세기 0 ~ 요한계시록 65)' }) book: number;
  @IsInt() @Min(1) @Max(150) @ApiProperty() fromChapter: number;
  @IsInt() @Min(1) @Max(200) @ApiProperty() from: number;
  @IsInt() @Min(1) @Max(150) @ApiProperty() toChapter: number;
  @ValidateIf((o: OnchurchBibleRangeDto) => o.to !== null)
  @IsInt()
  @Min(1)
  @Max(200)
  @ApiProperty({ type: Number, nullable: true, description: 'null 이면 장 끝까지' })
  to: number | null;
}

export class OnchurchBibleVersesRequest {
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => OnchurchBibleRangeDto)
  @ApiProperty({ type: [OnchurchBibleRangeDto] })
  ranges: OnchurchBibleRangeDto[];
}

export class OnchurchBibleRangeResultDto {
  @ApiProperty({ type: [String] }) paragraphs: string[];
  @ApiProperty({ type: [String] }) missing: string[];
  @ApiProperty() truncated: boolean;
}

export class OnchurchBibleVersesResponse {
  @ApiProperty({ type: String, nullable: true, description: '등록된 본문이 없으면 null' }) version: string | null;
  @ApiProperty({ type: [OnchurchBibleRangeResultDto] }) results: OnchurchBibleRangeResultDto[];
  constructor(r: { version: string | null; results: BibleRangeResult[] }) {
    this.version = r.version;
    this.results = r.results;
  }
}

export class OnchurchBibleStatusResponse {
  @ApiProperty({ type: String, nullable: true }) version: string | null;
  @ApiProperty() count: number;
  constructor(r: { version: string | null; count: number }) {
    this.version = r.version;
    this.count = r.count;
  }
}
