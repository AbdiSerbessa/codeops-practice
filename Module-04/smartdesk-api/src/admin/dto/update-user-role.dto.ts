// src/admin/dto/update-user-role.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { type UserRole } from '../../auth/decorators/auth.decorators.js';

export const USER_ROLES: UserRole[] = ['CUSTOMER', 'AGENT', 'ADMIN'];

export class UpdateUserRoleDto {
  @ApiProperty({ enum: USER_ROLES, example: 'AGENT' })
  @IsIn(USER_ROLES)
  role!: UserRole;
}