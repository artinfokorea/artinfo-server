import { Inject, Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { ONCHURCH_USER_REPOSITORY, IOnchurchUserRepository } from '@/onchurch/user/domain/repository/onchurch-user.repository.interface';
import { ONCHURCH_AUTH_REPOSITORY, IOnchurchAuthRepository } from '@/onchurch/auth/domain/repository/onchurch-auth.repository.interface';
import { OnchurchAuth } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { ONCHURCH_USER_ROLE } from '@/onchurch/user/domain/entity/onchurch-user.entity';
import { OnchurchSignupWithChurchCommand } from '@/onchurch/auth/application/command/onchurch-signup-with-church.command';
import { OnchurchPhoneNotVerified, OnchurchUserIdAlreadyExist } from '@/onchurch/auth/domain/exception/onchurch-auth.exception';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { SystemService } from '@/system/service/system.service';
import { OnchurchUpsertMyChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-upsert-my-church.usecase';
import { OnchurchPublishMyChurchUseCase } from '@/onchurch/church/application/usecase/onchurch-publish-my-church.usecase';
import { OnchurchApplyReferralCodeUseCase } from '@/onchurch/church/application/usecase/onchurch-referral.usecase';
import { OnchurchUpsertMyChurchCommand } from '@/onchurch/church/application/command/onchurch-upsert-my-church.command';
import { OnchurchUpsertMyPastorUseCase } from '@/onchurch/about/application/usecase/onchurch-pastor.usecase';
import { OnchurchPastorWriteCommand } from '@/onchurch/about/application/command/onchurch-about-write.command';
import { OnchurchCreateMyWorshipServiceUseCase } from '@/onchurch/worship/application/usecase/onchurch-worship-service.usecase';
import { OnchurchWorshipServiceWriteCommand } from '@/onchurch/worship/application/command/onchurch-worship-write.command';

import { ONCHURCH_CHURCH_REPOSITORY, IOnchurchChurchRepository } from '@/onchurch/church/domain/repository/onchurch-church.repository.interface';
import { RECOMMENDED_SITE_DESIGN, RECOMMENDED_SITE_TEMPLATE } from '@/onchurch/church/application/service/onchurch-site-design';

const WELCOME_SMS_SUBJECT = '[온교회] 가입을 환영합니다';

// 신규 교회의 기본 활성 페이지 — 관리자 첫 저장 시 전부 ON 되는 것과 동일하게 맞춘다.
const DEFAULT_ENABLED_PAGES = [
  'about',
  'worship',
  'sermons',
  'notices',
  'schedule',
  'gallery',
  'community',
  'directions',
  'about-vision',
  'about-history',
  'about-staff',
];

@Injectable()
export class OnchurchSignupWithChurchUseCase {
  private readonly BCRYPT_ROUNDS = 10;
  private readonly logger = new Logger(OnchurchSignupWithChurchUseCase.name);

  constructor(
    @Inject(ONCHURCH_USER_REPOSITORY)
    private readonly userRepository: IOnchurchUserRepository,

    @Inject(ONCHURCH_AUTH_REPOSITORY)
    private readonly authRepository: IOnchurchAuthRepository,

    private readonly redisRepository: RedisRepository,

    private readonly systemService: SystemService,

    private readonly upsertChurchUseCase: OnchurchUpsertMyChurchUseCase,
    private readonly publishChurchUseCase: OnchurchPublishMyChurchUseCase,
    private readonly upsertPastorUseCase: OnchurchUpsertMyPastorUseCase,
    private readonly createWorshipServiceUseCase: OnchurchCreateMyWorshipServiceUseCase,
    private readonly applyReferralCodeUseCase: OnchurchApplyReferralCodeUseCase,

    @Inject(ONCHURCH_CHURCH_REPOSITORY)
    private readonly churchRepository: IOnchurchChurchRepository,
  ) {}

  async execute(command: OnchurchSignupWithChurchCommand): Promise<OnchurchAuth> {
    const verifiedKey = `onchurch:verified:${command.phone}`;
    const isPhoneVerified = await this.redisRepository.getByKey(verifiedKey);
    if (!isPhoneVerified) throw new OnchurchPhoneNotVerified();

    // 아이디(=서브도메인) 중복 확인. 교회 slug 중복은 upsert 단계에서 재확인된다.
    const loginIdExists = await this.userRepository.existsByLoginId(command.slug);
    if (loginIdExists) throw new OnchurchUserIdAlreadyExist();

    const tempPassword = this.generateTempPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, this.BCRYPT_ROUNDS);

    // 계정 생성: 아이디=slug, 이름=교회이름, 임시비밀번호. 무료체험은 첫 공개(publish) 시점에 부여된다.
    const userId = await this.userRepository.create({
      loginId: command.slug,
      password: hashedPassword,
      name: command.churchName,
      phone: command.phone,
      role: ONCHURCH_USER_ROLE.ADMIN,
      churchName: null,
      churchId: null,
      marketingConsent: false,
      freeTrialUntil: null,
      referralSource: null,
      referralSourceEtc: null,
      // 임시비밀번호로 생성 → 최초 로그인 시 비밀번호 변경을 강제한다.
      mustChangePassword: true,
    });

    // 교회 기본정보 + 연락처 (여기서 OWNER 승격) → 담임목사 → 대표 예배 → 공개 순으로 저장한다.
    // 하나라도 실패하면 방금 만든 계정·교회를 모두 지운다 — 남겨 두면 가입은 실패했는데
    // 같은 서브도메인으로 다시 가입할 때 '이미 사용 중'에 걸린다.
    try {
      await this.upsertChurchUseCase.execute(userId, this.buildChurchCommand(command));
      await this.upsertPastorUseCase.execute(userId, this.buildPastorCommand(command));
      await this.createWorshipServiceUseCase.execute(userId, this.buildWorshipCommand(command));
      // 필수 4단계가 모두 채워졌으므로 자동 공개 → 7일 무료체험 즉시 시작.
      await this.publishChurchUseCase.execute(userId, true);
    } catch (error) {
      try {
        await this.userRepository.purgeFailedSignup(userId);
      } catch (purgeError) {
        this.logger.error(`가입 실패 정리 실패: userId=${userId}, slug=${command.slug}`, purgeError as any);
      }
      throw error;
    }

    // 신규 교회는 추천 디자인 조합으로 시작한다. 실패해도 가입은 통과시킨다(관리자 '추천' 버튼으로 다시 고를 수 있다).
    // 가입 직후라 가입자가 교회 소유자(owner_id)다.
    try {
      await this.churchRepository.updateSiteTemplate(userId, RECOMMENDED_SITE_TEMPLATE);
      await this.churchRepository.updateSiteDesign(userId, RECOMMENDED_SITE_DESIGN);
    } catch (err) {
      this.logger.error(`추천 디자인 적용 실패: userId=${userId}`, err as any);
    }

    // 인증 표시는 가입이 끝난 뒤에 지운다 — 중간에 실패하면 다시 인증하지 않고 바로 재시도할 수 있다.
    await this.redisRepository.delete(verifiedKey);

    // 추천인 코드(선택). 코드가 틀렸다고 가입을 실패시키지는 않는다 — 관리자 결제 화면에서 다시 입력할 수 있다.
    if (command.referralCode) {
      try {
        await this.applyReferralCodeUseCase.execute(userId, command.referralCode);
      } catch (err) {
        this.logger.warn(`추천인 코드 적용 실패: userId=${userId}, code=${command.referralCode}`, err as any);
      }
    }

    const user = await this.userRepository.findOneOrThrowById(userId);

    // 가입자 본인에게 아이디·임시비밀번호를 문자로 발송한다. 실패해도 가입은 통과시킨다.
    try {
      await this.systemService.sendSMS(user.phone, this.buildWelcomeSms(user.loginId, tempPassword), WELCOME_SMS_SUBJECT);
    } catch (err) {
      this.logger.error(`가입 환영 문자 발송 실패: userId=${user.id}`, err as any);
    }

    return await this.authRepository.create({ userId: user.id }, user);
  }

  private buildChurchCommand(command: OnchurchSignupWithChurchCommand): OnchurchUpsertMyChurchCommand {
    return new OnchurchUpsertMyChurchCommand({
      slug: command.slug,
      name: command.churchName,
      eng: null,
      tagline: null,
      phone: command.churchPhone,
      email: command.email,
      address: command.address,
      representative: null,
      businessNo: null,
      logoUrl: null,
      youtubeUrl: null,
      instagramUrl: null,
      liveUrl: null,
      isLive: false,
      enabledPages: DEFAULT_ENABLED_PAGES,
      homeSectionOrder: [],
      homeQuickLinks: [],
      homeCustomLink: null,
      siteLang: 'ko',
    });
  }

  private buildPastorCommand(command: OnchurchSignupWithChurchCommand): OnchurchPastorWriteCommand {
    return new OnchurchPastorWriteCommand({
      name: command.pastorName,
      role: null,
      eng: null,
      message: null,
      longMessage: null,
      photoUrl: null,
    });
  }

  private buildWorshipCommand(command: OnchurchSignupWithChurchCommand): OnchurchWorshipServiceWriteCommand {
    return new OnchurchWorshipServiceWriteCommand({
      tag: 'WEEK',
      name: command.worshipName,
      time: command.worshipTime,
      meta: null,
      isFeatured: true,
      sortOrder: 0,
      isActive: true,
    });
  }

  // 영문 대소문자 + 숫자 10자리 임시비밀번호.
  private generateTempPassword(): string {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let pw = '';
    for (let i = 0; i < 10; i += 1) pw += charset[randomInt(charset.length)];
    return pw;
  }

  private buildWelcomeSms(loginId: string, tempPassword: string): string {
    return `안녕하세요. 온교회입니다.

온교회에 가입해 주셔서 감사합니다!

온교회는 많은 목사님들께서 직접 쉽고 빠르게 홈페이지를 구축하여 사용하고 있는 서비스입니다. 전문 지식이 없어도 누구나 손쉽게 시작하실 수 있습니다.

지금부터 7일 무료체험으로 교회 홈페이지 제작과 성도 관리 기능을 모두 이용해 보세요.

홈페이지는 약 5분이면 우리 교회에 맞게 완성할 수 있습니다.

▶ 로그인 정보
· 아이디: ${loginId}
· 임시 비밀번호: ${tempPassword}
로그인 후 마이페이지에서 비밀번호를 변경해 주세요.

▶ 관리자 페이지 (홈페이지 꾸미기·성도 관리)
https://everychurch.co.kr/admin
※ 관리자 페이지는 컴퓨터(PC)에서 이용하시는 것을 권장합니다.

▶ 우리 교회 홈페이지
https://${loginId}.everychurch.co.kr

이용 중 궁금한 점이나 도움이 필요하시면 언제든 편하게 문의해 주세요.
http://pf.kakao.com/_slJXX/chat

감사합니다.
온교회 드림`;
  }
}
