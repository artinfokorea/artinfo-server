import { Body, Header, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { RestApiController, RestApiDelete, RestApiGet, RestApiPost, RestApiPut } from '@/common/decorator/rest-api';
import { AuthSignature } from '@/common/decorator/AuthSignature';
import { UserSignature } from '@/common/type/type';
import { USER_TYPE } from '@/user/entity/user.entity';
import { OkResponse } from '@/common/response/ok.response';
import { OnchurchFinanceUseCase } from '@/onchurch/finance/onchurch-finance.usecase';

class FinanceEntryDto {
  @ApiProperty() id: number;
  @ApiProperty({ enum: ['income', 'expense'] }) kind: string;
  @ApiProperty({ description: 'YYYY-MM-DD' }) date: string;
  @ApiProperty() category: string;
  @ApiProperty({ description: '원' }) amount: number;
  @ApiProperty({ type: String, nullable: true, description: '헌금자·거래처' }) person: string | null;
  @ApiProperty({ type: Number, nullable: true, description: '성도 명부 연결' }) saintId: number | null;
  @ApiProperty({ type: String, nullable: true, enum: ['현금', '계좌이체', '카드', '기타'] }) method: string | null;
  @ApiProperty({ type: String, nullable: true }) memo: string | null;
}

class FinanceEntryRequest {
  @ApiProperty({ enum: ['income', 'expense'] }) kind: string;
  @ApiProperty({ example: '2026-12-06' }) date: string;
  @ApiProperty({ example: '십일조' }) category: string;
  @ApiProperty({ example: 100000 }) amount: number;
  @ApiProperty({ required: false, nullable: true }) person?: string | null;
  @ApiProperty({ required: false, nullable: true }) saintId?: number | null;
  @ApiProperty({ required: false, nullable: true }) method?: string | null;
  @ApiProperty({ required: false, nullable: true }) memo?: string | null;
}

class FinanceBulkRequest {
  @ApiProperty({ type: [FinanceEntryRequest] }) entries: unknown;
}

class FinanceBulkResponse {
  @ApiProperty() count: number;
}

class FinanceCategoryDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
}

class FinanceCategoriesResponse {
  @ApiProperty({ type: [FinanceCategoryDto] }) income: FinanceCategoryDto[];
  @ApiProperty({ type: [FinanceCategoryDto] }) expense: FinanceCategoryDto[];
}

class FinanceCategoryRequest {
  @ApiProperty({ enum: ['income', 'expense'] }) kind: string;
  @ApiProperty() name: string;
}

class FinanceLedgerResponse {
  @ApiProperty({ example: '2026-12' }) month: string;
  @ApiProperty({ description: '장부를 시작할 때의 잔액' }) openingBalance: number;
  @ApiProperty({ description: '이 달 1일 기준 잔액' }) carryOver: number;
  @ApiProperty({ type: [FinanceEntryDto] }) entries: FinanceEntryDto[];
  @ApiProperty({ type: FinanceCategoriesResponse }) categories: FinanceCategoriesResponse;
}

class FinanceReportRowDto {
  @ApiProperty({ enum: ['income', 'expense'] }) kind: string;
  @ApiProperty() category: string;
  @ApiProperty({ type: [Number], description: '1~12월' }) months: number[];
  @ApiProperty() total: number;
}

class FinanceReportResponse {
  @ApiProperty() year: number;
  @ApiProperty({ description: '1월 1일 기준 잔액' }) carryIn: number;
  @ApiProperty({ type: [FinanceReportRowDto] }) rows: FinanceReportRowDto[];
}

class FinanceGiverDto {
  @ApiProperty() person: string;
  @ApiProperty({ type: Number, nullable: true }) saintId: number | null;
  @ApiProperty() total: number;
  @ApiProperty() count: number;
}

class FinanceGiversResponse {
  @ApiProperty() year: number;
  @ApiProperty({ type: [FinanceGiverDto] }) items: FinanceGiverDto[];
}

class FinanceOpeningBalanceRequest {
  @ApiProperty({ description: '원' }) openingBalance: number;
}

class FinanceOpeningBalanceResponse {
  @ApiProperty() openingBalance: number;
}

class FinanceAccessResponse {
  @ApiProperty({ description: '재정 장부를 볼 수 있는지' }) canView: boolean;
  @ApiProperty({ description: '교회 대표인지(볼 사람을 정할 수 있음)' }) isOwner: boolean;
  @ApiProperty({ type: [Number], description: '대표가 지정한 사람(대표에게만 채워 준다)' }) viewerIds: number[];
}

class FinanceViewersRequest {
  @ApiProperty({ type: [Number] }) userIds: number[];
}

@RestApiController('/onchurch/finance', 'Onchurch Finance')
export class OnchurchFinanceController {
  constructor(private readonly useCase: OnchurchFinanceUseCase) {}

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(FinanceAccessResponse, { path: '/me/access', description: '재정 장부를 볼 수 있는지·지정된 사람', auth: [USER_TYPE.CLIENT] })
  async access(@AuthSignature() s: UserSignature) {
    return this.useCase.access(s.id);
  }

  @RestApiPut(FinanceAccessResponse, { path: '/me/viewers', description: '재정 장부를 볼 사람 정하기(교회 대표만)', auth: [USER_TYPE.CLIENT] })
  async setViewers(@AuthSignature() s: UserSignature, @Body() body: FinanceViewersRequest) {
    return this.useCase.setViewers(s.id, body?.userIds);
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(FinanceLedgerResponse, { path: '/me/ledger', description: '한 달 장부(이월 잔액·내역·항목)', auth: [USER_TYPE.CLIENT] })
  async ledger(@AuthSignature() s: UserSignature, @Query('month') month: string) {
    return this.useCase.ledger(s.id, month);
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(FinanceReportResponse, { path: '/me/report', description: '한 해 항목별·월별 합계', auth: [USER_TYPE.CLIENT] })
  async report(@AuthSignature() s: UserSignature, @Query('year') year: string) {
    return this.useCase.report(s.id, year);
  }

  @Header('Cache-Control', 'private, no-store')
  @RestApiGet(FinanceGiversResponse, { path: '/me/givers', description: '한 해 헌금자별 합계(기부금 영수증용)', auth: [USER_TYPE.CLIENT] })
  async givers(@AuthSignature() s: UserSignature, @Query('year') year: string) {
    return this.useCase.givers(s.id, year);
  }

  @RestApiPost(FinanceEntryDto, { path: '/me/entries', description: '장부에 한 줄 적기', auth: [USER_TYPE.CLIENT] })
  async create(@AuthSignature() s: UserSignature, @Body() body: FinanceEntryRequest) {
    return this.useCase.create(s.id, body);
  }

  @RestApiPost(FinanceBulkResponse, { path: '/me/entries/bulk', description: '장부에 여러 줄 한 번에 적기(최대 500줄)', auth: [USER_TYPE.CLIENT] })
  async createMany(@AuthSignature() s: UserSignature, @Body() body: FinanceBulkRequest) {
    return this.useCase.createMany(s.id, body?.entries);
  }

  @RestApiPut(FinanceEntryDto, { path: '/me/entries/:id', description: '장부 한 줄 고치기', auth: [USER_TYPE.CLIENT] })
  async update(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number, @Body() body: FinanceEntryRequest) {
    return this.useCase.update(s.id, id, body);
  }

  @RestApiDelete(OkResponse, { path: '/me/entries/:id', description: '장부 한 줄 지우기', auth: [USER_TYPE.CLIENT] })
  async remove(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number) {
    await this.useCase.remove(s.id, id);
    return new OkResponse();
  }

  @RestApiPost(FinanceCategoriesResponse, { path: '/me/categories', description: '항목 더하기', auth: [USER_TYPE.CLIENT] })
  async addCategory(@AuthSignature() s: UserSignature, @Body() body: FinanceCategoryRequest) {
    return this.useCase.addCategory(s.id, body?.kind, body?.name);
  }

  @RestApiDelete(FinanceCategoriesResponse, { path: '/me/categories/:id', description: '항목 빼기(적어 둔 내역은 그대로)', auth: [USER_TYPE.CLIENT] })
  async removeCategory(@AuthSignature() s: UserSignature, @Param('id', ParseIntPipe) id: number) {
    return this.useCase.removeCategory(s.id, id);
  }

  @RestApiPut(FinanceOpeningBalanceResponse, { path: '/me/opening-balance', description: '장부 처음 잔액 정하기', auth: [USER_TYPE.CLIENT] })
  async setOpeningBalance(@AuthSignature() s: UserSignature, @Body() body: FinanceOpeningBalanceRequest) {
    return this.useCase.setOpeningBalance(s.id, body?.openingBalance);
  }
}
