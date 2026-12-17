import { Module } from '@nestjs/common';
import { ReceiptPdfService } from '../payments/receipt-pdf.service';
import { LedgerController } from './ledger.controller';
import { LedgerQueryService } from './ledger-query.service';
import { LedgerService } from './ledger.service';

@Module({
  controllers: [LedgerController],
  providers: [LedgerService, LedgerQueryService, ReceiptPdfService],
  exports: [LedgerService],
})
export class LedgerModule {}
