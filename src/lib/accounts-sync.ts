import { post } from './api';
import { recordApPayment, toISODate } from './accounting';

type Toast = { info: (m: string) => void; error: (m: string) => void };

export type PaidPayment = {
    po_id: string;
    payment_number?: string | null;
    proforma_number?: string | null;
    amount_minor: number;
    reference_number?: string | null;
    paid_at?: string | null;
};

/**
 * Mirrors a paid procurement payment into accounts payable. The PI number is the invoice
 * booked in accounts on PI approval, so payments made on the PO itself have nothing to settle.
 */
export async function syncPaymentToAccounts(toast: Toast, premiseId: string | null, payment: PaidPayment, vendorId?: string) {
    if (!premiseId) return;
    if (!payment.proforma_number) {
        toast.info('Payment is not against a proforma invoice, so it was not posted to accounts payable.');
        return;
    }
    try {
        const vendor = vendorId || (await post<any>('/procurement/purchase-orders/detail', { po_id: payment.po_id }))?.purchase_order?.vendor_id;
        if (!vendor) throw new Error('the purchase order has no vendor ID');
        await recordApPayment(premiseId, {
            vendor_id: vendor,
            invoice_number: payment.proforma_number,
            amount: payment.amount_minor / 100,
            payment_date: toISODate(payment.paid_at ? new Date(payment.paid_at) : new Date()),
            payment_reference: payment.reference_number || payment.payment_number || payment.proforma_number
        });
        toast.info(`Payment posted to accounts against ${payment.proforma_number}`);
    } catch (err: any) {
        toast.error(`Paid, but not posted to accounts: ${err?.message || 'accounts service unavailable'}`);
    }
}
