'use client';

import { useEffect, useState } from 'react';
import Modal, { SubmitButton } from '@/components/ui/Modal';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOptions } from '@/lib/hooks';
import { TDS_SECTIONS, getVendorTdsProfile, getVendorTdsTerms, presetPeriod, saveVendorTdsProfile } from '@/lib/accounting';
import { maskAccount, useVendorBankAccounts } from '@/lib/vendor-banks';

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const NO_BANK = { id: '', name: '', number: '', ifsc: '' };
const DEFAULT_TDS = { applicable: true, section: TDS_SECTIONS[0].value, rate: String(TDS_SECTIONS[0].rate) };

export type VendorRecord = {
    vendor_id: string;
    company_name: string;
    contact_person: string;
    email: string;
    mobile: string;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    gst_number?: string | null;
    pan_number?: string | null;
    bank_name?: string | null;
    bank_account_number?: string | null;
    bank_ifsc?: string | null;
    notes?: string | null;
    status: string;
    categories?: { category_id: string; name: string }[];
};

export function stripMobilePrefix(mobile: string) {
    return String(mobile || '').replace(/^000?91/, '');
}

export default function VendorFormModal({
    open,
    vendor,
    onClose,
    onSaved
}: {
    open: boolean;
    vendor: VendorRecord | null;
    onClose: () => void;
    onSaved: () => void;
}) {
    const toast = useToast();
    const { activePremiseId } = useAuth();
    const categories = useOptions('/procurement/categories/list', 'category_id');
    const [busy, setBusy] = useState(false);
    const [tds, setTds] = useState(DEFAULT_TDS);
    const [tdsState, setTdsState] = useState<'loading' | 'found' | 'none' | 'error'>('none');
    const [tdsDirty, setTdsDirty] = useState(false);
    const [bank, setBank] = useState(NO_BANK);
    const banks = useVendorBankAccounts({ enabled: open });

    function changeTds(next: typeof DEFAULT_TDS) {
        setTds(next);
        setTdsDirty(true);
    }

    useEffect(() => {
        if (!open) return;
        setTds(DEFAULT_TDS);
        setTdsDirty(false);
        setTdsState('none');
        if (!vendor || !activePremiseId) return;
        let cancelled = false;
        setTdsState('loading');
        getVendorTdsTerms(activePremiseId, vendor.vendor_id)
            .then((terms) => {
                if (cancelled) return;
                setTds(terms ? { applicable: true, section: terms.section, rate: String(terms.rate) } : { ...DEFAULT_TDS, applicable: false });
                setTdsState(terms ? 'found' : 'none');
            })
            .catch(() => !cancelled && setTdsState('error'));
        return () => {
            cancelled = true;
        };
    }, [open, vendor, activePremiseId]);

    useEffect(() => {
        if (!open) return;
        setBank(
            vendor
                ? { id: '', name: vendor.bank_name ?? '', number: vendor.bank_account_number ?? '', ifsc: vendor.bank_ifsc ?? '' }
                : NO_BANK
        );
    }, [open, vendor]);

    function pickBank(id: string) {
        const a = banks.rows.find((r) => r.bank_account_id === id);
        setBank(a ? { id, name: a.bank_name, number: a.account_number, ifsc: a.ifsc } : NO_BANK);
    }

    async function createTdsProfile(created: any, vendorName: string, pan: string) {
        const vendorId = created?.vendor_id ?? created?.vendor?.vendor_id;
        const action = vendor ? 'Vendor updated' : 'Vendor added';
        if (!vendorId || !activePremiseId) {
            toast.error(`${action}, but its TDS profile was not saved: no vendor ID came back.`);
            return;
        }
        try {
            await saveVendorTdsProfile(activePremiseId, {
                vendor_id: vendorId,
                vendor_name: vendorName.trim(),
                vendor_pan: pan,
                tds_applicable: tds.applicable,
                tds_section: tds.applicable ? tds.section : null,
                tds_rate: tds.applicable ? Number(tds.rate) || 0 : 0,
                effective_from: presetPeriod('fy').startDate
            });
            const profile = await getVendorTdsProfile(activePremiseId, vendorId);
            if (profile.status === 404) throw new Error('Accounts did not return the saved profile.');
            toast.info('TDS profile saved in accounts');
        } catch (err: any) {
            toast.error(`${action}, but its TDS profile could not be confirmed: ${err.message} Check accounts before retrying.`);
        }
    }

    async function save(form: FormData) {
        const pan = String(form.get('pan_number') || '').trim().toUpperCase();
        const saveTds = !vendor || tdsDirty;
        if (saveTds && tds.applicable && !PAN.test(pan)) {
            toast.error('Enter a valid PAN (e.g. ABCDE1234F) - it is needed for TDS.');
            return;
        }
        setBusy(true);
        try {
            const payload: Record<string, unknown> = {
                company_name: form.get('company_name'),
                contact_person: form.get('contact_person'),
                email: form.get('email'),
                mobile: form.get('mobile'),
                address: form.get('address'),
                city: form.get('city'),
                state: form.get('state'),
                pincode: form.get('pincode'),
                gst_number: form.get('gst_number'),
                pan_number: pan,
                bank_name: form.get('bank_name'),
                bank_account_number: form.get('bank_account_number'),
                bank_ifsc: form.get('bank_ifsc'),
                notes: form.get('notes'),
                category_ids: form.getAll('category_ids')
            };

            if (vendor) {
                await post('/procurement/vendors/update', { ...payload, vendor_id: vendor.vendor_id });
                toast.success('Vendor updated');
                if (saveTds) await createTdsProfile(vendor, String(payload.company_name || ''), pan);
            } else {
                const created = await post<any>('/procurement/vendors/create', payload);
                toast.success('Vendor added');
                await createTdsProfile(created, String(payload.company_name || ''), pan);
            }
            onClose();
            onSaved();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={vendor ? 'Edit vendor' : 'Add vendor'}
            description="Vendors receive RFQ links by email and their passcode by SMS, so both must be correct."
            size="lg"
            footer={
                <>
                    <button type="button" className="btn-ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <SubmitButton form="vendor-form" type="submit" busy={busy}>
                        {vendor ? 'Save changes' : 'Add vendor'}
                    </SubmitButton>
                </>
            }
        >
            <form
                id="vendor-form"
                key={vendor?.vendor_id ?? 'new'}
                onSubmit={(e) => {
                    e.preventDefault();
                    save(new FormData(e.currentTarget));
                }}
                className="grid gap-4 sm:grid-cols-2"
            >
                <Field label="Company name" required>
                    <Input name="company_name" defaultValue={vendor?.company_name} required />
                </Field>
                <Field label="Contact person" required>
                    <Input name="contact_person" defaultValue={vendor?.contact_person} required />
                </Field>
                <Field label="Email" required hint="RFQ invitations are sent here.">
                    <Input name="email" type="email" defaultValue={vendor?.email} required />
                </Field>
                <Field label="Mobile" required hint="Used for the one-time passcode.">
                    <Input name="mobile" defaultValue={vendor ? stripMobilePrefix(vendor.mobile) : ''} required />
                </Field>
                <Field label="Address" className="sm:col-span-2">
                    <Input name="address" defaultValue={vendor?.address ?? ''} />
                </Field>
                <Field label="City">
                    <Input name="city" defaultValue={vendor?.city ?? ''} />
                </Field>
                <Field label="State">
                    <Input name="state" defaultValue={vendor?.state ?? ''} />
                </Field>
                <Field label="Pincode">
                    <Input name="pincode" defaultValue={vendor?.pincode ?? ''} />
                </Field>
                <Field label="GST number">
                    <Input name="gst_number" defaultValue={vendor?.gst_number ?? ''} />
                </Field>
                <Field label="PAN" required={tds.applicable && (!vendor || tdsDirty)}>
                    <Input
                        name="pan_number"
                        maxLength={10}
                        className="uppercase"
                        placeholder="ABCDE1234F"
                        defaultValue={vendor?.pan_number ?? ''}
                    />
                </Field>
                <Field
                    label="Bank account"
                    className="sm:col-span-2"
                    hint={
                        banks.rows.length
                            ? 'Pick a verified account from the master list, or leave blank to type the details.'
                            : 'No verified accounts in the master list yet - type the details below.'
                    }
                >
                    <Select
                        value={bank.id}
                        onChange={(e) => pickBank(e.target.value)}
                        placeholder={banks.loading ? 'Loading bank accounts…' : 'Enter manually'}
                        options={banks.rows.map((a) => ({
                            value: a.bank_account_id,
                            label: `${a.account_holder_name} · ${a.bank_name} · ${maskAccount(a.account_number)} · ${a.ifsc}`
                        }))}
                    />
                </Field>
                <Field label="Bank name">
                    <Input
                        name="bank_name"
                        value={bank.name}
                        readOnly={!!bank.id}
                        className={bank.id ? 'bg-slate-50' : undefined}
                        onChange={(e) => setBank({ ...bank, name: e.target.value })}
                    />
                </Field>
                <Field label="Account number">
                    <Input
                        name="bank_account_number"
                        value={bank.number}
                        readOnly={!!bank.id}
                        className={bank.id ? 'bg-slate-50' : undefined}
                        onChange={(e) => setBank({ ...bank, number: e.target.value })}
                    />
                </Field>
                <Field label="IFSC">
                    <Input
                        name="bank_ifsc"
                        value={bank.ifsc}
                        readOnly={!!bank.id}
                        className={bank.id ? 'bg-slate-50' : 'uppercase'}
                        onChange={(e) => setBank({ ...bank, ifsc: e.target.value.toUpperCase() })}
                    />
                </Field>
                <div className="rounded-lg border border-line p-3 sm:col-span-2">
                    {vendor && (
                        <p className="mb-2 text-[12px] text-muted">
                            {tdsState === 'loading'
                                ? 'Checking the TDS profile in accounts...'
                                : tdsState === 'found'
                                  ? 'TDS profile found in accounts. Changes apply to bills booked from now on.'
                                  : tdsState === 'error'
                                    ? 'Could not read the TDS profile. Saving a change here creates or replaces it.'
                                    : 'No TDS profile yet. Tick below to create one.'}
                        </p>
                    )}
                    <label className="flex items-center gap-2.5 text-[13px] font-medium text-ink">
                        <input
                            type="checkbox"
                            checked={tds.applicable}
                            disabled={tdsState === 'loading'}
                            onChange={(e) => changeTds({ ...tds, applicable: e.target.checked })}
                            className="h-4 w-4 rounded border-line text-brand-600"
                        />
                        Deduct TDS on this vendor&apos;s bills
                    </label>
                    {tds.applicable && (
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                            <Field label="TDS section" required>
                                <Select
                                    value={tds.section}
                                    onChange={(e) => {
                                        const s = TDS_SECTIONS.find((x) => x.value === e.target.value);
                                        changeTds({ ...tds, section: e.target.value, rate: s ? String(s.rate) : tds.rate });
                                    }}
                                    options={TDS_SECTIONS}
                                />
                            </Field>
                            <Field label="TDS rate (%)" required hint="Deducted on the taxable amount when a bill is booked.">
                                <Input
                                    type="number"
                                    min="0"
                                    max="30"
                                    step="0.01"
                                    required
                                    value={tds.rate}
                                    onChange={(e) => changeTds({ ...tds, rate: e.target.value })}
                                />
                            </Field>
                        </div>
                    )}
                </div>
                <Field label="Categories" className="sm:col-span-2">
                    <div className="flex flex-wrap gap-2 rounded-lg border border-line p-3">
                        {categories.length ? (
                            categories.map((c) => (
                                <label
                                    key={c.value}
                                    className="flex cursor-pointer items-center gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-700"
                                >
                                    <input
                                        type="checkbox"
                                        name="category_ids"
                                        value={c.value}
                                        defaultChecked={vendor?.categories?.some((x) => x.category_id === c.value)}
                                        className="h-3.5 w-3.5 rounded border-line text-brand-600"
                                    />
                                    {c.label}
                                </label>
                            ))
                        ) : (
                            <p className="text-[12px] text-slate-400">
                                No categories yet — create them under Master Data first.
                            </p>
                        )}
                    </div>
                </Field>
                <Field label="Notes" className="sm:col-span-2">
                    <Textarea name="notes" rows={2} defaultValue={vendor?.notes ?? ''} />
                </Field>
            </form>
        </Modal>
    );
}
