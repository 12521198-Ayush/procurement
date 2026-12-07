import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4080').replace(/\/$/, '');
const ADMIN_ROLE = 'Procurement Admin';
const FILE = path.join(process.cwd(), 'data', 'vendor-bank-accounts.json');

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_NUMBER = /^[0-9]{9,18}$/;

type BankAccount = {
    bank_account_id: string;
    account_holder_name: string;
    bank_name: string;
    account_number: string;
    ifsc: string;
    branch: string | null;
    is_active: boolean;
    created_at: string;
    created_by: string;
    updated_at: string;
};

type Store = Record<string, BankAccount[]>;

type ProcurementUser = {
    user_id: string;
    name?: string;
    role: string;
    premise_id: string;
    premise_ids?: string[];
    premises?: { premise_id: string }[];
};

function fail(status: number, code: string, message: string) {
    return NextResponse.json({ error: { code, message } }, { status });
}

/** Trusts only what the procurement service says about the caller's token. */
async function authorize(req: NextRequest, premiseId: unknown, adminOnly: boolean): Promise<ProcurementUser | NextResponse> {
    const auth = req.headers.get('authorization');
    if (!auth?.startsWith('Bearer ')) return fail(401, 'unauthorized', 'You need to be signed in.');

    let res: Response;
    try {
        res = await fetch(`${API_BASE}/procurement/auth/me`, {
            method: 'POST',
            headers: { Authorization: auth, 'Content-Type': 'application/json' },
            body: '{}',
            cache: 'no-store'
        });
    } catch {
        return fail(503, 'auth_unavailable', 'Could not verify your session. Please try again.');
    }
    if (res.status === 401) return fail(401, 'unauthorized', 'Your session has expired.');
    const user: ProcurementUser | undefined = res.ok ? (await res.json().catch(() => null))?.data : undefined;
    if (!user?.user_id) return fail(502, 'auth_unavailable', 'Could not verify your session. Please try again.');

    const allowed = new Set([user.premise_id, ...(user.premise_ids ?? []), ...(user.premises ?? []).map((p) => p.premise_id)]);
    if (typeof premiseId !== 'string' || !allowed.has(premiseId)) return fail(403, 'forbidden', 'You do not have access to this society.');
    if (adminOnly && user.role !== ADMIN_ROLE) return fail(403, 'forbidden', 'Only a Procurement Admin can change bank accounts.');
    return user;
}

async function readStore(): Promise<Store> {
    try {
        return JSON.parse(await fs.readFile(FILE, 'utf8'));
    } catch (err: any) {
        if (err?.code === 'ENOENT') return {};
        throw err;
    }
}

// Serialises read-modify-write so concurrent saves never drop each other's changes.
let queue: Promise<unknown> = Promise.resolve();
function mutate<T>(fn: (store: Store) => T): Promise<T> {
    const run = queue.then(async () => {
        const store = await readStore();
        const result = fn(store);
        await fs.mkdir(path.dirname(FILE), { recursive: true });
        const tmp = `${FILE}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
        await fs.rename(tmp, FILE);
        return result;
    });
    queue = run.catch(() => undefined);
    return run;
}

function clean(body: any) {
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const fields = {
        account_holder_name: str(body?.account_holder_name, 120),
        bank_name: str(body?.bank_name, 120),
        account_number: str(body?.account_number, 18).replace(/\s/g, ''),
        ifsc: str(body?.ifsc, 11).toUpperCase(),
        branch: str(body?.branch, 120) || null
    };
    if (!fields.account_holder_name) return 'Account holder name is required.';
    if (!fields.bank_name) return 'Bank name is required.';
    if (!ACCOUNT_NUMBER.test(fields.account_number)) return 'Account number must be 9 to 18 digits.';
    if (!IFSC.test(fields.ifsc)) return 'Enter a valid 11-character IFSC (e.g. HDFC0001234).';
    return fields;
}

export async function GET(req: NextRequest) {
    const premiseId = req.nextUrl.searchParams.get('premise_id');
    const user = await authorize(req, premiseId, false);
    if (user instanceof NextResponse) return user;

    const includeInactive = req.nextUrl.searchParams.get('include_inactive') === '1' && user.role === ADMIN_ROLE;
    const rows = ((await readStore())[premiseId!] ?? [])
        .filter((a) => includeInactive || a.is_active)
        .sort((a, b) => a.account_holder_name.localeCompare(b.account_holder_name));
    return NextResponse.json({ error: null, data: { array: rows } });
}

export async function POST(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const user = await authorize(req, body?.premise_id, true);
    if (user instanceof NextResponse) return user;

    const fields = clean(body);
    if (typeof fields === 'string') return fail(400, 'invalid', fields);

    const now = new Date().toISOString();
    const created = await mutate((store) => {
        const list = (store[body.premise_id] ??= []);
        if (list.some((a) => a.account_number === fields.account_number && a.ifsc === fields.ifsc)) return null;
        const row: BankAccount = { bank_account_id: randomUUID(), ...fields, is_active: true, created_at: now, created_by: user.user_id, updated_at: now };
        list.push(row);
        return row;
    });
    if (!created) return fail(409, 'duplicate', 'This account number and IFSC are already in the list.');
    return NextResponse.json({ error: null, data: created });
}

export async function PATCH(req: NextRequest) {
    const body = await req.json().catch(() => null);
    const user = await authorize(req, body?.premise_id, true);
    if (user instanceof NextResponse) return user;

    const statusOnly = Object.keys(body).every((k) => ['premise_id', 'bank_account_id', 'is_active'].includes(k));
    const fields = statusOnly ? {} : clean(body);
    if (typeof fields === 'string') return fail(400, 'invalid', fields);

    const result = await mutate((store) => {
        const list = store[body.premise_id] ?? [];
        const row = list.find((a) => a.bank_account_id === body.bank_account_id);
        if (!row) return 'missing' as const;
        const next = { ...row, ...fields };
        if (list.some((a) => a !== row && a.account_number === next.account_number && a.ifsc === next.ifsc)) return 'duplicate' as const;
        Object.assign(row, fields, typeof body.is_active === 'boolean' ? { is_active: body.is_active } : {}, { updated_at: new Date().toISOString() });
        return row;
    });
    if (result === 'missing') return fail(404, 'not_found', 'Bank account not found.');
    if (result === 'duplicate') return fail(409, 'duplicate', 'This account number and IFSC are already in the list.');
    return NextResponse.json({ error: null, data: result });
}

export async function DELETE(req: NextRequest) {
    const premiseId = req.nextUrl.searchParams.get('premise_id');
    const id = req.nextUrl.searchParams.get('bank_account_id');
    const user = await authorize(req, premiseId, true);
    if (user instanceof NextResponse) return user;

    const removed = await mutate((store) => {
        const list = store[premiseId!] ?? [];
        const index = list.findIndex((a) => a.bank_account_id === id);
        if (index < 0) return false;
        list.splice(index, 1);
        return true;
    });
    if (!removed) return fail(404, 'not_found', 'Bank account not found.');
    return NextResponse.json({ error: null, data: { deleted: true } });
}
