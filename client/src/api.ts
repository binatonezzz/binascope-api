import type {
  ChallengeResponse,
  ContractDetail,
  ContractSummary,
  CreateWebhookInput,
  HealthResponse,
  Page,
  QueryEventsParams,
  SorobanEventRecord,
  TokenResponse,
  WebhookDeliveryRecord,
  WebhookRecord,
} from './types.js';

export interface SorobanScopeClientOptions {
  /** Base URL of the SorobanScope API, e.g. `http://localhost:3001`. */
  baseUrl: string;
  /** Bearer token used for authenticated routes (webhooks). */
  token?: string;
  /** Custom fetch implementation (defaults to the global `fetch`). */
  fetch?: typeof fetch;
}

/** Error thrown for any non-2xx API response. */
export class SorobanScopeApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown) {
    super(message);
    this.name = 'SorobanScopeApiError';
    this.status = status;
    this.body = body;
  }
}

type QueryValue = string | number | boolean | undefined | null;

/** Typed client for the SorobanScope API. */
export class SorobanScopeClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private token?: string;

  constructor(options: SorobanScopeClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (!fetchImpl) {
      throw new Error(
        'No global `fetch` available; pass one via options.fetch (Node < 18).',
      );
    }
    this.fetchImpl = fetchImpl;
    this.token = options.token;
  }

  /** Set (or clear) the bearer token used for authenticated routes. */
  setToken(token: string | undefined): void {
    this.token = token;
  }

  // ── Health ────────────────────────────────────────────────────────────────

  getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>('GET', '/api/health');
  }

  // ── Contracts ─────────────────────────────────────────────────────────────

  listContracts(): Promise<ContractSummary[]> {
    return this.request<ContractSummary[]>('GET', '/api/contracts');
  }

  getContract(contractId: string): Promise<ContractDetail> {
    return this.request<ContractDetail>(
      'GET',
      `/api/contracts/${encodeURIComponent(contractId)}`,
    );
  }

  // ── Events ────────────────────────────────────────────────────────────────

  queryEvents(params: QueryEventsParams = {}): Promise<Page<SorobanEventRecord>> {
    return this.request<Page<SorobanEventRecord>>('GET', '/api/events', params);
  }

  getEvent(id: string): Promise<SorobanEventRecord> {
    return this.request<SorobanEventRecord>(
      'GET',
      `/api/events/${encodeURIComponent(id)}`,
    );
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  createChallenge(account: string): Promise<ChallengeResponse> {
    return this.request<ChallengeResponse>('POST', '/api/auth/challenge', undefined, {
      account,
    });
  }

  async verifyChallenge(
    account: string,
    transaction: string,
  ): Promise<TokenResponse> {
    const result = await this.request<TokenResponse>(
      'POST',
      '/api/auth/verify',
      undefined,
      { account, transaction },
    );
    this.token = result.token;
    return result;
  }

  getMe(): Promise<{ account: string }> {
    return this.request<{ account: string }>('GET', '/api/auth/me');
  }

  // ── Webhooks (authenticated) ──────────────────────────────────────────────

  createWebhook(input: CreateWebhookInput): Promise<WebhookRecord> {
    return this.request<WebhookRecord>('POST', '/api/webhooks', undefined, input);
  }

  listWebhooks(): Promise<WebhookRecord[]> {
    return this.request<WebhookRecord[]>('GET', '/api/webhooks');
  }

  deleteWebhook(id: string): Promise<{ id: string; deleted: true }> {
    return this.request<{ id: string; deleted: true }>(
      'DELETE',
      `/api/webhooks/${encodeURIComponent(id)}`,
    );
  }

  listDeliveries(
    id: string,
    limit?: number,
  ): Promise<WebhookDeliveryRecord[]> {
    return this.request<WebhookDeliveryRecord[]>(
      'GET',
      `/api/webhooks/${encodeURIComponent(id)}/deliveries`,
      { limit },
    );
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private buildUrl(path: string, query?: object): string {
    const url = new URL(this.baseUrl + path);
    if (query) {
      for (const [key, value] of Object.entries(query) as Array<
        [string, QueryValue]
      >) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private async request<T>(
    method: string,
    path: string,
    query?: object,
    body?: unknown,
  ): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.token) headers.authorization = `Bearer ${this.token}`;

    const response = await this.fetchImpl(this.buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const text = await response.text();
    const parsed: unknown = text ? safeJsonParse(text) : undefined;
    if (!response.ok) {
      const message =
        (parsed as { message?: string } | undefined)?.message ??
        `Request failed with status ${response.status}`;
      throw new SorobanScopeApiError(response.status, message, parsed);
    }
    return parsed as T;
  }
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
