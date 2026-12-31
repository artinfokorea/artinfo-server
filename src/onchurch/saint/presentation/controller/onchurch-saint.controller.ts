import { Body, Param, ParseIntPipe } from '@nestjs/common';
import { RestApiController, RestApiDelete, RestApiGet, RestApiPost, RestApiPut } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OkResponse } from '@/common/response/ok.response';
import {
  OnchurchListMySaintsUseCase,
  OnchurchCreateMySaintUseCase,
  OnchurchUpdateMySaintUseCase,
  OnchurchUpdateMySaintMemoUseCase,
  OnchurchUpdateMySaintFavoriteUseCase,
  OnchurchDeleteMySaintUseCase,
} from '@/onchurch/saint/application/usecase/onchurch-saint.usecase';
import {
  OnchurchListMySaintRelationsUseCase,
  OnchurchCreateMySaintRelationUseCase,
  OnchurchDeleteMySaintRelationUseCase,
} from '@/onchurch/saint/application/usecase/onchurch-saint-relation.usecase';
import {
  OnchurchListMySaintPrayersUseCase,
  OnchurchCreateMySaintPrayerUseCase,
  OnchurchDeleteMySaintPrayerUseCase,
} from '@/onchurch/saint/application/usecase/onchurch-saint-prayer.usecase';
import {
  OnchurchListMySaintTagsUseCase,
  OnchurchCreateMySaintTagUseCase,
  OnchurchDeleteMySaintTagUseCase,
  OnchurchSetMySaintTagsUseCase,
} from '@/onchurch/saint/application/usecase/onchurch-saint-tag.usecase';
import { OnchurchBulkCreateMySaintsUseCase } from '@/onchurch/saint/application/usecase/onchurch-saint-bulk.usecase';
import { OnchurchSaintBulkCreateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-bulk-create.request';
import { OnchurchSaintWriteRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-write.request';
import { OnchurchSaintRelationCreateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-relation-create.request';
import { OnchurchSaintPrayerCreateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-prayer-create.request';
import { OnchurchSaintMemoUpdateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-memo-update.request';
import { OnchurchSaintFavoriteUpdateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-favorite-update.request';
import { OnchurchSaintTagCreateRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-tag-create.request';
import { OnchurchSaintTagsSetRequest } from '@/onchurch/saint/presentation/dto/request/onchurch-saint-tags-set.request';
import {
  OnchurchSaintBulkCreateResponse,
  OnchurchSaintListResponse,
  OnchurchSaintRelationListResponse,
  OnchurchSaintResponse,
  OnchurchSaintPrayerListResponse,
  OnchurchSaintTagListResponse,
  OnchurchSaintTagResponse,
} from '@/onchurch/saint/presentation/dto/response/onchurch-saint.response';

@RestApiController('/onchurch/saints', 'Onchurch Saint')
export class OnchurchSaintController {
  constructor(
    private readonly listUseCase: OnchurchListMySaintsUseCase,
    private readonly createUseCase: OnchurchCreateMySaintUseCase,
    private readonly updateUseCase: OnchurchUpdateMySaintUseCase,
    private readonly deleteUseCase: OnchurchDeleteMySaintUseCase,
    private readonly listRelationsUseCase: OnchurchListMySaintRelationsUseCase,
    private readonly createRelationUseCase: OnchurchCreateMySaintRelationUseCase,
    private readonly deleteRelationUseCase: OnchurchDeleteMySaintRelationUseCase,
    private readonly updateMemoUseCase: OnchurchUpdateMySaintMemoUseCase,
    private readonly updateFavoriteUseCase: OnchurchUpdateMySaintFavoriteUseCase,
    private readonly listPrayersUseCase: OnchurchListMySaintPrayersUseCase,
    private readonly createPrayerUseCase: OnchurchCreateMySaintPrayerUseCase,
    private readonly deletePrayerUseCase: OnchurchDeleteMySaintPrayerUseCase,
    private readonly listTagsUseCase: OnchurchListMySaintTagsUseCase,
    private readonly createTagUseCase: OnchurchCreateMySaintTagUseCase,
    private readonly deleteTagUseCase: OnchurchDeleteMySaintTagUseCase,
    private readonly setTagsUseCase: OnchurchSetMySaintTagsUseCase,
    private readonly bulkCreateUseCase: OnchurchBulkCreateMySaintsUseCase,
  ) {}

  @RestApiGet(OnchurchSaintListResponse, { path: '/me', description: '내 교회 성도 목록', auth: [USER_TYPE.CLIENT] })
  async listMine(@AuthSignature() s: UserSignature) {
    return new OnchurchSaintListResponse(await this.listUseCase.execute(s.id));
  }

  @RestApiGet(OnchurchSaintTagListResponse, { path: '/me/tags', description: '성도 태그 목록', auth: [USER_TYPE.CLIENT] })
  async listTags(@AuthSignature() s: UserSignature) {
    return new OnchurchSaintTagListResponse(await this.listTagsUseCase.execute(s.id));
  }

  @RestApiPost(OnchurchSaintTagResponse, { path: '/me/tags', description: '성도 태그 추가', auth: [USER_TYPE.CLIENT] })
  async createTag(@AuthSignature() s: UserSignature, @Body() req: OnchurchSaintTagCreateRequest) {
    return new OnchurchSaintTagResponse(await this.createTagUseCase.execute(s.id, req.name.trim()));
  }

  @RestApiDelete(OkResponse, { path: '/me/tags/:tagId', description: '성도 태그 삭제', auth: [USER_TYPE.CLIENT] })
  async deleteTag(@AuthSignature() s: UserSignature, @Param('tagId', ParseIntPipe) tagId: number) {
    await this.deleteTagUseCase.execute(s.id, tagId);
    return new OkResponse();
  }

  @RestApiPost(OnchurchSaintResponse, { path: '/me', description: '성도 추가', auth: [USER_TYPE.CLIENT] })
  async createMine(@AuthSignature() s: UserSignature, @Body() req: OnchurchSaintWriteRequest) {
    const created = await this.createUseCase.execute(s.id, req.toCommand());
    if (req.tagIds && req.tagIds.length) await this.setTagsUseCase.execute(s.id, created.id, req.tagIds);
    return new OnchurchSaintResponse(created);
  }

  @RestApiPost(OnchurchSaintBulkCreateResponse, { path: '/me/bulk', description: '성도 일괄 등록(엑셀 명부 올리기)', auth: [USER_TYPE.CLIENT] })
  async bulkCreateMine(@AuthSignature() s: UserSignature, @Body() req: OnchurchSaintBulkCreateRequest) {
    const count = await this.bulkCreateUseCase.execute(
      s.id,
      req.saints.map(r => ({ command: r.toCommand(), tagIds: r.tagIds ?? [] })),
    );
    return new OnchurchSaintBulkCreateResponse(count);
  }

  @RestApiPut(OnchurchSaintResponse, { path: '/me/:id', description: '성도 수정', auth: [USER_TYPE.CLIENT] })
  async updateMine(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintWriteRequest) {
    const updated = await this.updateUseCase.execute(s.id, id, req.toCommand());
    await this.setTagsUseCase.execute(s.id, id, req.tagIds ?? []);
    return new OnchurchSaintResponse(updated);
  }

  @RestApiPut(OkResponse, { path: '/me/:id/tags', description: '성도 태그 설정', auth: [USER_TYPE.CLIENT] })
  async setTags(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintTagsSetRequest) {
    await this.setTagsUseCase.execute(s.id, id, req.tagIds ?? []);
    return new OkResponse();
  }

  @RestApiDelete(OkResponse, { path: '/me/:id', description: '성도 삭제', auth: [USER_TYPE.CLIENT] })
  async deleteMine(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number) {
    await this.deleteUseCase.execute(s.id, id);
    return new OkResponse();
  }

  @RestApiGet(OnchurchSaintRelationListResponse, { path: '/me/:id/relations', description: '성도 가족관계 목록', auth: [USER_TYPE.CLIENT] })
  async listRelations(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number) {
    return new OnchurchSaintRelationListResponse(await this.listRelationsUseCase.execute(s.id, id));
  }

  @RestApiPost(OkResponse, { path: '/me/:id/relations', description: '성도 가족관계 추가', auth: [USER_TYPE.CLIENT] })
  async createRelation(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintRelationCreateRequest) {
    await this.createRelationUseCase.execute(s.id, id, req.toCommand());
    return new OkResponse();
  }

  @RestApiDelete(OkResponse, { path: '/me/relations/:relationId', description: '성도 가족관계 삭제', auth: [USER_TYPE.CLIENT] })
  async deleteRelation(@AuthSignature() s: UserSignature, @Param('relationId', ParseIntPipe) relationId: number) {
    await this.deleteRelationUseCase.execute(s.id, relationId);
    return new OkResponse();
  }

  @RestApiPut(OnchurchSaintResponse, { path: '/me/:id/memo', description: '성도 메모 저장', auth: [USER_TYPE.CLIENT] })
  async updateMemo(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintMemoUpdateRequest) {
    const memo = (req.memo ?? '').trim() || null;
    return new OnchurchSaintResponse(await this.updateMemoUseCase.execute(s.id, id, memo));
  }

  @RestApiPut(OnchurchSaintResponse, { path: '/me/:id/favorite', description: '성도 즐겨찾기 설정', auth: [USER_TYPE.CLIENT] })
  async updateFavorite(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintFavoriteUpdateRequest) {
    return new OnchurchSaintResponse(await this.updateFavoriteUseCase.execute(s.id, id, !!req.isFavorite));
  }

  @RestApiGet(OnchurchSaintPrayerListResponse, { path: '/me/:id/prayers', description: '성도 기도목록', auth: [USER_TYPE.CLIENT] })
  async listPrayers(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number) {
    return new OnchurchSaintPrayerListResponse(await this.listPrayersUseCase.execute(s.id, id));
  }

  @RestApiPost(OkResponse, { path: '/me/:id/prayers', description: '성도 기도 추가', auth: [USER_TYPE.CLIENT] })
  async createPrayer(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() req: OnchurchSaintPrayerCreateRequest) {
    await this.createPrayerUseCase.execute(s.id, id, req.content.trim());
    return new OkResponse();
  }

  @RestApiDelete(OkResponse, { path: '/me/prayers/:prayerId', description: '성도 기도 삭제', auth: [USER_TYPE.CLIENT] })
  async deletePrayer(@AuthSignature() s: UserSignature, @Param('prayerId', ParseIntPipe) prayerId: number) {
    await this.deletePrayerUseCase.execute(s.id, prayerId);
    return new OkResponse();
  }
}
