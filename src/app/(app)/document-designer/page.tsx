'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Eye, FilePlus2, ImagePlus, LayoutTemplate, Save, Star, Trash2, X } from 'lucide-react';
import type { Editor } from 'grapesjs';
import 'grapesjs/dist/css/grapes.min.css';
import { PageHeader } from '@/components/ui/PageHeader';
import { Field, Input, Select } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { api, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useList, useResource } from '@/lib/hooks';
import { getDocumentPresets, type DocumentPreset, type DocumentType } from './presets';

type Template = { template_id: string; name: string; document_type: string; html: string; css: string; paper_size: string; margin_inches: number; header_html?: string; footer_html?: string; show_page_numbers?: boolean; is_default?: boolean };
type Variable = { path: string; label: string };
type Registry = { schema: { variables: Variable[] }; sample: Record<string, unknown> };
const types = [
    { value: 'rfq', label: 'RFQ' },
    { value: 'invoice', label: 'Invoice' },
    { value: 'proforma', label: 'Proforma invoice' },
    { value: 'purchase_order', label: 'Purchase order' }
];
const initialHtml = '<h1>{{company.name}}</h1><p>{{vendor.name}}</p><div>{{items_table}}</div>';
const initialCss = 'body { font-family: Helvetica; color: #202938; } table { width: 100%; } th, td { padding: 8px; border-bottom: 1px solid #dddddd; text-align: left; }';

function presetPreview(preset: DocumentPreset, type: DocumentType) {
    const values: Record<string, string> = {
        'company.name': 'Sample Society', 'company.address': '12 Park Road', 'company.email': 'office@example.com',
        'vendor.name': 'Example Supplier', 'vendor.email': 'vendor@example.com',
        'rfq.number': 'RFQ-1001', 'rfq.title': 'Maintenance supplies', 'rfq.deadline': '31 Dec 2026', 'rfq.terms': 'Please submit your quotation before the deadline.',
        'invoice.number': 'INV-1001', 'invoice.date': '01 Dec 2026', 'invoice.due_date': '31 Dec 2026', 'invoice.total': '1,180.00', 'invoice.tax': '180.00', 'invoice.status': 'Unpaid', 'invoice.payment_terms': 'Pay within 30 days', 'invoice.bank_details': 'Bank account details',
        'proforma.number': 'PI-1001', 'proforma.date': '01 Dec 2026', 'proforma.valid_until': '31 Dec 2026', 'proforma.total': '1,180.00', 'proforma.shipping': '0.00', 'proforma.tax': '180.00', 'proforma.disclaimer': 'This is not a tax invoice.',
        'purchase_order.number': 'PO-1001', 'purchase_order.date': '01 Dec 2026', 'purchase_order.total': '1,180.00'
    };
    const priceHeaders = type === 'rfq' ? '' : '<th>Unit price</th><th>Line total</th>';
    const prices = type === 'rfq' ? '' : '<td>500.00</td><td>1,000.00</td>';
    const table = `<table><thead><tr><th>Item name</th><th>Quantity</th><th>Unit</th>${priceHeaders}</tr></thead><tbody><tr><td>Maintenance material</td><td>2</td><td>Nos</td>${prices}</tr></tbody></table>`;
    const html = preset.html.replace('{{items_table}}', table).replace(/{{([^}]+)}}/g, (_, key: string) => values[key.trim()] || '');
    return `<!doctype html><html><head><style>${preset.css} body{margin:24px}</style></head><body>${html}</body></html>`;
}

export default function DocumentDesignerPage() {
    const { user, activePremiseId } = useAuth();
    const toast = useToast();
    const list = useList<Template>('/procurement/document-templates/list', {}, { limit: 200 });
    const [editing, setEditing] = useState<Template | null>(null);
    const [creating, setCreating] = useState(false);
    const [type, setType] = useState<DocumentType>('rfq');
    const [name, setName] = useState('');
    const [paper, setPaper] = useState('A4');
    const [margin, setMargin] = useState('0.4');
    const [header, setHeader] = useState('');
    const [footer, setFooter] = useState('');
    const [pageNumbers, setPageNumbers] = useState(true);
    const [busy, setBusy] = useState(false);
    const [sample, setSample] = useState('');
    const [previewUrl, setPreviewUrl] = useState('');
    const [galleryOpen, setGalleryOpen] = useState(false);
    const [editorReady, setEditorReady] = useState(false);
    const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
    const host = useRef<HTMLDivElement>(null);
    const editor = useRef<Editor | null>(null);
    const isEditing = creating || !!editing;
    const registry = useResource<Registry>(isEditing ? '/procurement/document-templates/registry' : null, { document_type: type });

    useEffect(() => {
        if (registry.data) setSample(JSON.stringify(registry.data.sample, null, 2));
    }, [registry.data]);

    useEffect(() => {
        if (!isEditing || !host.current) return;
        let cancelled = false;
        import('grapesjs').then(({ default: grapesjs }) => {
            if (cancelled || !host.current) return;
            const instance = grapesjs.init({
                container: host.current,
                height: '620px',
                storageManager: false,
                components: editing?.html || initialHtml,
                style: editing?.css || initialCss,
                blockManager: { blocks: [
                    { id: 'text', label: 'Text', content: '<p>Text</p>' },
                    { id: 'heading', label: 'Heading', content: '<h2>Heading</h2>' },
                    { id: 'divider', label: 'Divider', content: '<hr>' },
                    { id: 'signature', label: 'Signature', content: '<p>Authorized signature<br>____________________</p>' },
                    { id: 'items', label: 'Items table', content: '<div>{{items_table}}</div>' }
                ] },
                assetManager: { upload: false }
            });
            editor.current = instance;
            setEditorReady(true);
        }).catch(() => toast.error('Could not load the document editor'));
        return () => { cancelled = true; editor.current?.destroy(); editor.current = null; setEditorReady(false); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing?.template_id, creating]);

    useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
    useEffect(() => { setEditing(null); setCreating(false); setPreviewUrl(''); }, [activePremiseId]);

    function open(template?: Template) {
        setEditing(template || null);
        setCreating(!template);
        setName(template?.name || '');
        setType(types.some((item) => item.value === template?.document_type) ? template!.document_type as DocumentType : 'rfq');
        setPaper(template?.paper_size || 'A4');
        setMargin(String(template?.margin_inches ?? 0.4));
        setHeader(template?.header_html || '');
        setFooter(template?.footer_html || '');
        setPageNumbers(template?.show_page_numbers ?? true);
        setPreviewUrl('');
        setSelectedPreset(null);
        setGalleryOpen(!template);
    }

    function applyPreset(preset: DocumentPreset) {
        if (!editor.current) return;
        if (!window.confirm('Replace the current document layout with this design?')) return;
        editor.current.setComponents(preset.html);
        editor.current.setStyle(preset.css);
        setName((current) => current || `${preset.name} - ${types.find((item) => item.value === type)?.label}`);
        setSelectedPreset(preset.id);
        setGalleryOpen(false);
        setPreviewUrl('');
    }

    function changeType(nextType: DocumentType) {
        if (nextType === type) return;
        if (selectedPreset) {
            if (!window.confirm('Changing document type replaces the current design. Continue?')) return;
            const replacement = getDocumentPresets(nextType).find((preset) => preset.id === selectedPreset);
            if (replacement && editor.current) {
                editor.current.setComponents(replacement.html);
                editor.current.setStyle(replacement.css);
            }
            const previousName = `${getDocumentPresets(type).find((preset) => preset.id === selectedPreset)?.name} - ${types.find((item) => item.value === type)?.label}`;
            if (name === previousName && replacement) setName(`${replacement.name} - ${types.find((item) => item.value === nextType)?.label}`);
        }
        setType(nextType);
        setPreviewUrl('');
    }

    function payload() {
        if (!editor.current) throw new Error('Editor is still loading');
        return { name, document_type: type, paper_size: paper, margin_inches: Number(margin), header_html: header, footer_html: footer, show_page_numbers: pageNumbers, html: editor.current.getHtml(), css: editor.current.getCss() || '' };
    }

    async function save() {
        setBusy(true);
        try {
            const saved = await post<Template>('/procurement/document-templates/save', { ...payload(), template_id: editing?.template_id });
            toast.success('Template saved');
            list.reload();
            setCreating(false);
            setEditing(saved);
        } catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
    }

    async function preview() {
        setBusy(true);
        try {
            const data = JSON.parse(sample);
            const response = await api.post('/procurement/document-templates/preview', { ...payload(), document_data: data }, { responseType: 'blob', timeout: 45000 });
            setPreviewUrl(URL.createObjectURL(response.data));
        } catch (err: any) {
            let message = err.message || 'Preview failed';
            if (err.response?.data instanceof Blob) {
                try { message = JSON.parse(await err.response.data.text()).error?.message || message; } catch {}
            }
            toast.error(message);
        } finally { setBusy(false); }
    }

    async function action(path: string, template: Template) {
        setBusy(true);
        try { await post(path, { template_id: template.template_id }); list.reload(); toast.success('Template updated'); }
        catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
    }

    function addLogo(file?: File) {
        if (!file) return;
        if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 150000) return toast.error('Choose a PNG or JPEG under 150 KB');
        const reader = new FileReader();
        reader.onload = () => editor.current?.addComponents({ tagName: 'img', attributes: { src: String(reader.result), alt: 'Logo' } });
        reader.readAsDataURL(file);
    }

    if (user?.role !== 'Procurement Admin') return <div className="text-sm text-muted">Only procurement administrators can manage document templates.</div>;

    return (
        <div>
            <PageHeader title="Document Designer" subtitle="Templates for procurement documents" />
            {!isEditing ? (
                <div>
                    <div className="mb-4 flex justify-end"><button className="btn-primary" onClick={() => open()}><FilePlus2 className="h-4 w-4" /> New template</button></div>
                    {list.error && <p className="text-sm text-red-600">{list.error}</p>}
                    {list.loading ? <p className="text-sm text-muted">Loading templates...</p> : list.rows.length === 0 ? <p className="text-sm text-muted">No document templates yet.</p> : (
                        <div className="overflow-x-auto border border-line bg-white">
                            <table className="w-full text-left text-sm"><thead className="border-b border-line bg-slate-50 text-muted"><tr><th className="p-3">Template</th><th className="p-3">Document</th><th className="p-3">Default</th><th className="p-3 text-right">Actions</th></tr></thead>
                                <tbody>{list.rows.map((row) => <tr key={row.template_id} className="border-b border-line last:border-0"><td className="p-3"><button className="font-medium text-brand-700" onClick={() => open(row)}>{row.name}</button></td><td className="p-3">{types.find((item) => item.value === row.document_type)?.label || row.document_type}</td><td className="p-3">{row.is_default ? 'Default' : '-'}</td><td className="p-3"><div className="flex justify-end gap-2">
                                    <button title={row.is_default ? 'Clear default' : 'Set as default'} aria-label={row.is_default ? 'Clear default' : 'Set as default'} disabled={busy} onClick={() => action(row.is_default ? '/procurement/document-templates/default/clear' : '/procurement/document-templates/default', row)}><Star className="h-4 w-4" fill={row.is_default ? 'currentColor' : 'none'} /></button>
                                    <button title="Clone" aria-label="Clone" disabled={busy} onClick={() => action('/procurement/document-templates/clone', row)}><Copy className="h-4 w-4" /></button>
                                    <button title="Delete" aria-label="Delete" disabled={busy} onClick={() => { if (window.confirm(`Delete ${row.name}?`)) action('/procurement/document-templates/delete', row); }}><Trash2 className="h-4 w-4" /></button>
                                </div></td></tr>)}</tbody>
                            </table>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="w-56"><Field label="Template name"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field></div>
                        <div className="w-44"><Field label="Document type"><Select value={type} onChange={(event) => changeType(event.target.value as DocumentType)} disabled={!!editing} options={types} /></Field></div>
                        <div className="w-32"><Field label="Paper"><Select value={paper} onChange={(event) => setPaper(event.target.value)} options={[{ value: 'A4', label: 'A4' }, { value: 'Letter', label: 'Letter' }]} /></Field></div>
                        <div className="w-32"><Field label="Margin (in)"><Input type="number" min="0" max="2" step="0.1" value={margin} onChange={(event) => setMargin(event.target.value)} /></Field></div>
                        <button className="btn-ghost" onClick={() => { setEditing(null); setCreating(false); }}>Back</button>
                        <button className="btn-ghost" onClick={() => setGalleryOpen((open) => !open)}><LayoutTemplate className="h-4 w-4" /> Browse designs</button>
                        <button className="btn-ghost" onClick={preview} disabled={busy}><Eye className="h-4 w-4" /> Preview PDF</button>
                        <button className="btn-primary" onClick={save} disabled={busy || !name.trim()}><Save className="h-4 w-4" /> Save</button>
                    </div>
                    {galleryOpen && <div className="border-y border-line py-4">
                        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{types.find((item) => item.value === type)?.label} designs</h2><button className="btn-ghost" title="Close designs" aria-label="Close designs" onClick={() => setGalleryOpen(false)}><X className="h-4 w-4" /></button></div>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {getDocumentPresets(type).map((preset) => <div key={preset.id} className="overflow-hidden rounded border border-line bg-white">
                                <div className="h-48 overflow-hidden border-b border-line bg-white"><iframe title={`${preset.name} design preview`} aria-hidden="true" tabIndex={-1} sandbox="" srcDoc={presetPreview(preset, type)} className="pointer-events-none border-0" style={{ width: '200%', height: '400px', transform: 'scale(0.5)', transformOrigin: 'top left' }} /></div>
                                <div className="flex items-center justify-between gap-2 p-3"><div><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: preset.color }} /><span className="text-sm font-semibold">{preset.name}</span></div><p className="mt-1 text-xs text-muted">{preset.description}</p></div><button className="btn-ghost shrink-0" disabled={!editorReady} onClick={() => applyPreset(preset)}>Use design</button></div>
                            </div>)}
                        </div>
                    </div>}
                    <div className="grid gap-3 md:grid-cols-3"><Field label="Repeating header"><Input value={header} onChange={(event) => setHeader(event.target.value)} /></Field><Field label="Repeating footer"><Input value={footer} onChange={(event) => setFooter(event.target.value)} /></Field><label className="flex items-end gap-2 pb-3 text-sm"><input type="checkbox" checked={pageNumbers} onChange={(event) => setPageNumbers(event.target.checked)} />Page numbers</label></div>
                    {registry.error && <p className="text-sm text-red-600">{registry.error}</p>}
                    <div className="flex flex-wrap items-center gap-2 border-y border-line py-3">
                        <span className="text-sm font-medium">Insert:</span>
                        <select className="rounded border border-line bg-white px-2 py-1 text-sm" value="" aria-label="Insert variable" onChange={(event) => { if (event.target.value) editor.current?.addComponents(`<span>{{${event.target.value}}}</span>`); }}>
                            <option value="">Variable</option>{registry.data?.schema.variables.map((field) => <option value={field.path} key={field.path}>{field.label}</option>)}
                        </select>
                        <label className="btn-ghost cursor-pointer"><ImagePlus className="h-4 w-4" /> Add logo<input className="hidden" type="file" accept="image/png,image/jpeg" onChange={(event) => { addLogo(event.target.files?.[0]); event.target.value = ''; }} /></label>
                    </div>
                    <div ref={host} className="border border-line" />
                    <div className="grid gap-4 lg:grid-cols-2"><Field label="Preview data (JSON)"><textarea className="min-h-48 w-full rounded border border-line p-3 font-mono text-xs" value={sample} onChange={(event) => setSample(event.target.value)} /></Field>{previewUrl && <iframe title="PDF preview" src={previewUrl} className="h-96 w-full border border-line" />}</div>
                </div>
            )}
        </div>
    );
}