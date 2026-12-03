import { Body, Injectable, Param, ParseIntPipe } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { RestApiController, RestApiGet, RestApiPut } from '@/common/decorator/rest-api';
import { Holy365Auth, Holy365Signature, Holy365User, Holy365Protected } from '@/holy365/common/holy365-auth.guard';
import { Holy365Errors } from '@/holy365/common/holy365.exception';
import { Holy365UserRepository } from '@/holy365/user/infrastructure/holy365-user.repository';
import { Holy365UserResponse } from '@/holy365/user/presentation/dto/holy365-user.dto';
import { HOLY365_ROLE, isRole } from '@/holy365/user/domain/service/holy365-role';
import { Holy365User as Holy365UserEntity } from '@/holy365/user/domain/entity/holy365-user.entity';

export class Holy365AdminUsersResponse {
  @ApiProperty({ type: [Holy365UserResponse] })
  users: Holy365UserResponse[];

  constructor(users: Holy365UserEntity[]) {
    this.users = users.map(user => new Holy365UserResponse(user));
  }
}

export class Holy365ChangeRoleRequest {
  @IsIn(Object.values(HOLY365_ROLE))
  @ApiProperty({ enum: Object.values(HOLY365_ROLE), description: 'user = 승인, pending = 승인 해제' })
  role: string;
}

/** 관리자 — 가입한 사람 승인 · 해제. 토큰의 role 만 믿지 않고 매번 DB 에서 admin 인지 확인한다 */
@Injectable()
export class Holy365AdminUseCase {
  constructor(private readonly userRepository: Holy365UserRepository) {}

  async listUsers(adminId: number): Promise<Holy365UserEntity[]> {
    await this.assertAdmin(adminId);

    return this.userRepository.listForAdmin();
  }

  async changeRole(adminId: number, targetId: number, role: string): Promise<Holy365UserEntity> {
    await this.assertAdmin(adminId);
    if (!isRole(role)) throw Holy365Errors.invalidRole();
    if (adminId === targetId) throw Holy365Errors.cannotChangeOwnRole();

    const target = await this.userRepository.findOneOrThrow(targetId);
    await this.userRepository.update(target.id, { role });
    // 승인을 해제하면 남아 있는 세션도 끊는다 (access token 은 role 을 담고 있어 1시간 안에 만료된다)
    if (role === HOLY365_ROLE.PENDING) await this.userRepository.revokeSessions(target.id);

    return this.userRepository.findOneOrThrow(target.id);
  }

  private async assertAdmin(id: number): Promise<void> {
    const user = await this.userRepository.findById(id);
    if (user?.role !== HOLY365_ROLE.ADMIN) throw Holy365Errors.adminOnly();
  }
}

@RestApiController('/holy365/admin', 'Holy365 Admin')
@Holy365Protected()
export class Holy365AdminController {
  constructor(private readonly adminUseCase: Holy365AdminUseCase) {}

  @Holy365Auth()
  @RestApiGet(Holy365AdminUsersResponse, { path: '/users', description: '가입자 목록 — 승인 대기부터 (관리자만)' })
  async users(@Holy365User() signature: Holy365Signature) {
    return new Holy365AdminUsersResponse(await this.adminUseCase.listUsers(signature.id));
  }

  @Holy365Auth()
  @RestApiPut(Holy365UserResponse, { path: '/users/:id/role', description: '역할 바꾸기 — user(승인) · pending(해제) · admin (관리자만, 내 역할은 못 바꾼다)' })
  async changeRole(@Holy365User() signature: Holy365Signature, @Param('id', ParseIntPipe) id: number, @Body() request: Holy365ChangeRoleRequest) {
    return new Holy365UserResponse(await this.adminUseCase.changeRole(signature.id, id, request.role));
  }
}
