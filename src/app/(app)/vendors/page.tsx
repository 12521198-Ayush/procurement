'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eye, Pencil, Plus } from 'lucide-react';
import DataTable, { type Column } from '@/components/ui/DataTable';
import StatusPill from '@/components/ui/StatusPill';
import { FilterBar, PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import VendorFormModal, { stripMobilePrefix, type VendorRecord as Vendor } from '@/components/procurement/VendorFormModal';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounced, useList, useOptions } from '@/lib/hooks';

const STATUS_OPTIONS = [
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
    { value: 'blocked', label: 'Blocked' },
    { value: 'pending', label: 'Pending' }
];

export default function VendorsPage() {
    const { can } = useAuth();
    const toast = useToast();

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const debounced = useDebounced(search);

    const categories = useOptions('/procurement/categories/list', 'category_id');
    const list = useList<Vendor>('/procurement/vendors/list', {
        search: debounced,
        status: status || undefined,
        category_id: categoryId || undefined
    });

    const [editing, setEditing] = useState<Vendor | null>(null);
    const [open, setOpen] = useState(false);

    function openCreate() {
        setEditing(null);
        setOpen(true);
    }

    function openEdit(vendor: Vendor) {
        setEditing(vendor);
        setOpen(true);
    }

    async function changeStatus(vendor: Vendor, next: string) {
        try {
            await post('/procurement/vendors/status', { vendor_id: vendor.vendor_id, status: next });
            toast.success(`${vendor.company_name} is now ${next}`);
            list.reload();
        } catch (err: any) {
            toast.error(err.message);
        }
    }

    const columns: Column<Vendor>[] = [
        {
            key: 'company_name',
            header: 'Vendor',
            render: (v) => (
                <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{v.company_name}</p>
                    <p className="truncate text-[12px] text-muted">{v.contact_person}</p>
                </div>
            )
        },
        {
            key: 'email',
            header: 'Contact',
            render: (v) => (
                <div className="min-w-0">
                    <p className="truncate">{v.email}</p>
                    <p className="text-[12px] text-muted">{formatMobile(v.mobile)}</p>
                </div>
            )
        },
        {
            key: 'categories',
            header: 'Categories',
            render: (v) =>
                v.categories?.length ? (
                    <div className="flex flex-wrap gap-1">
                        {v.categories.slice(0, 2).map((c) => (
                            <span key={c.category_id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                                {c.name}
                            </span>
                        ))}
                        {v.categories.length > 2 && (
                            <span className="text-[11px] text-slate-400">+{v.categories.length - 2}</span>
                        )}
                    </div>
                ) : (
                    <span className="text-slate-400">—</span>
                )
        },
        { key: 'city', header: 'City' },
        { key: 'gst_number', header: 'GST' },
        { key: 'status', header: 'Status', render: (v) => <StatusPill status={v.status} /> },
        {
            key: 'actions',
            header: '',
            align: 'right',
            render: (v) => (
                <div className="flex items-center justify-end gap-1">
                    <Link
                        href={`/vendors/${v.vendor_id}`}
                        className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label={`View ${v.company_name}`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Eye className="h-4 w-4" />
                    </Link>
                    {can('VENDOR_EDIT') && (
                        <button
                            type="button"
                            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            aria-label={`Edit ${v.company_name}`}
                            title="Edit vendor"
                            onClick={(e) => {
                                e.stopPropagation();
                                openEdit(v);
                            }}
                        >
                            <Pencil className="h-4 w-4" />
                        </button>
                    )}
                    {can('VENDOR_EDIT') && (
                        <select
                            className="h-8 rounded-lg border border-line bg-white px-2 text-[12px] text-slate-600"
                            value={v.status}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => changeStatus(v, e.target.value)}
                            aria-label={`Status for ${v.company_name}`}
                        >
                            {STATUS_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
            )
        }
    ];

    return (
        <div>
            <PageHeader
                title="Vendors"
                subtitle="Suppliers you can invite to quote."
                action={
                    can('VENDOR_CREATE') && (
                        <button type="button" className="btn-primary" onClick={openCreate}>
                            <Plus className="h-4 w-4" />
                            Add Vendor
                        </button>
                    )
                }
            />

            <FilterBar search={search} onSearch={setSearch} placeholder="Search vendor, email or GST...">
                <Select
                    className="w-40"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    options={STATUS_OPTIONS}
                    placeholder="All statuses"
                    aria-label="Filter by status"
                />
                <Select
                    className="w-48"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    options={categories}
                    placeholder="All categories"
                    aria-label="Filter by category"
                />
            </FilterBar>

            <DataTable
                columns={columns}
                rows={list.rows}
                rowKey={(v) => v.vendor_id}
                loading={list.loading}
                error={list.error}
                emptyTitle="No vendors yet"
                emptyHint="Add your first vendor to start raising RFQs."
                onRowClick={can('VENDOR_EDIT') ? openEdit : undefined}
                page={list.page}
                limit={list.limit}
                total={list.total}
                onPageChange={list.setPage}
            />

            <VendorFormModal open={open} vendor={editing} onClose={() => setOpen(false)} onSaved={list.reload} />
        </div>
    );
}

function formatMobile(mobile: string) {
    const digits = stripMobilePrefix(mobile);
    return digits ? '+91 ' + digits : '—';
}
