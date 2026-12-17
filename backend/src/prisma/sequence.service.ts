import { Injectable } from '@nestjs/common';
import { Tx } from './prisma.service';

export type SequenceKey = 'CUSTOMER' | 'ENROLLMENT' | 'RECEIPT' | 'LEDGER' | 'REDEMPTION' | 'ORDER';

const PREFIX: Record<SequenceKey, string> = {
  CUSTOMER: 'CUS',
  ENROLLMENT: 'ENR',
  RECEIPT: 'RCP',
  LEDGER: 'LED',
  REDEMPTION: 'RDM',
  ORDER: 'ORD',
};

/**
 * Gap-free, per-tenant document numbers. The UPSERT takes a row lock, so numbers
 * are allocated in commit order and roll back with the surrounding transaction.
 */
@Injectable()
export class SequenceService {
  async next(tx: Tx, tenantId: string, key: SequenceKey): Promise<string> {
    const rows = await tx.$queryRaw<{ value: bigint }[]>`
      INSERT INTO number_sequences (tenant_id, key, value, updated_at)
      VALUES (${tenantId}::uuid, ${key}, 1, now())
      ON CONFLICT (tenant_id, key)
      DO UPDATE SET value = number_sequences.value + 1, updated_at = now()
      RETURNING value`;
    const value = rows[0].value;
    return `${PREFIX[key]}-${value.toString().padStart(key === 'LEDGER' ? 8 : 6, '0')}`;
  }
}
