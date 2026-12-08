import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

const STELLAR_ACCOUNT = /^G[A-Z2-7]{55}$/;

export class ChallengeDto {
  @ApiProperty({
    description: 'Stellar account (G...) to authenticate as',
    example: 'GDGIIEQCZATDSWZZTXVXH2OPZKRX4B4VG7LZK6NEGAW5VUSPJTG5I6ZS',
  })
  @IsString()
  @Matches(STELLAR_ACCOUNT, { message: 'account must be a valid Stellar account (G...)' })
  account!: string;
}

export class VerifyDto {
  @ApiProperty({ description: 'Stellar account (G...) that signed the challenge' })
  @IsString()
  @Matches(STELLAR_ACCOUNT, { message: 'account must be a valid Stellar account (G...)' })
  account!: string;

  @ApiProperty({ description: 'Base64-encoded SEP-10 challenge transaction, signed by the wallet' })
  @IsString()
  transaction!: string;
}
