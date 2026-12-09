import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * 출시 준비 중 추가된 테이블을 기동 시 멱등하게 생성한다 (CREATE ... IF NOT EXISTS).
 *
 * 온기 DDL 은 원칙적으로 운영 DB 에 수동 적용하지만, 신고·차단 테이블은 피드 조회 경로에서
 * 매 요청마다 읽히므로 배포와 DDL 적용 순서가 어긋나면 피드 전체가 500 이 난다. 그 사고를 막기 위한 안전장치.
 * 원본 DDL: group/ongi-groups.ddl.sql (ongi_blocks), report/ongi-reports.ddl.sql (ongi_reports)
 */
@Injectable()
export class OngiSchemaBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(OngiSchemaBootstrapService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit(): Promise<void> {
    const statements = [
      // 앱 설정 키-값 (강제 업데이트 버전, 2026-09-02)
      `CREATE TABLE IF NOT EXISTS ongi_configs (
        key   VARCHAR PRIMARY KEY,
        value VARCHAR NOT NULL
      )`,
      `INSERT INTO ongi_configs (key, value) VALUES ('min_ios_version', '1.0.0'), ('latest_ios_version', '1.0.1') ON CONFLICT (key) DO NOTHING`,
      // 사용자 등급 (2026-09-14) — USER · ADMIN · SUPER_ADMIN. 엔티티가 매핑하므로 배포 전에 컬럼이 있어야 한다
      `ALTER TABLE ongi_users ADD COLUMN IF NOT EXISTS type VARCHAR(16) NOT NULL DEFAULT 'USER'`,
      // 운영자 사진 열람 기록 (2026-09-14) — 개인정보 처리방침 5·7조. 열람 API 가 매 요청 기록하므로 배포 전에 있어야 한다
      `CREATE TABLE IF NOT EXISTS ongi_admin_access_logs (
        id            SERIAL PRIMARY KEY,
        admin_user_id INTEGER NOT NULL,
        action        VARCHAR(32) NOT NULL,
        target_type   VARCHAR(16) NOT NULL,
        target_id     INTEGER NOT NULL,
        created_at    TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_admin_access_logs_created ON ongi_admin_access_logs (created_at DESC)`,
      // 앱 문의 (2026-09-14) — 관리자 대시보드 집계가 매 요청 읽으므로 배포 전에 있어야 한다
      `CREATE TABLE IF NOT EXISTS ongi_inquiries (
        id                  SERIAL PRIMARY KEY,
        user_id             INTEGER NOT NULL,
        content             VARCHAR NOT NULL,
        answer              VARCHAR,
        answered_by_user_id INTEGER,
        answered_at         TIMESTAMP,
        created_at          TIMESTAMP NOT NULL DEFAULT now(),
        updated_at          TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_inquiries_user ON ongi_inquiries (user_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_inquiries_created ON ongi_inquiries (created_at DESC)`,
      // 안드로이드 강제 업데이트 (2026-09-14) — 1.0.0 은 게이트 미적용
      `INSERT INTO ongi_configs (key, value) VALUES ('min_android_version', '1.0.0'), ('latest_android_version', '1.0.0') ON CONFLICT (key) DO NOTHING`,
      // 사진 목록용 축소본 컬럼 (2026-08-31) — 배포/DDL 순서 사고 방지
      `ALTER TABLE ongi_photos ADD COLUMN IF NOT EXISTS thumb_url VARCHAR`,
      // 영상 게시 지원 (2026-09-07)
      `ALTER TABLE ongi_photos ADD COLUMN IF NOT EXISTS media_type VARCHAR(8) NOT NULL DEFAULT 'photo'`,
      `ALTER TABLE ongi_photos ADD COLUMN IF NOT EXISTS duration_seconds INTEGER`,
      // 초기 배포 때 create() 가 media_type 을 넘기지 않아 'photo' 로 저장된 영상 게시물 보정 (2026-09-07, 멱등)
      `UPDATE ongi_photos SET media_type = 'video' WHERE media_type = 'photo' AND (url LIKE '%.mp4' OR url LIKE '%.mov' OR url LIKE '%.m4v')`,
      // 구성원 프로필 이미지 보정 (2026-10-28) — 프로필 이미지를 올린 뒤 만들거나 참여한 공간의 구성원은 avatar_url 이 비어 있어
      // 공간마다 프로필 이미지가 달라 보였다. 비어 있는 구성원만 사용자 프로필 이미지로 채운다 (멱등)
      `UPDATE ongi_members m SET avatar_url = u.icon_image_url
         FROM ongi_users u
        WHERE u.id = m.user_id AND u.deleted_at IS NULL AND m.deleted_at IS NULL AND m.avatar_url IS NULL AND u.icon_image_url IS NOT NULL`,
      // 가족 일정 (2026-09-06) — 양력/음력·반복·대상 지정 푸시
      `CREATE TABLE IF NOT EXISTS ongi_events (
        id                  SERIAL PRIMARY KEY,
        group_id            INTEGER NOT NULL,
        creator_user_id     INTEGER NOT NULL,
        title               VARCHAR NOT NULL,
        event_date          VARCHAR(10) NOT NULL,
        event_time          VARCHAR(5),
        calendar_type       VARCHAR(8) NOT NULL DEFAULT 'solar',
        repeat_type         VARCHAR(8) NOT NULL DEFAULT 'none',
        memo                TEXT,
        notify_user_ids     JSONB NOT NULL DEFAULT '[]',
        next_occurrence     VARCHAR(10) NOT NULL,
        remind_day_at       TIMESTAMP,
        remind_hour_at      TIMESTAMP,
        remind_day_sent_at  TIMESTAMP,
        remind_hour_sent_at TIMESTAMP,
        created_at          TIMESTAMP NOT NULL DEFAULT now(),
        updated_at          TIMESTAMP NOT NULL DEFAULT now(),
        deleted_at          TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_events_group_next ON ongi_events (group_id, next_occurrence)`,
      `CREATE TABLE IF NOT EXISTS ongi_blocks (
        id              SERIAL PRIMARY KEY,
        user_id         INTEGER NOT NULL,
        blocked_user_id INTEGER NOT NULL,
        created_at      TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uidx_ongi_blocks_user_blocked ON ongi_blocks (user_id, blocked_user_id)`,
      `CREATE TABLE IF NOT EXISTS ongi_reports (
        id               SERIAL PRIMARY KEY,
        reporter_user_id INTEGER NOT NULL,
        target_type      VARCHAR(16) NOT NULL,
        target_id        INTEGER NOT NULL,
        reason           VARCHAR NOT NULL,
        status           VARCHAR(16) NOT NULL DEFAULT 'open',
        created_at       TIMESTAMP NOT NULL DEFAULT now(),
        updated_at       TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_reports_status_created ON ongi_reports (status, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS ongi_push_tokens (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER NOT NULL,
        token      VARCHAR NOT NULL,
        platform   VARCHAR(16) NOT NULL DEFAULT 'ios',
        created_at TIMESTAMP NOT NULL DEFAULT now(),
        updated_at TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uidx_ongi_push_tokens_token ON ongi_push_tokens (token)`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_push_tokens_user ON ongi_push_tokens (user_id)`,
      // 푸시 종류별 수신 설정 (2026-09-26) — 사용자당 1행, 없으면 전부 켜짐. 원본 DDL: push/ongi-push-preferences.ddl.sql
      `CREATE TABLE IF NOT EXISTS ongi_push_preferences (
        user_id         INTEGER PRIMARY KEY,
        photo_enabled   BOOLEAN NOT NULL DEFAULT true,
        comment_enabled BOOLEAN NOT NULL DEFAULT true,
        like_enabled    BOOLEAN NOT NULL DEFAULT true,
        event_enabled   BOOLEAN NOT NULL DEFAULT true,
        family_enabled  BOOLEAN NOT NULL DEFAULT true,
        created_at      TIMESTAMP NOT NULL DEFAULT now(),
        updated_at      TIMESTAMP NOT NULL DEFAULT now()
      )`,
      // 앱 내 알림 목록 (2026-09-26) — 푸시 발송 시 수신자마다 1행, 30일 보관. 원본 DDL: notification/ongi-notifications.ddl.sql
      `CREATE TABLE IF NOT EXISTS ongi_notifications (
        id            SERIAL PRIMARY KEY,
        user_id       INTEGER NOT NULL,
        type          VARCHAR(32) NOT NULL,
        title         VARCHAR NOT NULL,
        body          TEXT NOT NULL,
        data          JSONB NOT NULL DEFAULT '{}',
        actor_user_id INTEGER,
        created_at    TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_notifications_user_created ON ongi_notifications (user_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS ongi_notification_seen (
        user_id INTEGER PRIMARY KEY,
        seen_at TIMESTAMP NOT NULL
      )`,
      // 채팅 (2026-09-27) — 관리자 신고 목록·회원 탈퇴가 이 테이블을 읽으므로 배포 전에 있어야 한다. 원본 DDL: chat/ongi-chat.ddl.sql
      `CREATE TABLE IF NOT EXISTS ongi_chat_rooms (
        id              SERIAL PRIMARY KEY,
        type            VARCHAR(8) NOT NULL,
        name            VARCHAR(30),
        direct_key      VARCHAR(32),
        creator_user_id INTEGER NOT NULL,
        last_message_id INTEGER,
        last_message_at TIMESTAMP,
        created_at      TIMESTAMP NOT NULL DEFAULT now(),
        updated_at      TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uidx_ongi_chat_rooms_direct_key ON ongi_chat_rooms (direct_key) WHERE direct_key IS NOT NULL`,
      `CREATE TABLE IF NOT EXISTS ongi_chat_participants (
        id                      SERIAL PRIMARY KEY,
        room_id                 INTEGER NOT NULL,
        user_id                 INTEGER NOT NULL,
        last_read_message_id    INTEGER NOT NULL DEFAULT 0,
        visible_from_message_id INTEGER NOT NULL DEFAULT 0,
        left_at                 TIMESTAMP,
        created_at              TIMESTAMP NOT NULL DEFAULT now(),
        updated_at              TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uidx_ongi_chat_participants_room_user ON ongi_chat_participants (room_id, user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_chat_participants_user ON ongi_chat_participants (user_id)`,
      `CREATE TABLE IF NOT EXISTS ongi_chat_messages (
        id             SERIAL PRIMARY KEY,
        room_id        INTEGER NOT NULL,
        sender_user_id INTEGER,
        type           VARCHAR(8) NOT NULL,
        content        TEXT NOT NULL DEFAULT '',
        media_url      VARCHAR,
        thumb_url      VARCHAR,
        aspect_ratio   REAL NOT NULL DEFAULT 1,
        created_at     TIMESTAMP NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_chat_messages_room_id ON ongi_chat_messages (room_id, id DESC)`,
      // 푸시 설정 채팅 항목 (2026-09-27) — 엔티티가 매핑하므로 배포 전에 컬럼이 있어야 한다
      `ALTER TABLE ongi_push_preferences ADD COLUMN IF NOT EXISTS chat_enabled BOOLEAN NOT NULL DEFAULT true`,
      // 테스트 계정 (2026-09-29) — 관리자 수치에서 뺀다. 관리자 조회만 읽으므로 엔티티에는 매핑하지 않는다
      `ALTER TABLE ongi_users ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false`,
      // 사용자 일별 활동 (2026-09-29) — 관리자 지표(DAU·MAU·재방문율·체류시간). 원본 DDL: activity/ongi-user-daily-activity.ddl.sql
      `CREATE TABLE IF NOT EXISTS ongi_user_daily_activity (
        user_id            INTEGER NOT NULL,
        day                DATE NOT NULL,
        first_seen_at      TIMESTAMP NOT NULL DEFAULT now(),
        last_seen_at       TIMESTAMP NOT NULL DEFAULT now(),
        foreground_seconds INTEGER NOT NULL DEFAULT 0,
        session_count      INTEGER NOT NULL DEFAULT 0,
        platform           VARCHAR(16),
        app_version        VARCHAR(16),
        PRIMARY KEY (user_id, day)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_ongi_user_daily_activity_day ON ongi_user_daily_activity (day)`,
      // 아트인포 방문자 일별 활동 (2026-11-02) — 하트비트 API 가 매 요청 쓰므로 배포 전에 있어야 한다. 원본 DDL: activity/artinfo-visitor-daily-activity.ddl.sql
      `CREATE TABLE IF NOT EXISTS artinfo_visitor_daily_activity (
        visitor_id     VARCHAR(36) NOT NULL,
        day            DATE NOT NULL,
        user_id        INTEGER,
        first_seen_at  TIMESTAMP NOT NULL DEFAULT now(),
        last_seen_at   TIMESTAMP NOT NULL DEFAULT now(),
        active_seconds INTEGER NOT NULL DEFAULT 0,
        session_count  INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (visitor_id, day)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_artinfo_visitor_daily_activity_day ON artinfo_visitor_daily_activity (day)`,
      `CREATE INDEX IF NOT EXISTS idx_artinfo_visitor_daily_activity_user ON artinfo_visitor_daily_activity (user_id, day)`,
      // 참여 기준(10초 이상 또는 2페이지 이상)용 페이지 수 (2026-11-02) — 하트비트 upsert 가 쓰므로 배포 전에 있어야 한다
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS page_views INTEGER NOT NULL DEFAULT 0`,
      // 관리자 방문자 목록용 (2026-11-02) — IP 는 저장하지 않는다
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS user_agent VARCHAR(300)`,
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS referrer_host VARCHAR(255)`,
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS landing_path VARCHAR(200)`,
      // 이탈 페이지 (2026-11-03) — 하트비트 upsert 가 쓰므로 배포 전에 있어야 한다
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS exit_path VARCHAR(200)`,
      // 그날 거친 경로 목록 (2026-11-03) — 하트비트 upsert 가 쓰므로 배포 전에 있어야 한다
      `ALTER TABLE artinfo_visitor_daily_activity ADD COLUMN IF NOT EXISTS paths JSONB NOT NULL DEFAULT '[]'::jsonb`,
      // 공연 일별 조회수 (2026-12-09) — 매시간 스케줄이 paths 에서 집계해 쓴다. 원본 DDL: performance/views/artinfo-performance-daily-views.ddl.sql
      `CREATE TABLE IF NOT EXISTS artinfo_performance_daily_views (
        performance_id INTEGER NOT NULL,
        day            DATE NOT NULL,
        views          INTEGER NOT NULL,
        PRIMARY KEY (performance_id, day)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_artinfo_performance_daily_views_day ON artinfo_performance_daily_views (day)`,
    ];

    try {
      for (const statement of statements) {
        await this.dataSource.query(statement);
      }
    } catch (error) {
      // 권한 부족 등으로 실패해도 서버 기동은 막지 않는다 — 수동 DDL 적용으로 복구 가능
      this.logger.error(`ongi schema bootstrap failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
