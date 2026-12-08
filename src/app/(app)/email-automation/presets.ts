export type EmailDesign = { id: string; name: string; description: string; color: string };
export type EmailStarter = { event: string; type: string; label: string; name: string; subject: string; body: string };

export const emailDesigns: EmailDesign[] = [
    { id: 'plain', name: 'Plain', description: 'Simple and direct', color: '#66717a' },
    { id: 'executive', name: 'Executive', description: 'Clean professional header', color: '#176a63' },
    { id: 'signature', name: 'Signature', description: 'Confident dark masthead', color: '#27394c' },
    { id: 'minimal', name: 'Minimal', description: 'Quiet lines and open space', color: '#69757b' },
    { id: 'structured', name: 'Structured', description: 'Clear sections and cool tones', color: '#285e7d' },
    { id: 'modern', name: 'Modern', description: 'Warm accent and bold title', color: '#a54e36' }
];

export const emailStarters: EmailStarter[] = [
    { event: 'RFQ_PUBLISHED', type: 'rfq', label: 'RFQ published', name: 'RFQ invitation', subject: 'Request for quotation: {{rfq.number}}', body: 'Hello,\n\nYou are invited to submit a quotation for {{rfq.title}}.\n\nReference: {{rfq.number}}\nSubmission deadline: {{rfq.deadline}}\n\nPlease review the request and submit your quotation before the deadline.\n\nRegards,\n{{company.name}}' },
    { event: 'RFQ_REMINDER', type: 'rfq', label: 'RFQ deadline reminder', name: 'RFQ deadline reminder', subject: 'Reminder: quotation due for {{rfq.number}}', body: 'Hello,\n\nThis is a reminder that the quotation for {{rfq.title}} is due on {{rfq.deadline}}.\n\nReference: {{rfq.number}}\n\nPlease submit your quotation before the deadline.\n\nRegards,\n{{company.name}}' },
    { event: 'PI_CREATED', type: 'proforma', label: 'Proforma created', name: 'Proforma created', subject: 'Proforma invoice created: {{proforma.number}}', body: 'Hello,\n\nProforma invoice {{proforma.number}} has been created.\n\nDate: {{proforma.date}}\nValid until: {{proforma.valid_until}}\nEstimated total: {{proforma.total}}\n\nPlease review the details.\n\nRegards,\n{{company.name}}' },
    { event: 'PI_SUBMITTED', type: 'proforma', label: 'Proforma submitted', name: 'Proforma submitted', subject: 'Proforma invoice submitted: {{proforma.number}}', body: 'Hello,\n\nProforma invoice {{proforma.number}} has been submitted for review.\n\nValid until: {{proforma.valid_until}}\nEstimated total: {{proforma.total}}\n\nPlease review the details.\n\nRegards,\n{{company.name}}' },
    { event: 'PI_APPROVED', type: 'proforma', label: 'Proforma approved', name: 'Proforma approved', subject: 'Proforma invoice approved: {{proforma.number}}', body: 'Hello,\n\nProforma invoice {{proforma.number}} has been approved.\n\nEstimated total: {{proforma.total}}\n\nPlease review the details and proceed with the next steps.\n\nRegards,\n{{company.name}}' },
    { event: 'INVOICE_SUBMITTED', type: 'invoice', label: 'Tax invoice submitted', name: 'Invoice submitted', subject: 'Invoice submitted: {{invoice.number}}', body: 'Hello,\n\nInvoice {{invoice.number}} has been submitted for review.\n\nInvoice date: {{invoice.date}}\nTotal: {{invoice.total}}\n\nPlease review the invoice details.\n\nRegards,\n{{company.name}}' },
    { event: 'PO_SENT', type: 'purchase_order', label: 'Purchase order issued', name: 'Purchase order issued', subject: 'Purchase order: {{purchase_order.number}}', body: 'Hello,\n\nPurchase order {{purchase_order.number}} has been issued.\n\nOrder date: {{purchase_order.date}}\nOrder total: {{purchase_order.total}}\n\nPlease review the order details.\n\nRegards,\n{{company.name}}' }
];

function escapeText(value: string) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
}

export function buildEmailHtml(designId: string, message: string): string {
    const text = escapeText(message);
    const design = emailDesigns.find((item) => item.id === designId) || emailDesigns[0];
    if (design.id === 'plain') return `<div class="email-design-plain"><p>${text}</p></div>`;
    const content = `<div style="font-size:15px;line-height:1.6;color:#29343b;padding:24px">${text}</div>`;
    const footer = '<div style="font-size:12px;color:#66757d;border-top:1px solid #e0e6e8;padding:15px 24px">{{company.name}}<br>{{company.email}}</div>';
    const wrapper = 'font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;background-color:#ffffff';
    if (design.id === 'signature') return `<div class="email-design-signature" style="${wrapper};border:1px solid #dfe5e8"><div style="background-color:#27394c;color:#ffffff;font-size:19px;font-weight:bold;padding:22px 24px">{{company.name}}</div>${content}${footer}</div>`;
    if (design.id === 'minimal') return `<div class="email-design-minimal" style="${wrapper}"><div style="color:#4d5e66;font-size:16px;font-weight:bold;border-bottom:1px solid #cbd4d8;padding:20px 24px">{{company.name}}</div>${content}${footer}</div>`;
    if (design.id === 'structured') return `<div class="email-design-structured" style="${wrapper};border:1px solid #dbe5e9"><div style="background-color:#eaf2f5;color:#285e7d;font-size:18px;font-weight:bold;padding:20px 24px">{{company.name}}</div>${content}${footer}</div>`;
    if (design.id === 'modern') return `<div class="email-design-modern" style="${wrapper};border:1px solid #eadbd5"><div style="color:#a54e36;font-size:20px;font-weight:bold;border-bottom:4px solid #a54e36;padding:20px 24px">{{company.name}}</div>${content}${footer}</div>`;
    return `<div class="email-design-executive" style="${wrapper};border:1px solid #dde7e5"><div style="color:#176a63;font-size:18px;font-weight:bold;border-top:5px solid #176a63;padding:20px 24px">{{company.name}}</div>${content}${footer}</div>`;
}

export function emailDesignFromHtml(html: string): string | null {
    const element = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
    return emailDesigns.find((design) => element?.classList.contains(`email-design-${design.id}`))?.id || null;
}