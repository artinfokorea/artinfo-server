import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Holy365AuthGuard } from '@/holy365/common/holy365-auth.guard';
import { Holy365BibleController } from '@/holy365/bible/presentation/holy365-bible.controller';
import { Holy365InquiryController } from '@/holy365/inquiry/holy365-inquiry.controller';
import { Holy365TranscriptionController } from '@/holy365/transcription/presentation/holy365-transcription.controller';
import { Holy365AdminController } from '@/holy365/admin/holy365-admin.controller';
import { Holy365UserController } from '@/holy365/user/presentation/holy365-user.controller';
import { Holy365ChurchController, Holy365ProfileController, Holy365SocialController } from '@/holy365/social/presentation/holy365-social.controller';
import { Holy365FeedController } from '@/holy365/feed/presentation/holy365-feed.controller';
import { Holy365CommunityController } from '@/holy365/community/presentation/holy365-community.controller';
import { Holy365QtController } from '@/holy365/qt/presentation/holy365-qt.controller';
import { Holy365AuthController } from '@/holy365/auth/presentation/holy365-auth.controller';

/** 로그인(승인)하지 않으면 아무것도 볼 수 없다 — 로그인 API 말고는 컨트롤러 전체에 가드가 걸려 있어야 한다 */
describe('홀리365 API 잠금', () => {
  const protectedControllers = [
    Holy365BibleController,
    Holy365InquiryController,
    Holy365TranscriptionController,
    Holy365AdminController,
    Holy365UserController,
    Holy365ProfileController,
    Holy365SocialController,
    Holy365ChurchController,
    Holy365FeedController,
    Holy365CommunityController,
    Holy365QtController,
  ];

  it.each(protectedControllers.map(c => [c.name, c]))('%s 는 컨트롤러 전체에 Holy365AuthGuard', (_, controller) => {
    expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toContain(Holy365AuthGuard);
  });

  it('로그인 API(Holy365AuthController)는 열려 있다', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, Holy365AuthController) ?? []).not.toContain(Holy365AuthGuard);
  });
});
