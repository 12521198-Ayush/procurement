'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { BadgePercent, CalendarClock, Hourglass } from 'lucide-react';
import { Card, CardHeader, EmptyState } from '@/components/ui/Card';
import {
    AgePill,
    AgingProfile,
    BalanceDetail,
    LedgerTable,
    LinkButton,
    ReportSkeleton,
    SearchBox,
    SummaryTile,
    clampPct
} from '@/components/accounting/AccountingUI';
import { ErrorCard, GenericValue, humanise } from '@/components/accounting/TaxReports';
import {
    dayLabel,
    formatINR,
    formatINRCompact,
    percentOf,
    useReport,
    type ApAging,
    type ApInvoiceBalance,
    type VendorStatement,
    type VendorTdsProfile
} from '@/lib/accounting';
import { formatDate } from '@/lib/format';

type InvoiceRef = { vendor_id: string; invoice_number: string };

export function PayablesAging({ asOfDate }: { asOfDate: string }) {
    const { data, loading, error } = useReport<ApAging>('ap-aging', undefined, { asOfDate });
    const [query, setQuery] = useState('');
    const [vendorId, setVendorId] = useState('');
    const [invoice, setInvoice] = useState<InvoiceRef | null>(null);

    const invoices = useMemo(() => {
        const q = query.trim().toLowerCase();
        return [...(data?.report.invoices ?? [])]
            .filter(
                (v) =>
                    !q ||
                    v.vendor_name.toLowerCase().includes(q) ||
                    v.vendor_id.toLowerCase().includes(q) ||
                    v.invoice_number.toLowerCase().includes(q)
            )
            .sort((a, b) => b.outstanding - a.outstanding);
    }, [data, query]);

    const vendorOptions = useMemo(() => {
        const map = new Map<string, string>();
        (data?.report.invoices ?? []).forEach((i) => map.set(i.vendor_id, i.vendor_name));
        return Array.from(map, ([value, label]) => ({ value, label }));
    }, [data]);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load payables ageing" error={error} />;

    const r = data.report;
    const total = r.total_outstanding;
    const overdue = r.buckets['31_to_60_days'] + r.buckets['61_to_90_days'] + r.buckets.over_90_days;

    return (
        <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
                <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-700 to-rose-900/90 p-5 text-white shadow-pop">
                    <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/5" />
                    <div className="flex items-center gap-2 text-[12px] text-slate-300">
                        <Hourglass className="h-4 w-4" />
                        Total owed to vendors
                    </div>
                    <p className="mt-3 text-[32px] font-semibold leading-tight tracking-tight">{formatINR(total)}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300">
                        <CalendarClock className="h-3.5 w-3.5" />
                        As of {dayLabel(r.as_of_date)}
                    </p>
                    <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-[12px]">
                        <div>
                            <p className="text-slate-400">Vendors / bills</p>
                            <p className="mt-0.5 text-lg font-semibold">
                                {vendorOptions.length} / {r.invoices.length}
                            </p>
                        </div>
                        <div>
                            <p className="text-slate-400">Past 30 days</p>
                            <p className={clsx('mt-0.5 text-lg font-semibold', overdue ? 'text-rose-300' : 'text-emerald-300')}>
                                {formatINRCompact(overdue)}
                            </p>
                        </div>
                    </div>
                </section>

                <AgingProfile buckets={r.buckets} total={total} className="lg:col-span-2" />
            </div>

            {invoice && <ApInvoiceBalanceCard invoice={invoice} onClose={() => setInvoice(null)} />}

            <Card padded={false} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                    <h3 className="section-title">Outstanding vendor bills</h3>
                    <SearchBox value={query} onChange={setQuery} placeholder="Search vendor or bill no." />
                </div>
                {invoices.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th">Vendor</th>
                                    <th className="th">Bill</th>
                                    <th className="th text-right">Invoiced</th>
                                    <th className="th text-right">Paid / adjusted</th>
                                    <th className="th">Settled</th>
                                    <th className="th text-right">Outstanding</th>
                                    <th className="th">Age</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {invoices.map((v) => {
                                    const paidPct = percentOf(v.paid_or_adjusted, v.invoiced);
                                    return (
                                        <tr key={`${v.vendor_id}-${v.invoice_number}`} className="hover:bg-slate-50/60">
                                            <td className="td">
                                                <div className="flex items-center gap-2.5">
                                                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy-900 text-[12px] font-semibold text-white">
                                                        {v.vendor_name.charAt(0).toUpperCase()}
                                                    </span>
                                                    <div>
                                                        <LinkButton onClick={() => setVendorId(v.vendor_id)}>{v.vendor_name}</LinkButton>
                                                        <p className="font-mono text-[11px] text-muted">{v.vendor_id}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="td">
                                                <LinkButton mono onClick={() => setInvoice({ vendor_id: v.vendor_id, invoice_number: v.invoice_number })}>
                                                    {v.invoice_number}
                                                </LinkButton>
                                                <p className="text-[11px] text-muted">{formatDate(v.last_invoice_date)}</p>
                                            </td>
                                            <td className="td text-right tabular-nums">{formatINR(v.invoiced)}</td>
                                            <td className="td text-right tabular-nums">{formatINR(v.paid_or_adjusted)}</td>
                                            <td className="td">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                                                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${clampPct(paidPct)}%` }} />
                                                    </div>
                                                    <span className="text-[11px] text-muted">{paidPct}%</span>
                                                </div>
                                            </td>
                                            <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(v.outstanding)}</td>
                                            <td className="td">
                                                <AgePill bucket={v.bucket} days={v.days_outstanding} />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState title={query ? 'No bills match your search' : 'Nothing owed to vendors'} hint="Unpaid vendor bills are aged here." />
                )}
            </Card>

            <VendorStatementCard
                vendorId={vendorId}
                onVendorChange={setVendorId}
                vendorOptions={vendorOptions}
                asOfDate={asOfDate}
                onInvoice={setInvoice}
            />
        </div>
    );
}

function ApInvoiceBalanceCard({ invoice, onClose }: { invoice: InvoiceRef; onClose: () => void }) {
    const { data, loading, error } = useReport<ApInvoiceBalance>('ap/invoice-balance', undefined, invoice);
    return (
        <BalanceDetail
            title={invoice.invoice_number}
            subtitle={`Vendor ${invoice.vendor_id}`}
            total={data?.invoice_amount}
            settled={data?.paid_amount}
            settledLabel="Paid"
            outstanding={data?.outstanding}
            facts={
                data
                    ? [
                          { label: 'Invoice date', value: formatDate(data.invoice_date) },
                          { label: 'Source', value: data.source_system },
                          { label: 'Transaction', value: <span className="font-mono text-[11px]">{data.transaction_id}</span> }
                      ]
                    : undefined
            }
            loading={loading}
            error={error}
            onClose={onClose}
        />
    );
}

function VendorStatementCard({
    vendorId,
    onVendorChange,
    vendorOptions,
    asOfDate,
    onInvoice
}: {
    vendorId: string;
    onVendorChange: (id: string) => void;
    vendorOptions: { value: string; label: string }[];
    asOfDate: string;
    onInvoice: (ref: InvoiceRef) => void;
}) {
    const [draft, setDraft] = useState(vendorId);
    const [prevVendorId, setPrevVendorId] = useState(vendorId);
    if (prevVendorId !== vendorId) {
        setPrevVendorId(vendorId);
        setDraft(vendorId);
    }

    const statement = useReport<VendorStatement>(vendorId ? 'ap/vendor-statement' : null, undefined, { vendor_id: vendorId, asOfDate });
    const profile = useReport<VendorTdsProfile>(vendorId ? 'vendor-tds-profile' : null, undefined, { vendor_id: vendorId });
    const s = statement.data;

    return (
        <Card padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <div>
                    <h3 className="section-title">Vendor statement</h3>
                    <p className="text-[11px] text-muted">Every bill, payment and adjustment posted to the vendor's payable account.</p>
                </div>
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        onVendorChange(draft.trim());
                    }}
                >
                    <input
                        className="input h-9 w-56 text-[13px]"
                        list="ap-vendor-options"
                        placeholder="Vendor ID"
                        aria-label="Vendor ID"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <datalist id="ap-vendor-options">
                        {vendorOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                                {o.label}
                            </option>
                        ))}
                    </datalist>
                    <button type="submit" className="btn-primary h-9 text-[13px]" disabled={!draft.trim()}>
                        View
                    </button>
                </form>
            </div>

            {!vendorId ? (
                <EmptyState title="Pick a vendor" hint="Click a vendor above or enter a vendor ID to see its statement and TDS profile." />
            ) : statement.loading ? (
                <div className="p-5">
                    <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                </div>
            ) : statement.error || !s ? (
                <EmptyState title="Could not load the vendor statement" hint={statement.error ?? undefined} />
            ) : (
                <>
                    <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
                        <SummaryTile label="Bills" value={formatINR(s.total_invoices)} accent="border-l-violet-500" hint={`${s.transaction_count} entries`} />
                        <SummaryTile label="Payments & adjustments" value={formatINR(s.total_payments_and_adjustments)} accent="border-l-emerald-500" />
                        <SummaryTile label="Closing payable" value={formatINR(s.closing_payable_balance)} accent="border-l-rose-500" hint={`As of ${dayLabel(s.as_of_date)}`} />
                        <TdsProfileTile loading={profile.loading} error={profile.error} profile={profile.data} />
                    </div>
                    {profile.data && <TdsProfileFacts profile={profile.data} />}
                    <LedgerTable
                        rows={s.transactions.map((t, i) => ({
                            key: `${t.transaction_id}-${i}`,
                            date: t.date,
                            reference: t.invoice_number ? (
                                <LinkButton mono onClick={() => onInvoice({ vendor_id: s.vendor_id, invoice_number: t.invoice_number! })}>
                                    {t.invoice_number}
                                </LinkButton>
                            ) : undefined,
                            description: t.description,
                            debit: t.debit,
                            credit: t.credit,
                            balance: t.payable_balance
                        }))}
                        emptyTitle="No entries for this vendor"
                        emptyHint="Check the vendor ID - it must match the ID used when the bill was posted."
                    />
                </>
            )}
        </Card>
    );
}

function TdsProfileTile({ loading, error, profile }: { loading: boolean; error: string | null; profile: VendorTdsProfile | null }) {
    const section = profile && (profile.section_code ?? profile.tds_section ?? profile.default_section);
    const rate = profile && (profile.rate ?? profile.tds_rate);
    return (
        <div className="card border-l-4 border-l-amber-400 px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
                <BadgePercent className="h-3.5 w-3.5" />
                TDS profile
            </p>
            {loading ? (
                <div className="mt-2 h-6 w-24 animate-pulse rounded bg-slate-100" />
            ) : profile ? (
                <>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-ink">{section ? String(section) : 'Configured'}</p>
                    {rate != null && <p className="mt-0.5 text-[11px] text-slate-400">{String(rate)}% rate</p>}
                </>
            ) : (
                <>
                    <p className="mt-1 text-[13px] font-semibold text-slate-500">Not set up</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{error}</p>
                </>
            )}
        </div>
    );
}

const PROFILE_HIDDEN = new Set(['_id', '__v', 'premise_id', 'success']);

function TdsProfileFacts({ profile }: { profile: VendorTdsProfile }) {
    const entries = Object.entries(profile).filter(([k, v]) => !PROFILE_HIDDEN.has(k) && (typeof v !== 'object' || v === null));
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
