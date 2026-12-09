const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ts = require('typescript');

const requests = [];
const saved = [];
const responses = [];
let storageFailure = false;

async function post(url, body) {
    if (url === '/procurement/vendors/tds-response') {
        if (storageFailure) throw new Error('storage unavailable');
        const profile = body.response && (body.response.tds_profile || body.response.profile || body.response.data || body.response);
        if (profile && ((profile.premise_id && profile.premise_id !== body.premise_id) || (profile.vendor_id && profile.vendor_id !== body.vendor_id))) throw new Error('wrong scope');
        saved.push(body);
        return { response_id: 'response-' + saved.length, status: body.status, response: body.response };
    }
    requests.push({ url, body });
    return {};
}

async function fetchMock(url, options) {
    requests.push({ url: String(url), options });
    const next = responses.shift();
    if (!next) throw new Error('Unexpected fetch');
    return new Response(next.body === null ? null : JSON.stringify(next.body), { status: next.status, headers: { 'Content-Type': 'application/json' } });
}

function load(filename, modules) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', filename), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(js, { module, exports: module.exports, require: (name) => {
        if (!(name in modules)) throw new Error('Unexpected import: ' + name);
        return modules[name];
    }, fetch: fetchMock, URLSearchParams, process, Date, Error, Number, String, JSON, Array, Intl });
    return module.exports;
}

const accounting = load('accounting.ts', { react: {}, './auth': {}, './api': { post } });
const sync = load('accounts-sync.ts', { './api': { post }, './accounting': accounting });
const vendorNames = load('vendor-report-names.ts', { react: {}, './api': { post }, './auth': {} });
const profile = { success: true, tds_profile: { premise_id: 'p1', vendor_id: 'v1', tds_applicable: true, is_active: true, section_code: '194C', tds_rate: 2.15, effective_from: '2026-04-01', effective_to: null, deduction_basis: 'TAXABLE_AMOUNT', deduction_trigger: 'INVOICE_BOOKING' } };
const queue = (status, body) => responses.push({ status, body });

async function main() {
    const names = vendorNames.vendorNameMap([
        { vendor_id: 'v1', company_name: 'Alpha', gst_number: 'GST1', pan_number: 'PAN1' },
        { vendor_id: 'v2', company_name: 'Beta', gst_number: 'GST1', pan_number: 'PAN2' }
    ]);
    assert.strictEqual(vendorNames.reportVendorName(names, 'v1'), 'Alpha');
    assert.strictEqual(vendorNames.reportVendorName(names, 'pan2'), 'Beta');
    assert.strictEqual(vendorNames.reportVendorName(names, 'gst1'), '');
    assert.strictEqual(vendorNames.reportVendorName(names, 'missing'), '');
    queue(200, profile);
    const active = await accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01');
    assert.strictEqual(JSON.stringify(active.terms), JSON.stringify({ section: '194C', rate: 2.15 }));
    assert.strictEqual(active.responseId, 'response-1');
    assert.strictEqual(JSON.stringify(saved[0].response), JSON.stringify(profile));
    assert.strictEqual(saved[0].premise_id, 'p1');
    assert.strictEqual(saved[0].vendor_id, 'v1');
    for (const changed of [
        { is_active: false }, { tds_applicable: false },
        { effective_from: '2027-01-01' }, { effective_to: '2026-11-30' }
    ]) {
        queue(200, { success: true, tds_profile: { ...profile.tds_profile, ...changed } });
        assert.strictEqual((await accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01')).terms, null);
    }
    queue(404, { success: false, error: 'Vendor TDS profile not found.', premise_id: 'p1', vendor_id: 'v1' });
    assert.strictEqual((await accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01')).terms, null);
    assert.strictEqual(saved[saved.length - 1].status, 404);
    queue(404, { error: 'Not Found' });
    await assert.rejects(() => accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01'));
    for (const changed of [{ tds_rate: 'bad' }, { effective_from: '2026-02-30' }, { deduction_trigger: 'PAYMENT' }, { tds_applicable: 'false' }]) {
        queue(200, { success: true, tds_profile: { ...profile.tds_profile, ...changed } });
        await assert.rejects(() => accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01'));
    }
    queue(200, { success: true, tds_profile: { ...profile.tds_profile, vendor_id: 'other' } });
    await assert.rejects(() => accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01'));
    queue(503, { error: 'offline' });
    await assert.rejects(() => accounting.getVendorTdsProfile('p1', 'v1', '2026-12-01'), /offline/);
    assert.strictEqual(saved[saved.length - 1].status, 503);

    const input = { vendor_id: 'v1', vendor_name: 'Vendor', vendor_pan: 'ABCDE1234F', tds_applicable: true, tds_section: '194C', tds_rate: 2.15, effective_from: '2026-04-01' };
    queue(200, { success: true, id: 'profile-id' });
    await accounting.saveVendorTdsProfile('p1', input);
    assert.strictEqual(saved[saved.length - 1].source, 'post');
    assert.strictEqual(saved[saved.length - 1].response.id, 'profile-id');
    storageFailure = true;
    queue(200, { success: true });
    await assert.rejects(() => accounting.saveVendorTdsProfile('p1', input), /Check accounts before retrying/);
    storageFailure = false;

    requests.length = 0;
    queue(200, { success: true });
    await sync.postInvoiceToAccounts('p1', { tax_invoice_id: 'i1', vendor_id: 'v1', vendor_name: 'Vendor', vendor_gstin: 'gst', society_gstin: 'society-gst', invoice_number: 'INV-1', invoice_date: '2026-12-01T00:00:00Z', hsn_sac_code: '9987', subtotal_minor: 100000, expense_account_id: '6100' });
    assert.strictEqual(requests.filter((r) => r.url.endsWith('/invoice')).length, 1);
    assert.strictEqual(requests.filter((r) => r.url.endsWith('/ap-payment')).length, 0);
    const invoiceBody = JSON.parse(requests[0].options.body);
    assert.strictEqual(invoiceBody.vendor_id, 'v1');
    assert.strictEqual(invoiceBody.premise_id, 'p1');
    assert.strictEqual(invoiceBody.base_amount, 1000);
    assert.strictEqual('tds_rate' in invoiceBody, false);

    requests.length = 0;
    queue(200, { success: true });
    assert.strictEqual((await sync.postPaymentsToAccounts('p1', [{ payment_id: 'pay1', vendor_id: 'v1', invoice_number: 'INV-1', amount_minor: 97000, paid_at: '2026-12-02T00:00:00Z', payment_number: 'PAY-1' }])).length, 0);
    assert.strictEqual(requests.filter((r) => r.url.endsWith('/ap-payment')).length, 1);
    const paymentBody = JSON.parse(requests[0].options.body);
    assert.strictEqual(paymentBody.vendor_id, 'v1');
    assert.strictEqual(paymentBody.invoice_number, 'INV-1');
    assert.strictEqual(paymentBody.amount, 970);
    assert.strictEqual('tds_rate' in paymentBody, false);
    assert.strictEqual(responses.length, 0);
    console.log('Accounting TDS response and invoice/payment tests passed.');
}

main().catch((err) => { console.error(err); process.exitCode = 1; });