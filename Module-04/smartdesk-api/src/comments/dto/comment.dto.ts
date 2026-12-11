import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCommentDto {
  @ApiProperty({ example: 'Investigating the timeout logs on the auth service.' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;

  @ApiPropertyOptional({
    description: 'Internal staff-only note (AGENT/ADMIN only)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}