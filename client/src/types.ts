/** Shared response and request types for the SorobanScope API. */

/** `GET /health` */
export interface HealthResponse {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
  uptimeSeconds: number;
  timestamp: string;
}

/** A contract known to the indexer. */
export interface ContractSummary {
  id: string;
  entryId: number;
  contractId: string;
  owner: string;
  name: string;
  sourceUrl: string;
  wasmHash: string;
  registeredAtLedger: number;
  updatedAtLedger: number;
  active: boolean;
  indexedFromLedger: number;
  createdAt: string;
  updatedAt: string;
  _count?: { events: number; webhooks: number };
}

export interface ContractStats {
  eventCount: number;
  latestLedger: number | null;
  eventNames: Array<{ eventName: string; count: number }>;
}

/** `GET /contracts/:contractId` */
export interface ContractDetail extends ContractSummary {
  stats: ContractStats;
}

/** A decoded Soroban event. */
export interface SorobanEventRecord {
  id: string;
  contractId: string;
  ledger: number;
  ledgerClosedAt: string;
  txHash: string;
  type: string;
  eventName: string;
  topics: unknown;
  data: unknown;
  rawTopics: string[];
  rawValue: string;
  inSuccessfulContractCall: boolean;
  decoded: boolean;
  createdAt: string;
}

/** A page of results with an opaque cursor. */
export interface Page<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** Query parameters accepted by `GET /events`. */
export interface QueryEventsParams {
  contractId?: string;
  eventName?: string;
  ledgerFrom?: number;
  ledgerTo?: number;
  /** Match events whose decoded topics array contains this exact value. */
  topic?: string;
  cursor?: string;
  order?: 'asc' | 'desc';
  limit?: number;
}

/** `POST /auth/challenge` */
export interface ChallengeResponse {
  transaction: string;
  networkPassphrase: string;
  expiresAt: string;
}

/** `POST /auth/verify` */
export interface TokenResponse {
  token: string;
  account: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

/** A webhook subscription (the `secret` is returned on create). */
export interface WebhookRecord {
  id: string;
  account: string;
  contractId: string;
  eventName: string | null;
  url: string;
  secret: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { deliveries: number };
}

export interface CreateWebhookInput {
  contractId: string;
  /** Omit to receive every event for the contract. */
  eventName?: string;
  url: string;
}

export type DeliveryStatus = 'pending' | 'success' | 'failed';

export interface WebhookDeliveryRecord {
  id: string;
  webhookId: string;
  eventId: string;
  status: DeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  requestBody: unknown;
  createdAt: string;
  deliveredAt: string | null;
}

/** The JSON body a webhook subscriber receives. */
export interface WebhookPayload {
  id: string;
  contractId: string;
  ledger: number;
  ledgerClosedAt: string;
  transactionHash: string;
  type: string;
  eventName: string;
  topics: unknown;
  data: unknown;
  decoded: boolean;
}
