import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../../infra/logger";
import { AppError } from "../../domain/errors";

/**
 * Ponto único de tradução: erro de domínio → envelope de erro da API.
 * Erros inesperados são logados com stack (interno) e viram mensagem
 * genérica (externo) — nunca vazamos detalhes de implementação.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof ZodError) {
    logger.warn(
      { requestId, url: req.originalUrl, code: "VALIDATION_ERROR" },
      "erro de validação",
    );
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Dados inválidos na requisição.",
        details: err.issues.map((i) => ({
          field: i.path.join("."),
          issue: i.message,
        })),
        requestId,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    logger.warn(
      {
        requestId,
        url: req.originalUrl,
        code: err.code,
        status: err.statusCode,
      },
      "erro de aplicação",
    );
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        requestId,
      },
    });
    return;
  }

  // JSON malformado no body (lançado pelo express.json)
  if (err instanceof SyntaxError && "body" in err) {
    logger.warn({ requestId, url: req.originalUrl }, "body JSON malformado");
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Corpo da requisição não é um JSON válido.",
        requestId,
      },
    });
    return;
  }

  logger.error(
    { err, requestId, method: req.method, url: req.originalUrl },
    "erro inesperado",
  );
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Erro interno inesperado. Tente novamente.",
      requestId,
    },
  });
}
