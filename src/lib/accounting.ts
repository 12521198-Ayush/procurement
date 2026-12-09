'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { post } from './api';

const BASE_URL = (process.env.NEXT_PUBLIC_ACCOUNTING_API_BASE_URL || 'https://www.servizing.com/api/reports').replace(/\/$/, '');

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';

export type Period = { startDate: string; endDate: string };

export type TaxSplit = { cgst: number; sgst: number; igst: number; total: number };

export type Gstr1 = {
    period: Period;
    total_invoices: number;
    data: {
        invoice_number: string;
        customer_gstin: string;
        hsn_sac_code: string;
        invoice_date: string;
        taxable_value: number | null;
        total_cgst: number;
        total_sgst: number;
        total_igst: number;
        total_invoice_value: number;
    }[];
};

export type Gstr2b = {
    period: Period;
    total_invoices: number;
    data: {
        invoice_number: string;
        gstin_of_supplier: string;
        supplier_name?: string | null;
        vendor_name?: string | null;
        vendor_id?: string | null;
        taxable_value: number | null;
        total_cgst: number;
        total_sgst: number;
        total_igst: number;
        total_tax: number;
    }[];
};

export type Gstr3b = {
    period: Period;
    data: { output_tax: TaxSplit; input_tax_credit: TaxSplit; net_tax_payable: TaxSplit };
};

export type TdsReport = {
    period: Period;
    data: { vendor_pan_or_gstin: string | null; vendor_gstin?: string | null; vendor_id?: string | null; vendor_name?: string | null; supplier_name?: string | null; invoice_count: number; total_tds_deducted: number }[];
};

export type AgingBucket = '0_to_30_days' | '31_to_60_days' | '61_to_90_days' | 'over_90_days';

export type ApAging = {
    premise_id: string;
    report: {
        as_of_date: string;
        total_outstanding: number;
        buckets: Record<AgingBucket, number>;
        invoices: {
            vendor_id: string;
            vendor_name: string;
            invoice_number: string;
            last_invoice_date: string;
            invoiced: number;
            paid_or_adjusted: number;
            outstanding: number;
            days_outstanding: number;
            bucket: AgingBucket;
        }[];
    };
    note?: string;
};

export type ArAging = {
    premise_id: string;
    as_of_date: string;
    ar_account_id: string;
    total_outstanding: number;
    gross_invoice_outstanding: number;
    total_unapplied_credits: number;
    net_customer_receivable: number;
    buckets: Record<AgingBucket, number>;
    invoices: {
        invoice_date: string;
        customer_id: string;
        invoice_number: string;
        outstanding: number;
        days_outstanding: number;
        bucket: AgingBucket;
    }[];
    unapplied_customer_credits: { unapplied_credit: number; resident_id: string; unit_id: string | null }[];
    note?: string;
};

export type ResidentStatement = {
    premise_id: string;
    resident_id: string;
    as_of_date: string;
    total_debits: number;
    total_credits: number;
    closing_receivable_balance: number;
    transaction_count: number;
    transactions: {
        date: string;
        transaction_id: string;
        source_system: string;
        description: string;
        document_type: string;
        reference_id: string;
        invoice_reference_id: string | null;
        unit_id: string | null;
        debit: number;
        credit: number;
        balance: number;
    }[];
    note?: string;
};

export type ArInvoiceBalance = {
    invoice_reference_id: string;
    resident_id: string;
    unit_id: string;
    invoice_amount: number;
    credits_applied: number;
    outstanding: number;
    transaction_id: string;
    invoice_date: string;
    source_system: string;
};

export type VendorStatement = {
    premise_id: string;
    vendor_id: string;
    as_of_date: string;
    total_invoices: number;
    total_payments_and_adjustments: number;
    closing_payable_balance: number;
    transaction_count: number;
    transactions: {
        date: string;
        transaction_id: string;
        source_system: string;
        invoice_number: string | null;
        description: string;
        debit: number;
        credit: number;
        payable_balance: number;
    }[];
};

export type ApInvoiceBalance = {
    vendor_id: string;
    invoice_number: string;
    invoice_date: string;
    source_system: string;
    invoice_amount: number;
    paid_amount: number;
    outstanding: number;
    transaction_id: string;
};

export type GeneralLedger = {
    account_id: string;
    account: { account_id: string; account_name: string; account_type: AccountType; normal_balance?: string } | null;
    period: Period & { account_id: string };
    opening_balance: number;
    closing_balance: number;
    period_movement: number;
    transactions: {
        transaction_id: string;
        transaction_date: string;
        source_system: string;
        description: string;
        line_description?: string;
        entry_type: 'DEBIT' | 'CREDIT';
        amount: number;
        running_balance: number;
    }[];
    note?: string;
};

type TdsTotals = { total_deducted: number; total_deposited: number; outstanding_deposit: number; transaction_count: number };

export type TdsRegister = {
    filters: { startDate?: string; endDate?: string; status?: string };
    summary: TdsTotals;
    vendor_summary: (TdsTotals & { vendor_id: string; vendor_name: string; vendor_pan: string })[];
    section_summary: (TdsTotals & { section_code: string })[];
    transactions: {
        transaction_id: string;
        vendor_id: string;
        vendor_name: string;
        vendor_pan: string;
        invoice_number: string;
        section_code: string;
        taxable_base: number;
        rate: number;
        amount: number;
        deduction_date: string;
        status: string;
        financial_year: string;
    }[];
};

// The vendor TDS profile shape is not published yet, so it is rendered generically.
export type VendorTdsProfile = Record<string, unknown>;

export type VendorInvoiceInput = {
    vendor_id: string;
    vendor_name: string;
    vendor_gstin: string;
    premise_gst: string;
    invoice_number: string;
    invoice_date: string;
    hsn_sac_code: string;
    base_amount: number;
    expense_account_id: string;
};

export type StatementLine = {
    account_id: string;
    account_name: string;
    account_type: AccountType;
    balance: number;
};

export type TrialBalance = {
    as_of_date: string;
    is_balanced: boolean;
    grand_total_debits: number;
    grand_total_credits: number;
    accounts: {
        account_id: string;
        account_name: string;
        account_type: AccountType;
        total_debit: number;
        total_credit: number;
        net_balance: number;
    }[];
};

export type ProfitAndLoss = {
    period: Period;
    net_income: number;
    summary: { total_revenue: number; total_expenses: number };
    details: { revenue: StatementLine[]; expenses: StatementLine[] };
};

export type BalanceSheet = {
    as_of_date: string;
    is_balanced: boolean;
    summary: {
        total_assets: number;
        total_liabilities: number;
        total_equity: number;
        accumulated_earnings: number;
        total_liabilities_and_equity: number;
    };
    details: { assets: StatementLine[]; liabilities: StatementLine[]; equity: StatementLine[] };
};

export type ChartOfAccounts = {
    count: number;
    accounts: {
        _id: string;
        account_id: string;
        account_name: string;
        account_type: AccountType;
        account_subtype?: string;
        financial_statement: string;
    }[];
};

export const ACCOUNT_TYPES: AccountType[] = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];

export const TYPE_STYLE: Record<AccountType, { color: string; pill: string }> = {
    Asset: { color: '#34a4f6', pill: 'bg-brand-50 text-brand-700 ring-brand-200' },
    Liability: { color: '#f43f5e', pill: 'bg-rose-50 text-rose-700 ring-rose-200' },
    Equity: { color: '#8b5cf6', pill: 'bg-violet-50 text-violet-700 ring-violet-200' },
    Revenue: { color: '#10b981', pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    Expense: { color: '#fbb12c', pill: 'bg-amber-50 text-amber-700 ring-amber-200' }
};

async function readError(res: Response) {
    const body = await res.json().catch(() => null);
    const message = body?.error?.message || body?.error || body?.message;
    return new Error(typeof message === 'string' ? message : `The accounts service answered ${res.status}. Please try again.`);
}

// Plain fetch on purpose: the procurement bearer token must not travel to another origin.
async function fetchReport<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
    const res = await fetch(`${BASE_URL}/${path}?${new URLSearchParams(params).toString()}`, {
        headers: { Accept: 'application/json' },
        signal
    });
    if (!res.ok) throw await readError(res);
    return res.json();
}

/**
 * Every report is scoped to the society selected in the top bar.
 * Pass `path: null` to hold off until the caller has the other required parameters.
 */
export function useReport<T>(path: string | null, period?: Period, extra?: Record<string, string>) {
    const { activePremiseId } = useAuth();
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(path !== null);
    const [error, setError] = useState<string | null>(null);
    const [nonce, setNonce] = useState(0);

    const start = period?.startDate;
    const end = period?.endDate;
    const extraKey = extra ? JSON.stringify(extra) : '';

    useEffect(() => {
        if (path === null) {
            setData(null);
            setLoading(false);
            setError(null);
            return;
        }
        if (!activePremiseId) {
            setData(null);
            setLoading(false);
            setError('Select a society to view its accounts.');
            return;
        }

        const controller = new AbortController();
        const params: Record<string, string> = { premise_id: activePremiseId };
        if (start && end) Object.assign(params, { startDate: start, endDate: end });
        if (extraKey) Object.assign(params, JSON.parse(extraKey));

        setLoading(true);
        setError(null);
        fetchReport<T>(path, params, controller.signal)
            .then(setData)
            .catch((err) => {
                if (controller.signal.aborted) return;
                setError(err?.message || 'Could not reach the accounts service.');
                setData(null);
            })
            .finally(() => !controller.signal.aborted && setLoading(false));

        return () => controller.abort();
    }, [path, start, end, extraKey, nonce, activePremiseId]);

    return { data, loading, error, reload: () => setNonce((n) => n + 1) };
}

export async function recordVendorInvoice(premiseId: string, input: VendorInvoiceInput) {
    return postAccounts('invoice', { premise_id: premiseId, ...input });
}

async function postAccounts(path: string, body: Record<string, unknown>) {
    const res = await fetch(`${BASE_URL}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) throw await readError(res);
    const data = await res.json().catch(() => ({}));
    if (data?.success === false) throw new Error(data.error || 'The accounts service rejected the request.');
    return data;
}

export const TDS_SECTIONS = [
    { value: '194C', label: '194C · Contractors', rate: 2 },
    { value: '194J', label: '194J · Professional / technical fees', rate: 10 },
    { value: '194I', label: '194I · Rent', rate: 10 },
    { value: '194H', label: '194H · Commission / brokerage', rate: 2 },
    { value: '194Q', label: '194Q · Purchase of goods', rate: 0.1 }
];

export type VendorTdsProfileInput = {
    vendor_id: string;
    vendor_name: string;
    vendor_pan: string;
    tds_applicable: boolean;
    tds_section: string | null;
    tds_rate: number;
    effective_from: string;
};

export async function saveVendorTdsProfile(premiseId: string, input: VendorTdsProfileInput) {
    const res = await fetch(`${BASE_URL}/vendor-tds-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
            premise_id: premiseId,
            ...input,
            deduction_basis: 'TAXABLE_AMOUNT',
            deduction_trigger: 'INVOICE_BOOKING',
            effective_to: null,
            is_active: true
        })
    });
    const saved = await persistTdsResponse(premiseId, input.vendor_id, 'post', res);
    if (!res.ok) throw await readError(res);
    if (saved.response?.success === false) throw new Error(saved.response.error || 'The accounts service rejected the request.');
    return saved.response;
}

/** Bank account the society pays vendors from in the shared chart of accounts. */
export const AP_BANK_ACCOUNT_ID = '1001';

export type ApPaymentInput = {
    vendor_id: string;
    invoice_number: string;
    amount: number;
    payment_date: string;
    payment_reference: string;
    bank_account_id?: string;
};

export async function recordApPayment(premiseId: string, input: ApPaymentInput) {
    return postAccounts('ap-payment', { premise_id: premiseId, bank_account_id: AP_BANK_ACCOUNT_ID, ...input });
}

export type TdsTerms = { section: string; rate: number } | null;

type SavedTdsResponse = { response_id: string; status: number; response: any };

async function persistTdsResponse(premiseId: string, vendorId: string, source: 'get' | 'post', res: Response): Promise<SavedTdsResponse> {
    const text = await res.clone().text();
    let response: unknown = null;
    if (text) {
        try { response = JSON.parse(text); } catch { response = text; }
    }
    try {
        return await post<SavedTdsResponse>('/procurement/vendors/tds-response', {
            premise_id: premiseId, vendor_id: vendorId, source, status: res.status, response
        });
    } catch (err: any) {
        throw new Error(`The accounts service answered ${res.status}, but its TDS response could not be saved in procurement. Check accounts before retrying: ${err?.message || 'storage unavailable'}`);
    }
}

export type TdsDepositInput = {
    bank_account_id: string;
    deposit_reference: string;
    challan_number: string;
    bsr_code: string;
    deposit_date: string;
    amount: number;
    tds_transaction_ids: string[];
};

/** Records a TDS challan paid to the government and marks the listed deductions deposited. */
export async function recordTdsDeposit(premiseId: string, input: TdsDepositInput) {
    return postAccounts('tds-deposit', { premise_id: premiseId, ...input });
}

export async function getVendorTdsProfile(premiseId: string, vendorId: string, bookingDate = toISODate(new Date())) {
    const res = await fetch(`${BASE_URL}/vendor-tds-profile?${new URLSearchParams({ premise_id: premiseId, vendor_id: vendorId })}`, {
        headers: { Accept: 'application/json' }
    });
    const saved = await persistTdsResponse(premiseId, vendorId, 'get', res);
    if (res.status === 404 && saved.response?.success === false && saved.response?.error === 'Vendor TDS profile not found.') {
        return { terms: null as TdsTerms, responseId: saved.response_id, status: saved.status };
    }
    if (!res.ok) throw await readError(res);
    const body = saved.response;
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.success === false) throw new Error('Invalid vendor TDS profile response from accounts.');
    const profile = body?.tds_profile ?? body?.profile ?? body?.data ?? body;
    if (!profile || typeof profile !== 'object' || Array.isArray(profile) || typeof profile.tds_applicable !== 'boolean' ||
        (profile.is_active !== undefined && typeof profile.is_active !== 'boolean')) throw new Error('Incomplete vendor TDS profile from accounts.');
    if ((profile.premise_id && profile.premise_id !== premiseId) || (profile.vendor_id && profile.vendor_id !== vendorId)) throw new Error('TDS profile belongs to another vendor or society.');
    const result = { terms: null as TdsTerms, responseId: saved.response_id, status: saved.status };
    if (!profile.tds_applicable || profile.is_active === false) return result;
    const start = profile.effective_from ? String(profile.effective_from).slice(0, 10) : null;
    const end = profile.effective_to ? String(profile.effective_to).slice(0, 10) : null;
    const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    if (!validDate(bookingDate) || (start && !validDate(start)) || (end && !validDate(end)) || (start && end && start > end)) throw new Error('Invalid TDS profile effective dates.');
    if ((start && bookingDate < start) || (end && bookingDate > end)) return result;
    if ((profile.deduction_basis && profile.deduction_basis !== 'TAXABLE_AMOUNT') || (profile.deduction_trigger && profile.deduction_trigger !== 'INVOICE_BOOKING')) throw new Error('This TDS profile uses an unsupported deduction basis or trigger.');
    const rate = Number(profile.tds_rate);
    const section = profile.section_code ?? profile.tds_section;
    if (!TDS_SECTIONS.some((item) => item.value === section) || !Number.isFinite(rate) || rate <= 0 || rate > 20) throw new Error('Invalid TDS section or rate in the accounts profile.');
    return { ...result, terms: { section: String(section), rate } };
}

export async function getVendorTdsTerms(premiseId: string, vendorId: string): Promise<TdsTerms> {
    return (await getVendorTdsProfile(premiseId, vendorId)).terms;
}

// This ledger reports whole rupees (with paise as decimals), unlike procurement's integer paise.
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

export function formatINR(rupees: number | null | undefined) {
    return INR.format(rupees ?? 0);
}

export function formatINRCompact(rupees: number | null | undefined) {
    const v = rupees ?? 0;
    if (Math.abs(v) >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
    if (Math.abs(v) >= 1e5) return `₹${(v / 1e5).toFixed(2)}L`;
    return formatINR(v);
}

/** Local calendar date as YYYY-MM-DD; toISOString() would shift it across midnight in IST. */
export function toISODate(d: Date) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

/** Indian financial year: 1 April to 31 March. */
function fyStartYear(d: Date) {
    return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
}

export type PresetKey = 'fy' | 'quarter' | 'month' | 'last_fy';

export const PRESETS: { value: PresetKey; label: string }[] = [
    { value: 'month', label: 'This month' },
    { value: 'quarter', label: 'This quarter' },
    { value: 'fy', label: 'This FY' },
    { value: 'last_fy', label: 'Last FY' }
];

export function presetPeriod(key: PresetKey, today = new Date()): Period {
    const fy = fyStartYear(today);
    switch (key) {
        case 'month':
            return {
                startDate: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)),
                endDate: toISODate(new Date(today.getFullYear(), today.getMonth() + 1, 0))
            };
        case 'quarter': {
            // FY quarters start in Apr, Jul, Oct, Jan - the same month boundaries as calendar quarters.
            const qStartMonth = today.getMonth() - (today.getMonth() % 3);
            return {
                startDate: toISODate(new Date(today.getFullYear(), qStartMonth, 1)),
                endDate: toISODate(new Date(today.getFullYear(), qStartMonth + 3, 0))
            };
        }
        case 'last_fy':
            return { startDate: `${fy - 1}-04-01`, endDate: `${fy}-03-31` };
        case 'fy':
        default:
            return { startDate: `${fy}-04-01`, endDate: `${fy + 1}-03-31` };
    }
}

export function periodLabel(p: Period) {
    return `${dayLabel(p.startDate)} – ${dayLabel(p.endDate)}`;
}

export function dayLabel(s: string) {
    return new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function percentOf(part: number, whole: number) {
    if (!whole) return 0;
    return Math.round((part / whole) * 1000) / 10;
}
