import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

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

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' })
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: TicketPriority;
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

  @ApiPropertyOptional({ enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] })
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'])
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] })
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: TicketPriority;

  @ApiPropertyOptional({ example: 'agent-user-id' })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}