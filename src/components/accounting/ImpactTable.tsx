import { formatMoney } from '@/lib/format';

export type ImpactRow = { account: string; type: 'Dr' | 'Cr'; amount: number };

export default function ImpactTable({ rows, currency, totals }: { rows: ImpactRow[]; currency: string; totals?: boolean }) {
    const dr = rows.filter((r) => r.type === 'Dr').reduce((s, r) => s + r.amount, 0);
    const cr = rows.filter((r) => r.type === 'Cr').reduce((s, r) => s + r.amount, 0);
    return (
        <table className="w-full text-[12px]">
            <thead className="text-muted">
                <tr>
                    <th className="py-1 text-left font-medium">Account</th>
                    <th className="py-1 text-left font-medium">Type</th>
                    <th className="py-1 text-right font-medium">Amount</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((r) => (
                    <tr key={r.account + r.type} className="border-t border-line">
                        <td className="py-1.5">{r.account}</td>
                        <td className="py-1.5">{r.type}</td>
                        <td className="py-1.5 text-right tabular-nums">{formatMoney(r.amount, currency)}</td>
                    </tr>
                ))}
                {totals && (
                    <tr className="border-t-2 border-line font-semibold">
                        <td className="py-1.5">Total</td>
                        <td className="py-1.5">{dr === cr ? 'Balanced' : 'Unbalanced'}</td>
                        <td className="py-1.5 text-right tabular-nums">
                            {formatMoney(dr, currency)} / {formatMoney(cr, currency)}
                        </td>
                    </tr>
                )}
            </tbody>
        </table>
    );
}
