import { applyDecorators, CanActivate, createParamDecorator, ExecutionContext, Injectable, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import * as jwt from 'jsonwebtoken';
import { Holy365Errors } from '@/holy365/common/holy365.exception';
import { canSignIn } from '@/holy365/user/domain/service/holy365-role';

/** access token payload 의 서비스 구분값 — 같은 JWT 키를 쓰는 다른 서비스(온기·온교회 등) 토큰을 막는다 */
export const HOLY365_TOKEN_SERVICE = 'holy365';

export interface Holy365Signature {
  id: number;
  name: string;
  role: string;
}

/** 홀리365 access token 을 풀어 서명 정보로 — 다른 서비스 토큰 · 승인되지 않은 사람(role 없는 옛 토큰 포함)은 null */
export function verifyHoly365Token(header: string | undefined): Holy365Signature | null {
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(header.slice(7), process.env['JWT_TOKEN_KEY']!) as jwt.JwtPayload;
    if (payload['svc'] !== HOLY365_TOKEN_SERVICE || typeof payload['id'] !== 'number' || !canSignIn(payload['role'])) return null;

    return { id: payload['id'], name: payload['name'], role: payload['role'] };
  } catch {
    return null;
  }
}

@Injectable()
export class Holy365AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const signature = verifyHoly365Token(request.headers['authorization']);
    if (!signature) throw Holy365Errors.unauthorized();
    request.holy365User = signature;

    return true;
  }
}

/** 홀리365 로그인 필요 — RestApiGet/Post 등과 함께 쓴다 (그쪽의 auth 옵션은 쓰지 않는다) */
export function Holy365Auth(): MethodDecorator {
  return applyDecorators(UseGuards(Holy365AuthGuard), ApiBearerAuth());
}

/**
 * 컨트롤러 전체를 잠근다 — 홀리365 는 승인된 사람만 쓰는 서비스라, 로그인 API 말고는 모든 컨트롤러에 건다.
 * (로그인하지 않으면 성경 본문 · 피드 · 랭킹 · 프로필 무엇도 볼 수 없다)
 */
export function Holy365Protected(): ClassDecorator {
  return applyDecorators(UseGuards(Holy365AuthGuard), ApiBearerAuth());
}

export const Holy365User = createParamDecorator((_: unknown, ctx: ExecutionContext): Holy365Signature => ctx.switchToHttp().getRequest().holy365User);

/** 로그인은 선택 — 유효한 홀리365 토큰이 있으면 사용자, 없거나 틀리면 null (공개 화면에서 "내 순위" 같은 것에 쓴다) */
export const Holy365OptionalUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Holy365Signature | null =>
  verifyHoly365Token(ctx.switchToHttp().getRequest().headers['authorization']),
);
