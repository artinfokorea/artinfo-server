import { Module } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnchurchAuth } from '@/onchurch/auth/domain/entity/onchurch-auth.entity';
import { OnchurchImpersonateUseCase } from '@/onchurch/auth/application/usecase/onchurch-impersonate.usecase';
import { ONCHURCH_AUTH_REPOSITORY } from '@/onchurch/auth/domain/repository/onchurch-auth.repository.interface';
import { OnchurchAuthRepository } from '@/onchurch/auth/infrastructure/repository/onchurch-auth.repository';
import { OnchurchAuthController } from '@/onchurch/auth/presentation/controller/onchurch-auth.controller';
import { OnchurchSignupUseCase } from '@/onchurch/auth/application/usecase/onchurch-signup.usecase';
import { OnchurchSignupWithChurchUseCase } from '@/onchurch/auth/application/usecase/onchurch-signup-with-church.usecase';
import { OnchurchCheckLoginIdUseCase } from '@/onchurch/auth/application/usecase/onchurch-check-login-id.usecase';
import { OnchurchLoginUseCase } from '@/onchurch/auth/application/usecase/onchurch-login.usecase';
import { OnchurchAppLoginUseCase } from '@/onchurch/auth/application/usecase/onchurch-app-login.usecase';
import { OnchurchRefreshTokensUseCase } from '@/onchurch/auth/application/usecase/onchurch-refresh-tokens.usecase';
import { OnchurchSendVerificationUseCase } from '@/onchurch/auth/application/usecase/onchurch-send-verification.usecase';
import { OnchurchVerifyCodeUseCase } from '@/onchurch/auth/application/usecase/onchurch-verify-code.usecase';
import { OnchurchFindLoginIdsUseCase } from '@/onchurch/auth/application/usecase/onchurch-find-login-ids.usecase';
import { OnchurchResetPasswordUseCase } from '@/onchurch/auth/application/usecase/onchurch-reset-password.usecase';
import { OnchurchWithdrawUseCase } from '@/onchurch/auth/application/usecase/onchurch-withdraw.usecase';
import { OnchurchHandoffUseCase } from '@/onchurch/auth/application/usecase/onchurch-handoff.usecase';
import { OnchurchLogoutUseCase } from '@/onchurch/auth/application/usecase/onchurch-logout.usecase';
import { OnchurchUserModule } from '@/onchurch/user/onchurch-user.module';
import { OnchurchChurchModule } from '@/onchurch/church/onchurch-church.module';
import { OnchurchAboutModule } from '@/onchurch/about/onchurch-about.module';
import { OnchurchWorshipModule } from '@/onchurch/worship/onchurch-worship.module';
import { RedisRepository } from '@/common/redis/redis-repository.service';
import { SystemModule } from '@/system/module/system.module';
import { AwsSesService } from '@/aws/ses/aws-ses.service';

@Module({
  imports: [
    JwtModule.register({}),
    TypeOrmModule.forFeature([OnchurchAuth]),
    OnchurchUserModule,
    OnchurchChurchModule,
    OnchurchAboutModule,
    OnchurchWorshipModule,
    SystemModule,
  ],
  controllers: [OnchurchAuthController],
  providers: [
    JwtService,
    OnchurchSignupUseCase,
    OnchurchSignupWithChurchUseCase,
    OnchurchCheckLoginIdUseCase,
    OnchurchLoginUseCase,
    OnchurchAppLoginUseCase,
    OnchurchWithdrawUseCase,
    OnchurchRefreshTokensUseCase,
    OnchurchSendVerificationUseCase,
    OnchurchVerifyCodeUseCase,
    OnchurchFindLoginIdsUseCase,
    OnchurchResetPasswordUseCase,
    OnchurchHandoffUseCase,
    OnchurchImpersonateUseCase,
    OnchurchLogoutUseCase,
    { provide: ONCHURCH_AUTH_REPOSITORY, useClass: OnchurchAuthRepository },
    RedisRepository,
    AwsSesService,
  ],
})
export class OnchurchAuthModule {}
