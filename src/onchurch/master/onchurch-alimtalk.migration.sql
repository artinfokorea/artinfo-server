-- synchronize:false 이므로 운영 DB에 직접 실행합니다.
-- 마스터 알림톡 발송.
--   1) 알림톡 템플릿: 마스터가 제목과 CoolSMS 템플릿 ID 만 저장한다. 본문·변수·검수 상태는 CoolSMS 에서 그때그때 조회한다.
--   2) 발송 내역은 문자 발송 내역(onchurch_sms_logs)에 함께 남기고 channel 로 구분한다('sms' | 'alimtalk').

CREATE TABLE IF NOT EXISTS onchurch_alimtalk_templates (
  id          SERIAL PRIMARY KEY,
  owner_id    INTEGER NOT NULL,
  title       VARCHAR NOT NULL,
  template_id VARCHAR NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS onchurch_alimtalk_templates_template_id_uidx
  ON onchurch_alimtalk_templates (template_id);

ALTER TABLE onchurch_sms_logs ADD COLUMN IF NOT EXISTS channel VARCHAR NOT NULL DEFAULT 'sms';
