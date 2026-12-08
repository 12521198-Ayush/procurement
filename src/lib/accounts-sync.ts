import { post } from './api';
import { recordApPayment, recordVendorInvoice, toISODate } from './accounting';

export type BookedInvoice = {
    tax_invoice_id: string;
    vendor_id: string;
    vendor_name: string;
    vendor_gstin: string;
    society_gstin: string;
    invoice_number: string;
    invoice_date: string;
    hsn_sac_code: string;
    subtotal_minor: number;
    expense_account_id: string;
};

/** Books the invoice in Accounts & Financials, then records that it was accepted. */
export async function postInvoiceToAccounts(premiseId: string, invoice: BookedInvoice) {
    await recordVendorInvoice(premiseId, {
        vendor_id: invoice.vendor_id,
        vendor_name: invoice.vendor_name,
        vendor_gstin: invoice.vendor_gstin,
        premise_gst: invoice.society_gstin,
        invoice_number: invoice.invoice_number,
        invoice_date: toISODate(new Date(invoice.invoice_date)),
        hsn_sac_code: invoice.hsn_sac_code,
        base_amount: invoice.subtotal_minor / 100,
        expense_account_id: invoice.expense_account_id
    });
    await post('/procurement/ap/accounts-synced', { tax_invoice_id: invoice.tax_invoice_id });
}

export type VoucherPayment = {
    payment_id: string;
    vendor_id: string;
    invoice_number: string;
    amount_minor: number;
    paid_at: string;
    reference_number?: string | null;
    payment_number: string;
    bank_account_id?: string | null;
};

/** Settles each invoice in accounts payable; returns the payments that could not be posted. */
export async function postPaymentsToAccounts(premiseId: string, payments: VoucherPayment[]) {
    const posted: string[] = [];
    const failed: { payment: VoucherPayment; message: string }[] = [];
    for (const p of payments) {
        try {
            await recordApPayment(premiseId, {
                vendor_id: p.vendor_id,
                invoice_number: p.invoice_number,
                amount: p.amount_minor / 100,
                payment_date: toISODate(new Date(p.paid_at)),
                payment_reference: p.reference_number || p.payment_number,
                ...(p.bank_account_id ? { bank_account_id: p.bank_account_id } : {})
            });
            posted.push(p.payment_id);
        } catch (err: any) {
            failed.push({ payment: p, message: err?.message || 'accounts service unavailable' });
        }
    }
    if (posted.length) await post('/procurement/ap/accounts-synced', { payment_ids: posted });
    return failed;
}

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
