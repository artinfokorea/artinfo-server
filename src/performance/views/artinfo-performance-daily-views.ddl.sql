-- 공연 일별 조회수 (2026-12-09) — artinfo_visitor_daily_activity.paths 에서 매시간 집계한다.
-- views = 그날 그 공연 상세(/performances/{id})를 본 방문자 수 (같은 날 여러 번 봐도 1, 관리자 브라우저 제외). 조회 0 인 날은 행이 없다.
-- 기동 시 OngiSchemaBootstrapService 가 같은 문장을 멱등하게 실행한다.
CREATE TABLE IF NOT EXISTS artinfo_performance_daily_views (
  performance_id INTEGER NOT NULL,
  day            DATE NOT NULL,
  views          INTEGER NOT NULL,
  PRIMARY KEY (performance_id, day)
);
CREATE INDEX IF NOT EXISTS idx_artinfo_performance_daily_views_day ON artinfo_performance_daily_views (day);
