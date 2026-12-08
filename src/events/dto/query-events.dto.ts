import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

export class QueryEventsDto {
  @ApiPropertyOptional({ description: 'Filter by contract address (C...)' })
  @IsOptional()
  @IsString()
  @Matches(CONTRACT_ID, { message: 'contractId must be a contract address (C...)' })
  contractId?: string;

  @ApiPropertyOptional({ description: 'Filter by decoded event name', example: 'Increment' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventName?: string;

  @ApiPropertyOptional({ description: 'Only events at or after this ledger' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ledgerFrom?: number;

  @ApiPropertyOptional({ description: 'Only events at or before this ledger' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ledgerTo?: number;

  @ApiPropertyOptional({
    description: 'Match events whose decoded topics array contains this exact value',
    example: 'increment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  topic?: string;

  @ApiPropertyOptional({ description: 'Opaque pagination cursor (an event id)' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @ApiPropertyOptional({ description: 'Page size (1-200)', default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
