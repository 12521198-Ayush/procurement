export type DocumentType = 'rfq' | 'invoice' | 'proforma' | 'purchase_order';

export type DocumentPreset = {
    id: string;
    name: string;
    description: string;
    color: string;
    html: string;
    css: string;
};

const documents: Record<DocumentType, { title: string; number: string; dateLabel: string; date: string; summary: string; notesLabel: string; notes: string }> = {
    rfq: {
        title: 'Request for Quotation', number: '{{rfq.number}}', dateLabel: 'Submission deadline', date: '{{rfq.deadline}}',
        summary: '<p class="document-subtitle">{{rfq.title}}</p>', notesLabel: 'Terms and conditions', notes: '{{rfq.terms}}'
    },
    invoice: {
        title: 'Tax Invoice', number: '{{invoice.number}}', dateLabel: 'Invoice date', date: '{{invoice.date}}',
        summary: '<p>Due date: {{invoice.due_date}}</p><p>Tax: {{invoice.tax}}</p><p class="total">Total: {{invoice.total}}</p><p>Status: {{invoice.status}}</p>',
        notesLabel: 'Payment details', notes: '{{invoice.payment_terms}}<br>{{invoice.bank_details}}'
    },
    proforma: {
        title: 'Proforma Invoice', number: '{{proforma.number}}', dateLabel: 'Date', date: '{{proforma.date}}',
        summary: '<p>Valid until: {{proforma.valid_until}}</p><p>Estimated shipping: {{proforma.shipping}}</p><p>Estimated tax: {{proforma.tax}}</p><p class="total">Estimated total: {{proforma.total}}</p>',
        notesLabel: 'Important note', notes: '{{proforma.disclaimer}}'
    },
    purchase_order: {
        title: 'Purchase Order', number: '{{purchase_order.number}}', dateLabel: 'Order date', date: '{{purchase_order.date}}',
        summary: '<p class="total">Order total: {{purchase_order.total}}</p>', notesLabel: 'Authorization', notes: 'Authorized signature: __________________________'
    }
};

export function getDocumentPresets(type: DocumentType): DocumentPreset[] {
    const doc = documents[type];
    const company = '<strong>{{company.name}}</strong><br>{{company.address}}<br>{{company.email}}';
    const vendor = '<strong>{{vendor.name}}</strong><br>{{vendor.email}}';
    const supplierDocument = type === 'invoice' || type === 'proforma';
    const issuer = supplierDocument ? vendor : company;
    const issuerName = supplierDocument ? '{{vendor.name}}' : '{{company.name}}';
    const issuerContact = supplierDocument ? '{{vendor.email}}' : '{{company.address}}<br>{{company.email}}';
    const recipient = supplierDocument ? company : vendor;
    const recipientLabel = supplierDocument ? 'Bill to' : 'Prepared for';
    const meta = `<span class="label">Document number</span><br><strong>${doc.number}</strong><br><span class="label">${doc.dateLabel}</span><br>${doc.date}`;
    const items = '<div class="items">{{items_table}}</div>';
    const notes = `<div class="notes"><span class="label">${doc.notesLabel}</span><p>${doc.notes}</p></div>`;
    const base = `body{font-family:Helvetica,Arial,sans-serif;color:#202b35;font-size:10pt;line-height:1.45}p{margin:0 0 7px}h1{font-size:25pt;line-height:1.15;margin:0}h2{font-size:11pt;margin:0 0 8px}table{width:100%;border-collapse:collapse}.layout td{vertical-align:top}.label{font-size:8pt;font-weight:bold;color:#657481}.items{margin:24px 0 18px}.items th,.items td{padding:9px 7px;text-align:left;vertical-align:top;border-bottom:1px solid #dfe5e7}.items th{font-size:8pt;color:#53616d}.items tr{page-break-inside:avoid}.total{font-weight:bold;font-size:14pt}.notes{margin-top:24px}.notes p{margin-top:6px}.document-subtitle{font-size:13pt;font-weight:bold}`;
    return [
        {
            id: 'executive', name: 'Executive', description: 'Clean lines and a balanced layout', color: '#14685f',
            html: `<div class="executive"><table class="layout"><tr><td class="brand">${issuer}</td><td class="right"><h1>${doc.title}</h1>${meta}</td></tr></table><div class="rule"></div><table class="layout"><tr><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td><td class="right summary">${doc.summary}</td></tr></table>${items}${notes}</div>`,
            css: base + '.executive .brand{font-size:11pt}.executive .right{text-align:right}.executive h1{color:#14685f;margin-bottom:12px}.executive .rule{border-top:3px solid #14685f;margin:24px 0}.executive .label{display:inline-block;margin-top:8px}.executive .summary{width:45%}.executive .items th{background-color:#e8f3f1;color:#14685f}'
        },
        {
            id: 'signature', name: 'Signature', description: 'Confident dark header and clear sections', color: '#27394c',
            html: `<div class="signature"><div class="banner"><table class="layout"><tr><td><div class="company">${issuerName}</div><p>${issuerContact}</p></td><td class="right"><h1>${doc.title}</h1><p>${doc.number}</p></td></tr></table></div><table class="layout details"><tr><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td><td><span class="label">${doc.dateLabel}</span><p>${doc.date}</p></td></tr></table><div class="summary">${doc.summary}</div>${items}${notes}</div>`,
            css: base + '.signature .banner{background-color:#27394c;color:#ffffff;padding:22px}.signature .banner p{margin-top:9px}.signature .company{font-size:15pt;font-weight:bold}.signature .right{text-align:right}.signature .details{margin-top:24px}.signature .details td{width:50%}.signature .details p{margin-top:6px}.signature .summary{margin-top:15px}.signature .items th{background-color:#27394c;color:#ffffff}.signature .notes{border-top:1px solid #cbd4db;padding-top:14px}'
        },
        {
            id: 'minimal', name: 'Minimal', description: 'Airy typography and subtle dividers', color: '#57646b',
            html: `<div class="minimal"><p class="brand">${issuerName}</p><h1>${doc.title}</h1><p class="number">${doc.number}</p><table class="layout details"><tr><td><span class="label">From</span><p>${issuer}</p></td><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td><td><span class="label">${doc.dateLabel}</span><p>${doc.date}</p></td></tr></table><div class="summary">${doc.summary}</div>${items}${notes}</div>`,
            css: base + '.minimal .brand{font-weight:bold;color:#57646b;margin-bottom:30px}.minimal h1{font-size:30pt}.minimal .number{font-size:12pt;color:#657481;margin-top:8px}.minimal .details{border-top:1px solid #aeb8bd;margin-top:24px;padding-top:18px}.minimal .details td{width:33%;padding-top:18px;padding-right:10px}.minimal .details p{margin-top:7px}.minimal .summary{margin-top:20px}.minimal .items th{border-bottom:2px solid #57646b}.minimal .notes{border-top:1px solid #dfe5e7;padding-top:15px}'
        },
        {
            id: 'structured', name: 'Structured', description: 'Organized panels for quick scanning', color: '#245b80',
            html: `<div class="structured"><table class="layout top"><tr><td><h1>${doc.title}</h1><p>${doc.number}</p></td><td class="right">${issuer}</td></tr></table><table class="layout panels"><tr><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td><td><span class="label">${doc.dateLabel}</span><p>${doc.date}</p>${doc.summary}</td></tr></table>${items}${notes}</div>`,
            css: base + '.structured .top{border-bottom:3px solid #245b80}.structured .top td{padding-bottom:18px}.structured h1{color:#245b80}.structured .top p{margin-top:8px}.structured .right{text-align:right}.structured .panels{margin-top:20px}.structured .panels td{width:50%;background-color:#eef4f7;padding:15px}.structured .panels p{margin-top:6px}.structured .items th{background-color:#e5edf1;color:#245b80}.structured .notes{border-left:3px solid #245b80;padding-left:12px}'
        },
        {
            id: 'classic', name: 'Classic', description: 'Traditional document with refined borders', color: '#76533d',
            html: `<div class="classic"><div class="heading"><h1>${doc.title}</h1><p>${doc.number}</p></div><table class="layout parties"><tr><td><span class="label">From</span><p>${issuer}</p></td><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td></tr></table><div class="meta">${meta}</div>${items}<div class="summary">${doc.summary}</div>${notes}</div>`,
            css: base + '.classic .heading{text-align:center;border-top:3px solid #76533d;border-bottom:1px solid #76533d;padding:18px 0}.classic h1{color:#76533d}.classic .heading p{margin-top:8px}.classic .parties{margin-top:20px}.classic .parties td{width:50%;padding-right:15px}.classic .parties p{margin-top:7px}.classic .meta{margin-top:14px}.classic .items th{border-top:1px solid #76533d;border-bottom:1px solid #76533d;color:#76533d}.classic .summary{text-align:right}.classic .notes{border-top:1px solid #d8ccc3;padding-top:14px}'
        },
        {
            id: 'modern', name: 'Modern', description: 'Bold title and warm accent', color: '#a54e36',
            html: `<div class="modern"><table class="layout top"><tr><td><span class="label">${issuerName}</span><h1>${doc.title}</h1><p class="number">${doc.number}</p></td><td class="right">${issuer}</td></tr></table><div class="accent"></div><table class="layout details"><tr><td><span class="label">${recipientLabel}</span><p>${recipient}</p></td><td class="right"><span class="label">${doc.dateLabel}</span><p>${doc.date}</p></td></tr></table><div class="summary">${doc.summary}</div>${items}${notes}</div>`,
            css: base + '.modern .top .label{color:#a54e36}.modern h1{font-size:29pt;margin-top:14px}.modern .number{color:#a54e36;font-weight:bold;margin-top:8px}.modern .right{text-align:right}.modern .accent{border-top:4px solid #a54e36;margin:22px 0}.modern .details td{width:50%}.modern .details p{margin-top:6px}.modern .summary{margin-top:18px}.modern .items th{background-color:#f8efeb;color:#8f432e}.modern .notes{border-top:1px solid #e6d6cf;padding-top:14px}'
        }
    ];
}