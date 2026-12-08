import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUrl, MaxLength, Matches } from 'class-validator';

const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

export class CreateWebhookDto {
  @ApiProperty({
    description: 'Contract address (C...) to subscribe to',
    example: 'CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ',
  })
  @IsString()
  @Matches(CONTRACT_ID, { message: 'contractId must be a Soroban contract address (C...)' })
  contractId!: string;

  @ApiPropertyOptional({
    description: 'Only deliver events with this decoded name (omit for all events)',
    example: 'Increment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventName?: string;

  @ApiProperty({
    description: 'HTTPS endpoint that will receive signed POST payloads',
    example: 'https://example.com/hooks/sorobanscope',
  })
  @IsUrl({ require_tld: false, require_protocol: true })
  url!: string;
}
