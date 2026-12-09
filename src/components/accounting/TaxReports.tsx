'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowDownLeft, ArrowUpRight, FileInput, FileOutput, Landmark, Minus, ReceiptIndianRupee, Equal } from 'lucide-react';
import { Card, CardHeader, EmptyState } from '@/components/ui/Card';
import Modal, { SubmitButton } from '@/components/ui/Modal';
import { Field, Input, Select } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/lib/auth';
import { ReportSkeleton, SearchBox, SummaryTile } from '@/components/accounting/AccountingUI';
import { AP_BANK_ACCOUNT_ID, formatINR, periodLabel, recordTdsDeposit, toISODate, useReport, type ChartOfAccounts, type Gstr1, type Gstr2b, type Gstr3b, type Period, type TaxSplit, type TdsRegister, type TdsReport, type VendorTdsProfile } from '@/lib/accounting';
import { formatDate } from '@/lib/format';
import { reportVendorName, useVendorReportNames } from '@/lib/vendor-report-names';

type GstView = '3b' | '1' | '2b';

const GST_VIEWS: { value: GstView; label: string; hint: string; icon: typeof FileInput }[] = [
    { value: '3b', label: 'GSTR-3B', hint: 'Monthly summary', icon: ReceiptIndianRupee },
    { value: '1', label: 'GSTR-1', hint: 'Outward supplies', icon: FileOutput },
    { value: '2b', label: 'GSTR-2B', hint: 'Inward supplies (ITC)', icon: FileInput }
];

export function GstReports({ period, onRecordInvoice }: { period: Period; onRecordInvoice: () => void }) {
    const [view, setView] = useState<GstView>('3b');

    return (
        <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
                {GST_VIEWS.map(({ value, label, hint, icon: Icon }) => {
                    const active = view === value;
                    return (
                        <button
                            key={value}
                            type="button"
                            onClick={() => setView(value)}
                            className={clsx(
                                'flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition',
                                active ? 'border-brand-500 bg-brand-50/60 ring-4 ring-brand-500/10' : 'border-line bg-white hover:border-brand-200'
                            )}
                        >
                            <span
                                className={clsx(
                                    'grid h-9 w-9 shrink-0 place-items-center rounded-lg',
                                    active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'
                                )}
                            >
                                <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <span>
                                <span className={clsx('block text-[13px] font-semibold', active ? 'text-brand-700' : 'text-ink')}>{label}</span>
                                <span className="block text-[11px] text-muted">{hint}</span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {view === '3b' && <Gstr3bView period={period} />}
            {view === '1' && <Gstr1View period={period} />}
            {view === '2b' && <Gstr2bView period={period} onRecordInvoice={onRecordInvoice} />}
        </div>
    );
}

/* ---------------------------------------------------------------- GSTR-3B */

function Gstr3bView({ period }: { period: Period }) {
    const { data, loading, error } = useReport<Gstr3b>('gstr-3b', period);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load GSTR-3B" error={error} />;

    const { output_tax, input_tax_credit, net_tax_payable } = data.data;
    const net = net_tax_payable.total;
    const payable = net > 0;

    return (
        <div className="space-y-4">
            <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
                <TaxCard
                    title="Output tax"
                    caption="GST charged on your invoices"
                    icon={ArrowUpRight}
                    tone="bg-brand-50 text-brand-600"
                    split={output_tax}
                />
                <Operator icon={Minus} />
                <TaxCard
                    title="Input tax credit"
                    caption="GST paid on vendor bills"
                    icon={ArrowDownLeft}
                    tone="bg-violet-50 text-violet-600"
                    split={input_tax_credit}
                />
                <Operator icon={Equal} />
                <div
                    className={clsx(
                        'relative overflow-hidden rounded-xl p-5 text-white shadow-pop',
                        payable ? 'bg-gradient-to-br from-amber-500 to-orange-600' : 'bg-gradient-to-br from-emerald-500 to-teal-600'
                    )}
                >
                    <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10" />
                    <div className="flex items-center gap-2 text-[12px] font-medium text-white/85">
                        <Landmark className="h-4 w-4" />
                        {payable ? 'Net GST payable' : net < 0 ? 'Credit carried forward' : 'Nothing payable'}
                    </div>
                    <p className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">{formatINR(Math.abs(net))}</p>
                    <p className="mt-1 text-[11px] text-white/80">
                        {payable ? 'To be paid in cash for this period.' : 'Input credit exceeds output tax - it offsets future returns.'}
                    </p>
                    <dl className="mt-4 space-y-1.5 border-t border-white/20 pt-3 text-[12px]">
                        <SplitRow label="CGST" value={net_tax_payable.cgst} light />
                        <SplitRow label="SGST" value={net_tax_payable.sgst} light />
                        <SplitRow label="IGST" value={net_tax_payable.igst} light />
                    </dl>
                </div>
            </div>

            <Card>
                <CardHeader title="Head-wise summary" action={<span className="text-[11px] text-muted">{periodLabel(data.period)}</span>} />
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead className="bg-slate-50/80">
                            <tr>
                                <th className="th">Tax head</th>
                                <th className="th text-right">Output tax</th>
                                <th className="th text-right">Input credit</th>
                                <th className="th text-right">Net</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {(['cgst', 'sgst', 'igst', 'total'] as const).map((k) => (
                                <tr key={k} className={k === 'total' ? 'bg-slate-50 font-semibold' : 'hover:bg-slate-50/60'}>
                                    <td className="td font-medium text-ink">{k === 'total' ? 'Total' : k.toUpperCase()}</td>
                                    <td className="td text-right tabular-nums">{formatINR(output_tax[k])}</td>
                                    <td className="td text-right tabular-nums">{formatINR(input_tax_credit[k])}</td>
                                    <td className={clsx('td text-right tabular-nums', net_tax_payable[k] < 0 ? 'text-emerald-600' : 'text-ink')}>
                                        {formatINR(net_tax_payable[k])}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
}

function TaxCard({
    title,
    caption,
    icon: Icon,
    tone,
    split
}: {
    title: string;
    caption: string;
    icon: typeof ArrowUpRight;
    tone: string;
    split: TaxSplit;
}) {
    return (
        <div className="card card-pad">
            <div className="flex items-center gap-2.5">
                <span className={clsx('grid h-9 w-9 place-items-center rounded-lg', tone)}>
                    <Icon className="h-[18px] w-[18px]" />
                </span>
                <div>
                    <p className="text-[13px] font-semibold text-ink">{title}</p>
                    <p className="text-[11px] text-muted">{caption}</p>
                </div>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-ink">{formatINR(split.total)}</p>
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[12px]">
                <SplitRow label="CGST" value={split.cgst} />
                <SplitRow label="SGST" value={split.sgst} />
                <SplitRow label="IGST" value={split.igst} />
            </dl>
        </div>
    );
}

function SplitRow({ label, value, light = false }: { label: string; value: number; light?: boolean }) {
    return (
        <div className="flex items-center justify-between">
            <dt className={light ? 'text-white/75' : 'text-muted'}>{label}</dt>
            <dd className={clsx('font-medium tabular-nums', light ? 'text-white' : 'text-ink')}>{formatINR(value)}</dd>
        </div>
    );
}

function Operator({ icon: Icon }: { icon: typeof Minus }) {
    return (
        <div className="hidden place-items-center lg:grid">
            <span className="grid h-8 w-8 place-items-center rounded-full border border-line bg-white text-slate-400 shadow-card">
                <Icon className="h-4 w-4" />
            </span>
        </div>
    );
}

/* ---------------------------------------------------------------- GSTR-1 */

function Gstr1View({ period }: { period: Period }) {
    const { data, loading, error } = useReport<Gstr1>('gstr-1', period);
    const [query, setQuery] = useState('');

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (data?.data ?? []).filter(
            (r) => !q || r.invoice_number.toLowerCase().includes(q) || (r.customer_gstin ?? '').toLowerCase().includes(q)
        );
    }, [data, query]);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load GSTR-1" error={error} />;

    const sum = (pick: (r: Gstr1['data'][number]) => number | null) => data.data.reduce((s, r) => s + (pick(r) ?? 0), 0);
    const tax = sum((r) => r.total_cgst + r.total_sgst + r.total_igst);

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryTile label="Invoices" value={String(data.total_invoices)} accent="border-l-slate-400" />
                <SummaryTile label="Taxable value" value={formatINR(sum((r) => r.taxable_value))} accent="border-l-brand-500" />
                <SummaryTile label="GST charged" value={formatINR(tax)} accent="border-l-violet-500" />
                <SummaryTile label="Invoice value" value={formatINR(sum((r) => r.total_invoice_value))} accent="border-l-emerald-500" />
            </div>

            <Card padded={false} className="overflow-hidden">
                <TableToolbar title="Outward supplies" period={data.period}>
                    <SearchBox value={query} onChange={setQuery} placeholder="Invoice no. or GSTIN" />
                </TableToolbar>
                {rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th">Invoice</th>
                                    <th className="th">Customer GSTIN</th>
                                    <th className="th">HSN/SAC</th>
                                    <th className="th text-right">Taxable</th>
                                    <th className="th text-right">CGST</th>
                                    <th className="th text-right">SGST</th>
                                    <th className="th text-right">IGST</th>
                                    <th className="th text-right">Invoice value</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {rows.map((r) => (
                                    <tr key={r.invoice_number} className="hover:bg-slate-50/60">
                                        <td className="td">
                                            <p className="font-medium text-ink">{r.invoice_number}</p>
                                            <p className="text-[11px] text-muted">{formatDate(r.invoice_date)}</p>
                                        </td>
                                        <td className="td font-mono text-[12px]">{r.customer_gstin || <span className="font-sans text-slate-400">B2C</span>}</td>
                                        <td className="td">
                                            <HsnChip code={r.hsn_sac_code} />
                                        </td>
                                        <td className="td text-right tabular-nums">{r.taxable_value == null ? '—' : formatINR(r.taxable_value)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_cgst)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_sgst)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_igst)}</td>
                                        <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(r.total_invoice_value)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        title={query ? 'No invoices match your search' : 'No outward invoices in this period'}
                        hint="Society invoices that carry GST will be listed here for GSTR-1 filing."
                    />
                )}
            </Card>
        </div>
    );
}

/* --------------------------------------------------------------- GSTR-2B */

function Gstr2bView({ period, onRecordInvoice }: { period: Period; onRecordInvoice: () => void }) {
    const { data, loading, error } = useReport<Gstr2b>('gstr-2b', period);
    const [query, setQuery] = useState('');
    const lookup = useVendorReportNames((data?.data ?? []).flatMap((row) => [row.vendor_id, row.gstin_of_supplier]));
    const nameOf = (row: Gstr2b['data'][number]) => row.supplier_name || row.vendor_name || reportVendorName(lookup.names, row.vendor_id, row.gstin_of_supplier);

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (data?.data ?? []).filter(
            (r) => !q || r.invoice_number.toLowerCase().includes(q) || (r.gstin_of_supplier ?? '').toLowerCase().includes(q) || nameOf(r).toLowerCase().includes(q)
        );
    }, [data, query, lookup.names]);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load GSTR-2B" error={error} />;

    const sum = (pick: (r: Gstr2b['data'][number]) => number) => data.data.reduce((s, r) => s + (pick(r) ?? 0), 0);
    const suppliers = new Set(data.data.map((r) => r.gstin_of_supplier)).size;

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryTile label="Vendor invoices" value={String(data.total_invoices)} accent="border-l-slate-400" hint={`${suppliers} supplier${suppliers === 1 ? '' : 's'}`} />
                <SummaryTile label="Total input credit" value={formatINR(sum((r) => r.total_tax))} accent="border-l-violet-500" />
                <SummaryTile label="CGST + SGST" value={formatINR(sum((r) => r.total_cgst + r.total_sgst))} accent="border-l-brand-500" hint="Intra-state purchases" />
                <SummaryTile label="IGST" value={formatINR(sum((r) => r.total_igst))} accent="border-l-accent-400" hint="Inter-state purchases" />
            </div>

            <Card padded={false} className="overflow-hidden">
                <TableToolbar title="Inward supplies" period={data.period}>
                    <SearchBox value={query} onChange={setQuery} placeholder="Invoice, supplier or GSTIN" />
                    <button type="button" className="btn-primary h-9 text-[13px]" onClick={onRecordInvoice}>
                        Record vendor invoice
                    </button>
                </TableToolbar>
                {lookup.error && <p className="border-b border-line px-5 py-2 text-[12px] text-amber-700">Vendor names could not be loaded from procurement.</p>}
                {rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th">Invoice</th>
                                    <th className="th">Supplier</th>
                                    <th className="th">Supplier GSTIN</th>
                                    <th className="th text-right">Taxable</th>
                                    <th className="th text-right">CGST</th>
                                    <th className="th text-right">SGST</th>
                                    <th className="th text-right">IGST</th>
                                    <th className="th text-right">Eligible ITC</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {rows.map((r) => (
                                    <tr key={`${r.gstin_of_supplier}-${r.invoice_number}`} className="hover:bg-slate-50/60">
                                        <td className="td font-medium text-ink">{r.invoice_number}</td>
                                        <td className="td">{nameOf(r) || '—'}</td>
                                        <td className="td font-mono text-[12px]">{r.gstin_of_supplier}</td>
                                        <td className="td text-right tabular-nums">{r.taxable_value == null ? <span className="text-slate-400">—</span> : formatINR(r.taxable_value)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_cgst)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_sgst)}</td>
                                        <td className="td text-right tabular-nums">{formatINR(r.total_igst)}</td>
                                        <td className="td text-right">
                                            <span className="rounded-md bg-violet-50 px-2 py-1 font-semibold tabular-nums text-violet-700">{formatINR(r.total_tax)}</span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        title={query ? 'No invoices match your search' : 'No vendor invoices in this period'}
                        hint="Record a GST vendor bill to claim its input tax credit."
                    />
                )}
            </Card>
        </div>
    );
}

/* ------------------------------------------------------------------- TDS */

const MONEY_KEY = /amount|value|tds|tax|paid|total|balance|deducted/i;
const DATE_KEY = /date|_at$/i;

export function humanise(key: string) {
    return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bTds\b/g, 'TDS').replace(/\bPan\b/g, 'PAN');
}

function renderCell(key: string, value: unknown) {
    if (value === null || value === undefined || value === '') return <span className="text-slate-400">—</span>;
    if (typeof value === 'number' && MONEY_KEY.test(key) && !/rate|percent|section/i.test(key)) return formatINR(value);
    if (typeof value === 'number' && /rate|percent/i.test(key)) return `${value}%`;
    if (typeof value === 'string' && DATE_KEY.test(key)) return formatDate(value);
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

export function GenericValue({ name, value }: { name: string; value: unknown }) {
    return <>{renderCell(name, value)}</>;
}

type TdsView = '26q' | 'register' | 'profile';

export function TdsReports({ period }: { period: Period }) {
    const [view, setView] = useState<TdsView>('26q');
    return (
        <div className="space-y-4">
            <div className="flex w-fit rounded-lg border border-line bg-white p-0.5 shadow-sm">
                {(
                    [
                        { value: '26q', label: 'Form 26Q summary' },
                        { value: 'register', label: 'TDS register' },
                        { value: 'profile', label: 'Vendor TDS profile' }
                    ] as const
                ).map((v) => (
                    <button
                        key={v.value}
                        type="button"
                        onClick={() => setView(v.value)}
                        className={clsx(
                            'rounded-md px-3 py-1.5 text-[12px] font-medium transition',
                            view === v.value ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                        )}
                    >
                        {v.label}
                    </button>
                ))}
            </div>
            {view === '26q' && <TdsReportView period={period} />}
            {view === 'register' && <TdsRegisterView period={period} />}
            {view === 'profile' && <VendorTdsProfileView period={period} />}
        </div>
    );
}

function TdsRegisterView({ period }: { period: Period }) {
    const { data, loading, error, reload } = useReport<TdsRegister>('tds-register', period);
    const [query, setQuery] = useState('');
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [depositOpen, setDepositOpen] = useState(false);

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (data?.transactions ?? []).filter(
            (r) =>
                !q ||
                r.invoice_number?.toLowerCase().includes(q) ||
                r.vendor_name?.toLowerCase().includes(q) ||
                r.vendor_pan?.toLowerCase().includes(q)
        );
    }, [data, query]);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load the TDS register" error={error} />;

    const s = data.summary;
    const pending = rows.filter((r) => r.status !== 'DEPOSITED');
    const chosen = data.transactions.filter((r) => picked.has(r.transaction_id));
    const toggle = (id: string, on: boolean) =>
        setPicked((p) => {
            const next = new Set(p);
            if (on) next.add(id);
            else next.delete(id);
            return next;
        });

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryTile label="Deductions" value={String(s.transaction_count)} accent="border-l-slate-400" />
                <SummaryTile label="TDS deducted" value={formatINR(s.total_deducted)} accent="border-l-violet-500" />
                <SummaryTile label="Deposited" value={formatINR(s.total_deposited)} accent="border-l-emerald-500" />
                <SummaryTile
                    label="Pending deposit"
                    value={formatINR(s.outstanding_deposit)}
                    accent={s.outstanding_deposit ? 'border-l-rose-500' : 'border-l-emerald-500'}
                    hint="Deducted but not yet paid to the government"
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <Card padded={false} className="overflow-hidden lg:col-span-2">
                    <TableToolbar title="By vendor" period={period} />
                    {data.vendor_summary.length ? (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-slate-50/80">
                                    <tr>
                                        <th className="th">Vendor</th>
                                        <th className="th">PAN</th>
                                        <th className="th text-right">Deducted</th>
                                        <th className="th text-right">Deposited</th>
                                        <th className="th text-right">Pending</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {data.vendor_summary.map((v) => (
                                        <tr key={v.vendor_id} className="hover:bg-slate-50/60">
                                            <td className="td">
                                                <p className="font-medium text-ink">{v.vendor_name}</p>
                                                <p className="font-mono text-[11px] text-muted">{v.vendor_id}</p>
                                            </td>
                                            <td className="td font-mono text-[12px]">{v.vendor_pan || '—'}</td>
                                            <td className="td text-right tabular-nums">{formatINR(v.total_deducted)}</td>
                                            <td className="td text-right tabular-nums">{formatINR(v.total_deposited)}</td>
                                            <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(v.outstanding_deposit)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState title="No vendors with TDS in this period" />
                    )}
                </Card>

                <Card>
                    <CardHeader title="By section" />
                    {data.section_summary.length ? (
                        <ul className="space-y-2.5">
                            {data.section_summary.map((sec) => (
                                <li key={sec.section_code} className="flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5">
                                    <div>
                                        <HsnChip code={sec.section_code} />
                                        <p className="mt-1 text-[11px] text-muted">
                                            {sec.transaction_count} deduction{sec.transaction_count === 1 ? '' : 's'}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[13px] font-semibold tabular-nums text-ink">{formatINR(sec.total_deducted)}</p>
                                        <p className="text-[11px] text-muted">{formatINR(sec.outstanding_deposit)} pending</p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <EmptyState title="No sections" />
                    )}
                </Card>
            </div>

            <Card padded={false} className="overflow-hidden">
                <TableToolbar title="Deductions" period={period}>
                    <SearchBox value={query} onChange={setQuery} placeholder="Bill no., vendor or PAN" />
                    <button type="button" className="btn-primary h-9 text-[13px]" disabled={!chosen.length} onClick={() => setDepositOpen(true)}>
                        Record TDS deposit{chosen.length ? ` (${chosen.length})` : ''}
                    </button>
                </TableToolbar>
                {pending.length > 0 && (
                    <p className="border-b border-line px-5 py-2 text-[12px] text-muted">Tick the pending deductions paid in one challan, then record the deposit.</p>
                )}
                {rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th w-8">
                                        <input
                                            type="checkbox"
                                            aria-label="Select all pending deductions"
                                            disabled={!pending.length}
                                            checked={pending.length > 0 && pending.every((r) => picked.has(r.transaction_id))}
                                            onChange={(e) => pending.forEach((r) => toggle(r.transaction_id, e.target.checked))}
                                        />
                                    </th>
                                    <th className="th">Date</th>
                                    <th className="th">Bill</th>
                                    <th className="th">Vendor</th>
                                    <th className="th">Section</th>
                                    <th className="th text-right">Taxable base</th>
                                    <th className="th text-right">Rate</th>
                                    <th className="th text-right">TDS</th>
                                    <th className="th">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {rows.map((r) => (
                                    <tr key={r.transaction_id} className="hover:bg-slate-50/60">
                                        <td className="td">
                                            {r.status !== 'DEPOSITED' && (
                                                <input type="checkbox" aria-label={`Select ${r.invoice_number}`} checked={picked.has(r.transaction_id)} onChange={(e) => toggle(r.transaction_id, e.target.checked)} />
                                            )}
                                        </td>
                                        <td className="td whitespace-nowrap text-muted">{formatDate(r.deduction_date)}</td>
                                        <td className="td font-mono text-[12px]">{r.invoice_number}</td>
                                        <td className="td">
                                            <p className="font-medium text-ink">{r.vendor_name}</p>
                                            <p className="font-mono text-[11px] text-muted">{r.vendor_pan}</p>
                                        </td>
                                        <td className="td">
                                            <HsnChip code={r.section_code} />
                                        </td>
                                        <td className="td text-right tabular-nums">{formatINR(r.taxable_base)}</td>
                                        <td className="td text-right tabular-nums">{r.rate}%</td>
                                        <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(r.amount)}</td>
                                        <td className="td">
                                            <span
                                                className={clsx(
                                                    'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    r.status === 'DEPOSITED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                                                )}
                                            >
                                                {humanise(r.status.toLowerCase())}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        title={query ? 'No deductions match your search' : 'No TDS deducted in this period'}
                        hint="TDS withheld on vendor bills is listed here with its deposit status."
                    />
                )}
            </Card>

            <TdsDepositModal
                open={depositOpen}
                onClose={() => setDepositOpen(false)}
                deductions={chosen}
                onDone={() => {
                    setPicked(new Set());
                    reload();
                }}
            />
        </div>
    );
}

const BSR = /^\d{7}$/;

function TdsDepositModal({
    open,
    onClose,
    deductions,
    onDone
}: {
    open: boolean;
    onClose: () => void;
    deductions: TdsRegister['transactions'];
    onDone: () => void;
}) {
    const { activePremiseId } = useAuth();
    const toast = useToast();
    const coa = useReport<ChartOfAccounts>(open ? 'chart-of-accounts' : null);
    const banks = (coa.data?.accounts ?? []).filter((a) => a.account_type === 'Asset' && (/^BANK$/i.test(a.account_subtype || '') || /bank/i.test(a.account_name)));
    const [bank, setBank] = useState(AP_BANK_ACCOUNT_ID);
    const [challan, setChallan] = useState('');
    const [bsr, setBsr] = useState('');
    const [date, setDate] = useState(toISODate(new Date()));
    const [reference, setReference] = useState('');
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);

    // Sum in paise so the challan total cannot drift by a rupee fraction.
    const total = deductions.reduce((s, d) => s + Math.round(d.amount * 100), 0) / 100;
    const errors: Record<string, string> = {};
    if (!bank) errors.bank = 'Choose the bank account';
    if (!challan.trim()) errors.challan = 'Enter the challan number';
    if (!BSR.test(bsr)) errors.bsr = 'BSR code is 7 digits';
    if (!date) errors.date = 'Required';
    else if (deductions.some((d) => d.deduction_date && date < d.deduction_date.slice(0, 10))) errors.date = 'Cannot be before a deduction date';
    const show = (k: string) => (touched ? errors[k] : undefined);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setTouched(true);
        if (Object.keys(errors).length || !activePremiseId || !deductions.length) return;
        setBusy(true);
        try {
            await recordTdsDeposit(activePremiseId, {
                bank_account_id: bank,
                deposit_reference: reference.trim() || `TDS-CHALLAN-${challan.trim()}`,
                challan_number: challan.trim(),
                bsr_code: bsr,
                deposit_date: date,
                amount: total,
                tds_transaction_ids: deductions.map((d) => d.transaction_id)
            });
            toast.success(`TDS deposit of ${formatINR(total)} recorded`);
            setChallan('');
            setBsr('');
            setReference('');
            setTouched(false);
            onDone();
            onClose();
        } catch (err: any) {
            toast.error(err?.message || 'Could not record the TDS deposit');
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Record TDS deposit"
            description="Enter the challan you paid to the government. The selected deductions are marked deposited and the bank is credited."
            footer={
                <>
                    <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
                        Cancel
                    </button>
                    <SubmitButton type="submit" form="tds-deposit" busy={busy}>
                        Record deposit
                    </SubmitButton>
                </>
            }
        >
            <form id="tds-deposit" onSubmit={submit} noValidate className="space-y-4">
                <div className="rounded-xl bg-violet-50 px-4 py-3 text-[13px]">
                    <p className="text-muted">
                        {deductions.length} deduction{deductions.length === 1 ? '' : 's'} · {deductions.map((d) => d.invoice_number).join(', ')}
                    </p>
                    <p className="mt-1 text-xl font-semibold text-violet-700">{formatINR(total)}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Paid from bank" required error={show('bank') || coa.error || undefined}>
                        <Select
                            value={bank}
                            onChange={(e) => setBank(e.target.value)}
                            placeholder={coa.loading ? 'Loading...' : 'Select bank'}
                            options={banks.map((a) => ({ value: a.account_id, label: `${a.account_name} (${a.account_id})` }))}
                        />
                    </Field>
                    <Field label="Deposit date" required error={show('date')}>
                        <Input type="date" value={date} max={toISODate(new Date())} onChange={(e) => setDate(e.target.value)} />
                    </Field>
                    <Field label="Challan number" required error={show('challan')}>
                        <Input value={challan} maxLength={20} onChange={(e) => setChallan(e.target.value.trim())} placeholder="00125" />
                    </Field>
                    <Field label="BSR code" required error={show('bsr')} hint="7-digit bank branch code on the challan">
                        <Input value={bsr} inputMode="numeric" maxLength={7} onChange={(e) => setBsr(e.target.value.replace(/\D/g, ''))} placeholder="0510001" />
                    </Field>
                    <Field label="Reference" className="sm:col-span-2" hint="Optional - defaults to TDS-CHALLAN-<challan no.>">
                        <Input value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="TDS-CHALLAN-2026-001" />
                    </Field>
                </div>
            </form>
        </Modal>
    );
}

export function TdsReportView({ period }: { period: Period }) {
    const { data, loading, error } = useReport<TdsReport>('tds', period);
    const lookup = useVendorReportNames((data?.data ?? []).flatMap((row) => [row.vendor_id, row.vendor_gstin, row.vendor_pan_or_gstin]));

    const rows = useMemo(() => data?.data ?? [], [data]);
    const totalTds = rows.reduce((s, r) => s + (r.total_tds_deducted || 0), 0);
    const totalInvoices = rows.reduce((s, r) => s + (r.invoice_count || 0), 0);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load the TDS report" error={error} />;

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
                <SummaryTile label="Vendors" value={String(rows.length)} accent="border-l-slate-400" hint={`${totalInvoices} bill${totalInvoices === 1 ? '' : 's'}`} />
                <SummaryTile label="Tax deducted" value={formatINR(totalTds)} accent="border-l-rose-500" hint="Payable to the government" />
                <SummaryTile label="Period" value={periodLabel(data.period)} accent="border-l-brand-500" />
            </div>

            <Card padded={false} className="overflow-hidden">
                <TableToolbar title="Tax deducted at source, by vendor PAN" period={data.period} />
                {lookup.error && <p className="border-b border-line px-5 py-2 text-[12px] text-amber-700">Vendor names could not be loaded from procurement.</p>}
                {rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th">Vendor</th>
                                    <th className="th">Vendor PAN / GSTIN</th>
                                    <th className="th">GSTIN</th>
                                    <th className="th text-right">Bills</th>
                                    <th className="th text-right">TDS deducted</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {rows.map((r, i) => (
                                    <tr key={`${r.vendor_pan_or_gstin}-${i}`} className="hover:bg-slate-50/60">
                                        <td className="td">{r.vendor_name || r.supplier_name || reportVendorName(lookup.names, r.vendor_id, r.vendor_gstin, r.vendor_pan_or_gstin) || '—'}</td>
                                        <td className="td font-mono text-[12px] font-medium text-ink">{r.vendor_pan_or_gstin || 'Unidentified vendor'}</td>
                                        <td className="td font-mono text-[12px] text-muted">{r.vendor_gstin || '—'}</td>
                                        <td className="td text-right tabular-nums">{r.invoice_count}</td>
                                        <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(r.total_tds_deducted)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot className="border-t-2 border-navy-900/80 bg-slate-50">
                                <tr>
                                    <td className="td font-semibold text-ink" colSpan={3}>
                                        Total
                                    </td>
                                    <td className="td text-right font-semibold tabular-nums text-ink">{totalInvoices}</td>
                                    <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(totalTds)}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                ) : (
                    <EmptyState title="No TDS deducted in this period" hint="TDS withheld on vendor payments will appear here for your 26Q return." />
                )}
            </Card>
        </div>
    );
}

function VendorTdsProfileView({ period }: { period: Period }) {
    const register = useReport<TdsRegister>('tds-register', period);
    const [vendorId, setVendorId] = useState('');
    const [draft, setDraft] = useState('');
    const profile = useReport<VendorTdsProfile>(vendorId ? 'vendor-tds-profile' : null, undefined, { vendor_id: vendorId });

    const vendors = register.data?.vendor_summary ?? [];

    return (
        <Card padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <div>
                    <h3 className="section-title">Vendor TDS profile</h3>
                    <p className="text-[11px] text-muted">Section, rate and PAN the accounts service applies when a bill is booked.</p>
                </div>
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setVendorId(draft.trim());
                    }}
                >
                    <input
                        className="input h-9 w-64 text-[13px]"
                        list="tds-vendor-options"
                        placeholder="Vendor ID"
                        aria-label="Vendor ID"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <datalist id="tds-vendor-options">
                        {vendors.map((v) => (
                            <option key={v.vendor_id} value={v.vendor_id}>
                                {v.vendor_name} {v.vendor_pan ? `· ${v.vendor_pan}` : ''}
                            </option>
                        ))}
                    </datalist>
                    <button type="submit" className="btn-primary h-9 text-[13px]" disabled={!draft.trim()}>
                        View
                    </button>
                </form>
            </div>

            {!vendorId ? (
                <EmptyState title="Pick a vendor" hint="Choose a vendor with TDS in this period, or enter any vendor ID." />
            ) : profile.loading ? (
                <div className="p-5">
                    <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                </div>
            ) : profile.error || !profile.data ? (
                <EmptyState title="No TDS profile for this vendor" hint={profile.error ?? undefined} />
            ) : (
                <div className="pt-4">
                    <TdsProfileFacts profile={profile.data} />
                </div>
            )}
        </Card>
    );
}

const PROFILE_HIDDEN = new Set(['_id', '__v', 'premise_id', 'success']);

export function TdsProfileFacts({ profile }: { profile: VendorTdsProfile }) {
    // Some deployments wrap the profile in `data`.
    const source = (profile.data && typeof profile.data === 'object' ? profile.data : profile) as VendorTdsProfile;
    const entries = Object.entries(source).filter(([k, v]) => !PROFILE_HIDDEN.has(k) && (typeof v !== 'object' || v === null));
    if (!entries.length) return null;
    return (
        <div className="px-5 pb-4">
            <CardHeader title="Vendor TDS profile" className="mb-2" />
            <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-line p-4 text-[12px] sm:grid-cols-2 lg:grid-cols-4">
                {entries.map(([k, v]) => (
                    <div key={k}>
                        <dt className="text-muted">{humanise(k)}</dt>
                        <dd className="break-all font-medium text-ink">
                            <GenericValue name={k} value={v} />
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

/* ---------------------------------------------------------------- Shared */

function TableToolbar({ title, period, children }: { title: string; period: Period; children?: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <div>
                <h3 className="section-title">{title}</h3>
                <p className="text-[11px] text-muted">{periodLabel(period)}</p>
            </div>
            {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
    );
}

function HsnChip({ code }: { code: string }) {
    return <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[12px] text-slate-600">{code || '—'}</span>;
}

export function ErrorCard({ title, error }: { title: string; error: string | null }) {
    return (
        <Card>
            <EmptyState title={title} hint={error ?? undefined} />
        </Card>
    );
}
