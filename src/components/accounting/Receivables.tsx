'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CalendarClock, HandCoins } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui/Card';
import {
    AgePill,
    AgingProfile,
    BalanceDetail,
    LedgerTable,
    LinkButton,
    ReportSkeleton,
    SearchBox,
    SummaryTile
} from '@/components/accounting/AccountingUI';
import { ErrorCard } from '@/components/accounting/TaxReports';
import {
    dayLabel,
    formatINR,
    formatINRCompact,
    useReport,
    type ArAging,
    type ArInvoiceBalance,
    type ResidentStatement
} from '@/lib/accounting';
import { formatDate } from '@/lib/format';

const AR_CONTROL_ACCOUNT = '1200';
const PAGE = 50;

function displayResidentId(id: string) {
    return /^00091\d{10}$/.test(id) ? id.slice(5) : id;
}

function resolveResidentId(input: string, residents: string[]) {
    const value = input.trim();
    if (residents.includes(value)) return value;

    if (/^\d{10}$/.test(value)) return `00091${value}`;
    if (/^\+?91\d{10}$/.test(value)) return `000${value.replace(/^\+/, '')}`;
    return value;
}

type ResidentRow = {
    resident_id: string;
    unit_id: string | null;
    bills: number;
    outstanding: number;
    advance: number;
    oldest_days: number;
};

function byResident(data: ArAging): ResidentRow[] {
    const map = new Map<string, ResidentRow>();
    const row = (id: string) => {
        let r = map.get(id);
        if (!r) {
            r = { resident_id: id, unit_id: null, bills: 0, outstanding: 0, advance: 0, oldest_days: 0 };
            map.set(id, r);
        }
        return r;
    };
    data.invoices.forEach((i) => {
        const r = row(i.customer_id);
        r.bills += 1;
        r.outstanding += i.outstanding;
        r.oldest_days = Math.max(r.oldest_days, i.days_outstanding);
    });
    (data.unapplied_customer_credits ?? []).forEach((c) => {
        const r = row(c.resident_id);
        r.advance += c.unapplied_credit || 0;
        r.unit_id = r.unit_id || c.unit_id || null;
    });
    return Array.from(map.values());
}

export function ReceivablesAging({ asOfDate }: { asOfDate: string }) {
    const { data, loading, error } = useReport<ArAging>('ar-aging', undefined, { asOfDate, ar_account_id: AR_CONTROL_ACCOUNT });
    const [query, setQuery] = useState('');
    const [view, setView] = useState<'residents' | 'bills'>('residents');
    const [shown, setShown] = useState(PAGE);
    const [picked, setPicked] = useState('');
    const [invoiceId, setInvoiceId] = useState<string | null>(null);
    const detailRef = useRef<HTMLDivElement>(null);

    const scrollToDetail = () => requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    const pickResident = (id: string) => {
        setPicked(id);
        scrollToDetail();
    };
    const pickInvoice = (id: string) => {
        setInvoiceId(id);
        scrollToDetail();
    };

    const q = query.trim().toLowerCase();

    const invoices = useMemo(
        () =>
            [...(data?.invoices ?? [])]
                .filter((i) => !q || i.invoice_number.toLowerCase().includes(q) || i.customer_id.toLowerCase().includes(q))
                .sort((a, b) => b.outstanding - a.outstanding),
        [data, q]
    );

    const allResidents = useMemo(() => (data ? byResident(data) : []), [data]);
    const residentRows = useMemo(
        () =>
            allResidents
                .filter((r) => !q || r.resident_id.toLowerCase().includes(q) || (r.unit_id ?? '').toLowerCase().includes(q))
                .sort((a, b) => b.outstanding - b.advance - (a.outstanding - a.advance)),
        [allResidents, q]
    );
    const residents = useMemo(() => allResidents.map((r) => r.resident_id), [allResidents]);
    // Open the statement of the resident owing the most, so the tab never starts blank.
    const topResident = useMemo(
        () => allResidents.reduce<ResidentRow | null>((top, r) => (!top || r.outstanding - r.advance > top.outstanding - top.advance ? r : top), null)?.resident_id ?? '',
        [allResidents]
    );
    const residentId = picked || topResident;

    useEffect(() => setShown(PAGE), [q, view, data]);
    useEffect(() => {
        setPicked('');
        setInvoiceId(null);
    }, [data]);

    if (loading) return <ReportSkeleton compact />;
    if (error || !data) return <ErrorCard title="Could not load receivables ageing" error={error} />;

    const b = data.buckets;
    const overdue = b['31_to_60_days'] + b['61_to_90_days'] + b.over_90_days;

    return (
        <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
                <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-900 via-navy-700 to-emerald-900/90 p-5 text-white shadow-pop">
                    <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/5" />
                    <div className="flex items-center gap-2 text-[12px] text-slate-300">
                        <HandCoins className="h-4 w-4" />
                        Net due from residents
                    </div>
                    <p className="mt-3 text-[32px] font-semibold leading-tight tracking-tight">{formatINR(data.net_customer_receivable)}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300">
                        <CalendarClock className="h-3.5 w-3.5" />
                        As of {dayLabel(data.as_of_date)} · A/c {data.ar_account_id}
                    </p>
                    <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/15 pt-4 text-[12px]">
                        <div>
                            <p className="text-slate-400">Residents</p>
                            <p className="mt-0.5 text-lg font-semibold">{allResidents.length}</p>
                        </div>
                        <div>
                            <p className="text-slate-400">Open bills</p>
                            <p className="mt-0.5 text-lg font-semibold">{data.invoices.length}</p>
                        </div>
                        <div>
                            <p className="text-slate-400">Advances</p>
                            <p className="mt-0.5 text-lg font-semibold">{formatINRCompact(data.total_unapplied_credits)}</p>
                        </div>
                    </div>
                    <p className="mt-3 text-[11px] text-slate-300">
                        {formatINRCompact(overdue)} of bills are past 30 days
                    </p>
                </section>

                <AgingProfile buckets={b} total={data.gross_invoice_outstanding} className="lg:col-span-2" />
            </div>

            <div ref={detailRef} className="scroll-mt-4 space-y-4">
                {invoiceId && <ArInvoiceBalanceCard invoiceId={invoiceId} onClose={() => setInvoiceId(null)} />}
                <ResidentStatementCard
                    residentId={residentId}
                    onResidentChange={pickResident}
                    residents={residents}
                    asOfDate={asOfDate}
                    onInvoice={pickInvoice}
                />
            </div>

            <Card padded={false} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                    <div className="flex rounded-lg border border-line bg-white p-0.5">
                        {(
                            [
                                { value: 'residents', label: `By resident (${allResidents.length})` },
                                { value: 'bills', label: `By bill (${data.invoices.length})` }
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
                    <SearchBox
                        value={query}
                        onChange={setQuery}
                        placeholder={view === 'residents' ? 'Search resident or unit' : 'Search bill no. or resident'}
                    />
                </div>

                {view === 'residents' ? (
                    residentRows.length ? (
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-slate-50/80">
                                    <tr>
                                        <th className="th">Resident</th>
                                        <th className="th">Unit</th>
                                        <th className="th text-right">Open bills</th>
                                        <th className="th text-right">Outstanding</th>
                                        <th className="th text-right">Advance</th>
                                        <th className="th text-right">Net due</th>
                                        <th className="th text-right">Oldest bill</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {residentRows.slice(0, shown).map((r) => {
                                        const net = r.outstanding - r.advance;
                                        return (
                                            <tr
                                                key={r.resident_id}
                                                className={clsx('cursor-pointer hover:bg-slate-50/60', r.resident_id === residentId && 'bg-brand-50/50')}
                                                onClick={() => pickResident(r.resident_id)}
                                            >
                                                <td className="td">
                                                    <LinkButton mono onClick={() => pickResident(r.resident_id)}>
                                                        {r.resident_id}
                                                    </LinkButton>
                                                </td>
                                                <td className="td font-mono text-[12px] text-muted">{r.unit_id || '—'}</td>
                                                <td className="td text-right tabular-nums">{r.bills}</td>
                                                <td className="td text-right tabular-nums">{r.outstanding ? formatINR(r.outstanding) : '—'}</td>
                                                <td className="td text-right tabular-nums text-emerald-700">{r.advance ? formatINR(r.advance) : '—'}</td>
                                                <td className={clsx('td text-right font-semibold tabular-nums', net > 0 ? 'text-ink' : 'text-emerald-700')}>
                                                    {net < 0 ? `${formatINR(-net)} Cr` : formatINR(net)}
                                                </td>
                                                <td className="td text-right text-muted">{r.bills ? `${r.oldest_days} days` : '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <EmptyState title={query ? 'No residents match your search' : 'No resident balances'} />
                    )
                ) : invoices.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-slate-50/80">
                                <tr>
                                    <th className="th">Bill</th>
                                    <th className="th">Resident</th>
                                    <th className="th">Bill date</th>
                                    <th className="th text-right">Outstanding</th>
                                    <th className="th">Age</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {invoices.slice(0, shown).map((i) => (
                                    <tr key={i.invoice_number} className="hover:bg-slate-50/60">
                                        <td className="td">
                                            <LinkButton mono onClick={() => pickInvoice(i.invoice_number)}>
                                                {i.invoice_number}
                                            </LinkButton>
                                        </td>
                                        <td className="td">
                                            <LinkButton mono onClick={() => pickResident(i.customer_id)}>
                                                {i.customer_id}
                                            </LinkButton>
                                        </td>
                                        <td className="td text-muted">{formatDate(i.invoice_date)}</td>
                                        <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(i.outstanding)}</td>
                                        <td className="td">
                                            <AgePill bucket={i.bucket} days={i.days_outstanding} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState title={query ? 'No bills match your search' : 'Nothing due from residents'} hint="Unpaid maintenance and other resident bills are aged here." />
                )}
                {(view === 'residents' ? residentRows.length : invoices.length) > shown && (
                    <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[12px] text-muted">
                        <span>
                            Showing {shown} of {view === 'residents' ? residentRows.length : invoices.length}
                        </span>
                        <button type="button" className="btn-ghost h-8 text-[12px]" onClick={() => setShown((n) => n + PAGE * 2)}>
                            Show more
                        </button>
                    </div>
                )}
                {data.note && <p className="border-t border-line px-5 py-3 text-[11px] text-muted">{data.note}</p>}
            </Card>
        </div>
    );
}

function ArInvoiceBalanceCard({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
    const { data, loading, error } = useReport<ArInvoiceBalance>('ar/invoice-balance', undefined, { invoice_reference_id: invoiceId });
    return (
        <BalanceDetail
            title={invoiceId}
            subtitle={data ? `Resident ${data.resident_id}${data.unit_id ? ` · Unit ${data.unit_id}` : ''}` : undefined}
            total={data?.invoice_amount}
            settled={data?.credits_applied}
            settledLabel="Receipts applied"
            outstanding={data?.outstanding}
            facts={
                data
                    ? [
                          { label: 'Bill date', value: formatDate(data.invoice_date) },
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

function ResidentStatementCard({
    residentId,
    onResidentChange,
    residents,
    asOfDate,
    onInvoice
}: {
    residentId: string;
    onResidentChange: (id: string) => void;
    residents: string[];
    asOfDate: string;
    onInvoice: (invoiceId: string) => void;
}) {
    const [draft, setDraft] = useState(displayResidentId(residentId));
    const [prevResidentId, setPrevResidentId] = useState(residentId);
    if (prevResidentId !== residentId) {
        setPrevResidentId(residentId);
        setDraft(displayResidentId(residentId));
    }

    const { data: s, loading, error } = useReport<ResidentStatement>(residentId ? 'ar/resident-statement' : null, undefined, {
        resident_id: residentId,
        asOfDate
    });

    return (
        <Card padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                <div>
                    <h3 className="section-title">Resident statement</h3>
                    <p className="text-[11px] text-muted">Bills, receipts and credits on the resident&apos;s receivable account.</p>
                </div>
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        onResidentChange(resolveResidentId(draft, residents));
                    }}
                >
                    <input
                        className="input h-9 w-56 text-[13px]"
                        list="ar-resident-options"
                        placeholder="Resident ID"
                        aria-label="Resident ID"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <datalist id="ar-resident-options">
                        {residents.map((r) => (
                            <option key={r} value={displayResidentId(r)} />
                        ))}
                    </datalist>
                    <button type="submit" className="btn-primary h-9 text-[13px]" disabled={!draft.trim()}>
                        View
                    </button>
                </form>
            </div>

            {!residentId ? (
                <EmptyState title="Pick a resident" hint="Click a resident above or enter a resident ID to see their statement." />
            ) : loading ? (
                <div className="p-5">
                    <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                </div>
            ) : error || !s ? (
                <EmptyState title="Could not load the resident statement" hint={error ?? undefined} />
            ) : (
                <>
                    <div className="grid gap-3 p-5 sm:grid-cols-3">
                        <SummaryTile label="Billed (Dr)" value={formatINR(s.total_debits)} accent="border-l-brand-500" hint={`${s.transaction_count} entries`} />
                        <SummaryTile label="Received / credited (Cr)" value={formatINR(s.total_credits)} accent="border-l-emerald-500" />
                        <SummaryTile
                            label={s.closing_receivable_balance < 0 ? 'Resident credit' : 'Closing receivable'}
                            value={formatINR(Math.abs(s.closing_receivable_balance))}
                            accent={s.closing_receivable_balance > 0 ? 'border-l-rose-500' : 'border-l-emerald-500'}
                            hint={`As of ${dayLabel(s.as_of_date)}`}
                        />
                    </div>
                    <LedgerTable
                        rows={s.transactions.map((t, i) => ({
                            key: `${t.transaction_id}-${i}`,
                            date: t.date,
                            reference: t.invoice_reference_id ? (
                                <div>
                                    <LinkButton mono onClick={() => onInvoice(t.invoice_reference_id!)}>
                                        {t.invoice_reference_id}
                                    </LinkButton>
                                    {t.unit_id && <p className="text-[11px] text-muted">Unit {t.unit_id}</p>}
                                </div>
                            ) : (
                                <span className="font-mono text-[11px] text-slate-600">{t.reference_id}</span>
                            ),
                            description: t.description,
                            debit: t.debit,
                            credit: t.credit,
                            balance: t.balance
                        }))}
                        emptyTitle="No entries for this resident"
                        emptyHint="Check the resident ID - it must match the ID used when the bill was posted."
                    />
                    {s.note && <p className="border-t border-line px-5 py-3 text-[11px] text-muted">{s.note}</p>}
                </>
            )}
        </Card>
    );
}
