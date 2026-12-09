'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui/Card';
import { Stepper } from '@/components/ui/Tabs';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/PageHeader';
import { useToast } from '@/components/ui/Toast';
import { post } from '@/lib/api';
import { isProcurementAdminRole, useAuth } from '@/lib/auth';
import { useDebounced, useList, useOptions, useResource } from '@/lib/hooks';
import { formatDateTime, formatMoney } from '@/lib/format';

type Item = {
    key: string;
    master_id: string;
    name: string;
    specification: string;
    quantity: string;
    unit: string;
    expected_price: string;
    required_date: string;
};

type ItemMaster = {
    item_id: string;
    name: string;
    specification: string | null;
    unit: string | null;
};

const STEPS = ['Basic Details', 'Items', 'Vendors', 'Expiry & Terms', 'Review & Send'];

function blankItem(): Item {
    return { key: Math.random().toString(36).slice(2), master_id: '', name: '', specification: '', quantity: '1', unit: 'Nos', expected_price: '', required_date: '' };
}

export default function NewRfqPage() {
    return (
        <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-slate-200" />}>
            <RfqForm />
        </Suspense>
    );
}

function RfqForm() {
    const router = useRouter();
    const toast = useToast();
    const { user } = useAuth();
    const searchParams = useSearchParams();
    const editId = searchParams.get('edit');
    const isAdmin = isProcurementAdminRole(user?.role);

    const [step, setStep] = useState(1);
    const [busy, setBusy] = useState(false);
    const [initializedEditId, setInitializedEditId] = useState<string | null>(null);
    const [editReason, setEditReason] = useState('');

    const departments = useOptions('/procurement/masters/department/list', 'department_id');
    const categories = useOptions('/procurement/masters/category/list', 'category_id');
    const units = useOptions('/procurement/masters/unit/list', 'name');
    const [itemSearch, setItemSearch] = useState('');
    const debouncedItemSearch = useDebounced(itemSearch);
    const itemMaster = useList<ItemMaster>('/procurement/masters/item/list', { search: debouncedItemSearch }, { limit: 200 });
    const vendorList = useList<any>('/procurement/vendors/list', { status: 'active' }, { limit: 200 });
    const existing = useResource<any>(editId ? '/procurement/rfq/detail' : null, { rfq_id: editId || undefined });
    const editData = existing.data;
    const sharedWithVendors = !!editData && (
        editData.status !== 'draft' || (editData.vendors || []).some((vendor: any) => vendor.invited_at || vendor.has_responded)
    );

    const [basic, setBasic] = useState({
        title: '',
        description: '',
        department_id: '',
        department_ids: [] as string[],
        category_id: '',
        subcategory_id: '',
        delivery_location: '',
        expected_delivery_date: ''
    });
    const subcategories = useOptions('/procurement/masters/subcategory/list', 'subcategory_id', 'name', basic.category_id ? { category_id: basic.category_id } : null);
    const [items, setItems] = useState<Item[]>([blankItem()]);
    const [vendorIds, setVendorIds] = useState<string[]>([]);
    const [terms, setTerms] = useState({
        expires_date: '',
        expires_time: '17:00',
        opening_date: '',
        opening_time: '',
        allow_revision: false,
        terms_and_conditions: '',
        notes: ''
    });

    useEffect(() => {
        if (!editId || !editData || initializedEditId === editId) return;
        setBasic({
            title: editData.title || '',
            description: editData.description || '',
            department_id: editData.department_id || '',
            department_ids: Array.isArray(editData.department_ids) ? editData.department_ids : editData.department_id ? [editData.department_id] : [],
            category_id: editData.category_id || '',
            subcategory_id: editData.subcategory_id || '',
            delivery_location: editData.delivery_location || '',
            expected_delivery_date: dateInput(editData.expected_delivery_date)
        });
        setItems((editData.items || []).map((item: any) => ({
            key: item.rfq_item_id || Math.random().toString(36).slice(2),
            master_id: '',
            name: item.name || '',
            specification: item.specification || '',
            quantity: String(item.quantity || ''),
            unit: item.unit || 'Nos',
            expected_price: item.expected_price_minor == null ? '' : (item.expected_price_minor / 100).toFixed(2),
            required_date: dateInput(item.required_date)
        })));
        setVendorIds((editData.vendors || []).map((vendor: any) => vendor.vendor_id));
        setTerms({
            expires_date: dateInput(editData.expires_at),
            expires_time: timeInput(editData.expires_at),
            opening_date: dateInput(editData.bid?.opening_at || editData.bid_opening_at),
            opening_time: timeInput(editData.bid?.opening_at || editData.bid_opening_at),
            allow_revision: !!editData.allow_quotation_revision,
            terms_and_conditions: editData.terms_and_conditions || '',
            notes: editData.notes || ''
        });
        setInitializedEditId(editId);
    }, [editId, editData, initializedEditId]);

    const expiresAt = useMemo(() => {
        if (!terms.expires_date) return null;
        // Interpreted in the browser's zone; the server stores UTC and enforces it.
        return new Date(`${terms.expires_date}T${terms.expires_time || '17:00'}`);
    }, [terms.expires_date, terms.expires_time]);

    // Bids stay sealed until this moment; defaults to the submission deadline.
    const openingAt = useMemo(() => {
        if (!terms.opening_date) return expiresAt;
        return new Date(`${terms.opening_date}T${terms.opening_time || terms.expires_time || '17:00'}`);
    }, [terms.opening_date, terms.opening_time, terms.expires_time, expiresAt]);

    const stepErrors = useMemo(() => {
        if (step === 1 && !basic.title.trim()) return 'Give the RFQ a title.';
        if (step === 2) {
            if (!items.length) return 'Add at least one item.';
            const bad = items.find((i) => !i.name.trim() || !(Number(i.quantity) > 0));
            if (bad) return 'Every item needs a name and a quantity greater than zero.';
        }
        if (step === 3 && !vendorIds.length) return 'Select at least one vendor.';
        if (step === 4) {
            if (!expiresAt) return 'Set the bid expiry date.';
            const previousExpiry = editData ? new Date(editData.expires_at) : null;
            const sameExpiredMinute = previousExpiry && previousExpiry <= new Date() &&
                Math.floor(expiresAt.getTime() / 60000) === Math.floor(previousExpiry.getTime() / 60000);
            if (expiresAt <= new Date() && !sameExpiredMinute) return 'A changed expiry must be in the future.';
            if (openingAt && openingAt < expiresAt) return 'Bid opening must be at or after the submission deadline.';
        }
        return null;
    }, [step, basic.title, items, vendorIds, expiresAt, openingAt, editData]);

    function next() {
        if (stepErrors) {
            toast.error(stepErrors);
            return;
        }
        setStep((s) => Math.min(s + 1, STEPS.length));
    }

    async function submit(sendNow: boolean) {
        if (stepErrors) {
            toast.error(stepErrors);
            return;
        }
        if (editId && sharedWithVendors && !window.confirm('This RFQ has already been shared with vendors. Saving changes will update the active RFQ.')) {
            return;
        }
        setBusy(true);
        try {
            const payload = {
                ...basic,
                expires_at: expiresAt?.toISOString(),
                bid_opening_at: openingAt?.toISOString(),
                allow_quotation_revision: terms.allow_revision,
                terms_and_conditions: terms.terms_and_conditions,
                notes: terms.notes,
                edit_reason: editId ? editReason.trim() || undefined : undefined,
                vendor_ids: vendorIds,
                items: items.map((i) => ({
                    name: i.name,
                    specification: i.specification,
                    quantity: Number(i.quantity),
                    unit: i.unit,
                    expected_price: i.expected_price || undefined,
                    required_date: i.required_date || null
                }))
            };

            if (editId) {
                await post('/procurement/rfq/update', { rfq_id: editId, ...payload });
                toast.success('RFQ updated successfully');
                router.push(`/rfq/${editId}`);
                return;
            }

            const created = await post('/procurement/rfq/create', payload);

            if (sendNow) {
                const result = await post('/procurement/rfq/send', { rfq_id: created.rfq_id });
                toast.success(`RFQ sent to ${result.dispatched.length} vendor(s)`);
            } else {
                toast.success('RFQ saved as draft');
            }
            router.push(`/rfq/${created.rfq_id}`);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    }

    if (editId && !isAdmin) {
        return <Card><EmptyState title="Only an admin can edit this RFQ" hint="Return to the RFQ details page to continue." /></Card>;
    }
    if (editId && editData && !editData.can_edit) {
        return <Card><EmptyState title="This RFQ can no longer be edited" hint="RFQs with opened bids, active quotations, or a terminal status cannot be changed." /></Card>;
    }
    if (editId && existing.error) {
        return <Card><EmptyState title="Could not load this RFQ" hint={existing.error} /></Card>;
    }
    if (editId && (existing.loading || initializedEditId !== editId)) {
        return <div className="h-64 animate-pulse rounded-xl bg-slate-200" />;
    }

    const selectableVendors: any[] = [...vendorList.rows];
    (editData?.vendors || []).forEach((vendor: any) => {
        if (!selectableVendors.some((option) => option.vendor_id === vendor.vendor_id)) selectableVendors.push(vendor);
    });
    const lockedVendorIds = (editData?.vendors || []).filter((vendor: any) => vendor.invited_at).map((vendor: any) => vendor.vendor_id);
    const selectedVendors = selectableVendors.filter((v) => vendorIds.includes(v.vendor_id));

    return (
        <div>
            <Link href="/rfq" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink">
                <ArrowLeft className="h-4 w-4" />
                Back to RFQs
            </Link>

            <PageHeader
                title={editId ? `Edit ${editData.rfq_number}` : 'Raise Bid / RFQ'}
                subtitle={editId ? 'Update the RFQ details, items, vendors, expiry, and terms.' : 'Vendors receive a unique, single-use link by email.'}
            />

            <Card className="mb-5">
                <Stepper steps={STEPS} current={step} />
            </Card>

            {editId && sharedWithVendors && (
                <p role="alert" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
                    This RFQ has already been shared with vendors. Saving changes will update the active RFQ.
                </p>
            )}

            <Card>
                {step === 1 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Title" required className="sm:col-span-2">
                            <Input
                                value={basic.title}
                                onChange={(e) => setBasic({ ...basic, title: e.target.value })}
                                placeholder="e.g. Laptops and monitors for the IT team"
                                autoFocus
                            />
                        </Field>
                        <Field label="Description" className="sm:col-span-2">
                            <Textarea
                                rows={3}
                                value={basic.description}
                                onChange={(e) => setBasic({ ...basic, description: e.target.value })}
                            />
                        </Field>
                        <Field label="Departments" hint="The first selected department is used for the budget and purchase order.">
                            <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-line p-2">
                                {departments.length ? departments.map((department) => (
                                    <label key={department.value} className="flex items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-slate-50">
                                        <input
                                            type="checkbox"
                                            checked={basic.department_ids.includes(department.value)}
                                            onChange={(event) => {
                                                const checked = event.target.checked;
                                                setBasic((current) => {
                                                    const ids = checked
                                                        ? [...current.department_ids, department.value]
                                                        : current.department_ids.filter((id) => id !== department.value);
                                                    return { ...current, department_ids: ids, department_id: ids[0] || '' };
                                                });
                                            }}
                                            className="h-4 w-4 rounded border-line text-brand-600"
                                        />
                                        <span>{department.label}</span>
                                        {basic.department_id === department.value && <span className="text-[11px] text-muted">Primary</span>}
                                    </label>
                                )) : <p className="px-2 py-1 text-[13px] text-muted">No departments available</p>}
                            </div>
                        </Field>
                        <Field label="Category">
                            <Select
                                value={basic.category_id}
                                onChange={(e) => setBasic({ ...basic, category_id: e.target.value, subcategory_id: '' })}
                                options={categories}
                                placeholder="Select category"
                            />
                        </Field>
                        <Field label="Subcategory" hint={basic.category_id ? 'Purchases are checked against its budget.' : 'Choose a category first'}>
                            <Select
                                value={basic.subcategory_id}
                                onChange={(e) => setBasic({ ...basic, subcategory_id: e.target.value })}
                                options={subcategories}
                                placeholder={basic.category_id ? 'Select subcategory' : '—'}
                                disabled={!basic.category_id}
                            />
                        </Field>
                        <Field label="Delivery location">
                            <Input
                                value={basic.delivery_location}
                                onChange={(e) => setBasic({ ...basic, delivery_location: e.target.value })}
                            />
                        </Field>
                        <Field label="Expected delivery date">
                            <Input
                                type="date"
                                value={basic.expected_delivery_date}
                                onChange={(e) => setBasic({ ...basic, expected_delivery_date: e.target.value })}
                            />
                        </Field>
                    </div>
                )}

                {step === 2 && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-end gap-3">
                            <Field label="Search item master" className="min-w-0 flex-1">
                                <Input value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} placeholder="Search item name or specification" />
                            </Field>
                            {user?.role === 'Procurement Admin' && (
                                <Link href="/masters?tab=item" target="_blank" rel="noopener noreferrer" className="btn-ghost">
                                    <Plus className="h-4 w-4" />
                                    Manage items
                                </Link>
                            )}
                            <button type="button" className="btn-ghost" onClick={itemMaster.reload} disabled={itemMaster.loading}>
                                Refresh items
                            </button>
                        </div>
                        {itemMaster.error && <p role="alert" className="text-[12px] text-rose-600">Could not load item master: {itemMaster.error}</p>}
                        {!itemMaster.loading && !itemMaster.error && !itemMaster.rows.length && (
                            <p className="text-[12px] text-muted">{itemSearch ? 'No matching items.' : 'No items available. Ask a Procurement Admin to add items in Master Data.'}</p>
                        )}
                        {items.map((item, index) => (
                            <div key={item.key} className="rounded-xl border border-line p-4">
                                <div className="mb-3 flex items-center justify-between">
                                    <span className="text-[13px] font-semibold text-ink">Item {index + 1}</span>
                                    {items.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => setItems(items.filter((x) => x.key !== item.key))}
                                            className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                            aria-label={`Remove item ${index + 1}`}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>
                                <div className="grid gap-3 sm:grid-cols-4">
                                    <Field label="Select from item master" className="sm:col-span-4">
                                        <Select
                                            value={item.master_id}
                                            onChange={(e) => {
                                                const selected = itemMaster.rows.find((row) => row.item_id === e.target.value);
                                                if (selected) {
                                                    updateItem(item.key, {
                                                        master_id: selected.item_id,
                                                        name: selected.name,
                                                        specification: selected.specification || '',
                                                        unit: selected.unit || 'Nos'
                                                    });
                                                } else {
                                                    updateItem(item.key, { master_id: '' });
                                                }
                                            }}
                                            options={[
                                                ...(item.master_id && !itemMaster.rows.some((row) => row.item_id === item.master_id)
                                                    ? [{ value: item.master_id, label: item.name }]
                                                    : []),
                                                ...itemMaster.rows.map((row) => ({ value: row.item_id, label: row.name }))
                                            ]}
                                            placeholder={itemMaster.loading ? 'Loading items...' : 'Select an item'}
                                            aria-label={`Select item ${index + 1} from item master`}
                                        />
                                    </Field>
                                    <Field label="Item name" required className="sm:col-span-2">
                                        <Input
                                            value={item.name}
                                            onChange={(e) => updateItem(item.key, { name: e.target.value, master_id: '' })}
                                            placeholder="Laptop"
                                        />
                                    </Field>
                                    <Field label="Quantity" required>
                                        <Input
                                            type="number"
                                            min="1"
                                            value={item.quantity}
                                            onChange={(e) => updateItem(item.key, { quantity: e.target.value })}
                                        />
                                    </Field>
                                    <Field label="Unit">
                                        {units.length ? (
                                            <Select
                                                value={item.unit}
                                                onChange={(e) => updateItem(item.key, { unit: e.target.value })}
                                                options={units.some((u) => u.value === item.unit) ? units : [{ value: item.unit, label: item.unit }, ...units]}
                                            />
                                        ) : (
                                            <Input value={item.unit} onChange={(e) => updateItem(item.key, { unit: e.target.value })} />
                                        )}
                                    </Field>
                                    <Field label="Specification" className="sm:col-span-2">
                                        <Input
                                            value={item.specification}
                                            onChange={(e) => updateItem(item.key, { specification: e.target.value })}
                                            placeholder="i7 / 16GB / 512GB SSD"
                                        />
                                    </Field>
                                    <Field label="Estimated unit price" hint="Optional, for the budget check.">
                                        <Input
                                            inputMode="decimal"
                                            value={item.expected_price}
                                            onChange={(e) => updateItem(item.key, { expected_price: e.target.value })}
                                            placeholder="0.00"
                                        />
                                    </Field>
                                    <Field label="Required by">
                                        <Input
                                            type="date"
                                            value={item.required_date}
                                            onChange={(e) => updateItem(item.key, { required_date: e.target.value })}
                                        />
                                    </Field>
                                </div>
                            </div>
                        ))}
                        <button type="button" className="btn-ghost" onClick={() => setItems([...items, blankItem()])}>
                            <Plus className="h-4 w-4" />
                            Add item
                        </button>
                    </div>
                )}

                {step === 3 && (
                    <div>
                        <p className="mb-3 text-[13px] text-muted">
                            Only active vendors can be invited. Each one gets their own link, so every quotation is
                            traceable back to the vendor we invited.
                        </p>
                        {vendorList.loading ? (
                            <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
                        ) : selectableVendors.length ? (
                            <>
                                {editId && lockedVendorIds.length > 0 && (
                                    <p className="mb-3 text-[12px] text-muted">Previously invited vendors stay selected; add new vendors here, then resend invitations after saving.</p>
                                )}
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {selectableVendors.map((v) => {
                                    const checked = vendorIds.includes(v.vendor_id);
                                    return (
                                        <label
                                            key={v.vendor_id}
                                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                                                checked ? 'border-brand-500 bg-brand-50/40' : 'border-line hover:bg-slate-50'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                disabled={lockedVendorIds.includes(v.vendor_id)}
                                                onChange={(e) =>
                                                    setVendorIds(
                                                        e.target.checked
                                                            ? [...vendorIds, v.vendor_id]
                                                            : vendorIds.filter((x) => x !== v.vendor_id)
                                                    )
                                                }
                                                className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
                                            />
                                            <span className="min-w-0">
                                                <span className="block truncate text-[13px] font-medium text-ink">
                                                    {v.company_name}
                                                </span>
                                                <span className="block truncate text-[11px] text-muted">{v.email}</span>
                                            </span>
                                        </label>
                                    );
                                    })}
                                </div>
                            </>
                        ) : (
                            <EmptyState title="No active vendors" hint="Add vendors before raising an RFQ." />
                        )}
                    </div>
                )}

                {step === 4 && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Bid expiry date" required>
                            <Input
                                type="date"
                                value={terms.expires_date}
                                onChange={(e) => setTerms({ ...terms, expires_date: e.target.value })}
                            />
                        </Field>
                        <Field label="Bid expiry time" required hint="Enforced on the server, not in the browser.">
                            <Input
                                type="time"
                                value={terms.expires_time}
                                onChange={(e) => setTerms({ ...terms, expires_time: e.target.value })}
                            />
                        </Field>
                        <Field label="Bid opening date" hint="Quotations stay sealed until then. Defaults to the expiry.">
                            <Input
                                type="date"
                                value={terms.opening_date}
                                min={terms.expires_date || undefined}
                                onChange={(e) => setTerms({ ...terms, opening_date: e.target.value })}
                            />
                        </Field>
                        <Field label="Bid opening time">
                            <Input
                                type="time"
                                value={terms.opening_time}
                                onChange={(e) => setTerms({ ...terms, opening_time: e.target.value })}
                            />
                        </Field>
                        <label className="flex items-start gap-2.5 text-sm text-slate-700 sm:col-span-2">
                            <input
                                type="checkbox"
                                checked={terms.allow_revision}
                                onChange={(e) => setTerms({ ...terms, allow_revision: e.target.checked })}
                                className="mt-0.5 h-4 w-4 rounded border-line text-brand-600"
                            />
                            <span>
                                Allow vendors to revise a submitted quotation until the deadline
                                <span className="block text-[12px] text-slate-400">Every revision is versioned; earlier versions are kept.</span>
                            </span>
                        </label>
                        <Field label="Terms and conditions" className="sm:col-span-2">
                            <Textarea
                                rows={4}
                                value={terms.terms_and_conditions}
                                onChange={(e) => setTerms({ ...terms, terms_and_conditions: e.target.value })}
                            />
                        </Field>
                        <Field label="Internal notes" className="sm:col-span-2" hint="Not shared with vendors.">
                            <Textarea rows={2} value={terms.notes} onChange={(e) => setTerms({ ...terms, notes: e.target.value })} />
                        </Field>
                    </div>
                )}

                {step === 5 && (
                    <div className="space-y-5">
                        <Section title="Basic details">
                            <Detail label="Title" value={basic.title} />
                            <Detail label="Departments" value={basic.department_ids.map((id) => labelFor(departments, id)).join(', ')} />
                            <Detail label="Category" value={labelFor(categories, basic.category_id)} />
                            <Detail label="Subcategory" value={labelFor(subcategories, basic.subcategory_id)} />
                            <Detail label="Delivery location" value={basic.delivery_location} />
                        </Section>

                        <RfqBudgetCheck
                            department_id={basic.department_id}
                            category_id={basic.category_id}
                            subcategory_id={basic.subcategory_id}
                            estimate={items.reduce((s, i) => s + (Number(i.expected_price) || 0) * (Number(i.quantity) || 0), 0)}
                        />

                        <Section title={`Items (${items.length})`}>
                            <div className="col-span-2 overflow-x-auto">
                                <table className="w-full text-[13px]">
                                    <thead>
                                        <tr className="border-b border-line text-left text-[11px] uppercase text-muted">
                                            <th className="py-2">Item</th>
                                            <th className="py-2">Specification</th>
                                            <th className="py-2 text-right">Qty</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {items.map((i) => (
                                            <tr key={i.key}>
                                                <td className="py-2 font-medium text-ink">{i.name}</td>
                                                <td className="py-2 text-muted">{i.specification || '—'}</td>
                                                <td className="py-2 text-right">
                                                    {i.quantity} {i.unit}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Section>

                        <Section title={`Vendors (${selectedVendors.length})`}>
                            <div className="col-span-2 flex flex-wrap gap-1.5">
                                {selectedVendors.map((v) => (
                                    <span key={v.vendor_id} className="rounded-md bg-slate-100 px-2.5 py-1 text-[12px] text-slate-700">
                                        {v.company_name}
                                    </span>
                                ))}
                            </div>
                        </Section>

                        <Section title="Expiry & bid opening">
                            <Detail label="Closes at" value={expiresAt ? formatDateTime(expiresAt) : '—'} />
                            <Detail label="Bids open at" value={openingAt ? formatDateTime(openingAt) : '—'} />
                            <Detail label="Revisions" value={terms.allow_revision ? 'Allowed until the deadline' : 'Not allowed'} />
                        </Section>

                        {editId && (
                            <Field label="Edit reason" hint="Optional. This will appear in the RFQ history." className="sm:col-span-2">
                                <Textarea rows={2} maxLength={300} value={editReason} onChange={(e) => setEditReason(e.target.value)} />
                            </Field>
                        )}
                    </div>
                )}

                <div className="mt-6 flex items-center justify-between border-t border-line pt-5">
                    <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setStep((s) => Math.max(s - 1, 1))}
                        disabled={step === 1 || busy}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back
                    </button>

                    {step < STEPS.length ? (
                        <button type="button" className="btn-primary" onClick={next}>
                            Continue
                            <ArrowRight className="h-4 w-4" />
                        </button>
                    ) : (
                        <div className="flex gap-2">
                            {editId ? (
                                <>
                                    <button type="button" className="btn-ghost" onClick={() => router.push(`/rfq/${editId}`)} disabled={busy}>
                                        Cancel
                                    </button>
                                    <button type="button" className="btn-primary" onClick={() => submit(false)} disabled={busy}>
                                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                        Save changes
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button type="button" className="btn-ghost" onClick={() => submit(false)} disabled={busy}>
                                        Save as draft
                                    </button>
                                    <button type="button" className="btn-primary" onClick={() => submit(true)} disabled={busy}>
                                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                        Send to vendors
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </Card>
        </div>
    );

    function updateItem(key: string, patch: Partial<Item>) {
        setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
    }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div>
            <h3 className="mb-2 text-[13px] font-semibold text-ink">{title}</h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">{children}</dl>
        </div>
    );
}

function Detail({ label, value }: { label: string; value?: string | null }) {
    return (
        <>
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium text-ink">{value || '—'}</dd>
        </>
    );
}

function labelFor(options: { value: string; label: string }[], value: string) {
    return options.find((o) => o.value === value)?.label ?? '';
}

function dateInput(value: string | Date | null | undefined) {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function timeInput(value: string | Date | null | undefined) {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Read-only budget position for the review step; the binding check happens when the PO is raised. */
function RfqBudgetCheck(props: { department_id: string; category_id: string; subcategory_id: string; estimate: number }) {
    const enabled = !!(props.department_id || props.category_id || props.subcategory_id);
    const { data } = useResource<any>(enabled ? '/procurement/budgets/check' : null, {
        department_id: props.department_id || undefined,
        category_id: props.category_id || undefined,
        subcategory_id: props.subcategory_id || undefined,
        amount: props.estimate.toFixed(2)
    });
    if (!enabled || !data) return null;
    if (data.status === 'no_budget') {
        return <p className="rounded-lg bg-slate-50 px-4 py-3 text-[12px] text-muted">No budget is allocated for this category / subcategory.</p>;
    }
    const over = props.estimate > 0 && data.status === 'exceeded';
    return (
        <div className={`rounded-lg border px-4 py-3 text-[13px] ${over ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            <p className="font-medium">
                {data.budget_label}: {formatMoney(data.remaining_minor)} remaining of {formatMoney(data.allocated_minor)}
            </p>
            {props.estimate > 0 && (
                <p className="mt-0.5 text-[12px]">
                    {over
                        ? `Estimated value ${formatMoney(Math.round(props.estimate * 100))} is over the remaining budget. The purchase order will need a Procurement Admin's approval.`
                        : `Estimated value ${formatMoney(Math.round(props.estimate * 100))} fits within the budget.`}
                </p>
            )}
        </div>
    );
}
