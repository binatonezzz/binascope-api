import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CurrentAccount } from './current-account.decorator';
import { ChallengeDto, VerifyDto } from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('challenge')
  @ApiOperation({ summary: 'Create a SEP-10 challenge transaction for an account' })
  @ApiOkResponse({ description: 'Base64 challenge transaction to be signed by the wallet' })
  challenge(@Body() dto: ChallengeDto) {
    return this.auth.createChallenge(dto.account);
  }

  @Post('verify')
  @ApiOperation({ summary: 'Verify a signed challenge and issue a JWT' })
  @ApiOkResponse({ description: 'Bearer token' })
  @ApiUnauthorizedResponse({ description: 'Signature or challenge invalid' })
  verify(@Body() dto: VerifyDto) {
    return this.auth.verify(dto.account, dto.transaction);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the authenticated account' })
  me(@CurrentAccount() account: string) {
    return { account };
  }
}
