import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { RequestWithMeta } from '../../common/middleware/request-id.middleware.js';

export type UserRole = 'CUSTOMER' | 'AGENT' | 'ADMIN';

export type JwtUserPayload = {
  sub: string;
  email: string;
  role: UserRole;
  jti?: string;
};

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (data: keyof JwtUserPayload | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<RequestWithMeta>();
    const user = req.user as JwtUserPayload | undefined;
    if (!user) return undefined;
    return data ? user[data] : user;
  },
);