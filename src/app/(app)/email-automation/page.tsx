'use client';

import { useEffect, useState } from 'react';
import { Edit, Plus, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/PageHeader';
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field';
import { Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/lib/auth';
import { post } from '@/lib/api';
import { useList, useResource } from '@/lib/hooks';
import { buildEmailHtml, emailDesignFromHtml, emailDesigns, emailStarters } from './presets';

type Event = { event_type: string; label: string; document_type: string };
type EmailTemplate = { template_id: string; name: string; document_type: string; subject: string; plain_body: string; html_body?: string };
type DocumentTemplate = { template_id: string; name: string; document_type: string };
type Rule = { rule_id: string; name: string; event_type: string; email_template_id: string; document_template_id: string | null; recipient_type: string; recipient_email: string | null; cc: string[]; bcc: string[]; enabled: boolean };
type Log = { job_id: string; event_type: string; recipient?: string; status: string; attempts: number; created_at: string; sent_at?: string; error?: string; attachment_key?: string };
type Registry = { schema: { variables: { path: string; label: string }[] }; sample: Record<string, unknown> };
const types = [{ value: 'rfq', label: 'RFQ' }, { value: 'proforma', label: 'Proforma invoice' }, { value: 'invoice', label: 'Invoice' }, { value: 'purchase_order', label: 'Purchase order' }];

function previewHtml(html: string, sample?: Record<string, unknown>) {
    const rendered = html.replace(/{{\s*([\w.]+)\s*}}/g, (match, path: string) => {
        let value: unknown = sample;
        for (const part of path.split('.')) {
            if (!value || typeof value !== 'object') return match;
            value = (value as Record<string, unknown>)[part];
        }
        return typeof value === 'string' || typeof value === 'number'
            ? String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            : match;
    });
    return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0;padding:16px;background:#f1f4f4}</style></head><body>${rendered}</body></html>`;
}

export default function EmailAutomationPage() {
    const { user, activePremiseId } = useAuth();
    const toast = useToast();
    const [tab, setTab] = useState('rules');
    const [busy, setBusy] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
    const [templateForm, setTemplateForm] = useState(false);
    const [templateName, setTemplateName] = useState('');
    const [templateType, setTemplateType] = useState('rfq');
    const [subject, setSubject] = useState('');
    const [body, setBody] = useState('');
    const [design, setDesign] = useState<string | null>('executive');
    const [editingRule, setEditingRule] = useState<Rule | null>(null);
    const [ruleForm, setRuleForm] = useState(false);
    const [ruleName, setRuleName] = useState('');
    const [eventType, setEventType] = useState('RFQ_PUBLISHED');
    const [emailTemplateId, setEmailTemplateId] = useState('');
    const [documentTemplateId, setDocumentTemplateId] = useState('');
    const [recipientType, setRecipientType] = useState('vendor');
    const [recipientEmail, setRecipientEmail] = useState('');
    const [cc, setCc] = useState('');
    const [bcc, setBcc] = useState('');
    const [enabled, setEnabled] = useState(false);
    const events = useResource<Event[]>('/procurement/email-automation/events');
    const templates = useList<EmailTemplate>('/procurement/email-automation/templates/list', {}, { limit: 200 });
    const documents = useList<DocumentTemplate>('/procurement/document-templates/list', {}, { limit: 200 });
    const rules = useList<Rule>('/procurement/email-automation/rules/list', {}, { limit: 200 });
    const logs = useList<Log>('/procurement/email-automation/logs/list', {}, { limit: 20 });
    const registry = useResource<Registry>(templateForm ? '/procurement/document-templates/registry' : null, { document_type: templateType });
    const selectedEvent = events.data?.find((event) => event.event_type === eventType);
    useEffect(() => { setRuleForm(false); setTemplateForm(false); }, [activePremiseId]);
    useEffect(() => { if (new URLSearchParams(window.location.search).get('tab') === 'templates') setTab('templates'); }, []);

    function openTemplate(template?: EmailTemplate) {
        setEditingTemplate(template || null); setTemplateName(template?.name || ''); setTemplateType(template?.document_type || 'rfq');
        setSubject(template?.subject || ''); setBody(template?.plain_body || '');
        setDesign(template ? emailDesignFromHtml(template.html_body || '') : 'executive'); setTemplateForm(true);
    }
    function useStarter(eventType: string) {
        const starter = emailStarters.find((item) => item.event === eventType && item.type === templateType);
        if (!starter) return;
        if ((subject || body) && !window.confirm('Replace the current subject and message with this starter?')) return;
        setSubject(starter.subject); setBody(starter.body); setTemplateName((current) => current || starter.name);
    }
    function changeTemplateType(nextType: string) {
        if (nextType === templateType) return;
        if ((subject || body) && !window.confirm('Changing document type clears the current subject and message. Continue?')) return;
        setTemplateType(nextType); setSubject(''); setBody('');
    }
    function openRule(rule?: Rule) {
        setEditingRule(rule || null); setRuleName(rule?.name || ''); setEventType(rule?.event_type || 'RFQ_PUBLISHED');
        setEmailTemplateId(rule?.email_template_id || ''); setDocumentTemplateId(rule?.document_template_id || '');
        setRecipientType(rule?.recipient_type || 'vendor'); setRecipientEmail(rule?.recipient_email || '');
        setCc((rule?.cc || []).join(', ')); setBcc((rule?.bcc || []).join(', ')); setEnabled(rule?.enabled || false); setRuleForm(true);
    }
    async function saveTemplate() {
        if (!design && body !== (editingTemplate?.plain_body || '') && !window.confirm('Editing this message will replace its existing custom formatting with a plain layout. Continue?')) return;
        setBusy(true);
        try {
            const html = !design && body === (editingTemplate?.plain_body || '') && editingTemplate?.html_body ? editingTemplate.html_body : buildEmailHtml(design || 'plain', body);
            await post('/procurement/email-automation/templates/save', { template_id: editingTemplate?.template_id, name: templateName, document_type: templateType, subject, plain_body: body, html_body: html });
            toast.success('Email template saved'); setTemplateForm(false); templates.reload();
        } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
    }
    async function saveRule() {
        setBusy(true);
        try {
            await post('/procurement/email-automation/rules/save', { rule_id: editingRule?.rule_id, name: ruleName, event_type: eventType, email_template_id: emailTemplateId, document_template_id: documentTemplateId || null, recipient_type: recipientType, recipient_email: recipientEmail, cc: cc.split(',').map((value) => value.trim()).filter(Boolean), bcc: bcc.split(',').map((value) => value.trim()).filter(Boolean), enabled });
            toast.success('Rule saved'); setRuleForm(false); rules.reload();
        } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
    }
    async function remove(path: string, id: Record<string, string>, name: string, reload: () => void) {
        if (!window.confirm(`Delete ${name}?`)) return;
        setBusy(true);
        try { await post(path, id); reload(); toast.success('Deleted'); }
        catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
    }
    if (user?.role !== 'Procurement Admin') return <p className="text-sm text-muted">Only procurement administrators can manage email automation.</p>;
    const errors = [events.error, templates.error, documents.error, rules.error, logs.error].filter(Boolean);
    return <div key={activePremiseId}>
        <PageHeader title="Email Automation" subtitle="Configure event notifications and review delivery" />
        <div className="mb-5"><Tabs tabs={[{ value: 'rules', label: 'Event rules' }, { value: 'templates', label: 'Email templates' }, { value: 'logs', label: 'Delivery log' }]} active={tab} onChange={(value) => { setTab(value); setRuleForm(false); setTemplateForm(false); }} /></div>
        {errors.length > 0 && <p className="mb-4 text-sm text-red-600">{errors[0]}</p>}
        {tab === 'templates' && (templateForm ? <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2"><Field label="Name"><Input value={templateName} onChange={(event) => setTemplateName(event.target.value)} /></Field><Field label="Document type"><Select options={types} disabled={!!editingTemplate} value={templateType} onChange={(event) => changeTemplateType(event.target.value)} /></Field></div>
            <Field label="Event starter"><Select value="" onChange={(event) => useStarter(event.target.value)} placeholder="Choose a starter message" options={emailStarters.filter((item) => item.type === templateType && events.data?.some((event) => event.event_type === item.event)).map((item) => ({ value: item.event, label: item.label }))} /></Field>
            <div><h2 className="mb-2 text-sm font-semibold">Email design</h2><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{emailDesigns.map((item) => <button key={item.id} type="button" aria-pressed={design === item.id} onClick={() => setDesign(item.id)} className={`flex items-center gap-3 rounded border bg-white p-3 text-left ${design === item.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-line'}`}><span className="h-9 w-1 shrink-0" style={{ backgroundColor: item.color }} /><span><span className="block text-sm font-semibold">{item.name}</span><span className="block text-xs text-muted">{item.description}</span></span></button>)}</div>{!design && <p className="mt-2 text-xs text-muted">Existing custom formatting will be preserved unless you choose a design or edit the message.</p>}</div>
            <Field label="Subject"><Input value={subject} onChange={(event) => setSubject(event.target.value)} /></Field>
            <Field label="Message"><Textarea rows={10} value={body} onChange={(event) => setBody(event.target.value)} /></Field>
            <div className="flex flex-wrap gap-2"><select aria-label="Insert variable into message" className="rounded border border-line px-2 py-1 text-sm" value="" onChange={(event) => { if (event.target.value) setBody((value) => value + `{{${event.target.value}}}`); }}><option value="">Insert variable into message</option>{registry.data?.schema.variables.map((field) => <option key={field.path} value={field.path}>{field.label}</option>)}</select><select aria-label="Insert variable into subject" className="rounded border border-line px-2 py-1 text-sm" value="" onChange={(event) => { if (event.target.value) setSubject((value) => value + `{{${event.target.value}}}`); }}><option value="">Insert variable into subject</option>{registry.data?.schema.variables.map((field) => <option key={field.path} value={field.path}>{field.label}</option>)}</select></div>
            <div><h2 className="mb-2 text-sm font-semibold">Email preview</h2><iframe title="Email preview" sandbox="" srcDoc={previewHtml(!design && body === (editingTemplate?.plain_body || '') && editingTemplate?.html_body ? editingTemplate.html_body : buildEmailHtml(design || 'plain', body), registry.data?.sample)} className="h-80 w-full border border-line bg-white" /></div>
            <div className="flex gap-2"><button className="btn-ghost" onClick={() => setTemplateForm(false)}>Cancel</button><button className="btn-primary" disabled={busy || !templateName.trim() || !subject.trim() || !body.trim()} onClick={saveTemplate}><Save className="h-4 w-4" /> Save</button></div>
        </div> : <div><div className="mb-4 flex justify-end"><button className="btn-primary" onClick={() => openTemplate()}><Plus className="h-4 w-4" /> New email template</button></div>
            {templates.loading ? <p className="text-sm text-muted">Loading...</p> : templates.rows.length === 0 ? <p className="text-sm text-muted">No email templates yet.</p> : <div className="divide-y border border-line bg-white">{templates.rows.map((template) => <div key={template.template_id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><div className="font-medium">{template.name}</div><div className="text-muted">{types.find((type) => type.value === template.document_type)?.label} · {template.subject}</div></div><div className="flex gap-3"><button title="Edit" aria-label="Edit" onClick={() => openTemplate(template)}><Edit className="h-4 w-4" /></button><button title="Delete" aria-label="Delete" disabled={busy} onClick={() => remove('/procurement/email-automation/templates/delete', { template_id: template.template_id }, template.name, templates.reload)}><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
        </div>)}
        {tab === 'rules' && (ruleForm ? <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2"><Field label="Rule name"><Input value={ruleName} onChange={(event) => setRuleName(event.target.value)} /></Field><Field label="Event"><Select disabled={!!editingRule} value={eventType} onChange={(event) => { setEventType(event.target.value); setEmailTemplateId(''); setDocumentTemplateId(''); }} options={(events.data || []).map((item) => ({ value: item.event_type, label: item.label }))} /></Field>
            <Field label="Email template"><Select value={emailTemplateId} onChange={(event) => setEmailTemplateId(event.target.value)} placeholder="Select email template" options={templates.rows.filter((item) => item.document_type === selectedEvent?.document_type).map((item) => ({ value: item.template_id, label: item.name }))} /></Field>
            <Field label="PDF attachment"><Select value={documentTemplateId} onChange={(event) => setDocumentTemplateId(event.target.value)} placeholder="No attachment" options={documents.rows.filter((item) => item.document_type === selectedEvent?.document_type).map((item) => ({ value: item.template_id, label: item.name }))} /></Field>
            <Field label="Recipient"><Select value={recipientType} onChange={(event) => setRecipientType(event.target.value)} options={[{ value: 'vendor', label: 'Event vendor' }, { value: 'fixed', label: 'Specific email address' }]} /></Field>
            {recipientType === 'fixed' && <Field label="Recipient email"><Input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} /></Field>}
            <Field label="CC"><Input value={cc} onChange={(event) => setCc(event.target.value)} placeholder="address@example.com, ..." /></Field><Field label="BCC"><Input value={bcc} onChange={(event) => setBcc(event.target.value)} placeholder="address@example.com, ..." /></Field></div>
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted"><span>Document type: {types.find((type) => type.value === selectedEvent?.document_type)?.label || '-'}</span><Link className="text-brand-700" href="/email-automation?tab=templates" target="_blank" rel="noopener noreferrer">Manage email templates</Link><Link className="text-brand-700" href="/document-designer" target="_blank" rel="noopener noreferrer">Manage PDF templates</Link><button className="btn-ghost" type="button" onClick={() => { templates.reload(); documents.reload(); }}>Refresh templates</button></div>
            <Checkbox label="Enable rule" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            <div className="flex gap-2"><button className="btn-ghost" onClick={() => setRuleForm(false)}>Cancel</button><button className="btn-primary" disabled={busy || !ruleName.trim() || !emailTemplateId || (recipientType === 'fixed' && !recipientEmail.trim())} onClick={saveRule}><Save className="h-4 w-4" /> Save</button></div>
        </div> : <div><div className="mb-4 flex justify-end"><button className="btn-primary" onClick={() => openRule()}><Plus className="h-4 w-4" /> New rule</button></div>
            {rules.loading ? <p className="text-sm text-muted">Loading...</p> : rules.rows.length === 0 ? <p className="text-sm text-muted">No event rules yet.</p> : <div className="divide-y border border-line bg-white">{rules.rows.map((rule) => <div key={rule.rule_id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><div className="font-medium">{rule.name}</div><div className="text-muted">{events.data?.find((item) => item.event_type === rule.event_type)?.label || rule.event_type} · {rule.enabled ? 'Enabled' : 'Disabled'}</div><div className="mt-1 text-xs text-muted">Email: {templates.rows.find((item) => item.template_id === rule.email_template_id)?.name || 'Unavailable'} · PDF: {rule.document_template_id ? documents.rows.find((item) => item.template_id === rule.document_template_id)?.name || 'Unavailable' : 'None'}</div></div><div className="flex gap-3"><button title="Edit" aria-label="Edit" onClick={() => openRule(rule)}><Edit className="h-4 w-4" /></button><button title="Delete" aria-label="Delete" disabled={busy} onClick={() => remove('/procurement/email-automation/rules/delete', { rule_id: rule.rule_id }, rule.name, rules.reload)}><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
        </div>)}
        {tab === 'logs' && <div><div className="mb-4 flex justify-end"><button className="btn-ghost" onClick={logs.reload}>Refresh</button></div><div className="overflow-x-auto border border-line bg-white"><table className="w-full text-left text-sm"><thead className="border-b bg-slate-50 text-muted"><tr>{['Time', 'Event', 'Recipient', 'Status', 'Attempts', 'Attachment', 'Error'].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{logs.rows.map((log) => <tr key={log.job_id} className="border-b last:border-0"><td className="p-3">{new Date(log.created_at).toLocaleString()}</td><td className="p-3">{events.data?.find((item) => item.event_type === log.event_type)?.label || log.event_type}</td><td className="p-3">{log.recipient || '-'}</td><td className="p-3">{log.status.replace('_', ' ')}</td><td className="p-3">{log.attempts}</td><td className="p-3">{log.attachment_key ? 'Attached' : '-'}</td><td className="p-3">{log.error || '-'}</td></tr>)}</tbody></table>{!logs.loading && !logs.rows.length && <p className="p-3 text-sm text-muted">No automation jobs yet.</p>}</div><div className="mt-3 flex items-center justify-end gap-3 text-sm"><button className="btn-ghost" disabled={logs.page <= 1} onClick={() => logs.setPage(logs.page - 1)}>Previous</button><span>Page {logs.page}</span><button className="btn-ghost" disabled={logs.page * logs.limit >= logs.total} onClick={() => logs.setPage(logs.page + 1)}>Next</button></div></div>}
    </div>;
}