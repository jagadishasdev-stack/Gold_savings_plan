import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({ log: [{ emit: 'event', level: 'warn' }, { emit: 'event', level: 'error' }] });
  }

  async onModuleInit() {
    (this as any).$on('warn', (e: Prisma.LogEvent) => this.logger.warn(e.message));
    (this as any).$on('error', (e: Prisma.LogEvent) => this.logger.error(e.message));
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Runs a financial unit of work in a single database transaction.
   * Rows that must not change concurrently are locked with `lockRow`.
   */
  runInTransaction<T>(fn: (tx: Tx) => Promise<T>, timeoutMs = 15000): Promise<T> {
    return this.$transaction(fn, { timeout: timeoutMs, maxWait: 5000 });
  }
}

/** SELECT … FOR UPDATE on a single row, serialising concurrent financial mutations. */
export async function lockRow(tx: Tx, table: 'enrollments' | 'payments' | 'installments' | 'redemption_requests' | 'ledger_adjustments', id: string) {
  // Table name is from a closed union (never user input); id is parameterised.
  await tx.$queryRawUnsafe(`SELECT id FROM "${table}" WHERE id = $1::uuid FOR UPDATE`, id);
}
