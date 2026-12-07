'use client';

import clsx from 'clsx';
import { AlertTriangle, CalendarDays, CheckCircle2, Search, X } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui/Card';
import {
    PRESETS,
    TYPE_STYLE,
    formatINR,
    formatINRCompact,
    percentOf,
    presetPeriod,
    type AccountType,
    type AgingBucket,
    type Period,
    type PresetKey
} from '@/lib/accounting';
import { formatDate } from '@/lib/format';

export const TOOLTIP_STYLE = { borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 };

export function clampPct(pct: number) {
    return Math.min(100, Math.max(0, pct));
}

export function Legend({ color, label }: { color: string; label: string }) {
    return (
        <span className="flex min-w-0 items-center gap-1.5 text-muted">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />
            <span className="truncate">{label}</span>
        </span>
    );
}

export function SummaryTile({
    label,
    value,
    accent,
    extra,
    hint
}: {
    label: string;
    value: string;
    accent: string;
    extra?: React.ReactNode;
    hint?: string;
}) {
    return (
        <div className={clsx('card border-l-4 px-4 py-3.5', accent)}>
            <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-muted">{label}</p>
                {extra}
            </div>
            <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-ink">{value}</p>
            {hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}
        </div>
    );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
    return (
        <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
                className="input h-9 pl-9 text-[13px]"
                placeholder={placeholder}
                aria-label={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    );
}

export function ReportSkeleton({ compact = false }: { compact?: boolean }) {
    return (
        <div className="space-y-4">
            {!compact && <div className="h-[210px] animate-pulse rounded-2xl bg-slate-200" />}
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="h-[300px] animate-pulse rounded-xl bg-slate-200 lg:col-span-2" />
                <div className="h-[300px] animate-pulse rounded-xl bg-slate-200" />
            </div>
        </div>
    );
}

export function TypeBadge({ type }: { type: AccountType }) {
    return (
        <span
            className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
                TYPE_STYLE[type]?.pill ?? 'bg-slate-50 text-slate-600 ring-slate-200'
            )}
        >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_STYLE[type]?.color ?? '#94a3b8' }} />
            {type}
        </span>
    );
}

export function BalancedBadge({ balanced, dark = false }: { balanced: boolean; dark?: boolean }) {
    const Icon = balanced ? CheckCircle2 : AlertTriangle;
    return (
        <span
            className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                dark
                    ? balanced
                        ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/30'
                        : 'bg-rose-400/15 text-rose-300 ring-1 ring-inset ring-rose-400/30'
                    : balanced
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200'
            )}
        >
            <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
            {balanced ? 'Balanced' : 'Out of balance'}
        </span>
    );
}

export function PeriodPicker({
    period,
    preset,
    onChange
}: {
    period: Period;
    preset: PresetKey | 'custom';
    onChange: (period: Period, preset: PresetKey | 'custom') => void;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-line bg-white p-0.5 shadow-sm">
                {PRESETS.map((p) => (
                    <button
                        key={p.value}
                        type="button"
                        onClick={() => onChange(presetPeriod(p.value), p.value)}
                        className={clsx(
                            'rounded-md px-3 py-1.5 text-[12px] font-medium transition',
                            preset === p.value ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                        )}
                    >
                        {p.label}
                    </button>
                ))}
            </div>
            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 shadow-sm">
                <CalendarDays className="h-4 w-4 text-slate-400" />
                <input
                    type="date"
                    aria-label="Start date"
                    value={period.startDate}
                    max={period.endDate}
                    onChange={(e) => e.target.value && onChange({ ...period, startDate: e.target.value }, 'custom')}
                    className="bg-transparent text-[12px] text-slate-700 outline-none"
                />
                <span className="text-[12px] text-slate-400">to</span>
                <input
                    type="date"
                    aria-label="End date"
                    value={period.endDate}
                    min={period.startDate}
                    onChange={(e) => e.target.value && onChange({ ...period, endDate: e.target.value }, 'custom')}
                    className="bg-transparent text-[12px] text-slate-700 outline-none"
                />
            </div>
        </div>
    );
}

export function AsOfPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
        <div className="flex h-9 w-fit items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 shadow-sm">
            <CalendarDays className="h-4 w-4 text-slate-400" />
            <span className="text-[12px] text-slate-500">As of</span>
            <input
                type="date"
                aria-label="As of date"
                value={value}
                onChange={(e) => e.target.value && onChange(e.target.value)}
                className="bg-transparent text-[12px] text-slate-700 outline-none"
            />
        </div>
    );
}

export const AGING_BUCKETS: { key: AgingBucket; label: string; color: string; pill: string }[] = [
    { key: '0_to_30_days', label: '0–30 days', color: '#10b981', pill: 'bg-emerald-50 text-emerald-700' },
    { key: '31_to_60_days', label: '31–60 days', color: '#fbb12c', pill: 'bg-amber-50 text-amber-700' },
    { key: '61_to_90_days', label: '61–90 days', color: '#f97316', pill: 'bg-orange-50 text-orange-700' },
    { key: 'over_90_days', label: '90+ days', color: '#f43f5e', pill: 'bg-rose-50 text-rose-700' }
];

export function AgePill({ bucket, days }: { bucket: AgingBucket; days: number }) {
    const b = AGING_BUCKETS.find((x) => x.key === bucket) ?? AGING_BUCKETS[0];
    return (
        <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold', b.pill)}>
            {days} day{days === 1 ? '' : 's'}
        </span>
    );
}

export function AgingProfile({ buckets, total, className }: { buckets: Record<AgingBucket, number>; total: number; className?: string }) {
    return (
        <Card className={className}>
            <div className="mb-4 flex items-center justify-between">
                <h3 className="section-title">Ageing profile</h3>
                <span className="text-[11px] text-muted">By days since invoice</span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                {AGING_BUCKETS.map((b) => (
                    <div key={b.key} style={{ width: `${percentOf(buckets[b.key], total)}%`, background: b.color }} title={b.label} />
                ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {AGING_BUCKETS.map((b) => (
                    <div key={b.key} className="rounded-xl border border-line p-3.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                            <span className="h-2 w-2 rounded-full" style={{ background: b.color }} />
                            {b.label}
                        </div>
                        <p className="mt-1.5 text-lg font-semibold tracking-tight text-ink" title={formatINR(buckets[b.key])}>
                            {formatINRCompact(buckets[b.key])}
                        </p>
                        <p className="text-[11px] text-slate-400">{percentOf(buckets[b.key], total)}% of total</p>
                    </div>
                ))}
            </div>
        </Card>
    );
}

export type LedgerRow = {
    key: string;
    date: string;
    reference?: React.ReactNode;
    description: string;
    debit: number;
    credit: number;
    balance: number;
};

export function LedgerTable({
    rows,
    opening,
    emptyTitle,
    emptyHint
}: {
    rows: LedgerRow[];
    opening?: number;
    emptyTitle: string;
    emptyHint?: string;
}) {
    if (!rows.length && opening === undefined) return <EmptyState title={emptyTitle} hint={emptyHint} />;
    return (
        <div className="overflow-x-auto">
            <table className="w-full">
                <thead className="bg-slate-50/80">
                    <tr>
                        <th className="th">Date</th>
                        <th className="th">Reference</th>
                        <th className="th">Description</th>
                        <th className="th text-right">Debit</th>
                        <th className="th text-right">Credit</th>
                        <th className="th text-right">Balance</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-line">
                    {opening !== undefined && (
                        <tr className="bg-slate-50/60">
                            <td className="td text-muted" colSpan={5}>
                                Opening balance
                            </td>
                            <td className="td text-right font-semibold tabular-nums text-ink">{formatINR(opening)}</td>
                        </tr>
                    )}
                    {rows.map((r) => (
                        <tr key={r.key} className="hover:bg-slate-50/60">
                            <td className="td whitespace-nowrap text-muted">{formatDate(r.date)}</td>
                            <td className="td">{r.reference ?? <span className="text-slate-400">—</span>}</td>
                            <td className="td max-w-[420px] text-[12px] text-slate-600">{r.description}</td>
                            <td className="td text-right tabular-nums">{r.debit ? formatINR(r.debit) : <span className="text-slate-300">—</span>}</td>
                            <td className="td text-right tabular-nums">{r.credit ? formatINR(r.credit) : <span className="text-slate-300">—</span>}</td>
                            <td className={clsx('td text-right font-semibold tabular-nums', r.balance < 0 ? 'text-rose-600' : 'text-ink')}>
                                {formatINR(r.balance)}
                            </td>
                        </tr>
                    ))}
                    {!rows.length && (
                        <tr>
                            <td colSpan={6}>
                                <EmptyState title={emptyTitle} hint={emptyHint} />
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}

export function LinkButton({ children, onClick, mono = false }: { children: React.ReactNode; onClick: () => void; mono?: boolean }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={clsx('text-left font-medium text-brand-700 hover:underline', mono && 'font-mono text-[12px]')}
        >
            {children}
        </button>
    );
}

/** Invoice-level drill-down shared by the A/R and A/P invoice balance endpoints. */
export function BalanceDetail({
    title,
    subtitle,
    total,
    settled,
    settledLabel,
    outstanding,
    facts,
    loading,
    error,
    onClose
}: {
    title: string;
    subtitle?: string;
    total?: number;
    settled?: number;
    settledLabel: string;
    outstanding?: number;
    facts?: { label: string; value: React.ReactNode }[];
    loading: boolean;
    error: string | null;
    onClose: () => void;
}) {
    const pct = total ? percentOf(settled ?? 0, total) : 0;
    return (
        <Card>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Invoice balance</p>
                    <h3 className="mt-0.5 font-mono text-[14px] font-semibold text-ink">{title}</h3>
                    {subtitle && <p className="text-[12px] text-muted">{subtitle}</p>}
                </div>
                <button type="button" className="btn-ghost h-8 px-2" onClick={onClose} aria-label="Close invoice balance">
                    <X className="h-4 w-4" />
                </button>
            </div>
            {loading ? (
                <div className="mt-4 h-20 animate-pulse rounded-xl bg-slate-100" />
            ) : error ? (
                <EmptyState title="Could not load the invoice balance" hint={error} />
            ) : (
                <>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <SummaryTile label="Invoice amount" value={formatINR(total)} accent="border-l-slate-400" />
                        <SummaryTile label={settledLabel} value={formatINR(settled)} accent="border-l-emerald-500" hint={`${pct}% settled`} />
                        <SummaryTile
                            label="Outstanding"
                            value={formatINR(outstanding)}
                            accent={outstanding ? 'border-l-rose-500' : 'border-l-emerald-500'}
                            hint={outstanding ? undefined : 'Fully settled'}
                        />
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${clampPct(pct)}%` }} />
                    </div>
                    {!!facts?.length && (
                        <dl className="mt-4 grid gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2 lg:grid-cols-4">
                            {facts.map((f) => (
                                <div key={f.label}>
                                    <dt className="text-muted">{f.label}</dt>
                                    <dd className="break-all font-medium text-ink">{f.value || '—'}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </>
            )}
        </Card>
    );
}
