'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { AlertTriangle, BookOpen, Building2, CheckCircle2, FileText, Info, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Field, Input, Select } from '@/components/ui/Field';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import DocumentPanel from '@/components/procurement/DocumentPanel';
import ImpactTable, { type ImpactRow } from '@/components/accounting/ImpactTable';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOptions } from '@/lib/hooks';
import { formatMoney } from '@/lib/format';
import { AP_BANK_ACCOUNT_ID, getVendorTdsTerms, toISODate, useReport, type ChartOfAccounts, type TdsTerms } from '@/lib/accounting';
import { postInvoiceToAccounts, postPaymentsToAccounts, type BookedInvoice, type VoucherPayment } from '@/lib/accounts-sync';
import type { QueryParams } from '@/lib/search-params';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const HSN_SAC = /^[0-9]{4,8}$/;
const PREMISE_GSTIN_KEY = 'pp_premise_gstin:';
const GST_RATE = 18;
const NOT_BILLABLE = ['draft', 'pending_approval', 'approved', 'cancelled', 'vendor_rejected'];
const STATES: Record<string, string> = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
    '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
    '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '32': 'Kerala', '33': 'Tamil Nadu', '36': 'Telangana', '37': 'Andhra Pradesh'
};
const INVOICE_TYPES = [
    { value: 'tax_invoice', label: 'Tax Invoice' },
    { value: 'bill_of_supply', label: 'Bill of Supply' },
    { value: 'debit_note', label: 'Debit Note' }
];

type Line = { description: string; quantity: string; rate: string };
// Sentinel PO choice for bills that never went through a purchase order.
const DIRECT = 'direct';
const PAY_MODES = [
    { value: 'bank_transfer', label: 'Bank transfer (NEFT/RTGS)' },
    { value: 'upi', label: 'UPI' },
    { value: 'cheque', label: 'Cheque' },
    { value: 'cash', label: 'Cash' }
];
const TERMS = [
    { value: '0', label: 'Due immediately' },
    { value: '15', label: '15 days' },
    { value: '30', label: '30 days' },
    { value: '45', label: '45 days' },
    { value: '60', label: '60 days' },
    { value: '90', label: '90 days' },
    { value: 'custom', label: 'Pick a date' }
];
const COMMON_HSN = [
    { code: '9985', label: 'Security & support services' },
    { code: '9987', label: 'Maintenance & repair' },
    { code: '998713', label: 'Equipment AMC' },
    { code: '9983', label: 'Professional & technical services' },
    { code: '9954', label: 'Construction services' },
    { code: '9997', label: 'Other services' },
    { code: '3926', label: 'Plastic items / access cards' },
    { code: '8528', label: 'CCTV / monitors' }
];
type Po = { po_id: string; po_number: string; status: string; grand_total_minor: number; currency: string };
type Context = {
    purchase_order: Po & { vendor_id: string; vendor_name: string };
    goods_receipts: { grn_id: string; grn_number: string }[];
    billed_minor: number;
    billable_minor: number;
    blocked_reason: string | null;
};
type Invoice = BookedInvoice & {
    po_id: string;
    grn_id: string | null;
    booking_date: string;
    due_date: string | null;
    invoice_type: string;
    description: string | null;
    expense_account_name: string | null;
    lines: { description: string; quantity: number; rate_minor: number }[];
    status: string;
    ap_number: string;
    accounts_synced_at: string | null;
    amount_minor: number;
    tds_minor: number;
    tds_section: string | null;
    tds_rate: number;
    net_payable_minor: number;
    journal_entry_number?: string | null;
};

const EMPTY_LINE: Line = { description: '', quantity: '1', rate: '' };

function paise(value: string) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function pct(base: number, rate: number) {
    return Math.round((base * rate) / 100);
}

export default function BookVendorInvoice({ searchParams }: { searchParams: QueryParams }) {
    const { can, activePremiseId } = useAuth();
    const toast = useToast();

    const [vendorId, setVendorId] = useState('');
    const [poId, setPoId] = useState(searchParams.po_id || '');
    const [grnId, setGrnId] = useState('');
    const [vendorGstin, setVendorGstin] = useState('');
    const [societyGstin, setSocietyGstin] = useState('');
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceDate, setInvoiceDate] = useState(toISODate(new Date()));
    const [bookingDate, setBookingDate] = useState(toISODate(new Date()));
    const [dueDate, setDueDate] = useState('');
    const [invoiceType, setInvoiceType] = useState('tax_invoice');
    const [description, setDescription] = useState('');
    const [hsn, setHsn] = useState('');
    const [expenseAccountId, setExpenseAccountId] = useState('');
    const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
    const [pos, setPos] = useState<Po[]>([]);
    const [context, setContext] = useState<Context | null>(null);
    const [tds, setTds] = useState<TdsTerms>(null);
    const [tdsState, setTdsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
    const [tdsError, setTdsError] = useState('');
    const [saved, setSaved] = useState<Invoice | null>(null);
    const [syncError, setSyncError] = useState('');
    const [busy, setBusy] = useState<'' | 'draft' | 'post' | 'sync'>('');
    const [touched, setTouched] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [terms, setTerms] = useState('30');
    const [showTax, setShowTax] = useState(false);
    const [hsnChoice, setHsnChoice] = useState('');
    const [poItems, setPoItems] = useState<{ name: string; quantity: number; unit_price_minor: number }[]>([]);
    const [alreadyPaid, setAlreadyPaid] = useState(false);
    const [paidDate, setPaidDate] = useState(toISODate(new Date()));
    const [paidMode, setPaidMode] = useState('bank_transfer');
    const [paidAccount, setPaidAccount] = useState(AP_BANK_ACCOUNT_ID);
    const [paidRef, setPaidRef] = useState('');
    const [paidResult, setPaidResult] = useState<{ voucher: string; pending: VoucherPayment[]; error: string } | null>(null);

    const vendors = useOptions('/procurement/vendors/list', 'vendor_id', 'company_name');
    const coa = useReport<ChartOfAccounts>('chart-of-accounts');
    const expenseAccounts = (coa.data?.accounts ?? []).filter((a) => a.account_type === 'Expense');
    const expenseAccount = expenseAccounts.find((a) => a.account_id === expenseAccountId);
    const fundingAccounts = (coa.data?.accounts ?? []).filter(
        (a) => a.account_type === 'Asset' && (/^(BANK|CASH)$/i.test(a.account_subtype || '') || /bank|cash/i.test(a.account_name))
    );
    const booked = saved?.status === 'approved';
    const locked = booked || !!busy;

    useEffect(() => {
        if (activePremiseId) setSocietyGstin((g) => g || localStorage.getItem(PREMISE_GSTIN_KEY + activePremiseId) || '');
    }, [activePremiseId]);

    // Reopen a draft, or a booked invoice that still has to reach accounts.
    useEffect(() => {
        if (!searchParams.id) return;
        post<Invoice>('/procurement/ap/invoices/detail', { tax_invoice_id: searchParams.id })
            .then((inv) => {
                setSaved(inv);
                setVendorId(inv.vendor_id);
                setPoId(inv.po_id || DIRECT);
                setGrnId(inv.grn_id || '');
                setVendorGstin(inv.vendor_gstin || '');
                setSocietyGstin(inv.society_gstin || '');
                setInvoiceNumber(inv.invoice_number);
                setInvoiceDate(toISODate(new Date(inv.invoice_date)));
                setBookingDate(toISODate(new Date(inv.booking_date)));
                setDueDate(inv.due_date ? toISODate(new Date(inv.due_date)) : '');
                setInvoiceType(inv.invoice_type || 'tax_invoice');
                setDescription(inv.description || '');
                setHsn(inv.hsn_sac_code || '');
                setHsnChoice(!inv.hsn_sac_code ? '' : COMMON_HSN.some((c) => c.code === inv.hsn_sac_code) ? inv.hsn_sac_code : 'other');
                setTerms(inv.due_date ? 'custom' : '0');
                setExpenseAccountId(inv.expense_account_id || '');
                setLines(inv.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), rate: (l.rate_minor / 100).toFixed(2) })));
                if (inv.status === 'approved') {
                    setTds(inv.tds_section ? { section: inv.tds_section, rate: inv.tds_rate } : null);
                    setTdsState('ready');
                }
            })
            .catch((err) => toast.error(err.message));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams.id]);

    // A PO deep link brings its vendor with it.
    useEffect(() => {
        if (!poId || poId === DIRECT || vendorId) return;
        post<any>('/procurement/purchase-orders/detail', { po_id: poId })
            .then((d) => d?.purchase_order?.vendor_id && setVendorId(d.purchase_order.vendor_id))
            .catch(() => undefined);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [poId]);

    useEffect(() => {
        if (!vendorId) return;
        let cancelled = false;
        post<{ array: Po[] }>('/procurement/purchase-orders/list', { vendor_id: vendorId, limit: 200 })
            .then((r) => !cancelled && setPos(r.array.filter((p) => NOT_BILLABLE.indexOf(p.status) === -1)))
            .catch(() => !cancelled && setPos([]));
        post<any>('/procurement/vendors/detail', { vendor_id: vendorId })
            .then((d) => {
                if (cancelled) return;
                const gst = String(d?.vendor?.gst_number || '').toUpperCase();
                if (gst) setVendorGstin((g) => g || gst);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [vendorId]);

    useEffect(() => {
        if (!vendorId || !activePremiseId || saved?.status === 'approved') return;
        let cancelled = false;
        setTdsState('loading');
        getVendorTdsTerms(activePremiseId, vendorId)
            .then((terms) => {
                if (cancelled) return;
                setTds(terms);
                setTdsState('ready');
            })
            .catch((err) => {
                if (cancelled) return;
                setTdsError(err?.message || 'Could not read the vendor TDS profile');
                setTdsState('error');
            });
        return () => {
            cancelled = true;
        };
    }, [vendorId, activePremiseId, saved?.status]);

    useEffect(() => {
        if (!poId || poId === DIRECT) {
            setContext(null);
            return;
        }
        let cancelled = false;
        post<Context>('/procurement/ap/invoices/context', { po_id: poId, tax_invoice_id: saved?.tax_invoice_id })
            .then((c) => !cancelled && setContext(c))
            .catch((err) => !cancelled && toast.error(err.message));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [poId, saved?.tax_invoice_id]);

    const currency = context?.purchase_order.currency || 'INR';

    useEffect(() => {
        if (!poId || poId === DIRECT) {
            setPoItems([]);
            return;
        }
        let cancelled = false;
        post<any>('/procurement/purchase-orders/detail', { po_id: poId })
            .then((d) => {
                if (cancelled) return;
                setPoItems((d?.items || []).map((it: any) => ({ name: String(it.name || it.item_name || 'Item'), quantity: Number(it.quantity) || 1, unit_price_minor: Number(it.unit_price_minor) || 0 })));
            })
            .catch(() => !cancelled && setPoItems([]));
        return () => {
            cancelled = true;
        };
    }, [poId]);

    useEffect(() => {
        if (terms === 'custom' || !invoiceDate) return;
        const due = new Date(invoiceDate);
        due.setDate(due.getDate() + Number(terms));
        setDueDate(toISODate(due));
    }, [terms, invoiceDate]);

    function addPoItem(choice: string) {
        if (!choice) return;
        const picked = choice === 'all' ? poItems : [poItems[Number(choice)]];
        const added = picked.map((it) => ({ description: it.name, quantity: String(it.quantity), rate: (it.unit_price_minor / 100).toFixed(2) }));
        // Replace the untouched starter row rather than leaving it empty.
        setLines((ls) => [...ls.filter((l) => l.description.trim() || l.rate), ...added]);
    }
    const figures = useMemo(() => {
        const rows = lines.map((l) => {
            const taxable = Math.round(paise(l.rate) * (Number(l.quantity) || 0));
            const tax = pct(taxable, GST_RATE);
            return { taxable, tax, total: taxable + tax };
        });
        const subtotal = rows.reduce((s, r) => s + r.taxable, 0);
        const intra = vendorGstin.slice(0, 2) === societyGstin.slice(0, 2);
        const cgst = intra ? pct(subtotal, GST_RATE / 2) : 0;
        const sgst = intra ? pct(subtotal, GST_RATE / 2) : 0;
        const igst = intra ? 0 : pct(subtotal, GST_RATE);
        const gross = subtotal + cgst + sgst + igst;
        const tdsAmount = tds ? pct(subtotal, tds.rate) : 0;
        return { rows, subtotal, intra, cgst, sgst, igst, gross, tds: tdsAmount, net: gross - tdsAmount };
    }, [lines, vendorGstin, societyGstin, tds]);

    const errors = useMemo(() => {
        const e: Record<string, string> = {};
        if (!vendorId) e.vendor = 'Choose the vendor';
        if (!poId) e.po = 'Choose the purchase order, or "No purchase order"';
        if (alreadyPaid && !booked) {
            if (!paidDate) e.paidDate = 'Required';
            else if (invoiceDate && paidDate < invoiceDate) e.paidDate = 'Paid before the invoice date? Use the invoice date';
            if (!paidAccount) e.paidAccount = 'Choose the account';
            if (paidMode !== 'cash' && !paidRef.trim()) e.paidRef = 'Enter the UTR / cheque / UPI reference';
        }
        if (!GSTIN.test(vendorGstin)) e.vendorGstin = 'Enter a valid 15-character GSTIN';
        if (!GSTIN.test(societyGstin)) e.societyGstin = 'Enter a valid 15-character GSTIN';
        if (!invoiceNumber.trim()) e.invoiceNumber = 'Required';
        if (!invoiceDate) e.invoiceDate = 'Required';
        if (!bookingDate) e.bookingDate = 'Required';
        else if (invoiceDate && bookingDate < invoiceDate) e.bookingDate = 'Cannot be before the invoice date';
        if (dueDate && invoiceDate && dueDate < invoiceDate) e.dueDate = 'Cannot be before the invoice date';
        if (!HSN_SAC.test(hsn)) e.hsn = 'Use a 4 to 8 digit code';
        if (!expenseAccountId) e.expense = 'Choose the expense account';
        lines.forEach((l, i) => {
            if (!l.description.trim() || !(Number(l.quantity) > 0) || !(paise(l.rate) > 0) || !/^\d+(\.\d{1,2})?$/.test(l.rate)) e['line' + i] = 'Enter description, quantity and rate';
        });
        if (context && figures.gross > context.billable_minor) e.total = `Exceeds what is left to bill on this order (${formatMoney(context.billable_minor, currency)})`;
        return e;
    }, [vendorId, poId, vendorGstin, societyGstin, invoiceNumber, invoiceDate, bookingDate, dueDate, hsn, expenseAccountId, lines, context, figures.gross, currency]);
    const show = (k: string) => (touched ? errors[k] : undefined);
    // Tax details stay folded away unless something there needs fixing.
    const taxProblem = !!vendorId && !booked && (!GSTIN.test(vendorGstin) || !GSTIN.test(societyGstin) || (touched && !!errors.bookingDate));

    const impact = useMemo(() => {
        const rows: ImpactRow[] = [];
        rows.push({ account: expenseAccount ? `${expenseAccount.account_id} · ${expenseAccount.account_name}` : 'Expense account', type: 'Dr', amount: figures.subtotal });
        if (figures.cgst) rows.push({ account: 'Input CGST', type: 'Dr', amount: figures.cgst });
        if (figures.sgst) rows.push({ account: 'Input SGST', type: 'Dr', amount: figures.sgst });
        if (figures.igst) rows.push({ account: 'Input IGST', type: 'Dr', amount: figures.igst });
        if (figures.tds) rows.push({ account: `TDS Payable (${tds?.section})`, type: 'Cr', amount: figures.tds });
        rows.push({ account: '2000 · Accounts Payable', type: 'Cr', amount: figures.net });
        return rows;
    }, [figures, expenseAccount, tds]);

    function setLine(index: number, patch: Partial<Line>) {
        setLines((ls) => ls.map((l, i) => (i === index ? { ...l, ...patch } : l)));
    }

    function payload(postNow: boolean) {
        return {
            tax_invoice_id: saved?.tax_invoice_id,
            post: postNow,
            po_id: poId === DIRECT ? null : poId,
            vendor_id: vendorId,
            grn_id: grnId || null,
            vendor_gstin: vendorGstin,
            society_gstin: societyGstin,
            invoice_number: invoiceNumber.trim(),
            invoice_date: invoiceDate,
            booking_date: bookingDate,
            due_date: dueDate || null,
            invoice_type: invoiceType,
            description,
            hsn_sac_code: hsn,
            expense_account_id: expenseAccountId,
            expense_account_name: expenseAccount?.account_name || null,
            tds_section: tds?.section || null,
            tds_rate: tds?.rate || 0,
            lines: lines.map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), rate: l.rate }))
        };
    }

    async function syncToAccounts(invoice: Invoice) {
        if (!activePremiseId) return;
        setBusy('sync');
        setSyncError('');
        try {
            await postInvoiceToAccounts(activePremiseId, invoice);
            setSaved({ ...invoice, accounts_synced_at: new Date().toISOString() });
            toast.success(`${invoice.invoice_number} posted to Accounts & Financials`);
            return true;
        } catch (err: any) {
            setSyncError(err?.message || 'The accounts service is unavailable');
            return false;
        } finally {
            setBusy('');
        }
    }

    async function syncPayment(pending: VoucherPayment[], voucher: string) {
        if (!activePremiseId) return;
        const failed = await postPaymentsToAccounts(activePremiseId, pending);
        setPaidResult({ voucher, pending: failed.map((f) => f.payment), error: failed[0]?.message || '' });
    }

    async function recordPaid(invoice: Invoice, invoiceInAccounts: boolean) {
        const res = await post<{ voucher_number: string; payments: any[] }>('/procurement/ap/payments/record', {
            vendor_id: invoice.vendor_id,
            payment_date: paidDate,
            payment_method: paidMode,
            bank_account_id: paidAccount,
            bank_account_name: fundingAccounts.find((a) => a.account_id === paidAccount)?.account_name || null,
            reference_number: paidRef.trim() || null,
            description: 'Paid outside procurement',
            allocations: [{ tax_invoice_id: invoice.tax_invoice_id, amount: (invoice.net_payable_minor / 100).toFixed(2) }]
        });
        const pending: VoucherPayment[] = res.payments.map((p) => ({
            payment_id: p.payment_id, vendor_id: p.vendor_id, invoice_number: p.invoice_number, amount_minor: p.amount_minor,
            paid_at: p.paid_at, reference_number: p.reference_number, payment_number: p.payment_number, bank_account_id: p.bank_account_id
        }));
        toast.success(`Payment ${res.voucher_number} recorded`);
        // Accounts can only settle an invoice it already has.
        if (invoiceInAccounts) await syncPayment(pending, res.voucher_number);
        else setPaidResult({ voucher: res.voucher_number, pending, error: 'post the invoice to accounts first' });
    }

    async function save(postNow: boolean) {
        setTouched(true);
        if (postNow && (Object.keys(errors).length || tdsState !== 'ready' || context?.blocked_reason)) {
            toast.error(context?.blocked_reason || (tdsState !== 'ready' ? 'Wait for the vendor TDS profile to load' : 'Fix the highlighted fields'));
            return;
        }
        if (!postNow && (!vendorId || !poId || !invoiceNumber.trim())) {
            toast.error('Choose the vendor and order (or "No purchase order"), and enter the invoice number to save a draft');
            return;
        }
        setBusy(postNow ? 'post' : 'draft');
        try {
            const invoice = await post<Invoice>('/procurement/ap/invoices/save', payload(postNow));
            if (activePremiseId) localStorage.setItem(PREMISE_GSTIN_KEY + activePremiseId, societyGstin);
            setSaved(invoice);
            setPreviewOpen(false);
            if (!searchParams.id) window.history.replaceState(null, '', `/vendor-invoices/new?id=${invoice.tax_invoice_id}`);
            if (!postNow) {
                toast.success('Draft saved');
                setBusy('');
                return;
            }
            toast.success(`${invoice.invoice_number} booked in procurement (${invoice.journal_entry_number || invoice.ap_number})`);
            const inAccounts = await syncToAccounts(invoice);
            if (alreadyPaid) {
                try {
                    await recordPaid(invoice, !!inAccounts);
                } catch (err: any) {
                    toast.error(`Invoice booked, but the payment was not recorded: ${err.message}. Use Record Vendor Payment.`);
                }
            }
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy((b) => (b === 'sync' ? b : ''));
        }
    }

    if (!can('PAYMENT_CREATE')) return <p className="text-sm text-muted">You do not have permission to book vendor invoices.</p>;

    const vendorName = vendors.find((v) => v.value === vendorId)?.label || context?.purchase_order.vendor_name || '';

    return (
        <div>
            <PageHeader
                title="Book Vendor Invoice"
                subtitle="Accounts Payable · Record a vendor invoice, apply GST/TDS and post to the ledger."
                action={
                    <div className="flex items-center gap-3 text-[13px]">
                        <span className={clsx('rounded-full px-3 py-1 font-medium', booked ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-50 text-brand-700')}>
                            {booked ? 'Booked' : 'Draft'}
                        </span>
                        <span className="rounded-lg bg-slate-50 px-3 py-1.5 text-muted">
                            Invoice No. (System): <span className="font-semibold text-ink">{saved?.ap_number || 'Generated on save'}</span>
                        </span>
                    </div>
                }
            />

            {booked && (
                <div className={clsx('mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm', saved?.accounts_synced_at ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800')}>
                    <span className="flex items-center gap-2">
                        {saved?.accounts_synced_at ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                        {saved?.accounts_synced_at
                            ? 'Booked in procurement and posted to Accounts & Financials.'
                            : `Booked in procurement, but not yet posted to Accounts & Financials${syncError ? `: ${syncError}` : '.'}`}
                    </span>
                    <span className="flex gap-2">
                        {!saved?.accounts_synced_at && (
                            <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => saved && syncToAccounts(saved)}>
                                <RefreshCw className="h-4 w-4" /> Retry posting to accounts
                            </button>
                        )}
                        <Link className="btn-ghost" href={`/vendor-payments/new?vendor_id=${saved?.vendor_id}`}>Record payment</Link>
                        <Link className="btn-ghost" href="/vendor-invoices/new">Book another</Link>
                    </span>
                    {paidResult && (
                        <span className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-current/20 pt-3">
                            <span>
                                {paidResult.pending.length
                                    ? `Payment ${paidResult.voucher} recorded in procurement, not yet in Accounts & Financials (${paidResult.error}).`
                                    : `Payment ${paidResult.voucher} recorded and posted to Accounts & Financials.`}
                            </span>
                            {paidResult.pending.length > 0 && saved?.accounts_synced_at && (
                                <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => syncPayment(paidResult.pending, paidResult.voucher)}>
                                    <RefreshCw className="h-4 w-4" /> Retry payment posting
                                </button>
                            )}
                        </span>
                    )}
                </div>
            )}

            <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
                <div className="space-y-5">
                    <Card>
                        <Section n={1} title="Who is this bill from?" />
                        <div className="grid gap-4 md:grid-cols-3">
                            <Field label="Vendor" required error={show('vendor')}>
                                <Select
                                    value={vendorId}
                                    disabled={locked || !!saved}
                                    onChange={(e) => {
                                        setVendorId(e.target.value);
                                        setPoId('');
                                        setGrnId('');
                                        setVendorGstin('');
                                        setPos([]);
                                    }}
                                    placeholder="Select vendor"
                                    options={vendors}
                                />
                            </Field>
                            <Field label="Purchase order" required error={show('po')} hint={vendorId && !pos.length ? 'No issued orders for this vendor' : undefined}>
                                <Select
                                    value={poId}
                                    disabled={locked || !!saved || !vendorId}
                                    onChange={(e) => {
                                        setPoId(e.target.value);
                                        setGrnId('');
                                    }}
                                    placeholder={vendorId ? 'Select order' : 'Choose vendor first'}
                                    options={[
                                        { value: DIRECT, label: 'No purchase order (direct bill)' },
                                        ...pos.map((p) => ({ value: p.po_id, label: `${p.po_number} · ${formatMoney(p.grand_total_minor, p.currency)}` }))
                                    ]}
                                />
                            </Field>
                            <Field label="Goods / service receipt" hint="Optional">
                                <Select
                                    value={grnId}
                                    disabled={locked || !context}
                                    onChange={(e) => setGrnId(e.target.value)}
                                    placeholder={context && !context.goods_receipts.length ? 'No receipts posted' : 'None'}
                                    options={(context?.goods_receipts ?? []).map((g) => ({ value: g.grn_id, label: g.grn_number }))}
                                />
                            </Field>
                        </div>
                        {context && (
                            <p className={clsx('mt-3 text-[12px]', context.blocked_reason ? 'text-rose-600' : 'text-muted')}>
                                {context.blocked_reason ||
                                    `Order value ${formatMoney(context.purchase_order.grand_total_minor, currency)} · already billed ${formatMoney(context.billed_minor, currency)} · left to bill ${formatMoney(context.billable_minor, currency)}`}
                            </p>
                        )}

                        {vendorId && (
                            <div className="mt-4 rounded-xl bg-brand-50/60 px-4 py-3 text-[12px] text-slate-600">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="flex items-center gap-2">
                                        <Building2 className="h-4 w-4 shrink-0 text-brand-600" />
                                        {taxProblem ? (
                                            <span className="text-rose-600">Tax details need attention before posting.</span>
                                        ) : (
                                            <span>
                                                {figures.intra ? 'Same state - CGST + SGST' : 'Different state - IGST'} · TDS{' '}
                                                {tdsState === 'loading' ? 'checking...' : tdsState === 'error' ? 'unavailable' : tds ? `${tds.section} @ ${tds.rate}%` : 'not applicable'}
                                            </span>
                                        )}
                                    </span>
                                    {!locked && (
                                        <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setShowTax((s) => !s)}>
                                            {showTax || taxProblem ? 'Hide tax details' : 'Edit tax details'}
                                        </button>
                                    )}
                                </div>
                                {(showTax || taxProblem) && (
                                    <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                        <Field label="Vendor GSTIN" required error={show('vendorGstin') || (vendorGstin && !GSTIN.test(vendorGstin) ? 'Should look like 06AABCS1234F1Z5' : undefined)}>
                                            <Input value={vendorGstin} maxLength={15} readOnly={locked} className="font-mono" onChange={(e) => setVendorGstin(e.target.value.toUpperCase().replace(/\s/g, ''))} />
                                        </Field>
                                        <Field label="Society GSTIN" required error={show('societyGstin') || (societyGstin && !GSTIN.test(societyGstin) ? 'Should look like 06AAACT9876E1Z2' : undefined)} hint="Remembered for next time">
                                            <Input value={societyGstin} maxLength={15} readOnly={locked} className="font-mono" onChange={(e) => setSocietyGstin(e.target.value.toUpperCase().replace(/\s/g, ''))} />
                                        </Field>
                                        <Field label="Invoice type">
                                            <Select value={invoiceType} disabled={locked} onChange={(e) => setInvoiceType(e.target.value)} options={INVOICE_TYPES} />
                                        </Field>
                                        <Field label="Booking date" error={show('bookingDate')} hint={GSTIN.test(societyGstin) ? `Supply: ${STATES[societyGstin.slice(0, 2)] || 'State ' + societyGstin.slice(0, 2)}` : undefined}>
                                            <Input type="date" value={bookingDate} readOnly={locked} onChange={(e) => setBookingDate(e.target.value)} />
                                        </Field>
                                    </div>
                                )}
                            </div>
                        )}
                    </Card>

                    <Card>
                        <Section n={2} title="Invoice details" />
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <Field label="Vendor's invoice number" required error={show('invoiceNumber')}>
                                <Input value={invoiceNumber} readOnly={locked} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="As printed on the bill" />
                            </Field>
                            <Field label="Invoice date" required error={show('invoiceDate')}>
                                <Input type="date" value={invoiceDate} readOnly={locked} max={toISODate(new Date())} onChange={(e) => setInvoiceDate(e.target.value)} />
                            </Field>
                            <Field label="Payment terms">
                                <Select value={terms} disabled={locked} onChange={(e) => setTerms(e.target.value)} options={TERMS} />
                            </Field>
                            <Field label="Due date" error={show('dueDate')}>
                                <Input type="date" value={dueDate} readOnly={locked || terms !== 'custom'} className={terms !== 'custom' ? 'bg-slate-50' : undefined} onChange={(e) => setDueDate(e.target.value)} />
                            </Field>
                            <Field label="What is this bill for?" className="sm:col-span-2 lg:col-span-4" hint="Optional">
                                <Input value={description} readOnly={locked} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Annual AMC - Security Systems" />
                            </Field>
                        </div>
                        {!booked && can('PAYMENT_MARK_PAID') && (
                            <div className="mt-4 rounded-xl border border-line p-4">
                                <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
                                    <input type="checkbox" checked={alreadyPaid} disabled={locked} onChange={(e) => setAlreadyPaid(e.target.checked)} />
                                    This bill is already paid (payment made outside procurement)
                                </label>
                                {alreadyPaid && (
                                    <>
                                        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                            <Field label="Paid on" required error={show('paidDate')}>
                                                <Input type="date" value={paidDate} max={toISODate(new Date())} readOnly={locked} onChange={(e) => setPaidDate(e.target.value)} />
                                            </Field>
                                            <Field label="Paid by" required>
                                                <Select value={paidMode} disabled={locked} onChange={(e) => setPaidMode(e.target.value)} options={PAY_MODES} />
                                            </Field>
                                            <Field label="Paid from account" required error={show('paidAccount')}>
                                                <Select
                                                    value={paidAccount}
                                                    disabled={locked}
                                                    onChange={(e) => setPaidAccount(e.target.value)}
                                                    placeholder={coa.loading ? 'Loading...' : 'Select account'}
                                                    options={fundingAccounts.map((a) => ({ value: a.account_id, label: `${a.account_name} (${a.account_id})` }))}
                                                />
                                            </Field>
                                            <Field label="UTR / cheque / UPI ref." required={paidMode !== 'cash'} error={show('paidRef')}>
                                                <Input value={paidRef} readOnly={locked} maxLength={80} onChange={(e) => setPaidRef(e.target.value)} />
                                            </Field>
                                        </div>
                                        <p className="mt-2 text-[12px] text-muted">
                                            The net payable of {formatMoney(figures.net, currency)} is recorded as paid right after the invoice is booked, so the bill does not show as outstanding.
                                        </p>
                                    </>
                                )}
                            </div>
                        )}
                    </Card>

                    <Card>
                        <Section n={3} title="What was billed?" />
                        <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            <Field label="Type of goods / service (HSN / SAC)" required error={show('hsn')}>
                                <Select
                                    value={hsnChoice}
                                    disabled={locked}
                                    onChange={(e) => {
                                        setHsnChoice(e.target.value);
                                        if (e.target.value !== 'other') setHsn(e.target.value);
                                    }}
                                    placeholder="Select"
                                    options={[...COMMON_HSN.map((c) => ({ value: c.code, label: `${c.label} (${c.code})` })), { value: 'other', label: 'Other - enter code' }]}
                                />
                                {hsnChoice === 'other' && (
                                    <Input className="mt-2" value={hsn} readOnly={locked} inputMode="numeric" maxLength={8} onChange={(e) => setHsn(e.target.value.replace(/\D/g, ''))} placeholder="4 to 8 digit code" />
                                )}
                            </Field>
                            <Field label="Expense category" required error={show('expense') || coa.error || undefined}>
                                <Select
                                    value={expenseAccountId}
                                    disabled={locked}
                                    onChange={(e) => setExpenseAccountId(e.target.value)}
                                    placeholder={coa.loading ? 'Loading...' : 'Select category'}
                                    options={expenseAccounts.map((a) => ({ value: a.account_id, label: `${a.account_name} (${a.account_id})` }))}
                                />
                            </Field>
                            {!locked && poItems.length > 0 && (
                                <Field label="Fill from purchase order" hint="Adds the order item as a line">
                                    <Select
                                        value=""
                                        onChange={(e) => addPoItem(e.target.value)}
                                        placeholder="Select item"
                                        options={[{ value: 'all', label: 'All order items' }, ...poItems.map((it, i) => ({ value: String(i), label: `${it.name} · ${it.quantity} × ${formatMoney(it.unit_price_minor, currency)}` }))]}
                                    />
                                </Field>
                            )}
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-[13px]">
                                <thead className="bg-slate-50 text-[12px] text-muted">
                                    <tr>
                                        <th className="p-2">#</th>
                                        <th className="p-2">Description *</th>
                                        <th className="p-2 text-right">Qty</th>
                                        <th className="p-2 text-right">Rate</th>
                                        <th className="p-2 text-right">Taxable value</th>
                                        <th className="p-2 text-right">GST {GST_RATE}%</th>
                                        <th className="p-2 text-right">Amount</th>
                                        <th className="p-2" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {lines.map((l, i) => (
                                        <tr key={i} className="border-b border-line align-top">
                                            <td className="p-2 pt-4">{i + 1}</td>
                                            <td className="p-2">
                                                <Input aria-label={`Line ${i + 1} description`} value={l.description} readOnly={locked} onChange={(e) => setLine(i, { description: e.target.value })} />
                                                {show('line' + i) && <p className="mt-1 text-[12px] text-rose-600">{show('line' + i)}</p>}
                                            </td>
                                            <td className="w-24 p-2">
                                                <Input aria-label={`Line ${i + 1} quantity`} type="number" min="0" step="any" className="text-right" value={l.quantity} readOnly={locked} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                                            </td>
                                            <td className="w-32 p-2">
                                                <Input aria-label={`Line ${i + 1} rate`} type="number" min="0" step="0.01" className="text-right" value={l.rate} readOnly={locked} onChange={(e) => setLine(i, { rate: e.target.value })} />
                                            </td>
                                            <td className="p-2 pt-4 text-right tabular-nums">{formatMoney(figures.rows[i]?.taxable ?? 0, currency)}</td>
                                            <td className="p-2 pt-4 text-right tabular-nums">{formatMoney(figures.rows[i]?.tax ?? 0, currency)}</td>
                                            <td className="p-2 pt-4 text-right font-medium tabular-nums">{formatMoney(figures.rows[i]?.total ?? 0, currency)}</td>
                                            <td className="p-2 pt-3">
                                                {!locked && lines.length > 1 && (
                                                    <button type="button" aria-label={`Remove line ${i + 1}`} title="Remove line" className="text-rose-500 hover:text-rose-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!locked && (
                            <button type="button" className="btn-ghost mt-3" onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE }])}>
                                <Plus className="h-4 w-4" /> Add line item
                            </button>
                        )}
                        {show('total') && <p className="mt-2 text-[12px] text-rose-600">{show('total')}</p>}
                    </Card>

                    <div className="grid gap-5 lg:grid-cols-2">
                        <Card>
                            <Section n={4} title="Tax, TDS and Adjustments" />
                            <dl className="grid grid-cols-2 gap-3 text-[13px]">
                                <Info2 label="GST treatment" value={figures.intra ? 'Intra-state (CGST + SGST)' : 'Inter-state (IGST)'} />
                                <Info2 label="Input tax credit" value="Eligible" />
                                <Info2 label="TDS section" value={tds ? tds.section : 'Not applicable'} />
                                <Info2 label="TDS amount" value={`${formatMoney(figures.tds, currency)}${tds ? ` @ ${tds.rate}%` : ''}`} />
                            </dl>
                            <p className="mt-3 flex gap-1.5 text-[12px] text-muted">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                {tdsState === 'error'
                                    ? `TDS could not be checked (${tdsError}). Booking is paused until it loads.`
                                    : 'GST is applied at 18% and TDS comes from the vendor TDS profile, matching how Accounts posts the invoice. Change TDS on the vendor record.'}
                            </p>
                        </Card>
                        <Card>
                            <Section n={5} title="Supporting Documents" />
                            {saved ? (
                                <DocumentPanel entityType="tax_invoice" entityId={saved.tax_invoice_id} title="Invoice documents" bare />
                            ) : (
                                <p className="rounded-xl border border-dashed border-line p-6 text-center text-[13px] text-muted">
                                    <FileText className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                                    Save as draft to attach the invoice PDF and other documents.
                                </p>
                            )}
                        </Card>
                    </div>
                </div>

                <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
                    <div className="overflow-hidden rounded-2xl border border-line bg-white">
                        <div className="bg-navy-900 px-5 py-4 text-white">
                            <h2 className="font-semibold">Invoice Summary</h2>
                        </div>
                        <dl className="space-y-2 px-5 py-4 text-[13px]">
                            <Row label="Total taxable value" value={formatMoney(figures.subtotal, currency)} />
                            {figures.intra ? (
                                <>
                                    <Row label="CGST @ 9%" value={formatMoney(figures.cgst, currency)} />
                                    <Row label="SGST @ 9%" value={formatMoney(figures.sgst, currency)} />
                                </>
                            ) : (
                                <Row label="IGST @ 18%" value={formatMoney(figures.igst, currency)} />
                            )}
                            <div className="border-t border-line pt-2">
                                <Row label="Gross invoice value" value={formatMoney(figures.gross, currency)} strong />
                            </div>
                            <Row label={`TDS${tds ? ` (${tds.section} @ ${tds.rate}%)` : ''}`} value={`(-) ${formatMoney(figures.tds, currency)}`} />
                        </dl>
                        <div className="mx-4 mb-4 rounded-xl bg-emerald-50 p-4">
                            <p className="text-[12px] font-medium text-emerald-800">Net payable to vendor</p>
                            <p className="text-right text-2xl font-semibold text-emerald-700">{formatMoney(figures.net, currency)}</p>
                        </div>
                        <div className="border-t border-line px-5 py-4">
                            <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                                <BookOpen className="h-4 w-4 text-brand-600" /> Accounting impact
                            </h3>
                            <ImpactTable rows={impact} currency={currency} />
                            <p className="mt-3 rounded-lg bg-slate-50 p-3 text-[12px] text-muted">
                                Posting creates a journal entry in procurement, updates Accounts Payable in Accounts & Financials, and records input GST for GSTR-2B reconciliation.
                            </p>
                        </div>
                    </div>
                </aside>
            </div>

            {!booked && (
                <div className="sticky bottom-0 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white/95 py-4 backdrop-blur">
                    <div className="flex gap-2">
                        <Link href="/tax-invoices" className="btn-ghost">Cancel</Link>
                        <button type="button" className="btn-ghost" disabled={!!busy} onClick={() => save(false)}>
                            {busy === 'draft' ? 'Saving...' : 'Save as draft'}
                        </button>
                    </div>
                    <div className="flex gap-2">
                        <button type="button" className="btn-ghost" onClick={() => setPreviewOpen(true)}>Preview posting</button>
                        <button type="button" className="btn-primary" disabled={!!busy} onClick={() => save(true)}>
                            {busy === 'post' || busy === 'sync' ? 'Posting...' : 'Book invoice & post'}
                        </button>
                    </div>
                </div>
            )}

            <Modal
                open={previewOpen}
                onClose={() => setPreviewOpen(false)}
                title="Preview posting"
                description={`${invoiceNumber || 'Invoice'} from ${vendorName || 'vendor'} · booking date ${bookingDate}`}
                footer={
                    <>
                        <button type="button" className="btn-ghost" onClick={() => setPreviewOpen(false)}>Close</button>
                        <button type="button" className="btn-primary" disabled={!!busy} onClick={() => save(true)}>Book invoice & post</button>
                    </>
                }
            >
                <ImpactTable rows={impact} currency={currency} totals />
            </Modal>
        </div>
    );
}

function Section({ n, title }: { n: number; title: string }) {
    return (
        <h2 className="mb-4 flex items-center gap-2 text-[15px] font-semibold text-ink">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-[12px] text-white">{n}</span>
            {title}
        </h2>
    );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className={clsx('flex items-center justify-between gap-2', strong && 'font-semibold text-ink')}>
            <dt className={strong ? undefined : 'text-slate-600'}>{label}</dt>
            <dd className="tabular-nums">{value}</dd>
        </div>
    );
}

function Info2({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="mt-0.5 font-medium text-ink">{value}</dd>
        </div>
    );
}
