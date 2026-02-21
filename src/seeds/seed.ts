import { Knex } from 'knex';
import { v4 as uuidv4 } from 'uuid';

export async function seed(knex: Knex): Promise<void> {
  // Clean existing data and reset ID sequences
  await knex.raw('TRUNCATE TABLE idempotency_keys, ledger_entries, transactions, accounts, asset_types RESTART IDENTITY CASCADE');

  // ── 1. Asset Types ─────────────────────────────────────────
  const assetTypes = await knex('asset_types')
    .insert([
      { name: 'Gold Coins', symbol: 'GC', description: 'Primary in-game currency' },
      { name: 'Diamonds', symbol: 'DM', description: 'Premium currency for rare items' },
      { name: 'Loyalty Points', symbol: 'LP', description: 'Reward points earned through engagement' },
    ])
    .returning('*');

  const goldId = assetTypes.find((a: any) => a.symbol === 'GC')!.id;
  const diamondId = assetTypes.find((a: any) => a.symbol === 'DM')!.id;
  const loyaltyId = assetTypes.find((a: any) => a.symbol === 'LP')!.id;

  // ── 2. System Accounts (Treasury) ──────────────────────────
  const systemAccounts = await knex('accounts')
    .insert([
      {
        user_id: 'SYSTEM',
        account_type: 'SYSTEM',
        account_name: 'Treasury - Gold Coins',
        asset_type_id: goldId,
        balance: 1000000, // Large treasury supply
      },
      {
        user_id: 'SYSTEM',
        account_type: 'SYSTEM',
        account_name: 'Treasury - Diamonds',
        asset_type_id: diamondId,
        balance: 500000,
      },
      {
        user_id: 'SYSTEM',
        account_type: 'SYSTEM',
        account_name: 'Treasury - Loyalty Points',
        asset_type_id: loyaltyId,
        balance: 1000000,
      },
    ])
    .returning('*');

  // ── 3. User Accounts ──────────────────────────────────────
  const userAccounts = await knex('accounts')
    .insert([
      // User 1: Alice
      { user_id: 'user_1', account_type: 'USER', account_name: 'Alice - Gold Coins', asset_type_id: goldId, balance: 0 },
      { user_id: 'user_1', account_type: 'USER', account_name: 'Alice - Diamonds', asset_type_id: diamondId, balance: 0 },
      { user_id: 'user_1', account_type: 'USER', account_name: 'Alice - Loyalty Points', asset_type_id: loyaltyId, balance: 0 },
      // User 2: Bob
      { user_id: 'user_2', account_type: 'USER', account_name: 'Bob - Gold Coins', asset_type_id: goldId, balance: 0 },
      { user_id: 'user_2', account_type: 'USER', account_name: 'Bob - Diamonds', asset_type_id: diamondId, balance: 0 },
      { user_id: 'user_2', account_type: 'USER', account_name: 'Bob - Loyalty Points', asset_type_id: loyaltyId, balance: 0 },
    ])
    .returning('*');

  // ── 4. Seed Initial Balances via Proper Ledger Entries ─────
  // Give Alice 500 Gold Coins and 50 Diamonds
  // Give Bob 300 Gold Coins and 100 Loyalty Points

  const initialGrants = [
    { userId: 'user_1', assetTypeId: goldId, amount: 500, desc: 'Initial grant: 500 Gold Coins for Alice' },
    { userId: 'user_1', assetTypeId: diamondId, amount: 50, desc: 'Initial grant: 50 Diamonds for Alice' },
    { userId: 'user_2', assetTypeId: goldId, amount: 300, desc: 'Initial grant: 300 Gold Coins for Bob' },
    { userId: 'user_2', assetTypeId: loyaltyId, amount: 100, desc: 'Initial grant: 100 Loyalty Points for Bob' },
  ];

  for (const grant of initialGrants) {
    await knex.transaction(async (trx) => {
      // Lock accounts in order (system first by lower ID)
      const systemAccount = await trx('accounts')
        .where({ user_id: 'SYSTEM', asset_type_id: grant.assetTypeId })
        .forUpdate()
        .first();

      const userAccount = await trx('accounts')
        .where({ user_id: grant.userId, asset_type_id: grant.assetTypeId })
        .forUpdate()
        .first();

      if (!systemAccount || !userAccount) {
        throw new Error(`Account not found for grant: ${grant.desc}`);
      }

      const txnId = uuidv4();

      // Create the transaction record
      await trx('transactions').insert({
        id: txnId,
        idempotency_key: `seed-${grant.userId}-${grant.assetTypeId}`,
        type: 'BONUS',
        status: 'COMPLETED',
        user_id: grant.userId,
        asset_type_id: grant.assetTypeId,
        amount: grant.amount,
        description: grant.desc,
        metadata: JSON.stringify({ source: 'seed' }),
      });

      // Debit from system (treasury)
      const newSystemBalance = parseFloat(systemAccount.balance) - grant.amount;
      await trx('accounts')
        .where({ id: systemAccount.id })
        .update({ balance: newSystemBalance });

      await trx('ledger_entries').insert({
        transaction_id: txnId,
        account_id: systemAccount.id,
        asset_type_id: grant.assetTypeId,
        entry_type: 'DEBIT',
        amount: grant.amount,
        balance_after: newSystemBalance,
      });

      // Credit to user
      const newUserBalance = parseFloat(userAccount.balance) + grant.amount;
      await trx('accounts')
        .where({ id: userAccount.id })
        .update({ balance: newUserBalance });

      await trx('ledger_entries').insert({
        transaction_id: txnId,
        account_id: userAccount.id,
        asset_type_id: grant.assetTypeId,
        entry_type: 'CREDIT',
        amount: grant.amount,
        balance_after: newUserBalance,
      });
    });
  }

  console.log('✅ Seed completed successfully!');
  console.log('   - 3 asset types created');
  console.log('   - 3 system (Treasury) accounts created');
  console.log('   - 6 user accounts created (2 users × 3 assets)');
  console.log('   - Alice: 500 GC, 50 DM');
  console.log('   - Bob: 300 GC, 100 LP');
}
