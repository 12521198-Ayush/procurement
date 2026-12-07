'use client';

import { useState } from 'react';
import Modal, { SubmitButton } from '@/components/ui/Modal';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { post } from '@/lib/api';
import { useOptions } from '@/lib/hooks';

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
    const categories = useOptions('/procurement/categories/list', 'category_id');
    const [busy, setBusy] = useState(false);

    async function save(form: FormData) {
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
                pan_number: form.get('pan_number'),
                bank_name: form.get('bank_name'),
                bank_account_number: form.get('bank_account_number'),
                bank_ifsc: form.get('bank_ifsc'),
                notes: form.get('notes'),
                category_ids: form.getAll('category_ids')
            };

            if (vendor) {
                await post('/procurement/vendors/update', { ...payload, vendor_id: vendor.vendor_id });
                toast.success('Vendor updated');
            } else {
                await post('/procurement/vendors/create', payload);
                toast.success('Vendor added');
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
                <Field label="PAN">
                    <Input name="pan_number" defaultValue={vendor?.pan_number ?? ''} />
                </Field>
                <Field label="Bank name">
                    <Input name="bank_name" defaultValue={vendor?.bank_name ?? ''} />
                </Field>
                <Field label="Account number">
                    <Input name="bank_account_number" defaultValue={vendor?.bank_account_number ?? ''} />
                </Field>
                <Field label="IFSC">
                    <Input name="bank_ifsc" defaultValue={vendor?.bank_ifsc ?? ''} />
                </Field>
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
