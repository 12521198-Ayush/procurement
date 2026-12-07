'use client';

import { Card, EmptyState } from '@/components/ui/Card';
import { LedgerTable, ReportSkeleton, SummaryTile, TypeBadge } from '@/components/accounting/AccountingUI';
import { ErrorCard } from '@/components/accounting/TaxReports';
import { formatINR, periodLabel, useReport, type ChartOfAccounts, type GeneralLedger, type Period } from '@/lib/accounting';

export function GeneralLedgerView({
    period,
    coa,
    accountId: selected,
    onAccountChange
}: {
    period: Period;
    coa: ChartOfAccounts | null;
    accountId: string;
    onAccountChange: (id: string) => void;
}) {
    const accounts = coa?.accounts ?? [];
    const accountId = selected || accounts[0]?.account_id || '';

    const { data, loading, error } = useReport<GeneralLedger>(accountId ? 'general-ledger' : null, period, { account_id: accountId });

    return (
        <div className="space-y-4">
            <Card padded={false} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                    <div>
                        <h3 className="section-title">General ledger</h3>
                        <p className="text-[11px] text-muted">{periodLabel(period)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        {data?.account && <TypeBadge type={data.account.account_type} />}
                        <select
                            className="input h-9 w-72 text-[13px]"
                            aria-label="Ledger account"
                            value={accountId}
                            onChange={(e) => onAccountChange(e.target.value)}
                            disabled={!accounts.length}
                        >
                            {accounts.map((a) => (
                                <option key={a.account_id} value={a.account_id}>
                                    {a.account_id} · {a.account_name}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {!accountId ? (
                    <EmptyState title="Loading the chart of accounts…" />
                ) : loading ? (
                    <div className="p-5">
                        <ReportSkeleton compact />
                    </div>
                ) : error || !data ? (
                    <ErrorCard title="Could not load the ledger" error={error} />
                ) : (
                    <>
                        <div className="grid gap-3 p-5 sm:grid-cols-3">
                            <SummaryTile label="Opening balance" value={formatINR(data.opening_balance)} accent="border-l-slate-400" />
                            <SummaryTile
                                label="Movement in period"
                                value={formatINR(data.period_movement)}
                                accent="border-l-brand-500"
                                hint={`${data.transactions.length} entr${data.transactions.length === 1 ? 'y' : 'ies'}`}
                            />
                            <SummaryTile
                                label="Closing balance"
                                value={formatINR(data.closing_balance)}
                                accent="border-l-violet-500"
                                hint={data.account?.normal_balance ? `Normal balance: ${data.account.normal_balance.toLowerCase()}` : undefined}
                            />
                        </div>
                        <LedgerTable
                            opening={data.opening_balance}
                            rows={data.transactions.map((t, i) => ({
                                key: `${t.transaction_id}-${i}`,
                                date: t.transaction_date,
                                reference: <span className="font-mono text-[11px] text-slate-600">{t.transaction_id}</span>,
                                description: t.line_description || t.description,
                                debit: t.entry_type === 'DEBIT' ? t.amount : 0,
                                credit: t.entry_type === 'CREDIT' ? t.amount : 0,
                                balance: t.running_balance
                            }))}
                            emptyTitle="No postings to this account in the period"
                        />
                        {data.note && <p className="border-t border-line px-5 py-3 text-[11px] text-muted">{data.note}</p>}
                    </>
                )}
            </Card>
        </div>
    );
}
