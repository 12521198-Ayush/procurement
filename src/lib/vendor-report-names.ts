'use client';

import { useEffect, useState } from 'react';
import { post } from './api';
import { useAuth } from './auth';

type Identity = { vendor_id: string; company_name: string; gst_number?: string | null; pan_number?: string | null };

export function vendorNameMap(vendors: Identity[]) {
    const matches = new Map<string, Set<string>>();
    vendors.forEach((vendor) => {
        const name = vendor.company_name?.trim();
        if (!name) return;
        [vendor.vendor_id, vendor.gst_number, vendor.pan_number].forEach((value) => {
            const key = value?.trim().toUpperCase();
            if (!key) return;
            if (!matches.has(key)) matches.set(key, new Set());
            matches.get(key)!.add(name);
        });
    });
    const result: Record<string, string> = {};
    matches.forEach((names, key) => {
        if (names.size === 1) result[key] = Array.from(names)[0];
    });
    return result;
}

export function useVendorReportNames(identifiers: (string | null | undefined)[]) {
    const { activePremiseId } = useAuth();
    const key = JSON.stringify(Array.from(new Set(identifiers.filter((id): id is string => !!id?.trim()).map((id) => id.trim()))).sort());
    const [result, setResult] = useState<{ premiseId: string; key: string; names: Record<string, string>; error: boolean } | null>(null);

    useEffect(() => {
        if (!activePremiseId) return;
        let cancelled = false;
        const ids: string[] = JSON.parse(key);
        if (!ids.length) {
            setResult({ premiseId: activePremiseId, key, names: {}, error: false });
            return;
        }
        const batches: string[][] = [];
        for (let index = 0; index < ids.length; index += 200) batches.push(ids.slice(index, index + 200));
        Promise.all(batches.map((batch) => post<{ array: Identity[] }>('/procurement/vendors/report-identities', { premise_id: activePremiseId, identifiers: batch })))
            .then((results) => !cancelled && setResult({ premiseId: activePremiseId, key, names: vendorNameMap(results.flatMap((entry) => entry.array)), error: false }))
            .catch(() => !cancelled && setResult({ premiseId: activePremiseId, key, names: {}, error: true }));
        return () => { cancelled = true; };
    }, [activePremiseId, key]);

    const current = result?.premiseId === activePremiseId && result.key === key ? result : null;
    return { names: current?.names || {}, error: current?.error || false };
}

export function reportVendorName(names: Record<string, string>, ...values: (string | null | undefined)[]) {
    for (const value of values) {
        const name = value && names[value.trim().toUpperCase()];
        if (name) return name;
    }
    return '';
}