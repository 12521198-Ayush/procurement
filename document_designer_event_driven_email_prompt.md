# Open-Source Document Designer & Event-Driven Email Integration

## 1. Best Open-Source Options to Integrate

Before using the prompt below, choose which open-source approach fits your software best:

1. **GrapesJS + Puppeteer / Gotenberg (Recommended for Invoices, Proforma & RFQs)**
   * **Why:** Invoices and RFQs have dynamic line-item tables that often span multiple pages. HTML/CSS handles multi-page tables, headers, footers, and styling much better than canvas-based tools.
   * **Bonus:** You can use **GrapesJS** to design *both* your PDF documents and your automated email templates.
   * **License:** BSD-3-Clause (Free for commercial use).

2. **pdfme (Best for Fixed-Layout Drag-and-Drop PDFs)**
   * **Why:** A modern, TypeScript/React-based visual PDF designer and generator. Very lightweight and easy to embed directly into a web app. Supports dynamic tables, barcodes, QR codes, and JSON-based templates.
   * **License:** MIT (Free for commercial use).

3. **jsreport (Best for Enterprise Reporting)**
   * **Why:** Open-source reporting server supporting Handlebars/HTML-to-PDF, Excel, and more. Great if you need heavy-duty server-side rendering.

---

## 2. Master Prompt (Copy & Paste)

Paste this prompt directly into your AI coding assistant alongside your existing project context:

```text
Act as a Senior Full-Stack Software Architect. I need to design and integrate an open-source, drag-and-drop Document Designer and an Event-Driven Email Automation module into my existing software, matching my current codebase architecture and conventions.

### Business Requirements

#### 1. Visual Document Designer (Multi-Document Support)
Users must be able to create, edit, clone, and preview custom templates for:
- **Invoices** (Tax breakdown, payment terms, bank details, QR code for payment, paid/unpaid stamp)
- **Proforma Invoices** (Validity date, estimated shipping/taxes, non-tax disclaimer)
- **RFQs (Request for Quotation)** (Vendor details, submission deadline, requested items & quantities without final prices, terms & conditions)
- **Custom Documents** (Ability to add new document types in the future like Purchase Orders, Delivery Notes, Credit Notes)

**Designer Features Required:**
- Open-source visual drag-and-drop layout builder (e.g., GrapesJS or pdfme) for logos, company info, recipient blocks, text blocks, dividers, images, and signature blocks.
- Dynamic table component for line items that automatically expands and handles clean page breaks across multiple pages.
- Variable/Placeholder picker (e.g., `{{customer.name}}`, `{{invoice.number}}`, `{{rfq.deadline}}`, `{{#each items}}`) so non-technical users can insert dynamic fields without writing code.
- Support for custom paper sizes (A4, Letter), margins, and repeating headers/footers (including "Page X of Y").
- Live preview using sample/mock JSON data.
- Ability to set a "Default Template" per document type.

#### 2. Dynamic PDF Generation Engine
- A backend service that accepts a `template_id` and a `document_data` JSON payload (or entity ID).
- Merges the template with live database records using a safe templating engine (e.g., Handlebars/Liquid).
- Renders a high-resolution, print-ready PDF buffer/file using an open-source PDF renderer.

#### 3. Event-Driven Email Automation
Users must be able to configure automated emails triggered by specific system events, such as:
- `invoice.created`, `invoice.overdue`, `invoice.paid`
- `proforma.created`, `proforma.approved`
- `rfq.published`, `rfq.reminder`

**Automation Features Required:**
- An **Event Rule Configuration UI** where an admin maps:
  `[System Event]` -> `[Email Subject & Body Template]` + `[Selected Document Template to Attach as PDF]` + `[Recipients: Customer/Vendor/CC/BCC]`.
- Asynchronous background job processing so PDF generation and email sending do not block the main API response, with retry logic on failure.
- Delivery logs/audit trail (Status: Queued, Sent, Failed, Timestamp, Error message, and attached PDF reference).

### Deliverables Needed
Please provide a complete implementation plan and starter code broken down into:
1. **System Architecture Diagram (text-based)** showing how the Designer, Event Bus, Queue, PDF Engine, and Email Service interact.
2. **Database Schema** (Tables/Collections for `document_templates`, `email_templates`, `event_triggers`, and `email_logs`).
3. **Variable Schema Registry** (A clean JSON structure defining available variables for Invoice, Proforma, and RFQ).
4. **Backend Implementation:**
   - API endpoints for CRUD on templates and event rules.
   - PDF generation service using an open-source rendering engine.
   - Event listener & background worker to generate the PDF and send the email.
5. **Frontend Implementation:**
   - Embedded visual designer component with a custom sidebar for inserting dynamic variables.
   - Live PDF preview button.
   - Simple UI for binding an event to an email + document template.

Ensure the code is modular, production-ready, prevents XSS/HTML injection during rendering, and uses only open-source libraries with commercial-friendly licenses (MIT/BSD/Apache).
```

---

## 3. Tips for Best Results
* **Build in Phases:** If you paste this into a coding assistant, ask it to output **Phase 1 (Architecture + DB Schema)** first, then **Phase 2 (Frontend Designer)**, and **Phase 3 (Backend PDF + Event Queue)** so the code isn't cut short.
* **Multi-Tenant Support:** If your software is a SaaS product where every company has its own templates, add *"Include `tenant_id` / `organization_id` isolation across all tables and APIs"* to the prompt.