import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TicketCategory =
  | 'BILLING'
  | 'TECHNICAL'
  | 'ACCOUNT'
  | 'FEATURE_REQUEST'
  | 'OTHER';

export const TICKET_STATUSES: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

export const TICKET_PRIORITIES: TicketPriority[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
];

export const TICKET_CATEGORIES: TicketCategory[] = [
  'BILLING',
  'TECHNICAL',
  'ACCOUNT',
  'FEATURE_REQUEST',
  'OTHER',
];

export class CreateTicketDto {
  @ApiProperty({ example: 'Cannot reset workspace password' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  subject!: string;

  @ApiProperty({ example: 'Clicking the reset link returns a 500 error.' })
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  description!: string;

  @ApiPropertyOptional({ enum: TICKET_PRIORITIES, default: 'MEDIUM' })
  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: TICKET_CATEGORIES, default: 'OTHER' })
  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: TicketCategory;
}

export class UpdateTicketDto {
  @ApiPropertyOptional({ example: 'Updated ticket subject' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  subject?: string;

  @ApiPropertyOptional({ example: 'Updated ticket description' })
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ enum: TICKET_STATUSES })
  @IsOptional()
  @IsIn(TICKET_STATUSES)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: TICKET_PRIORITIES })
  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: TICKET_CATEGORIES })
  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: TicketCategory;

  @ApiPropertyOptional({ example: 'agent-user-id', nullable: true })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}

export class AssignTicketDto {
  @ApiPropertyOptional({
    example: 'agent-user-id',
    description: 'Target agent ID; defaults to the current user when omitted',
  })
  @IsOptional()
  @IsString()
  assigneeId?: string;
}

export class ChangeTicketStatusDto {
  @ApiProperty({ enum: TICKET_STATUSES, example: 'IN_PROGRESS' })
  @IsIn(TICKET_STATUSES)
  status!: TicketStatus;
}

export class TicketQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ enum: TICKET_STATUSES })
  @IsOptional()
  @IsIn(TICKET_STATUSES)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: TICKET_PRIORITIES })
  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: TicketPriority;

  @ApiPropertyOptional({ enum: TICKET_CATEGORIES })
  @IsOptional()
  @IsIn(TICKET_CATEGORIES)
  category?: TicketCategory;

  @ApiPropertyOptional({ example: 'agent-user-id' })
  @IsOptional()
  @IsString()
  assigneeId?: string;

  @ApiPropertyOptional({ example: 'password' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['createdAt', 'priority'], default: 'createdAt' })
  @IsOptional()
  @IsIn(['createdAt', 'priority'])
  sortBy?: 'createdAt' | 'priority' = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}