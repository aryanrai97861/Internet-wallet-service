import { v4 as uuidv4 } from 'uuid';
import db from '../config/db';

// ─── Types ───────────────────────────────────────────────────
export interface TransactionResult {
  transactionId: string;
  type: string;
  userId: string;
  assetTypeId: number;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: Date;
}

export interface BalanceInfo {
  assetTypeId: number;
  assetName: string;
  symbol: string;
  balance: number;
}

export interface TransactionRecord {
  id: string;
  type: string;
  status: string;
  amount: number;
  description: string;
  assetName: string;
  symbol: string;
  createdAt: Date;
}

// ─── Custom Errors ───────────────────────────────────────────
export class InsufficientBalanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientBalanceError';
  }
}

export class AccountNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountNotFoundError';
  }
}

export class DuplicateTransactionError extends Error {
  public existingResponse: any;
  constructor(message: string, existingResponse: any) {
    super(message);
    this.name = 'DuplicateTransactionError';
    this.existingResponse = existingResponse;
  }
}

// ─── Helper: Get or create user account for an asset ─────────
async function getOrCreateUserAccount(
  trx: any,
  userId: string,
  assetTypeId: number
): Promise<any> {
  let account = await trx('accounts')
    .where({ user_id: userId, asset_type_id: assetTypeId })
    .first();

  if (!account) {
    // Auto-create user account with 0 balance
    const [created] = await trx('accounts')
      .insert({
        user_id: userId,
        account_type: 'USER',
        account_name: `${userId} - Asset ${assetTypeId}`,
        asset_type_id: assetTypeId,
        balance: 0,
      })
      .returning('*');
    account = created;
  }

  return account;
}

// ─── Helper: Ordered lock acquisition (deadlock prevention) ──
async function lockAccountsInOrder(
  trx: any,
  accountId1: number,
  accountId2: number
): Promise<{ account1: any; account2: any }> {
  // Always lock in ascending ID order to prevent deadlocks
  const [firstId, secondId] =
    accountId1 < accountId2
      ? [accountId1, accountId2]
      : [accountId2, accountId1];

  const first = await trx('accounts')
    .where({ id: firstId })
    .forUpdate()
    .first();

  const second = await trx('accounts')
    .where({ id: secondId })
    .forUpdate()
    .first();

  // Return in original order
  return accountId1 < accountId2
    ? { account1: first, account2: second }
    : { account1: second, account2: first };
}

// ─── 1. Top-Up (Purchase Credits) ───────────────────────────
export async function topUp(
  userId: string,
  assetTypeId: number,
  amount: number,
  description: string,
  idempotencyKey?: string
): Promise<TransactionResult> {
  if (amount <= 0) {
    throw new Error('Amount must be positive');
  }

  return await db.transaction(async (trx) => {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await trx('idempotency_keys')
        .where({ key: idempotencyKey })
        .first();
      if (existing) {
        throw new DuplicateTransactionError(
          'Transaction already processed',
          existing.response_body
        );
      }
    }

    // Get or create user account (before locking, to get the ID)
    const userAccountPreCheck = await getOrCreateUserAccount(trx, userId, assetTypeId);

    // Get system account
    const systemAccountPreCheck = await trx('accounts')
      .where({ user_id: 'SYSTEM', asset_type_id: assetTypeId, account_type: 'SYSTEM' })
      .first();

    if (!systemAccountPreCheck) {
      throw new AccountNotFoundError(`No system account found for asset type ${assetTypeId}`);
    }

    // Lock accounts in order (deadlock prevention)
    const { account1: systemAccount, account2: userAccount } = await lockAccountsInOrder(
      trx,
      systemAccountPreCheck.id,
      userAccountPreCheck.id
    );

    const txnId = uuidv4();
    const newUserBalance = parseFloat(userAccount.balance) + amount;

    // For top-ups, we debit from a virtual "Revenue" pool in the system account
    // In a real system, this would be triggered after payment confirmation
    const newSystemBalance = parseFloat(systemAccount.balance) - amount;

    // Create transaction record
    await trx('transactions').insert({
      id: txnId,
      idempotency_key: idempotencyKey || null,
      type: 'TOPUP',
      status: 'COMPLETED',
      user_id: userId,
      asset_type_id: assetTypeId,
      amount,
      description,
    });

    // Double-entry: Debit system, Credit user
    // Debit from System (Treasury outflow)
    await trx('accounts')
      .where({ id: systemAccount.id })
      .update({ balance: newSystemBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: systemAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'DEBIT',
      amount,
      balance_after: newSystemBalance,
    });

    // Credit to User
    await trx('accounts')
      .where({ id: userAccount.id })
      .update({ balance: newUserBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: userAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'CREDIT',
      amount,
      balance_after: newUserBalance,
    });

    const result: TransactionResult = {
      transactionId: txnId,
      type: 'TOPUP',
      userId,
      assetTypeId,
      amount,
      balanceAfter: newUserBalance,
      description,
      createdAt: new Date(),
    };

    // Store idempotency key
    if (idempotencyKey) {
      await trx('idempotency_keys').insert({
        key: idempotencyKey,
        endpoint: '/api/wallets/topup',
        status_code: 200,
        response_body: JSON.stringify(result),
      });
    }

    return result;
  });
}

// ─── 2. Bonus / Incentive ────────────────────────────────────
export async function issueBonus(
  userId: string,
  assetTypeId: number,
  amount: number,
  description: string,
  idempotencyKey?: string
): Promise<TransactionResult> {
  if (amount <= 0) {
    throw new Error('Amount must be positive');
  }

  return await db.transaction(async (trx) => {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await trx('idempotency_keys')
        .where({ key: idempotencyKey })
        .first();
      if (existing) {
        throw new DuplicateTransactionError(
          'Transaction already processed',
          existing.response_body
        );
      }
    }

    const userAccountPreCheck = await getOrCreateUserAccount(trx, userId, assetTypeId);

    const systemAccountPreCheck = await trx('accounts')
      .where({ user_id: 'SYSTEM', asset_type_id: assetTypeId, account_type: 'SYSTEM' })
      .first();

    if (!systemAccountPreCheck) {
      throw new AccountNotFoundError(`No system account found for asset type ${assetTypeId}`);
    }

    // Lock accounts in order
    const { account1: systemAccount, account2: userAccount } = await lockAccountsInOrder(
      trx,
      systemAccountPreCheck.id,
      userAccountPreCheck.id
    );

    const txnId = uuidv4();
    const newUserBalance = parseFloat(userAccount.balance) + amount;
    const newSystemBalance = parseFloat(systemAccount.balance) - amount;

    await trx('transactions').insert({
      id: txnId,
      idempotency_key: idempotencyKey || null,
      type: 'BONUS',
      status: 'COMPLETED',
      user_id: userId,
      asset_type_id: assetTypeId,
      amount,
      description,
    });

    // Debit System
    await trx('accounts')
      .where({ id: systemAccount.id })
      .update({ balance: newSystemBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: systemAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'DEBIT',
      amount,
      balance_after: newSystemBalance,
    });

    // Credit User
    await trx('accounts')
      .where({ id: userAccount.id })
      .update({ balance: newUserBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: userAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'CREDIT',
      amount,
      balance_after: newUserBalance,
    });

    const result: TransactionResult = {
      transactionId: txnId,
      type: 'BONUS',
      userId,
      assetTypeId,
      amount,
      balanceAfter: newUserBalance,
      description,
      createdAt: new Date(),
    };

    if (idempotencyKey) {
      await trx('idempotency_keys').insert({
        key: idempotencyKey,
        endpoint: '/api/wallets/bonus',
        status_code: 200,
        response_body: JSON.stringify(result),
      });
    }

    return result;
  });
}

// ─── 3. Spend (Purchase In-App) ──────────────────────────────
export async function spend(
  userId: string,
  assetTypeId: number,
  amount: number,
  description: string,
  idempotencyKey?: string
): Promise<TransactionResult> {
  if (amount <= 0) {
    throw new Error('Amount must be positive');
  }

  return await db.transaction(async (trx) => {
    // Check idempotency
    if (idempotencyKey) {
      const existing = await trx('idempotency_keys')
        .where({ key: idempotencyKey })
        .first();
      if (existing) {
        throw new DuplicateTransactionError(
          'Transaction already processed',
          existing.response_body
        );
      }
    }

    const userAccountPreCheck = await trx('accounts')
      .where({ user_id: userId, asset_type_id: assetTypeId })
      .first();

    if (!userAccountPreCheck) {
      throw new AccountNotFoundError(`No account found for user ${userId} with asset type ${assetTypeId}`);
    }

    const systemAccountPreCheck = await trx('accounts')
      .where({ user_id: 'SYSTEM', asset_type_id: assetTypeId, account_type: 'SYSTEM' })
      .first();

    if (!systemAccountPreCheck) {
      throw new AccountNotFoundError(`No system account found for asset type ${assetTypeId}`);
    }

    // Lock accounts in order
    const { account1: userAccount, account2: systemAccount } = await lockAccountsInOrder(
      trx,
      userAccountPreCheck.id,
      systemAccountPreCheck.id
    );

    // Check sufficient balance
    if (parseFloat(userAccount.balance) < amount) {
      throw new InsufficientBalanceError(
        `Insufficient balance. Available: ${userAccount.balance}, Required: ${amount}`
      );
    }

    const txnId = uuidv4();
    const newUserBalance = parseFloat(userAccount.balance) - amount;
    const newSystemBalance = parseFloat(systemAccount.balance) + amount;

    await trx('transactions').insert({
      id: txnId,
      idempotency_key: idempotencyKey || null,
      type: 'SPEND',
      status: 'COMPLETED',
      user_id: userId,
      asset_type_id: assetTypeId,
      amount,
      description,
    });

    // Debit User
    await trx('accounts')
      .where({ id: userAccount.id })
      .update({ balance: newUserBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: userAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'DEBIT',
      amount,
      balance_after: newUserBalance,
    });

    // Credit System (revenue from user spending)
    await trx('accounts')
      .where({ id: systemAccount.id })
      .update({ balance: newSystemBalance });

    await trx('ledger_entries').insert({
      transaction_id: txnId,
      account_id: systemAccount.id,
      asset_type_id: assetTypeId,
      entry_type: 'CREDIT',
      amount,
      balance_after: newSystemBalance,
    });

    const result: TransactionResult = {
      transactionId: txnId,
      type: 'SPEND',
      userId,
      assetTypeId,
      amount,
      balanceAfter: newUserBalance,
      description,
      createdAt: new Date(),
    };

    if (idempotencyKey) {
      await trx('idempotency_keys').insert({
        key: idempotencyKey,
        endpoint: '/api/wallets/spend',
        status_code: 200,
        response_body: JSON.stringify(result),
      });
    }

    return result;
  });
}

// ─── 4. Get Balance ──────────────────────────────────────────
export async function getBalance(userId: string): Promise<BalanceInfo[]> {
  const accounts = await db('accounts')
    .join('asset_types', 'accounts.asset_type_id', 'asset_types.id')
    .where({ 'accounts.user_id': userId, 'accounts.account_type': 'USER' })
    .select(
      'accounts.asset_type_id as assetTypeId',
      'asset_types.name as assetName',
      'asset_types.symbol as symbol',
      'accounts.balance'
    );

  return accounts.map((a: any) => ({
    assetTypeId: a.assetTypeId,
    assetName: a.assetName,
    symbol: a.symbol,
    balance: parseFloat(a.balance),
  }));
}

// ─── 5. Get Transactions ─────────────────────────────────────
export async function getTransactions(
  userId: string,
  limit: number = 50,
  offset: number = 0
): Promise<{ transactions: TransactionRecord[]; total: number }> {
  const [{ count }] = await db('transactions')
    .where({ user_id: userId })
    .count('* as count');

  const transactions = await db('transactions')
    .join('asset_types', 'transactions.asset_type_id', 'asset_types.id')
    .where({ 'transactions.user_id': userId })
    .select(
      'transactions.id',
      'transactions.type',
      'transactions.status',
      'transactions.amount',
      'transactions.description',
      'asset_types.name as assetName',
      'asset_types.symbol as symbol',
      'transactions.created_at as createdAt'
    )
    .orderBy('transactions.created_at', 'desc')
    .limit(limit)
    .offset(offset);

  return {
    transactions: transactions.map((t: any) => ({
      id: t.id,
      type: t.type,
      status: t.status,
      amount: parseFloat(t.amount),
      description: t.description,
      assetName: t.assetName,
      symbol: t.symbol,
      createdAt: t.createdAt,
    })),
    total: parseInt(count as string, 10),
  };
}
