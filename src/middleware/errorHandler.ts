import { Request, Response, NextFunction } from 'express';
import {
  InsufficientBalanceError,
  AccountNotFoundError,
} from '../services/walletService';

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error(`[ERROR] ${err.name}: ${err.message}`);

  if (err instanceof InsufficientBalanceError) {
    res.status(400).json({
      success: false,
      error: 'INSUFFICIENT_BALANCE',
      message: err.message,
    });
    return;
  }

  if (err instanceof AccountNotFoundError) {
    res.status(404).json({
      success: false,
      error: 'ACCOUNT_NOT_FOUND',
      message: err.message,
    });
    return;
  }

  if (err.message === 'Amount must be positive') {
    res.status(400).json({
      success: false,
      error: 'INVALID_AMOUNT',
      message: err.message,
    });
    return;
  }

  // Generic server error
  res.status(500).json({
    success: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred. Please try again later.',
  });
}
