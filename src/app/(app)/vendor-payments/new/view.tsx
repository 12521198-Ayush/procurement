'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { AlertTriangle, BookOpen, Building2, CheckCircle2, Info, RefreshCw, Upload } from 'lucide-react';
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
import { formatDate, formatMoney } from '@/lib/format';
import { AP_BANK_ACCOUNT_ID, toISODate, useReport, type ChartOfAccounts } from '@/lib/accounting';
import { postPaymentsToAccounts, type VoucherPayment } from '@/lib/accounts-sync';
import type { QueryParams } from '@/lib/search-params';

const MODES = [
    { value: 'bank_transfer', label: 'Bank Transfer (NEFT/RTGS)' },
    { value: 'upi', label: 'UPI' },
    { value: 'cheque', label: 'Cheque' },
    { value: 'cash', label: 'Cash' }
];

type OpenInvoice = {
    tax_invoice_id: string;
    invoice_number: string;
    invoice_date: string;
    due_date: string | null;
    po_number: string;
    currency: string;
    amount_minor: number;
    tds_minor: number;
    tds_section: string | null;
    tds_rate: number;
    net_payable_minor: number;
    outstanding_minor: number;
};
type Result = { voucher_number: string; payments: VoucherPayment[]; failed: { payment: VoucherPayment; message: string }[] };

function paise(value: string) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export default function RecordVendorPayment({ searchParams }: { searchParams: QueryParams }) {
    const { can, activePremiseId } = useAuth();
    const toast = useToast();

    const [vendorId, setVendorId] = useState(searchParams.vendor_id || '');
    const [vendorInfo, setVendorInfo] = useState<{ gst: string; pan: string }>({ gst: '', pan: '' });
    const [paymentDate, setPaymentDate] = useState(toISODate(new Date()));
    const [mode, setMode] = useState('bank_transfer');
    const [bankAccountId, setBankAccountId] = useState(AP_BANK_ACCOUNT_ID);
    const [reference, setReference] = useState('');
    const [description, setDescription] = useState('');
    const [invoices, setInvoices] = useState<OpenInvoice[]>([]);
    const [loading, setLoading] = useState(false);
    const [selected, setSelected] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [touched, setTouched] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [result, setResult] = useState<Result | null>(null);

    const vendors = useOptions('/procurement/vendors/list', 'vendor_id', 'company_name');
    const coa = useReport<ChartOfAccounts>('chart-of-accounts');
    const fundingAccounts = (coa.data?.accounts ?? []).filter(
        (a) => a.account_type === 'Asset' && (/^(BANK|CASH)$/i.test(a.account_subtype || '') || /bank|cash/i.test(a.account_name))
    );
    const bankAccount = fundingAccounts.find((a) => a.account_id === bankAccountId);

    useEffect(() => {
        if (!vendorId) {
            setInvoices([]);
            return;
        }
        let cancelled = false;
        setLoading(true);
        setSelected({});
        post<{ array: OpenInvoice[] }>('/procurement/ap/invoices/outstanding', { vendor_id: vendorId })
            .then((r) => {
                if (cancelled) return;
                setInvoices(r.array);
                const linked = r.array.find((i) => i.tax_invoice_id === searchParams.invoice_id);
                if (linked) setSelected({ [linked.tax_invoice_id]: (linked.outstanding_minor / 100).toFixed(2) });
            })
            .catch((err) => !cancelled && toast.error(err.message))
            .finally(() => !cancelled && setLoading(false));
        post<any>('/procurement/vendors/detail', { vendor_id: vendorId })
            .then((d) => !cancelled && setVendorInfo({ gst: String(d?.vendor?.gst_number || ''), pan: String(d?.vendor?.pan_number || '') }))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendorId]);

    const currency = invoices[0]?.currency || 'INR';
    const chosen = invoices.filter((i) => i.tax_invoice_id in selected);
    const totals = useMemo(() => {
        const amount = chosen.reduce((s, i) => s + paise(selected[i.tax_invoice_id]), 0);
        return {
            invoice: chosen.reduce((s, i) => s + i.amount_minor, 0),
            tds: chosen.reduce((s, i) => s + (i.tds_minor || 0), 0),
            pay: amount,
            outstanding: invoices.reduce((s, i) => s + i.outstanding_minor, 0)
        };
    }, [chosen, selected, invoices]);

    const errors = useMemo(() => {
        const e: Record<string, string> = {};
        if (!vendorId) e.vendor = 'Choose the vendor';
        if (!paymentDate) e.date = 'Required';
        if (!bankAccountId) e.bank = 'Choose the account paid from';
        if (mode !== 'cash' && !reference.trim()) e.reference = 'Enter the UTR / cheque / UPI reference';
        if (!chosen.length) e.invoices = 'Select at least one invoice';
        chosen.forEach((i) => {
            const v = selected[i.tax_invoice_id];
            const p = paise(v);
            if (!/^\d+(\.\d{1,2})?$/.test(v) || p <= 0) e[i.tax_invoice_id] = 'Enter an amount';
            else if (p > i.outstanding_minor) e[i.tax_invoice_id] = `Max ${formatMoney(i.outstanding_minor, i.currency)}`;
        });
        return e;
    }, [vendorId, paymentDate, bankAccountId, mode, reference, chosen, selected]);
    const show = (k: string) => (touched ? errors[k] : undefined);

    const impact: ImpactRow[] = [
        { account: '2000 · Accounts Payable', type: 'Dr', amount: totals.pay },
        { account: bankAccount ? `${bankAccount.account_id} · ${bankAccount.account_name}` : 'Bank / cash account', type: 'Cr', amount: totals.pay }
    ];

    function toggle(inv: OpenInvoice, on: boolean) {
        setSelected((s) => {
            const next = { ...s };
            if (on) next[inv.tax_invoice_id] = (inv.outstanding_minor / 100).toFixed(2);
            else delete next[inv.tax_invoice_id];
            return next;
        });
    }

    async function sync(payments: VoucherPayment[], voucher: string) {
        if (!activePremiseId) return;
        const failed = await postPaymentsToAccounts(activePremiseId, payments);
        setResult((r) => ({ voucher_number: voucher, payments: r?.payments ?? payments, failed }));
        if (failed.length) toast.error(`${failed.length} payment(s) not posted to accounts: ${failed[0].message}`);
        else toast.success('Posted to Accounts & Financials');
    }

    async function submit() {
        setTouched(true);
        if (Object.keys(errors).length) {
            toast.error(errors.invoices || 'Fix the highlighted fields');
            return;
        }
        setBusy(true);
        try {
            const res = await post<{ voucher_number: string; payments: any[] }>('/procurement/ap/payments/record', {
                vendor_id: vendorId,
                payment_date: paymentDate,
                payment_method: mode,
                bank_account_id: bankAccountId,
                bank_account_name: bankAccount?.account_name || null,
                reference_number: reference.trim() || null,
                description: description.trim() || null,
                allocations: chosen.map((i) => ({ tax_invoice_id: i.tax_invoice_id, amount: selected[i.tax_invoice_id] }))
            });
            setPreviewOpen(false);
            toast.success(`${res.voucher_number} recorded`);
            const payments: VoucherPayment[] = res.payments.map((p) => ({
                payment_id: p.payment_id,
                vendor_id: p.vendor_id,
                invoice_number: p.invoice_number,
                amount_minor: p.amount_minor,
                paid_at: p.paid_at,
                reference_number: p.reference_number,
                payment_number: p.payment_number,
                bank_account_id: p.bank_account_id
            }));
            setResult({ voucher_number: res.voucher_number, payments, failed: [] });
            await sync(payments, res.voucher_number);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    }

    if (!can('PAYMENT_MARK_PAID')) return <p className="text-sm text-muted">You do not have permission to record vendor payments.</p>;

    const done = !!result;

    return (
        <div>
            <PageHeader
                title="Record Vendor Payment"
                subtitle="Make payment against vendor invoices, with TDS and settlement details."
                action={
                    <span className="rounded-lg bg-slate-50 px-3 py-1.5 text-[13px] text-muted">
                        Payment voucher: <span className="font-semibold text-ink">{result?.voucher_number || 'Generated on posting'}</span>
                    </span>
                }
            />

            {result && (
                <div className={clsx('mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm', result.failed.length ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>
                    <span className="flex items-center gap-2">
                        {result.failed.length ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                        {result.failed.length
                            ? `${result.voucher_number} is recorded in procurement, but ${result.failed.length} invoice payment(s) are not yet in Accounts & Financials (${result.failed.map((f) => f.payment.invoice_number).join(', ')}).`
                            : `${result.voucher_number} recorded and posted to Accounts & Financials.`}
                    </span>
                    <span className="flex gap-2">
                        {result.failed.length > 0 && (
                            <button type="button" className="btn-ghost" disabled={busy} onClick={async () => {
                                setBusy(true);
                                try { await sync(result.failed.map((f) => f.payment), result.voucher_number); } finally { setBusy(false); }
                            }}>
                                <RefreshCw className="h-4 w-4" /> Retry posting
                            </button>
                        )}
                        <Link className="btn-ghost" href="/payments">View payments</Link>
                        <Link className="btn-ghost" href="/vendor-payments/new">Record another</Link>
                    </span>
                </div>
            )}

            <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
                <div className="space-y-5">
                    <Card>
                        <Section n={1} title="Vendor and Payment Details" />
                        <div className="grid gap-4 md:grid-cols-[1fr_minmax(0,340px)]">
                            <Field label="Registered vendor" required error={show('vendor')}>
                                <Select value={vendorId} disabled={done} onChange={(e) => setVendorId(e.target.value)} placeholder="Select vendor" options={vendors} />
                            </Field>
                            <div className="flex items-center gap-3 rounded-xl bg-brand-50/60 px-4 py-3 text-[12px] text-slate-600">
                                <Building2 className="h-5 w-5 shrink-0 text-brand-600" />
                                <div>
                                    <p>GSTIN: {vendorInfo.gst || '-'} · PAN: {vendorInfo.pan || '-'}</p>
                                    <p>Outstanding: {formatMoney(totals.outstanding, currency)}</p>
                                </div>
                            </div>
                        </div>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <Field label="Payment date" required error={show('date')}>
                                <Input type="date" value={paymentDate} max={toISODate(new Date())} readOnly={done} onChange={(e) => setPaymentDate(e.target.value)} />
                            </Field>
                            <Field label="Payment mode" required>
                                <Select value={mode} disabled={done} onChange={(e) => setMode(e.target.value)} options={MODES} />
                            </Field>
                            <Field label="Account (paid from)" required error={show('bank') || coa.error || undefined}>
                                <Select
                                    value={bankAccountId}
                                    disabled={done}
                                    onChange={(e) => setBankAccountId(e.target.value)}
                                    placeholder={coa.loading ? 'Loading accounts...' : 'Select account'}
                                    options={fundingAccounts.map((a) => ({ value: a.account_id, label: `${a.account_id} - ${a.account_name}` }))}
                                />
                            </Field>
                            <Field label="Reference / UTR no." required={mode !== 'cash'} error={show('reference')}>
                                <Input value={reference} readOnly={done} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="UTR428761902345" />
                            </Field>
                            <Field label="Payment description" className="sm:col-span-2 lg:col-span-4">
                                <Input value={description} readOnly={done} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder="Payment for AMC and consumables - Nov 2026" />
                            </Field>
                        </div>
                    </Card>

                    <Card>
                        <Section n={2} title="Select Invoices to Pay" />
                        {!vendorId ? (
                            <p className="text-[13px] text-muted">Choose a vendor to see their booked invoices.</p>
                        ) : loading ? (
                            <p className="text-[13px] text-muted">Loading invoices...</p>
                        ) : invoices.length === 0 ? (
                            <p className="text-[13px] text-muted">
                                No booked invoices are outstanding for this vendor. <Link className="text-brand-700" href="/vendor-invoices/new">Book a vendor invoice</Link>
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] text-left text-[13px]">
                                    <thead className="bg-slate-50 text-[12px] text-muted">
                                        <tr>
                                            <th className="p-2">
                                                <input
                                                    type="checkbox"
                                                    aria-label="Select all invoices"
                                                    disabled={done}
                                                    checked={chosen.length === invoices.length}
                                                    onChange={(e) => invoices.forEach((i) => toggle(i, e.target.checked))}
                                                />
                                            </th>
                                            <th className="p-2">Invoice no.</th>
                                            <th className="p-2">Invoice date</th>
                                            <th className="p-2">Due date</th>
                                            <th className="p-2 text-right">Invoice amount</th>
                                            <th className="p-2 text-right">TDS</th>
                                            <th className="p-2 text-right">Net payable</th>
                                            <th className="p-2 text-right">Outstanding</th>
                                            <th className="p-2 text-right">Payment amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {invoices.map((i) => {
                                            const on = i.tax_invoice_id in selected;
                                            const overdue = i.due_date && new Date(i.due_date) < new Date();
                                            return (
                                                <tr key={i.tax_invoice_id} className="border-b border-line align-top">
                                                    <td className="p-2 pt-3">
                                                        <input type="checkbox" aria-label={`Pay ${i.invoice_number}`} disabled={done} checked={on} onChange={(e) => toggle(i, e.target.checked)} />
                                                    </td>
                                                    <td className="p-2 pt-3">
                                                        <Link className="font-medium text-brand-700 hover:underline" href={`/vendor-invoices/new?id=${i.tax_invoice_id}`}>{i.invoice_number}</Link>
                                                        <p className="text-[11px] text-muted">{i.po_number}</p>
                                                    </td>
                                                    <td className="p-2 pt-3">{formatDate(i.invoice_date)}</td>
                                                    <td className={clsx('p-2 pt-3', overdue && 'text-rose-600')}>{i.due_date ? formatDate(i.due_date) : '-'}</td>
                                                    <td className="p-2 pt-3 text-right tabular-nums">{formatMoney(i.amount_minor, i.currency)}</td>
                                                    <td className="p-2 pt-3 text-right tabular-nums">{formatMoney(i.tds_minor || 0, i.currency)}</td>
                                                    <td className="p-2 pt-3 text-right tabular-nums">{formatMoney(i.net_payable_minor, i.currency)}</td>
                                                    <td className="p-2 pt-3 text-right tabular-nums">{formatMoney(i.outstanding_minor, i.currency)}</td>
                                                    <td className="w-36 p-2">
                                                        <Input
                                                            aria-label={`Payment for ${i.invoice_number}`}
                                                            type="number"
                                                            min="0"
                                                            step="0.01"
                                                            className="text-right"
                                                            disabled={!on}
                                                            readOnly={done}
                                                            value={on ? selected[i.tax_invoice_id] : '0.00'}
                                                            onChange={(e) => setSelected((s) => ({ ...s, [i.tax_invoice_id]: e.target.value }))}
                                                        />
                                                        {on && show(i.tax_invoice_id) && <p className="mt-1 text-[11px] text-rose-600">{show(i.tax_invoice_id)}</p>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                            <span className={clsx('text-[13px]', show('invoices') ? 'text-rose-600' : 'text-muted')}>{show('invoices') || `${chosen.length} invoice(s) selected`}</span>
                            <span className="rounded-xl bg-emerald-50 px-4 py-2 text-[13px] font-medium text-emerald-800">
                                Total payment amount <span className="ml-3 text-lg font-semibold text-emerald-700">{formatMoney(totals.pay, currency)}</span>
                            </span>
                        </div>
                    </Card>

                    <div className="grid gap-5 lg:grid-cols-2">
                        <Card>
                            <Section n={3} title="TDS and Tax Details" />
                            <dl className="grid grid-cols-2 gap-3 text-[13px]">
                                <div>
                                    <dt className="text-[12px] text-muted">TDS section</dt>
                                    <dd className="mt-0.5 font-medium">{Array.from(new Set(chosen.map((i) => i.tds_section).filter(Boolean))).join(', ') || 'Not applicable'}</dd>
                                </div>
                                <div>
                                    <dt className="text-[12px] text-muted">TDS amount (total)</dt>
                                    <dd className="mt-0.5 font-medium">{formatMoney(totals.tds, currency)}</dd>
                                </div>
                            </dl>
                            <p className="mt-3 flex gap-1.5 rounded-lg bg-brand-50/60 p-3 text-[12px] text-slate-600">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                {totals.tds
                                    ? `TDS of ${formatMoney(totals.tds, currency)} was deducted when these invoices were booked (${chosen.filter((i) => i.tds_minor).map((i) => formatMoney(i.tds_minor, i.currency)).join(' + ')}), so the vendor is paid the net amount.`
                                    : 'No TDS was deducted on the selected invoices.'}
                            </p>
                        </Card>
                        <Card>
                            <Section n={4} title="Payment Attachment (Optional)" />
                            {result?.payments[0] ? (
                                <DocumentPanel entityType="payment" entityId={result.payments[0].payment_id} title="Payment proof" bare />
                            ) : (
                                <p className="rounded-xl border border-dashed border-line p-6 text-center text-[13px] text-muted">
                                    <Upload className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                                    Upload the payment proof once the payment is recorded.
                                </p>
                            )}
                        </Card>
                    </div>
                </div>

                <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
                    <div className="overflow-hidden rounded-2xl border border-line bg-white">
                        <div className="bg-navy-900 px-5 py-4 text-white">
                            <h2 className="font-semibold">Payment Summary</h2>
                        </div>
                        <dl className="space-y-2 px-5 py-4 text-[13px]">
                            <Row label="Total invoice amount" value={formatMoney(totals.invoice, currency)} />
                            <Row label="Total TDS (deducted at booking)" value={`(-) ${formatMoney(totals.tds, currency)}`} />
                        </dl>
                        <div className="mx-4 mb-4 rounded-xl bg-emerald-50 p-4">
                            <p className="text-[12px] font-medium text-emerald-800">Net payment to vendor</p>
                            <p className="text-right text-2xl font-semibold text-emerald-700">{formatMoney(totals.pay, currency)}</p>
                        </div>
                        <div className="border-t border-line px-5 py-4">
                            <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                                <BookOpen className="h-4 w-4 text-brand-600" /> Accounting impact (preview)
                            </h3>
                            <ImpactTable rows={impact} currency={currency} />
                            <p className="mt-3 rounded-lg bg-slate-50 p-3 text-[12px] text-muted">
                                On posting, the selected invoices are settled, Accounts Payable is reduced in procurement and in Accounts & Financials, and the selected account is credited.
                            </p>
                        </div>
                    </div>
                </aside>
            </div>

            {!done && (
                <div className="sticky bottom-0 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white/95 py-4 backdrop-blur">
                    <Link href="/payments" className="btn-ghost">Cancel</Link>
                    <div className="flex gap-2">
                        <button type="button" className="btn-ghost" onClick={() => setPreviewOpen(true)}>Preview posting</button>
                        <button type="button" className="btn-primary" disabled={busy} onClick={submit}>
                            {busy ? 'Posting...' : 'Record payment & post'}
                        </button>
                    </div>
                </div>
            )}

            <Modal
                open={previewOpen}
                onClose={() => setPreviewOpen(false)}
                title="Preview posting"
                description={`${chosen.length} invoice(s) · payment date ${paymentDate}`}
                footer={
                    <>
                        <button type="button" className="btn-ghost" onClick={() => setPreviewOpen(false)}>Close</button>
                        <button type="button" className="btn-primary" disabled={busy} onClick={submit}>Record payment & post</button>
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

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-600">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
        </div>
    );
}
