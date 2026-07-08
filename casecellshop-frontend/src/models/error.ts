export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INSUFFICIENT_STOCK'
  | 'ORDER_NOT_FOUND'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';

export interface ErrorDetail {
  field?: string;
  issue?: string;
  productId?: string;
  requested?: number;
  available?: number;
}

/** Erro tipado lançado pela camada de API a partir do envelope do backend. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: ErrorDetail[],
    /** Correlação com os logs do backend (header X-Request-Id). */
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
