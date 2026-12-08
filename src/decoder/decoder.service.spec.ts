import { xdr } from '@stellar/stellar-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RpcService } from '../stellar/rpc.service';
import { DecoderService, inferEventName } from './decoder.service';

const CONTRACT = 'CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ';

describe('inferEventName', () => {
  it('returns "unknown" when there are no symbol/string topics', () => {
    expect(inferEventName([xdr.ScVal.scvU32(1)])).toBe('unknown');
  });

  it('uses the first symbol when only one is present', () => {
    expect(inferEventName([xdr.ScVal.scvSymbol('transfer')])).toBe('transfer');
  });

  it('uses the second symbol for #[contractevent] layouts', () => {
    const topics = [
      xdr.ScVal.scvSymbol('token_events'),
      xdr.ScVal.scvSymbol('Mint'),
      xdr.ScVal.scvU32(1),
    ];
    expect(inferEventName(topics)).toBe('Mint');
  });
});

describe('DecoderService', () => {
  let getContractWasm: ReturnType<typeof vi.fn>;
  let service: DecoderService;

  beforeEach(() => {
    getContractWasm = vi.fn().mockResolvedValue(null);
    const rpc = { getContractWasm } as unknown as RpcService;
    service = new DecoderService(rpc);
  });

  it('falls back to generic decoding when the contract has no spec', async () => {
    const topics = [xdr.ScVal.scvSymbol('counter'), xdr.ScVal.scvSymbol('Increment')];
    const result = await service.decode(CONTRACT, topics, xdr.ScVal.scvU32(3));

    expect(result.decoded).toBe(false);
    expect(result.eventName).toBe('Increment');
    expect(result.topics).toEqual(['counter', 'Increment']);
    expect(result.data).toBe(3);
  });

  it('caches a missing spec so the Wasm is fetched only once', async () => {
    await service.decode(CONTRACT, [xdr.ScVal.scvSymbol('x')], xdr.ScVal.scvVoid());
    await service.decode(CONTRACT, [xdr.ScVal.scvSymbol('x')], xdr.ScVal.scvVoid());
    expect(getContractWasm).toHaveBeenCalledTimes(1);
  });

  it('re-fetches the spec after it is invalidated', async () => {
    await service.decode(CONTRACT, [xdr.ScVal.scvSymbol('x')], xdr.ScVal.scvVoid());
    service.invalidate(CONTRACT);
    await service.decode(CONTRACT, [xdr.ScVal.scvSymbol('x')], xdr.ScVal.scvVoid());
    expect(getContractWasm).toHaveBeenCalledTimes(2);
  });

  it('uses the contract spec when parseEvent succeeds', async () => {
    const fakeSpec = {
      parseEvent: vi.fn().mockReturnValue({ name: 'Mint', data: { amount: 5n } }),
    };
    vi.spyOn(service, 'getSpec').mockResolvedValue(fakeSpec as never);

    const result = await service.decode(
      CONTRACT,
      [xdr.ScVal.scvSymbol('token_events'), xdr.ScVal.scvSymbol('Mint')],
      xdr.ScVal.scvU32(5),
    );

    expect(result).toEqual({
      eventName: 'Mint',
      topics: ['token_events', 'Mint'],
      data: { amount: '5' },
      decoded: true,
    });
  });

  it('falls back when parseEvent throws', async () => {
    const fakeSpec = {
      parseEvent: vi.fn().mockImplementation(() => {
        throw new Error('no matching event');
      }),
    };
    vi.spyOn(service, 'getSpec').mockResolvedValue(fakeSpec as never);

    const result = await service.decode(
      CONTRACT,
      [xdr.ScVal.scvSymbol('counter'), xdr.ScVal.scvSymbol('Bump')],
      xdr.ScVal.scvU32(1),
    );

    expect(result.decoded).toBe(false);
    expect(result.eventName).toBe('Bump');
  });
});
