'use client';

import { useMemo, useState } from 'react';
import { Landmark, Pencil, Plus, Trash2 } from 'lucide-react';
import DataTable, { type Column } from '@/components/ui/DataTable';
import Modal, { SubmitButton } from '@/components/ui/Modal';
import StatusPill from '@/components/ui/StatusPill';
import { FilterBar, PageHeader } from '@/components/ui/PageHeader';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { ADMIN_ROLE } from '@/components/layout/Sidebar';
import { useAuth } from '@/lib/auth';
import { maskAccount, useVendorBankAccounts, vendorBankAccounts, type VendorBankAccount } from '@/lib/vendor-banks';

export default function VendorBankAccountsPage() {
    const { user, activePremiseId } = useAuth();
    const toast = useToast();
    const isAdmin = user?.role === ADMIN_ROLE;
    const list = useVendorBankAccounts({ includeInactive: isAdmin });

    const [search, setSearch] = useState('');
    const [editing, setEditing] = useState<VendorBankAccount | null>(null);
    const [open, setOpen] = useState(false);
    const [deleting, setDeleting] = useState<VendorBankAccount | null>(null);
    const [busy, setBusy] = useState(false);

    const rows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return list.rows.filter(
            (a) =>
                !q ||
                a.account_holder_name.toLowerCase().includes(q) ||
                a.bank_name.toLowerCase().includes(q) ||
                a.ifsc.toLowerCase().includes(q) ||
                a.account_number.endsWith(q)
        );
    }, [list.rows, search]);

    function openEditor(row: VendorBankAccount | null) {
        setEditing(row);
        setOpen(true);
    }

    async function save(form: FormData) {
        if (!activePremiseId) return;
        const input = {
            account_holder_name: String(form.get('account_holder_name') || ''),
            bank_name: String(form.get('bank_name') || ''),
            account_number: String(form.get('account_number') || ''),
            ifsc: String(form.get('ifsc') || '').toUpperCase(),
            branch: String(form.get('branch') || '')
        };
        setBusy(true);
        try {
            if (editing) {
                await vendorBankAccounts.update(activePremiseId, editing.bank_account_id, input);
                toast.success('Bank account updated');
            } else {
                await vendorBankAccounts.create(activePremiseId, input);
                toast.success('Bank account added');
            }
            setOpen(false);
            list.reload();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function toggle(row: VendorBankAccount) {
        if (!activePremiseId) return;
        try {
            await vendorBankAccounts.update(activePremiseId, row.bank_account_id, { is_active: !row.is_active });
            list.reload();
        } catch (err: any) {
            toast.error(err.message);
        }
    }

    async function remove() {
        if (!deleting || !activePremiseId) return;
        setBusy(true);
        try {
            await vendorBankAccounts.remove(activePremiseId, deleting.bank_account_id);
            toast.success('Bank account deleted');
            setDeleting(null);
            list.reload();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setBusy(false);
        }
    }

    const columns: Column<VendorBankAccount>[] = [
        {
            key: 'account_holder_name',
            header: 'Account holder',
            render: (a) => (
                <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
                        <Landmark className="h-4 w-4" />
                    </span>
                    <p className="truncate font-medium text-ink">{a.account_holder_name}</p>
                </div>
            )
        },
        { key: 'bank_name', header: 'Bank', render: (a) => (a.branch ? `${a.bank_name} · ${a.branch}` : a.bank_name) },
        { key: 'account_number', header: 'Account no.', render: (a) => <span className="font-mono text-[12px]">{isAdmin ? a.account_number : maskAccount(a.account_number)}</span> },
        { key: 'ifsc', header: 'IFSC', render: (a) => <span className="font-mono text-[12px]">{a.ifsc}</span> },
        { key: 'is_active', header: 'Status', render: (a) => <StatusPill status={a.is_active ? 'active' : 'inactive'} /> }
    ];
    if (isAdmin) {
        columns.push({
            key: 'actions',
            header: '',
            align: 'right',
            render: (a) => (
                <div className="flex items-center justify-end gap-3" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="text-[13px] font-medium text-brand-600 hover:text-brand-700" onClick={() => toggle(a)}>
                        {a.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button type="button" className="text-slate-400 hover:text-brand-600" onClick={() => openEditor(a)} aria-label={`Edit ${a.account_holder_name}`}>
                        <Pencil className="h-4 w-4" />
                    </button>
                    <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setDeleting(a)} aria-label={`Delete ${a.account_holder_name}`}>
                        <Trash2 className="h-4 w-4" />
                    </button>
                </div>
            )
        });
    }

    return (
        <div>
            <PageHeader
                title="Vendor Bank Accounts"
                subtitle={
                    isAdmin
                        ? 'Verified vendor bank accounts. Users pick from this list when adding a vendor instead of typing account details.'
                        : 'Verified vendor bank accounts maintained by your Procurement Admin.'
                }
                action={
                    isAdmin && (
                        <button type="button" className="btn-primary" onClick={() => openEditor(null)}>
                            <Plus className="h-4 w-4" />
                            Add bank account
                        </button>
                    )
                }
            />

            <FilterBar search={search} onSearch={setSearch} placeholder="Search holder, bank, IFSC or last digits..." />

            <DataTable
                columns={columns}
                rows={rows}
                rowKey={(a) => a.bank_account_id}
                loading={list.loading}
                error={list.error}
                emptyTitle={search ? 'No bank accounts match your search' : 'No bank accounts yet'}
                emptyHint={isAdmin ? 'Add a vendor bank account once it has been verified (e.g. cancelled cheque).' : undefined}
                onRowClick={isAdmin ? openEditor : undefined}
            />

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                title={editing ? 'Edit bank account' : 'Add bank account'}
                description="Check the details against a cancelled cheque or bank letter - vendor payments go to this account."
                footer={
                    <>
                        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
                            Cancel
                        </button>
                        <SubmitButton form="bank-form" type="submit" busy={busy}>
                            Save
                        </SubmitButton>
                    </>
                }
            >
                <form
                    id="bank-form"
                    key={editing?.bank_account_id ?? 'new'}
                    onSubmit={(e) => {
                        e.preventDefault();
                        save(new FormData(e.currentTarget));
                    }}
                    className="grid gap-4 sm:grid-cols-2"
                >
                    <Field label="Account holder name" required className="sm:col-span-2">
                        <Input name="account_holder_name" defaultValue={editing?.account_holder_name} required autoFocus maxLength={120} />
                    </Field>
                    <Field label="Bank name" required>
                        <Input name="bank_name" defaultValue={editing?.bank_name} required maxLength={120} placeholder="HDFC Bank" />
                    </Field>
                    <Field label="Branch">
                        <Input name="branch" defaultValue={editing?.branch ?? ''} maxLength={120} />
                    </Field>
                    <Field label="Account number" required hint="9 to 18 digits">
                        <Input name="account_number" defaultValue={editing?.account_number} required inputMode="numeric" pattern="[0-9]{9,18}" maxLength={18} />
                    </Field>
                    <Field label="IFSC" required>
                        <Input
                            name="ifsc"
                            defaultValue={editing?.ifsc}
                            required
                            maxLength={11}
                            pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}"
                            className="font-mono uppercase"
                            placeholder="HDFC0001234"
                        />
                    </Field>
                </form>
            </Modal>

            <Modal
                open={!!deleting}
                onClose={() => setDeleting(null)}
                size="sm"
                title={`Delete ${deleting?.account_holder_name ?? ''}?`}
                description="Vendors already created keep their bank details; it just leaves the dropdown."
                footer={
                    <>
                        <button type="button" className="btn-ghost" onClick={() => setDeleting(null)}>
                            Keep
                        </button>
                        <button type="button" className="btn-primary bg-rose-600 hover:bg-rose-700" onClick={remove} disabled={busy}>
                            Delete
                        </button>
                    </>
                }
            >
                <p className="text-[13px] text-slate-600">This permanently removes the bank account from the master list.</p>
            </Modal>
        </div>
    );
}
