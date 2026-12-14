-- 기존 홈페이지 가져오기 작업. 서버가 켜질 때 SiteImportRepository.onModuleInit 이 같은 내용을 실행한다.
CREATE TABLE IF NOT EXISTS onchurch_site_import_jobs (
  id SERIAL PRIMARY KEY,
  church_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'extracting',
  progress VARCHAR(200),
  result JSONB,
  apply_request JSONB,
  applied JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_onchurch_site_import_jobs_church_created ON onchurch_site_import_jobs (church_id, created_at DESC);
