import { staffApi } from '@/api/client';
import ReceiptPage from '@/features/transactions/receipt-page';

export default function AdminReceiptPage() {
  return <ReceiptPage client={staffApi} />;
}
