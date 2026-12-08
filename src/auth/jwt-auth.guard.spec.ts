import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';

function contextWith(headers: Record<string, string>): {
  context: ExecutionContext;
  request: { headers: Record<string, string>; account?: string };
} {
  const request: { headers: Record<string, string>; account?: string } = {
    headers,
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('JwtAuthGuard', () => {
  it('rejects a request with no authorization header', async () => {
    const guard = new JwtAuthGuard({ verifyAsync: vi.fn() } as unknown as JwtService);
    const { context } = contextWith({});
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a non-Bearer scheme', async () => {
    const guard = new JwtAuthGuard({ verifyAsync: vi.fn() } as unknown as JwtService);
    const { context } = contextWith({ authorization: 'Basic abc' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an invalid token', async () => {
    const jwt = {
      verifyAsync: vi.fn().mockRejectedValue(new Error('bad signature')),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(jwt);
    const { context } = contextWith({ authorization: 'Bearer nope' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token without a subject', async () => {
    const jwt = {
      verifyAsync: vi.fn().mockResolvedValue({}),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(jwt);
    const { context } = contextWith({ authorization: 'Bearer token' });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('attaches the account for a valid token', async () => {
    const jwt = {
      verifyAsync: vi.fn().mockResolvedValue({ sub: 'GAAA' }),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(jwt);
    const { context, request } = contextWith({ authorization: 'Bearer token' });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.account).toBe('GAAA');
  });
});
