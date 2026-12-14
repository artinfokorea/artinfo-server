/**
 * 남은 시간 어림. 처음엔 예상 속도(guessMsPerItem)로, 몇 개 처리한 뒤엔 실제 걸린 속도로 계산한다.
 * now 는 테스트에서 시간을 정하려고 받는다.
 */
export class Eta {
  private readonly startedAt: number;

  constructor(
    private readonly total: number,
    private readonly guessMsPerItem: number,
    private readonly now: () => number = Date.now,
  ) {
    this.startedAt = now();
  }

  remainingMs(done: number): number {
    const left = Math.max(0, this.total - done);
    const perItem = done >= 5 ? (this.now() - this.startedAt) / done : this.guessMsPerItem;
    return left * perItem;
  }

  text(done: number): string {
    return remainingText(this.remainingMs(done));
  }
}

/** '약 12분 남음' · '1분 안에 끝나요' · '약 1시간 10분 남음' */
export function remainingText(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 1) return '1분 안에 끝나요';
  if (minutes < 60) return `약 ${minutes}분 남음`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `약 ${h}시간 남음` : `약 ${h}시간 ${m}분 남음`;
}
