import { ApiProperty } from '@nestjs/swagger';
import { OnchurchDashboardResult } from '@/onchurch/master/application/usecase/onchurch-dashboard.usecase';

class OnchurchDashboardOverallResponse {
  @ApiProperty({ type: Number, description: '결제 중인 교회 수 — 결제 사용 기간이 남은 교회(테스트·무료 체험 제외)' }) paidChurchTotal: number;
  @ApiProperty({ type: Number, description: '전체 수입 합계(원, 월 무관)' }) totalIncome: number;
  @ApiProperty({ type: Number, description: '전체 지출 합계(원, 월 무관)' }) totalExpense: number;

  constructor(paidChurchTotal: number, totalIncome: number, totalExpense: number) {
    this.paidChurchTotal = paidChurchTotal;
    this.totalIncome = totalIncome;
    this.totalExpense = totalExpense;
  }
}

class OnchurchDashboardLedgerResponse {
  @ApiProperty({ type: Number, description: '수입 합계(원)' }) totalIncome: number;
  @ApiProperty({ type: Number, description: '지출 합계(원)' }) totalExpense: number;

  constructor(income: number, expense: number) {
    this.totalIncome = income;
    this.totalExpense = expense;
  }
}

class OnchurchDashboardFunnelResponse {
  @ApiProperty({ type: Number, description: '랜딩 가입 수' }) signups: number;
  @ApiProperty({ type: Number, description: '교회 생성 수' }) createdChurch: number;
  @ApiProperty({ type: Number, description: '결제 수' }) paid: number;

  constructor(signups: number, createdChurch: number, paid: number) {
    this.signups = signups;
    this.createdChurch = createdChurch;
    this.paid = paid;
  }
}

class OnchurchDashboardInflowDayResponse {
  @ApiProperty({ type: String, description: '유입 날짜 (YYYY-MM-DD, KST)' }) date: string;
  @ApiProperty({ type: Number, description: '해당 날짜 결제 교회 유입 수' }) count: number;

  constructor(date: string, count: number) {
    this.date = date;
    this.count = count;
  }
}

class OnchurchDashboardMonthlyPaidResponse {
  @ApiProperty({ type: String, description: '월 (YYYY-MM, KST)' }) month: string;
  @ApiProperty({ type: Number, description: '해당 월 결제 교회 수' }) count: number;

  constructor(month: string, count: number) {
    this.month = month;
    this.count = count;
  }
}

export class OnchurchDashboardResponse {
  @ApiProperty({ type: String, description: '조회 월 (YYYY-MM)' }) month: string;
  @ApiProperty({ type: OnchurchDashboardOverallResponse, description: '전체 누적 통계(월 무관)' })
  overall: OnchurchDashboardOverallResponse;
  @ApiProperty({ type: OnchurchDashboardLedgerResponse }) ledger: OnchurchDashboardLedgerResponse;
  @ApiProperty({ type: OnchurchDashboardFunnelResponse }) funnel: OnchurchDashboardFunnelResponse;
  @ApiProperty({ type: [OnchurchDashboardInflowDayResponse], description: '결제 교회 유입(일별)' })
  paidChurchInflow: OnchurchDashboardInflowDayResponse[];
  @ApiProperty({ type: [OnchurchDashboardMonthlyPaidResponse], description: '최근 12개월 월별 결제 교회 수' })
  monthlyPaidChurches: OnchurchDashboardMonthlyPaidResponse[];

  constructor(result: OnchurchDashboardResult) {
    this.month = result.month;
    this.overall = new OnchurchDashboardOverallResponse(
      result.overall.paidChurchTotal,
      result.overall.totalIncome,
      result.overall.totalExpense,
    );
    this.ledger = new OnchurchDashboardLedgerResponse(result.ledger.totalIncome, result.ledger.totalExpense);
    this.funnel = new OnchurchDashboardFunnelResponse(
      result.funnel.signups,
      result.funnel.createdChurch,
      result.funnel.paid,
    );
    this.paidChurchInflow = result.paidChurchInflow.map((d) => new OnchurchDashboardInflowDayResponse(d.date, d.count));
    this.monthlyPaidChurches = result.monthlyPaidChurches.map(
      (m) => new OnchurchDashboardMonthlyPaidResponse(m.month, m.count),
    );
  }
}
