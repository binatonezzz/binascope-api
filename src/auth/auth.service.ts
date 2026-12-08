import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Keypair, StrKey, WebAuth } from '@stellar/stellar-sdk';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface ChallengeResponse {
  transaction: string;
  networkPassphrase: string;
  expiresAt: string;
}

export interface TokenResponse {
  token: string;
  account: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

/**
 * SEP-10 style wallet authentication.
 *
 * `createChallenge` builds a challenge transaction signed by the server's key
 * and stores it; `verify` checks the client signed exactly that transaction
 * (validating the server signature, timebounds, home domain and the client
 * signature) and issues a JWT.
 *
 * The server signing key is derived deterministically from `JWT_SECRET`, so no
 * extra key material has to be managed. In a production deployment you would
 * instead load a dedicated signer from a secret store.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly serverKeypair: Keypair;
  private readonly networkPassphrase: string;
  private readonly homeDomain: string;
  private readonly webAuthDomain: string;
  private readonly challengeTtlSeconds: number;
  private readonly jwtTtlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    const jwtSecret = config.get<string>('auth.jwtSecret') ?? 'dev-only-change-me';
    const seed = createHash('sha256').update(jwtSecret).digest();
    this.serverKeypair = Keypair.fromRawEd25519Seed(seed);
    this.networkPassphrase = config.get<string>('stellar.networkPassphrase') ?? '';
    this.homeDomain = config.get<string>('auth.homeDomain') ?? 'sorobanscope.local';
    this.webAuthDomain = this.homeDomain;
    this.challengeTtlSeconds = config.get<number>('auth.challengeTtlSeconds') ?? 300;
    this.jwtTtlSeconds = config.get<number>('auth.jwtTtlSeconds') ?? 86_400;
  }

  /** Public key of the server signer (handy for clients / debugging). */
  get serverAccount(): string {
    return this.serverKeypair.publicKey();
  }

  async createChallenge(account: string): Promise<ChallengeResponse> {
    if (!StrKey.isValidEd25519PublicKey(account)) {
      throw new BadRequestException('account is not a valid Stellar address');
    }

    const transaction = WebAuth.buildChallengeTx(
      this.serverKeypair,
      account,
      this.homeDomain,
      this.challengeTtlSeconds,
      this.networkPassphrase,
      this.webAuthDomain,
    );
    const expiresAt = new Date(Date.now() + this.challengeTtlSeconds * 1000);
    await this.prisma.authChallenge.create({
      data: { account, challenge: transaction, expiresAt },
    });

    return {
      transaction,
      networkPassphrase: this.networkPassphrase,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async verify(account: string, transaction: string): Promise<TokenResponse> {
    const record = await this.prisma.authChallenge.findFirst({
      where: { account, challenge: transaction },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) {
      throw new UnauthorizedException('Unknown or already-consumed challenge');
    }
    if (record.used) {
      throw new UnauthorizedException('Challenge has already been used');
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Challenge has expired');
    }

    let clientAccountID: string;
    try {
      const read = WebAuth.readChallengeTx(
        transaction,
        this.serverAccount,
        this.networkPassphrase,
        this.homeDomain,
        this.webAuthDomain,
      );
      clientAccountID = read.clientAccountID;
      WebAuth.verifyChallengeTxSigners(
        transaction,
        this.serverAccount,
        this.networkPassphrase,
        [account],
        this.homeDomain,
        this.webAuthDomain,
      );
    } catch (error) {
      this.logger.warn(`Challenge verification failed: ${(error as Error).message}`);
      throw new UnauthorizedException('Challenge signature is invalid');
    }

    if (clientAccountID !== account) {
      throw new UnauthorizedException('Challenge was issued to a different account');
    }

    await this.prisma.authChallenge.update({
      where: { id: record.id },
      data: { used: true },
    });

    const token = await this.jwt.signAsync({ sub: account });
    return {
      token,
      account,
      tokenType: 'Bearer',
      expiresIn: this.jwtTtlSeconds,
    };
  }
}
