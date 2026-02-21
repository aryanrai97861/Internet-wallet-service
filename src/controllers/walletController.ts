import { Request, Response, NextFunction } from 'express';
import * as walletService from '../services/walletService';
import { DuplicateTransactionError } from '../services/walletService';

// ─── Top-Up (Purchase Credits) ───────────────────────────────
export async function topUp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { userId, assetTypeId, amount, description } = req.body;
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    // Validation
    if (!userId || !assetTypeId || !amount) {
      res.status(400).json({
        error: 'Missing required fields: userId, assetTypeId, amount',
      });
      return;
    }

    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'Amount must be a positive number' });
      return;
    }

    const result = await walletService.topUp(
      userId,
      assetTypeId,
      amount,
      description || 'Wallet top-up',
      idempotencyKey
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof DuplicateTransactionError) {
      res.status(200).json({
        success: true,
        data: error.existingResponse,
        idempotent: true,
        message: 'Transaction already processed (idempotent response)',
      });
      return;
    }
    next(error);
  }
}

// ─── Bonus / Incentive ───────────────────────────────────────
export async function bonus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { userId, assetTypeId, amount, description } = req.body;
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    if (!userId || !assetTypeId || !amount) {
      res.status(400).json({
        error: 'Missing required fields: userId, assetTypeId, amount',
      });
      return;
    }

    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'Amount must be a positive number' });
      return;
    }

    const result = await walletService.issueBonus(
      userId,
      assetTypeId,
      amount,
      description || 'Bonus credit',
      idempotencyKey
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof DuplicateTransactionError) {
      res.status(200).json({
        success: true,
        data: error.existingResponse,
        idempotent: true,
        message: 'Transaction already processed (idempotent response)',
      });
      return;
    }
    next(error);
  }
}

// ─── Spend (Purchase In-App) ─────────────────────────────────
export async function spendCredits(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { userId, assetTypeId, amount, description } = req.body;
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    if (!userId || !assetTypeId || !amount) {
      res.status(400).json({
        error: 'Missing required fields: userId, assetTypeId, amount',
      });
      return;
    }

    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ error: 'Amount must be a positive number' });
      return;
    }

    const result = await walletService.spend(
      userId,
      assetTypeId,
      amount,
      description || 'Credit spend',
      idempotencyKey
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof DuplicateTransactionError) {
      res.status(200).json({
        success: true,
        data: error.existingResponse,
        idempotent: true,
        message: 'Transaction already processed (idempotent response)',
      });
      return;
    }
    next(error);
  }
}

// ─── Get Balance ─────────────────────────────────────────────
export async function getBalance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.params.userId as string;

    if (!userId) {
      res.status(400).json({ error: 'Missing userId parameter' });
      return;
    }

    const balances = await walletService.getBalance(userId);

    res.status(200).json({
      success: true,
      data: {
        userId,
        balances,
      },
    });
  } catch (error) {
    next(error);
  }
}

// ─── Get Transaction History ─────────────────────────────────
export async function getTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.params.userId as string;
    const limit = parseInt(req.query.limit as string, 10) || 50;
    const offset = parseInt(req.query.offset as string, 10) || 0;

    if (!userId) {
      res.status(400).json({ error: 'Missing userId parameter' });
      return;
    }

    const result = await walletService.getTransactions(userId, limit, offset);

    res.status(200).json({
      success: true,
      data: {
        userId,
        ...result,
        pagination: {
          limit,
          offset,
          total: result.total,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}
