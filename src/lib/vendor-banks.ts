'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';

export type VendorBankAccount = {
    bank_account_id: string;
    account_holder_name: string;
    bank_name: string;
    account_number: string;
    ifsc: string;
    branch: string | null;
    is_active: boolean;
    created_at: string;
    updated_at: string;
};

export type VendorBankAccountInput = Pick<VendorBankAccount, 'account_holder_name' | 'bank_name' | 'account_number' | 'ifsc'> & { branch?: string };

// Served by this Next.js app, not the procurement service, so the base URL is the current origin.
const LOCAL = { baseURL: '' };
const PATH = '/api/vendor-bank-accounts';

async function call<T>(request: Promise<{ data: { data: T } }>): Promise<T> {
    try {
        return (await request).data.data;
    } catch (err: any) {
        throw new Error(err?.response?.data?.error?.message || err?.message || 'Something went wrong. Please try again.');
    }
}

export const vendorBankAccounts = {
    list: (premiseId: string, includeInactive = false) =>
        call<{ array: VendorBankAccount[] }>(api.get(PATH, { ...LOCAL, params: { premise_id: premiseId, include_inactive: includeInactive ? '1' : undefined } })).then((r) => r.array),
    create: (premiseId: string, input: VendorBankAccountInput) => call<VendorBankAccount>(api.post(PATH, { premise_id: premiseId, ...input }, LOCAL)),
    update: (premiseId: string, id: string, input: Partial<VendorBankAccountInput> & { is_active?: boolean }) =>
        call<VendorBankAccount>(api.patch(PATH, { premise_id: premiseId, bank_account_id: id, ...input }, LOCAL)),
    remove: (premiseId: string, id: string) => call(api.delete(PATH, { ...LOCAL, params: { premise_id: premiseId, bank_account_id: id } }))
};

export function maskAccount(number: string) {
    return number.length > 4 ? `••••${number.slice(-4)}` : number;
}

export function useVendorBankAccounts({ includeInactive = false, enabled = true } = {}) {
    const { activePremiseId } = useAuth();
    const [rows, setRows] = useState<VendorBankAccount[]>([]);
    const [loading, setLoading] = useState(enabled);
    const [error, setError] = useState<string | null>(null);
    const [nonce, setNonce] = useState(0);

    useEffect(() => {
        if (!enabled || !activePremiseId) {
            setLoading(false);
            return;
        }
        let cancelled = false;
        setLoading(true);
        setError(null);
        vendorBankAccounts
            .list(activePremiseId, includeInactive)
            .then((r) => !cancelled && setRows(r))
            .catch((err) => !cancelled && setError(err.message))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [activePremiseId, includeInactive, enabled, nonce]);

    return { rows, loading, error, reload: useCallback(() => setNonce((n) => n + 1), []) };
}
