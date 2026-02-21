import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // 1. Asset Types — defines virtual currencies
  await knex.schema.createTable('asset_types', (table) => {
    table.increments('id').primary();
    table.string('name', 100).notNullable().unique();
    table.string('symbol', 10).notNullable().unique();
    table.text('description');
    table.timestamps(true, true);
  });

  // 2. Accounts — user and system wallets
  await knex.schema.createTable('accounts', (table) => {
    table.increments('id').primary();
    table.string('user_id', 100).notNullable();
    table
      .enum('account_type', ['USER', 'SYSTEM'])
      .notNullable()
      .defaultTo('USER');
    table.string('account_name', 255);
    table
      .integer('asset_type_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('asset_types')
      .onDelete('RESTRICT');
    table.decimal('balance', 20, 4).notNullable().defaultTo(0);
    table.timestamps(true, true);

    // Each user can only have one account per asset type
    table.unique(['user_id', 'asset_type_id']);

    // Index for fast lookups
    table.index(['user_id']);
    table.index(['account_type']);
  });

  // Add CHECK constraint: balance must never be negative
  await knex.raw(
    'ALTER TABLE accounts ADD CONSTRAINT accounts_balance_non_negative CHECK (balance >= 0)'
  );

  // 3. Transactions — groups ledger entries into business events
  await knex.schema.createTable('transactions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('idempotency_key', 255).unique();
    table
      .enum('type', ['TOPUP', 'BONUS', 'SPEND'])
      .notNullable();
    table
      .enum('status', ['PENDING', 'COMPLETED', 'FAILED'])
      .notNullable()
      .defaultTo('COMPLETED');
    table.string('user_id', 100).notNullable();
    table
      .integer('asset_type_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('asset_types')
      .onDelete('RESTRICT');
    table.decimal('amount', 20, 4).notNullable();
    table.text('description');
    table.jsonb('metadata').defaultTo('{}');
    table.timestamps(true, true);

    // Indexes for querying
    table.index(['user_id']);
    table.index(['idempotency_key']);
    table.index(['type']);
    table.index(['created_at']);
  });

  // 4. Ledger Entries — immutable double-entry bookkeeping log
  await knex.schema.createTable('ledger_entries', (table) => {
    table.increments('id').primary();
    table
      .uuid('transaction_id')
      .notNullable()
      .references('id')
      .inTable('transactions')
      .onDelete('RESTRICT');
    table
      .integer('account_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('accounts')
      .onDelete('RESTRICT');
    table
      .integer('asset_type_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('asset_types')
      .onDelete('RESTRICT');
    table.enum('entry_type', ['DEBIT', 'CREDIT']).notNullable();
    table.decimal('amount', 20, 4).notNullable();
    table.decimal('balance_after', 20, 4).notNullable();
    table.timestamps(true, true);

    // Indexes
    table.index(['transaction_id']);
    table.index(['account_id']);
    table.index(['created_at']);
  });

  // Add CHECK constraint: ledger amounts must be positive
  await knex.raw(
    'ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_amount_positive CHECK (amount > 0)'
  );

  // 5. Idempotency Keys — prevents duplicate transaction processing
  await knex.schema.createTable('idempotency_keys', (table) => {
    table.string('key', 255).primary();
    table.string('endpoint', 255).notNullable();
    table.integer('status_code').notNullable();
    table.jsonb('response_body').notNullable();
    table.timestamps(true, true);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('idempotency_keys');
  await knex.schema.dropTableIfExists('ledger_entries');
  await knex.schema.dropTableIfExists('transactions');
  await knex.schema.dropTableIfExists('accounts');
  await knex.schema.dropTableIfExists('asset_types');
}
