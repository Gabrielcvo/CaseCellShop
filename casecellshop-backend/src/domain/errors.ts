/** Erro de aplicação: mapeia diretamente para o envelope de erro da API. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class InsufficientStockError extends AppError {
  constructor(productName: string, productId: string, requested: number, available: number) {
    super(409, 'INSUFFICIENT_STOCK', `Estoque insuficiente para '${productName}'.`, [
      { productId, requested, available },
    ]);
  }
}

export class OrderNotFoundError extends AppError {
  constructor(orderId: string) {
    super(404, 'ORDER_NOT_FOUND', 'Pedido não encontrado.', [{ orderId }]);
  }
}

/** Erro interno lançado pelo ERP simulado. Nunca vaza para a API: é tratado pelo worker. */
export class ErpUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErpUnavailableError';
  }
}
