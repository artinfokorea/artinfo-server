-- 교회가 '만든 PPT'를 지워도 마스터 사용 현황에는 남도록 행을 지우지 않고 표시만 한다.
-- 서버 기동 시에도 실행되지만(IF NOT EXISTS), 운영 DB에 직접 실행해도 안전하다.
ALTER TABLE onchurch_worship_ppt_jobs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
