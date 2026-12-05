import { Body, Param, ParseIntPipe, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiProperty } from '@nestjs/swagger';
import { UploadFile } from '@/common/type/type';
import { HOLY365_AVATAR_MAX_BYTES } from '@/holy365/user/domain/service/holy365-avatar-policy';
import { HOLY365_QT_MAX_IMAGES } from '@/holy365/qt/domain/holy365-qt-images';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { RestApiController, RestApiDelete, RestApiGet, RestApiPost, RestApiPut } from '@/common/decorator/rest-api';
import { OkResponse } from '@/common/response/ok.response';
import { Holy365Protected, Holy365Signature, Holy365User } from '@/holy365/common/holy365-auth.guard';
import { Holy365QtUseCase } from '@/holy365/qt/application/holy365-qt.usecase';
import { Holy365QtRow } from '@/holy365/qt/infrastructure/holy365-qt.repository';
import { HOLY365_QT_REFLECTION_MAX, Holy365QtVerse, passageLabel } from '@/holy365/qt/domain/holy365-qt';

export class Holy365CreateQtRequest {
  @IsInt() @Min(1) @Max(66) @ApiProperty() book: number;
  @IsInt() @Min(1) @Max(150) @ApiProperty() chapter: number;
  @IsInt() @Min(1) @Max(176) @ApiProperty() verseFrom: number;
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(150)
  @ApiProperty({ required: false, description: '끝 장 — 장을 넘는 본문 (창세기 1:1-2:3 이면 2). 없으면 chapter' })
  chapterTo?: number;
  @IsInt() @Min(1) @Max(176) @ApiProperty({ description: '끝 장의 끝 절' }) verseTo: number;
}

export class Holy365SaveQtRequest {
  @IsArray() @ApiProperty({ type: [String], description: '질문마다 내 답 (질문 순서대로)' }) answers: unknown[];
  @IsString() @MaxLength(HOLY365_QT_REFLECTION_MAX) @ApiProperty({ description: '내 생각 정리' }) reflection: string;
  @IsOptional()
  @IsArray()
  @ApiProperty({ required: false, type: [String], description: 'POST /qts/images 로 받은 주소 (6장까지). 보내지 않으면 기존 사진 유지' })
  images?: unknown[];

  @IsOptional()
  @IsArray()
  @ApiProperty({ required: false, type: [String], description: '해시태그 (# 없어도 됨, 10개까지, 20자까지). 보내지 않으면 기존 태그 유지' })
  tags?: unknown[];
}

export class Holy365QtTagsResponse {
  @ApiProperty({ description: '[{ tag, count }] — 많이 쓴 순' }) tags: { tag: string; count: number }[];
}

export class Holy365QtImagesResponse {
  @ApiProperty({ type: [String] }) urls: string[];
}

export class Holy365QtListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @ApiProperty({ required: false, description: '이 id 보다 오래된 것 (다음 페이지)' }) before?: number;
  @IsOptional() @IsString() @MaxLength(40) @ApiProperty({ required: false, description: '이 해시태그가 붙은 것만 (# 없어도 됨)' }) tag?: string;
}

export class Holy365QtResponse {
  @ApiProperty() id: string;
  @ApiProperty({ description: '요한복음 3:16-21' }) reference: string;
  @ApiProperty() book: number;
  @ApiProperty() chapter: number;
  @ApiProperty() verseFrom: number;
  @ApiProperty({ description: '끝 장 (한 장 안이면 chapter 와 같다)' }) chapterTo: number;
  @ApiProperty() verseTo: number;
  @ApiProperty() versionCode: string;
  @ApiProperty({ description: '[{ chapter, verse, text }] — 예전 QT 는 chapter 가 없을 수 있다' }) verses: Holy365QtVerse[];
  @ApiProperty() title: string;
  @ApiProperty() commentary: string;
  @ApiProperty({ type: [String] }) questions: string[];
  @ApiProperty({ type: [String] }) answers: string[];
  @ApiProperty() reflection: string;
  @ApiProperty({ type: [String] }) images: string[];
  @ApiProperty({ type: [String], description: '해시태그 (# 없이)' }) tags: string[];
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;

  constructor(row: Holy365QtRow) {
    this.id = String(row.id);
    this.reference = passageLabel(row);
    this.book = row.book;
    this.chapter = row.chapter;
    this.verseFrom = row.verseFrom;
    this.chapterTo = row.chapterTo ?? row.chapter;
    this.verseTo = row.verseTo;
    this.versionCode = row.versionCode;
    this.verses = row.verses;
    this.title = row.title;
    this.commentary = row.commentary;
    this.questions = row.questions;
    this.answers = row.answers;
    this.reflection = row.reflection;
    this.images = row.images ?? [];
    this.tags = row.tags ?? [];
    this.createdAt = row.createdAt;
    this.updatedAt = row.updatedAt;
  }
}

export class Holy365QtSummary {
  @ApiProperty() id: string;
  @ApiProperty() reference: string;
  @ApiProperty() title: string;
  @ApiProperty({ description: '답이나 생각을 하나라도 썼는지' }) written: boolean;
  @ApiProperty({ type: [String] }) tags: string[];
  @ApiProperty() createdAt: Date;

  constructor(row: Holy365QtRow) {
    this.id = String(row.id);
    this.reference = passageLabel(row);
    this.title = row.title;
    this.written = row.answers.some(answer => answer.trim()) || !!row.reflection.trim();
    this.tags = row.tags ?? [];
    this.createdAt = row.createdAt;
  }
}

export class Holy365QtListResponse {
  @ApiProperty({ type: [Holy365QtSummary] }) qts: Holy365QtSummary[];
}

export class Holy365QtSuggestionResponse {
  @ApiProperty() book: number;
  @ApiProperty() chapter: number;
  @ApiProperty() verseFrom: number;
  @ApiProperty() verseTo: number;
  @ApiProperty({ description: '그 장의 절 수' }) verseCount: number;
}

/** QT — GPT 가 해설 · 묵상 질문을 만들고, 내가 답과 생각을 적어 저장한다. 내 것만 보인다 */
@RestApiController('/holy365/qts', 'Holy365 QT')
@Holy365Protected()
export class Holy365QtController {
  constructor(private readonly qtUseCase: Holy365QtUseCase) {}

  @RestApiGet(Holy365QtListResponse, { path: '', description: '내 QT 목록 (최근 순, 30개씩, ?tag= 로 해시태그 거르기)' })
  async list(@Holy365User() user: Holy365Signature, @Query() query: Holy365QtListQuery) {
    return { qts: (await this.qtUseCase.list(user.id, query.before, query.tag)).map(row => new Holy365QtSummary(row)) };
  }

  @RestApiGet(Holy365QtTagsResponse, { path: '/tags', description: '내 해시태그 — 많이 쓴 순' })
  async tags(@Holy365User() user: Holy365Signature) {
    return { tags: await this.qtUseCase.tags(user.id) };
  }

  @RestApiGet(Holy365QtSuggestionResponse, { path: '/suggestion', description: '다음 QT 본문 추천 — 지난 QT 다음 15절' })
  suggestion(@Holy365User() user: Holy365Signature) {
    return this.qtUseCase.suggestion(user.id);
  }

  @RestApiPost(Holy365QtResponse, {
    path: '',
    description: 'QT 만들기 — 본문(개역개정, 같은 권 안에서 장을 넘어도 되고 절 수 제한 없음)으로 GPT 가 해설 · 질문 3~4개 생성 (하루 10개)',
  })
  async create(@Holy365User() user: Holy365Signature, @Body() request: Holy365CreateQtRequest) {
    return new Holy365QtResponse(await this.qtUseCase.create(user.id, request));
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } } } })
  @UseInterceptors(FilesInterceptor('files', HOLY365_QT_MAX_IMAGES, { limits: { fileSize: HOLY365_AVATAR_MAX_BYTES } }))
  @RestApiPost(Holy365QtImagesResponse, { path: '/images', description: 'QT 사진 올리기 (6장까지) — 받은 주소를 PUT /qts/:id 의 images 에 넣는다' })
  async uploadImages(@Holy365User() user: Holy365Signature, @UploadedFiles() files: UploadFile[]) {
    return { urls: await this.qtUseCase.uploadImages(user.id, files) };
  }

  @RestApiGet(Holy365QtResponse, { path: '/:id', description: 'QT 하나' })
  async get(@Holy365User() user: Holy365Signature, @Param('id', ParseIntPipe) id: number) {
    return new Holy365QtResponse(await this.qtUseCase.get(user.id, id));
  }

  @RestApiPut(Holy365QtResponse, { path: '/:id', description: '내 답 · 생각 정리 · 사진 저장' })
  async save(@Holy365User() user: Holy365Signature, @Param('id', ParseIntPipe) id: number, @Body() request: Holy365SaveQtRequest) {
    return new Holy365QtResponse(await this.qtUseCase.save(user.id, id, request));
  }

  @RestApiDelete(OkResponse, { path: '/:id', description: 'QT 지우기' })
  async delete(@Holy365User() user: Holy365Signature, @Param('id', ParseIntPipe) id: number) {
    await this.qtUseCase.delete(user.id, id);
  }
}
