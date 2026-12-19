# CRM System — Complete Functional and Technical Specification

**Version:** 1.0  
**Product type:** Automation-first, human-controlled, multi-tenant CRM  
**Audience:** Business owners, sales teams, product designers and software developers  
**Purpose:** Explain how the CRM works from the first customer inquiry to ongoing customer retention, and provide an implementation blueprint.

---

## Table of contents

1. [Product overview](#1-product-overview)
2. [Principles and scope](#2-principles-and-scope)
3. [Users and permissions](#3-users-and-permissions)
4. [Organization onboarding](#4-organization-onboarding)
5. [Complete customer journey](#5-complete-customer-journey)
6. [Core modules](#6-core-modules)
7. [Integrations](#7-integrations)
8. [Automation engine](#8-automation-engine)
9. [Data model](#9-data-model)
10. [Technical architecture](#10-technical-architecture)
11. [API design](#11-api-design)
12. [User interface](#12-user-interface)
13. [Reports and metrics](#13-reports-and-metrics)
14. [Security, privacy and reliability](#14-security-privacy-and-reliability)
15. [Testing and acceptance criteria](#15-testing-and-acceptance-criteria)
16. [Implementation roadmap](#16-implementation-roadmap)
17. [Definition of done and limitations](#17-definition-of-done-and-limitations)

---

## 1. Product overview

CRM stands for Customer Relationship Management. This system gives a business one place to capture inquiries, communicate with customers, track opportunities, prepare quotations, manage follow-ups, monitor payments and measure sales performance.

### The problem

Businesses often receive inquiries through WhatsApp, Instagram, Facebook, email, website forms and phone calls. Employees switch between applications, manually copy contact details, forget follow-ups and lose track of quotations. Managers do not have a reliable view of the sales pipeline.

### The solution

A centralized CRM connects supported communication and business platforms, synchronizes available information, and automates repetitive administrative work. Employees use the CRM to personally communicate with customers, understand their needs, negotiate and make decisions.

**Core principle: automate the work surrounding human interactions, not the human interactions themselves.**

This specification uses a marketing agency as an example, but the CRM should be configurable for service businesses, travel agencies, educational institutes, real estate firms and other sales teams.

### Product goals

- Capture inbound leads automatically where integrations permit it.
- Maintain one reliable customer history.
- Reduce duplicate records and missed inquiries.
- Allow employees to communicate through a unified inbox.
- Keep ownership, next actions and deal progress visible.
- Generate approved quotations and invoices with deterministic business rules.
- Synchronize payment status from verified sources.
- Produce current reports from CRM records.
- Support multiple organizations with isolated data.

### Non-goals

- Replace salespeople with autonomous AI agents.
- Automatically negotiate prices, qualify ambiguous inquiries or close deals.
- Scrape personal accounts or bypass provider restrictions.
- Send unsolicited marketing messages or make unauthorized commitments.
- Replace a complete accounting or ERP system in the first release.
- Guarantee that every platform supports every requested action or that automation never fails.

---

## 2. Principles and scope

| Activity | System responsibility | Human responsibility |
|---|---|---|
| Incoming inquiry | Capture supported events and create or link records | Handle inquiries not available through an integration |
| Contact identity | Match known verified identifiers and flag ambiguous matches | Confirm uncertain merges |
| Assignment | Apply routing rules and notify assignee | Reassign or resolve exceptions |
| Communication | Deliver employee-written messages and store supported history | Write, review and send replies |
| Qualification | Collect entered fields and validate completeness | Understand needs and determine suitability |
| Deal progress | Record stage changes and create reminders | Decide whether an opportunity advances |
| Pricing | Calculate from approved product/service catalog | Negotiate and approve exceptions |
| Quotation | Generate document and version history | Review, approve and authorize sending |
| Follow-up | Detect due or overdue tasks | Conduct meaningful follow-up |
| Closing | Record outcome and trigger post-sale tasks | Confirm agreement or rejection |
| Billing | Generate approved invoices and verify external events | Resolve disputes, refunds and corrections |
| Reporting | Calculate and display defined metrics | Interpret results and make decisions |

There is no AI dependency. Optional AI features may summarize records or draft text for review in a later phase, but they must not be required for core workflows or send messages independently.

Routine operational notices, such as internal reminders, may be automatic. Customer-facing transactional notifications (e.g., an authorized invoice receipt) can be enabled separately using approved templates, provider rules and customer preferences. Sales conversations remain human-led.

---

## 3. Users and permissions

### Organization owner / administrator

- Creates the organization and manages its subscription.
- Invites employees and defines roles.
- Connects incoming and outgoing channels.
- Configures pipelines, products, pricing, templates and automation.
- Controls access to reports, exports and sensitive records.
- Reviews audit history and disconnected integrations.

### Sales manager

- Views the authorized team's leads, deals, workload and performance.
- Assigns and transfers ownership.
- Approves quotations or discounts within granted authority.
- Resolves escalations and stuck opportunities.

### Sales representative

- Views assigned or shared customer records.
- Responds to inquiries through permitted channels.
- Records requirements, qualifies leads and creates deals.
- Prepares quotations, schedules meetings and completes tasks.
- Confirms sales outcomes.

### Finance employee

- Views approved billing data, invoices and payments.
- Reconciles discrepancies and handles authorized accounting actions.
- Does not automatically gain access to private conversations.

### Support / account manager

- Handles post-sale inquiries, support tickets, renewals and customer records within their assigned scope.

### Permission matrix (recommended default)

| Capability | Admin | Manager | Sales | Finance | Support |
|---|---|---|---|---|---|
| Organization settings | Yes | No | No | No | No |
| Team leads and deals | Yes | Team | Assigned | Limited | Assigned customer |
| Customer messages | Configurable | Team | Assigned | No by default | Assigned |
| Assign leads | Yes | Team | No | No | No |
| Create quotation | Yes | Yes | Yes | No | No |
| Approve nonstandard discount | With permission | With permission | No by default | No | No |
| Manage invoices and payments | With permission | Read only | Limited | Yes | No |
| Reports | Organization | Team | Own | Finance | Own |
| Export customer data | With permission | With permission | No by default | Limited | No |

Enforce permissions on the server for every request, search, export, attachment and background action; hiding buttons is not an access control. Any employee can have multiple configured roles. A SaaS platform operator has no routine access to tenants' customer contents.

---

## 4. Organization onboarding

When a business registers:

1. Create the organization and first owner account.
2. Verify identity and email, establish security settings and timezone.
3. Configure organization name, currency, business hours and branding.
4. Invite users and assign roles or teams.
5. Define lead sources, pipeline stages and assignment rules.
6. Configure the service catalog, taxes, price lists and approval thresholds.
7. Connect communication channels using official authorized integration flows.
8. Connect calendar, payment and accounting providers if needed.
9. Import existing contacts using a CSV mapping and duplicate review screen.
10. Enable selected automation rules and test them with sample records.
11. Verify inbound events, outbound delivery and access restrictions.
12. Start using the operational dashboard.

If an integration is not connected, the CRM still supports manual entry and all independent core functions. For channels that cannot be synchronized, employees can record a communication summary manually.

---

## 5. Complete customer journey

### 5.1 End-to-end flow

```mermaid
flowchart TD
  A[Customer sends inquiry] --> B[Integration receives event]
  B --> C[Validate and deduplicate event]
  C --> D{Known contact?}
  D -->|Yes| E[Link to existing contact and conversation]
  D -->|No| F[Create contact and lead if eligible]
  E --> G[Route inquiry to employee]
  F --> G
  G --> H[Employee communicates and understands needs]
  H --> I{Qualified by employee?}
  I -->|Not yet| J[Set follow-up or disqualify]
  J -->|Follow-up| H
  I -->|Yes| K[Create sales deal]
  K --> L[Prepare quotation]
  L --> M[Human reviews and authorizes quotation]
  M --> N[Send approved quotation]
  N --> O{Customer decision}
  O -->|Questions or changes| H
  O -->|Rejected| P[Employee records closed lost reason]
  O -->|Accepted| Q[Employee confirms closed won]
  Q --> R[Generate contract or invoice where configured]
  R --> S[Verify payment events]
  S --> T[Create onboarding and retention tasks]
  T --> U[Manage ongoing customer relationship]
```

### 5.2 Real-world example

A restaurant owner named John contacts a marketing agency on WhatsApp to ask about social media management.

| Step | What happens in real life | What the CRM does |
|---|---|---|
| 1 | John sends an inquiry | Receives the supported webhook and stores the message |
| 2 | John is a new contact | Creates a contact, an open conversation and a new lead |
| 3 | Sales employee Sarah is available | Assigns the lead according to routing rules |
| 4 | Sarah sees the inquiry | Displays it in her inbox and records the response task |
| 5 | Sarah asks John about his requirements | Sends Sarah's approved text through the connected channel |
| 6 | John replies with a budget of LKR 50,000/month | Stores the reply; Sarah enters the budget after reviewing it |
| 7 | Sarah determines the lead is suitable | Records her qualification decision and opens a deal |
| 8 | Sarah selects services from the catalog | Calculates a quotation using approved prices |
| 9 | Sarah obtains required approval | Locks the approved quotation version for sending |
| 10 | John receives the quotation | Stores delivery information when the provider supplies it |
| 11 | John has not replied in three business days | Creates a follow-up task; Sarah handles the conversation |
| 12 | John accepts the offer | Sarah verifies acceptance and marks the deal won |
| 13 | Invoice or contract is required | Creates records under configured billing and contract rules |
| 14 | John makes a payment | Verifies a provider event and reconciles it against the invoice |
| 15 | The agency starts providing services | Creates onboarding tasks and tracks account ownership |
| 16 | The contract is nearing renewal | Reminds Sarah to discuss renewal with John |

The system does not interpret John's intentions automatically, invent a price, or send autonomous sales replies. Sarah makes those decisions.

### 5.3 Alternative paths

- **Existing contact asks a new question:** link the inquiry to the existing contact; create a new lead only when configured criteria indicate a distinct opportunity, otherwise route to the appropriate owner.
- **Unqualified inquiry:** employee chooses disqualified and records why.
- **No response:** a reminder is created, not an automatic decision that the deal is lost.
- **Customer requests changes:** prepare a new quotation version; existing approved versions remain in history.
- **Customer declines:** employee marks the deal lost with a reason.
- **Customer pays partially:** invoice remains partially paid until reconciled in full.
- **Payment fails or is reversed:** update payment state and notify finance for action.
- **Integration stops working:** flag the failure, retry where appropriate and expose the event for manual recovery.

---

## 6. Core modules

### 6.1 Dashboard

The entry screen shows work relevant to the logged-in user:

- New and unassigned inquiries.
- Unread conversations.
- Overdue and upcoming tasks.
- Open deals and expected close dates.
- Quotations awaiting approval.
- Payment exceptions where permitted.
- Integration failure alerts for authorized users.
- Team sales performance for managers.

Clicking a metric opens its underlying filtered records. Do not show figures the employee is not allowed to inspect.

### 6.2 Leads

A lead represents a possible business opportunity, not necessarily a customer.

Required fields: organization, contact, source, status, created time, ownership (or unassigned queue). Optional fields: service interest, budget, estimated value, qualification notes, priority, campaign and next action.

Suggested statuses:

| Status | Meaning |
|---|---|
| New | Inquiry received, not yet handled |
| Contacted | A human has made contact |
| Qualified | Employee confirmed that it is a suitable opportunity |
| Disqualified | Employee decided it does not fit; reason recorded |
| Converted | Lead linked to a deal |
| Archived | Inactive record retained according to policy |

Capture events automatically, but require a human to confirm qualified/disqualified. A single contact can have different leads over time. Conversion must be transactional and idempotent: repeat clicking does not create multiple deals for the same lead.

### 6.3 Contacts and companies

A contact is an individual. A company is a business or organization associated with one or more contacts. Customers are contacts or companies with a won relationship, rather than duplicate customer profiles.

Contact profile includes:

- Name, phone, email and supported channel identities.
- Company association and job title, if available.
- Preferred contact channel and relevant communication preferences.
- Related conversations, leads, deals, activities, tasks and documents.
- Account owner and lifecycle state.

Use normalized email/phone and verified external identifiers within an organization for matching. Display names alone are insufficient. If several contacts match or identities conflict, create a resolution task rather than silently merging. Merges preserve references and audit history.

### 6.4 Unified inbox

The inbox displays supported messages across connected channels. Users can filter by channel, assigned employee, unread, open, resolved and unassigned.

When a conversation is opened:

1. Show the customer identity and channel.
2. Show supported message history, attachments and delivery state.
3. Display linked lead, deal, notes and upcoming task.
4. Employee writes a response or selects an editable template.
5. CRM checks permission, channel availability and allowed message format/window.
6. Employee explicitly sends the response.
7. System stores the outgoing message with a pending state and submits it via the provider.
8. Provider response/webhook updates sent, delivered, read or failed when supported.
9. If delivery fails, show the reason and offer safe recovery.

Statuses: open, pending, resolved, reopened. Message lifecycle: queued, submitted, delivered, read, failed; not every provider exposes every status. Do not claim delivery based only on a request being accepted.

Detect simultaneous replies using live presence or a warning to prevent two employees replying at the same time. Internal notes must never be sent to customers.

### 6.5 Sales pipeline and deals

Deals represent concrete sales opportunities. Each has a title, contact or company, assigned employee, pipeline, stage, value, currency, expected close date and related activities.

Example pipeline:

```mermaid
flowchart LR
  A[Discovery] --> B[Requirements confirmed]
  B --> C[Quotation prepared]
  C --> D[Quotation sent]
  D --> E[Negotiation]
  E --> F[Closed won]
  E --> G[Closed lost]
```

Businesses can customize stages. Open stages can move backward or forward when a user has permission. Every move is added to stage history. Won/lost are controlled outcomes: confirm the decision, and require relevant evidence or loss reason. Reopening is permission-controlled.

Pipeline view supports Kanban drag-and-drop and table view. Card totals exclude lost deals and should not add incompatible currencies.

### 6.6 Tasks, activities and calendar

An activity is a record of something that occurred; a task is something that needs to happen.

Activities: calls, meetings, notes, emails, stage changes, documents and messages.

Tasks: follow-up call, send quotation, check payment, schedule meeting, complete onboarding.

Each task has a linked record, assignee, due date/time, priority, status, completion time and source (manual or automation). Automated tasks use unique occurrence keys to avoid duplicate reminders.

Calendar integration synchronizes authorized events and checks availability. Employees choose meeting details and confirm invitations. Store external event IDs and handle cancellation/rescheduling.

### 6.7 Product and service catalog

Maintain products or services, SKUs or service codes, currency, price lists, taxes, units, active status and effective pricing dates.

When an employee builds a quote:
- Copy the selected product description and applicable unit price into the quote item.
- Apply quantity, approved discount and configured tax rules.
- Compute totals using decimal arithmetic or minor currency units; never binary floating point.
- Preserve historical item snapshots when catalog prices change.

Nonstandard amounts or discounts trigger configured approval rules.

### 6.8 Quotations

Quotation states: draft, pending approval, approved, sent, accepted, rejected, expired, superseded, cancelled.

Workflow:
1. Employee selects customer, deal and items.
2. CRM generates calculation and unique quotation identifier.
3. Employee previews terms, validity date, currency and totals.
4. Required approvers review it; approval binds to that exact version.
5. Employee sends the approved quote through an authorized channel.
6. System records communication, PDF version and delivery state.
7. Customer confirms or rejects externally or through a secure portal.
8. Employee validates the commercial outcome before closing the deal.

Editing an approved quotation creates a new version and invalidates previous approval for that edited version. Keep sent documents immutable, including their line items and dates.

### 6.9 Invoices, payments and contracts

Invoicing is optional. If an accounting application is the source of truth, create invoices there and mirror identifiers/status rather than maintaining competing invoice records.

Invoice lifecycle: draft, issued, partially paid, paid, overdue, void, refunded (where applicable). Use distinct payment records for each transaction or reversal.

After a deal is confirmed as won and billing prerequisites are met:
1. Create a draft invoice or request creation in the configured accounting system.
2. Apply approved billing terms and issue it only under authorized policy.
3. Create an optional payment link.
4. Receive a verified payment event.
5. Match provider transaction ID, amount, currency and invoice reference.
6. Apply the payment once, calculate outstanding balance, and record history.
7. Notify finance if values differ or reconciliation fails.

Never mark a payment successful solely from a browser redirect, screenshot or unverified message. Reconcile using signed provider events and provider transaction lookups. Refunds and accounting adjustments require appropriate human authorization.

Contracts may be uploaded or generated from approved templates and sent for electronic signature where integrated. Store signature status and the finalized document. Custom terms require human review.

### 6.10 Post-sale customer management

After closing a deal, link it to the customer's active relationship and create an onboarding checklist. Assign an account manager and track purchased services, start/end dates, support issues, renewals and additional opportunities.

The CRM handles workflow tracking, not necessarily service delivery itself. Optional project management integration can create tasks or a project after approved handover.

### 6.11 Administration

- Organizations, users, teams, roles and permission configuration.
- Pipelines, fields, sources, templates and routing rules.
- Product catalog, approval thresholds and invoicing preferences.
- Integration configuration, sync health and revocation.
- Automation rules, execution history and error review.
- Imports, exports, duplicate review, audit logs and retention settings.

---

## 7. Integrations

These are proposed integration options, not verified provider approvals, pricing or guaranteed feature availability. Confirm current official documentation, country availability, plan limitations, authorized scopes, message policies and business verification requirements before implementing each provider.

| Integration | Inbound information | Outbound or synchronized action | Priority |
|---|---|---|---|
| Website forms | Name, contact, inquiry, source | Confirmation only if configured | MVP |
| Gmail or Microsoft Outlook | Authorized mailbox messages | Employee-written replies | MVP / next |
| WhatsApp Business Platform | Supported inbound messages and status events | Employee-written supported messages or authorized templates | Next |
| Meta lead ads | Authorized lead form submissions | Record campaign/source | Next |
| Facebook Messenger / Instagram messaging | Eligible business messaging events | Authorized employee replies | Next |
| Google / Outlook Calendar | Authorized calendar events, availability | Employee-confirmed meeting bookings | Next |
| Telephony provider (e.g. Twilio) | Supported call events and metadata | Human-initiated calls/SMS | Later |
| Payment provider (e.g. PayHere or Stripe) | Verified payment/refund events | Payment link creation | Later |
| Xero / QuickBooks | Invoice and reconciliation state | Authorized accounting records | Later |
| E-signature provider | Contract signature status | Approved signature requests | Later |
| Shopify / WooCommerce | Orders and customer data | Selected authorized sync actions | Optional |
| Cloud file storage | Stored documents | Upload/download through permission checks | MVP |

### Integration setup pattern

1. Organization admin selects a connector and grants consent.
2. Backend stores encrypted credentials, external account ID, granted scopes and status.
3. Provider webhooks or scheduled polling fetch supported changes.
4. Incoming data is normalized into a common internal event format.
5. Every event is associated with the correct organization through trusted integration configuration.
6. CRM processes and stores the data; failures enter a visible retry/review queue.
7. Outbound actions are sent using the appropriate organization connection.
8. Tokens refresh where supported; revoked or expired connections are marked disconnected.
9. A disconnect stops future operations and follows the organization's agreed data-retention setting.

Webhook handling must follow the provider's signature verification scheme, prevent replay when possible, and avoid trusting tenant IDs supplied by the external request body.

For messaging, use official business APIs, not unofficial personal WhatsApp automation, scraping or credential sharing. Providers have different support for historical sync, message windows, templates, attachments and outbound actions. Unsupported history or calls require manual records.

### Source-of-truth rules

- CRM owns contacts, internal ownership, lead/deal states, tasks and approvals.
- Messaging provider owns its actual delivery events; CRM stores synchronized history.
- Accounting provider owns accounting records if designated as authoritative.
- Payment provider owns transaction confirmation; CRM stores verified reconciled state.
- Calendar provider owns external event state, while CRM links events to business records.

Define conflict rules before implementing two-way synchronization. Keep external identifiers unique per tenant and connector account.

---

## 8. Automation engine

Use a deterministic rule engine rather than an AI decision-maker.

**Trigger → Condition → Action**

A trigger describes an event. Conditions define when it applies. Actions are approved system operations.

| Trigger | Conditions | Action |
|---|---|---|
| Inbound inquiry | No matching identity; eligible channel | Create contact/lead and conversation |
| Lead created | Available routing rule | Assign employee and create response task |
| New customer reply | Conversation assigned | Notify assignee and reopen conversation if configured |
| Lead untouched | Response deadline exceeded | Create overdue alert and notify manager if configured |
| Quotation sent | No linked reply after three business days; deal open | Create human follow-up task |
| Quotation updated | Approved version changed | Require new approval |
| Deal won | Approved billing prerequisites met | Create draft invoice and onboarding tasks |
| Verified payment received | Matching amount/currency/reference | Record payment and recalculate invoice balance |
| Contract nearing expiry | Active contract within configured notice period | Create renewal task |
| Employee deactivated | Open records still assigned | Notify manager and route to reassignment queue |
| Scheduled month end | Reporting enabled | Generate report for authorized recipients |
| Connector authentication failed | Retry is not possible without consent | Alert organization admin |

### Rule configuration

Every rule has an organization, name, enabled status, version, trigger, conditions, ordered actions and optional schedule/timezone. Admins can test rules against sample data and review predicted effects before enabling them.

Example rule:

```json
{
  "name": "Follow up on unanswered quotation",
  "enabled": true,
  "trigger": "quote.follow_up_due",
  "conditions": [
    { "field": "deal.status", "operator": "equals", "value": "open" },
    { "field": "quote.response_received", "operator": "equals", "value": false }
  ],
  "actions": [
    {
      "type": "create_task",
      "assignee": "deal.owner_id",
      "title": "Follow up on quotation",
      "priority": "high"
    }
  ]
}
```

This is a conceptual rule format, not executable production code.

### Execution lifecycle

1. A domain event is written with the business record in a database transaction (transactional outbox).
2. Outbox publisher delivers the event to the job queue.
3. Worker loads applicable enabled rules for the event's tenant.
4. Conditions are evaluated against the latest authorized state.
5. Each action uses an idempotency key and checks allowed parameters.
6. Successful/failed execution is recorded with rule version and correlation ID.
7. Transient failures are retried with backoff and rate-limit handling.
8. Permanent failures or exhausted attempts are placed in a review queue.
9. Admin reviews error details and can safely replay eligible actions.

Delayed jobs must recheck conditions before acting. For example, do not create a follow-up task if a reply arrived or the deal closed before the timer fired. Avoid recursive rule loops with causation IDs, maximum depth, allowlisted actions and explicit trigger boundaries.

### Assignment logic

Recommended routing order:
1. Existing record owner if eligible.
2. Rule matching team, channel, source or service.
3. Eligible employee chosen using round-robin or configured capacity.
4. Unassigned queue if no one is eligible.

Use transactional ownership updates to prevent concurrent assignment conflicts. Managers may override routing with an audited action.

### Workload and notifications

Business hours, timezones, holidays, employee availability and service-level targets are tenant-configurable. Internal notification preferences may control in-app or email alerts. Keep notification deduplication and frequency controls to prevent alert fatigue.

---

## 9. Data model

Use PostgreSQL. Every tenant-owned record has an organization ID. Use UUIDs, UTC timestamps, indexed foreign keys, clear ownership, and tenant-aware unique constraints.

| Table | Important fields / purpose |
|---|---|
| organizations | id, name, timezone, default_currency, status |
| users | id, email, display_name, status |
| memberships | organization_id, user_id, role, team_id |
| roles / permissions | tenant-defined roles and capability mappings |
| teams | organization_id, name, manager_id |
| companies | id, organization_id, name, owner_id |
| contacts | id, organization_id, company_id, name, owner_id, lifecycle_state |
| contact_identities | contact_id, organization_id, channel, normalized_identifier, provider_account_id |
| consent_preferences | contact_id, channel, purpose, status, source, updated_at |
| leads | contact_id, source, status, owner_id, budget, qualification_notes |
| pipelines | organization_id, name |
| pipeline_stages | pipeline_id, name, sort_order, stage_type |
| deals | contact_id, company_id, lead_id, pipeline_id, stage_id, owner_id, value, currency, close_date, outcome |
| deal_stage_history | deal_id, previous_stage_id, next_stage_id, changed_by, time |
| conversations | contact_id, integration_id, external_thread_id, assigned_user_id, status |
| messages | conversation_id, direction, sender_id, external_message_id, body, status, sent_at |
| activities | record references, type, actor_id, summary, occurred_at |
| tasks | lead_id/deal_id/contact_id, assignee_id, title, due_at, status, occurrence_key |
| calendar_events | task/contact/deal reference, start_at, end_at, external_id |
| catalog_items | code, description, active, price, currency, unit |
| quotations | deal_id, quote_number, current_version, status |
| quotation_versions | quotation_id, version_number, totals, currency, immutable_document_id |
| quotation_items | version_id, quantity, unit_price, discount, tax, line_total |
| approvals | quote_version_id, approver_id, decision, decision_time |
| invoices | deal_id, quote_version_id, external_id, invoice_number, total, balance, status |
| payments | invoice_id, provider_transaction_id, amount, currency, status |
| contracts | deal_id, signed_document_id, start_date, expiry_date, status |
| documents | storage_key, type, linked_record, access_policy |
| integrations | organization_id, provider, external_account_id, encrypted_credential_ref, sync_status |
| webhook_events | integration_id, external_event_id, payload_ref, received_at, processing_status |
| automation_rules | organization_id, trigger, version, conditions, actions, enabled |
| automation_runs | rule_id, event_id, action_key, status, retry_count, error |
| outbox_events | organization_id, event_type, payload, published_at |
| notifications | recipient_id, category, linked_record, read_at |
| audit_logs | organization_id, actor_type, actor_id, action, target, timestamp, correlation_id |

### Conceptual relationships

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : joins
  ORGANIZATION ||--o{ CONTACT : owns
  ORGANIZATION ||--o{ COMPANY : owns
  COMPANY o|--o{ CONTACT : employs
  CONTACT ||--o{ CONTACT_IDENTITY : identifies
  CONTACT ||--o{ LEAD : generates
  CONTACT ||--o{ DEAL : participates
  LEAD o|--o| DEAL : converts
  CONTACT ||--o{ CONVERSATION : communicates
  CONVERSATION ||--o{ MESSAGE : contains
  PIPELINE ||--o{ PIPELINE_STAGE : defines
  PIPELINE_STAGE ||--o{ DEAL : tracks
  DEAL ||--o{ QUOTATION : proposes
  QUOTATION ||--o{ QUOTATION_VERSION : versions
  QUOTATION_VERSION ||--o{ QUOTATION_ITEM : contains
  DEAL ||--o{ INVOICE : bills
  INVOICE ||--o{ PAYMENT : receives
  DEAL ||--o{ TASK : requires
  ORGANIZATION ||--o{ INTEGRATION : connects
  ORGANIZATION ||--o{ AUTOMATION_RULE : configures
  AUTOMATION_RULE ||--o{ AUTOMATION_RUN : executes
```

The diagram is a simplified ER model. Tasks, documents and activities may connect to contacts or leads as well as deals. Prefer explicit nullable validated foreign keys or join tables over unchecked polymorphic IDs.

### Important database constraints

- Composite tenant-aware foreign keys or equivalent enforced isolation.
- Unique organization/member relationship.
- Unique external event per integration; unique provider transaction per provider account.
- Unique approved quote version and invoice numbering scope.
- Unique lead conversion reference for one-to-one conversion.
- Money stored as fixed precision decimal or integer minor units.
- Optimistic locking/version numbers for concurrent updates.
- History must not disappear when an employee is deactivated.

---

## 10. Technical architecture

Recommended starting approach: a modular monolith with a separate background worker. This is easier to develop and operate than premature microservices while keeping clear module boundaries.

```mermaid
flowchart TD
  U[Employees using web CRM] --> F[Next.js frontend]
  F --> A[NestJS API and authorization]
  A --> M[CRM domain modules]
  EXT[External providers] --> W[Webhook gateway]
  W --> E[Validated incoming events]
  E --> Q[Queue and workers]
  M --> DB[(PostgreSQL)]
  M --> O[Transactional outbox]
  O --> Q
  Q --> M
  Q --> I[Provider adapters]
  I --> EXT
  M --> S[Object storage]
  Q --> N[Notifications and monitoring]
  A --> R[Real-time updates]
  R --> F
```

| Layer | Suggested choice |
|---|---|
| Frontend | Next.js + TypeScript + Tailwind CSS |
| Backend | NestJS + TypeScript; Laravel is a valid alternative |
| Database | PostgreSQL |
| ORM | Prisma or TypeORM, with reviewed migrations |
| Background jobs | Redis + BullMQ |
| Real-time updates | WebSockets or server-sent events |
| Authentication | Established identity provider or secure auth library; sessions or short-lived tokens |
| Integrations | REST APIs, authorized OAuth flows, provider webhooks |
| Files | Private S3-compatible object storage |
| PDF quotations | Server-side template-to-PDF generation |
| Deployment | Docker, managed database, Redis and object storage |
| Observability | Structured logs, tracing, error tracking and metrics |

### Module boundaries

Auth/Tenancy, Contacts, Leads, Inbox, Deals, Tasks, Catalog, Quotations, Billing, Integrations, Automations, Reporting, Documents, Notifications and Audit.

Modules expose typed services and domain events. Avoid direct cross-module table modifications where a domain service should validate transitions.

### Proposed repository structure

```text
crm/
  apps/
    web/                 # Next.js interface
    api/                 # NestJS HTTP API and business modules
    worker/              # Queue processing and scheduled jobs
  packages/
    database/            # Schema and migrations
    contracts/           # DTOs and event contracts
    integrations/        # Provider interfaces and adapters
    ui/                  # Shared UI components
  infra/                 # Docker and deployment configuration
  docs/                  # System design, rules and runbooks
  tests/                 # Integration and end-to-end scenarios
```

This stack is a recommendation, not a requirement. A team already experienced in Laravel may use Laravel queues, events, policies and scheduling instead.

---

## 11. API design

Use versioned REST endpoints, validated request bodies, pagination, filtering, explicit error messages and tenant-aware access checks. Obtain the active organization from a verified membership/session context.

| Method | Illustrative endpoint | Purpose |
|---|---|---|
| GET | /api/v1/dashboard | Authorized dashboard metrics |
| GET/POST | /api/v1/contacts | List/create contact |
| GET/PATCH | /api/v1/contacts/:id | Contact details/update |
| GET/POST | /api/v1/leads | List/create leads |
| POST | /api/v1/leads/:id/assign | Assign ownership |
| POST | /api/v1/leads/:id/qualify | Human qualification decision |
| POST | /api/v1/leads/:id/convert | Convert qualified lead to deal |
| GET/POST | /api/v1/deals | List/create deal |
| POST | /api/v1/deals/:id/stage | Authorized stage change |
| POST | /api/v1/deals/:id/close | Confirm won/lost outcome |
| GET | /api/v1/conversations | Unified inbox |
| GET/POST | /api/v1/conversations/:id/messages | Read/send employee-authored messages |
| GET/POST | /api/v1/tasks | Search/create tasks |
| POST | /api/v1/tasks/:id/complete | Complete task |
| GET/POST | /api/v1/quotations | List/create quotation |
| POST | /api/v1/quotations/:id/submit | Submit exact version for approval |
| POST | /api/v1/quotations/:id/approve | Approval action |
| POST | /api/v1/quotations/:id/send | Authorized delivery |
| GET | /api/v1/invoices/:id | Invoice details |
| POST | /api/v1/invoices/:id/payment-link | Authorized payment link |
| GET/POST | /api/v1/integrations | Discover/manage authorized connections |
| POST | /api/v1/webhooks/:provider/:connection | Receive verified provider event |
| GET/POST | /api/v1/automation-rules | Manage rules |
| GET | /api/v1/reports/sales | Filtered sales reports |

Sensitive state transitions are action endpoints, not unrestricted status updates. Return 401 for authentication problems, 403 for forbidden actions, 409 for conflicts, 422 for invalid transitions or inputs and appropriate provider/processing errors. Asynchronous accepted operations should expose a job or message status.

### Normalized event example

```json
{
  "event_id": "evt_example_001",
  "event_type": "message.received",
  "organization_id": "org_example",
  "integration_id": "int_example",
  "occurred_at": "2026-12-19T10:00:00Z",
  "correlation_id": "corr_example_001",
  "data": {
    "channel": "whatsapp",
    "external_message_id": "provider_message_example",
    "external_sender_id": "provider_contact_example",
    "text": "Can you send your service packages?"
  }
}
```

Organization ID is derived by the trusted connector gateway; external users cannot choose an arbitrary organization. Field names above are internal examples, not a claim about a specific provider payload.

---

## 12. User interface

### Main navigation

Dashboard · Inbox · Leads · Contacts · Companies · Deals · Tasks · Calendar · Quotations · Invoices · Reports · Automations · Integrations · Settings

Show only modules enabled for the organization and permitted for the user.

| Screen | Main actions |
|---|---|
| Dashboard | Open tasks, review alerts, inspect metrics |
| Inbox | Select conversation, reply, assign, add notes, resolve |
| Leads | Search/filter, create, assign, qualify, convert |
| Contact details | Review complete history and linked records |
| Pipeline | Move open deal stages, inspect deal cards |
| Deal details | Record requirements, prepare quote, close deal |
| Tasks/calendar | Prioritize daily work, complete tasks, schedule meeting |
| Quotations | Build line items, preview, request approval, send |
| Invoices/payments | Inspect balance, transaction state, reconciliation issues |
| Automations | Configure rules, test rules, review runs |
| Integration settings | Connect, test, disconnect, inspect sync status |
| Reports | Filter by time period, employee, channel and currency |

### Usability requirements

- A newly captured inquiry is visible immediately after processing.
- A salesperson can respond without manually copying contact details.
- Customer history and next action appear beside the conversation.
- Confirm destructive or financially significant operations.
- Show loading, empty, failure and disconnected states.
- Preserve drafts across recoverable failures.
- Support keyboard navigation, visible focus, accessible labels and responsive layouts.
- Use clear human-language errors and make retry paths obvious.
- Never label a message as delivered or an invoice as paid before confirmation.

---

## 13. Reports and metrics

| Metric | Definition |
|---|---|
| New leads | Leads created in selected period |
| Qualified leads | Leads first qualified in period |
| Lead conversion rate | Leads from selected creation cohort that converted to deals / cohort leads |
| Deal win rate | Won deals / (won + lost deals) for deals closed in period |
| Open pipeline value | Sum of open deal values by currency at reporting time |
| Weighted pipeline | Sum of deal value × configured stage probability; an estimate |
| Booked sales | Value of deals marked won, by close date and currency |
| Cash collected | Settled payments minus relevant reversals, by payment date and currency |
| First response time | Time from eligible inbound inquiry to first human reply, under defined clock rules |
| Follow-up compliance | On-time completed eligible tasks / eligible tasks due |
| Lead source performance | Leads, conversion and booked sales grouped by captured source |
| Average deal size | Booked sales / won deals, by currency |
| Sales cycle length | Time from deal creation to closure |
| Renewal workload | Active relationships or contracts approaching renewal |

Use explicit date ranges, timezone, currency and cohort rules. Zero denominators show N/A. Do not treat booked sales as received cash or recognized accounting revenue. Do not aggregate different currencies without an explicit conversion policy, exchange-rate source and conversion date.

Reports should be drillable and respect the same permission filters as underlying records.

---

## 14. Security, privacy and reliability

### Tenant isolation and authentication

- Verify membership on every tenant-scoped operation.
- Use tenant-aware database queries and consider row-level security as defense in depth.
- Apply tenant checks to asynchronous jobs, real-time rooms, file storage and exports.
- Support secure password handling or SSO, MFA for privileged users and session revocation.
- Use least-privilege roles, short-lived signed file URLs and encrypted secrets.
- Separate production, staging and test environments.

### Data privacy

- Collect necessary customer data only.
- Respect contact preferences, opt-outs and provider policies.
- Configure lawful retention, deletion and export procedures based on applicable law and business obligations.
- Restrict access to attachments; validate size/type and scan uploads.
- Minimize sensitive contents in logs; never log secrets or full financial credentials.
- Do not record calls without required authorization and consent.
- Store audit events without unnecessary message or payment payload duplication.

### Reliability controls

| Risk | Control |
|---|---|
| Provider sends duplicate webhook | Unique external event keys and idempotent processing |
| Worker crashes after a database write | Transactional outbox and idempotent action retry |
| Provider timeout after send | Reconcile provider state where possible before retry; flag uncertain delivery |
| External API throttles requests | Backoff, rate limits and queue scheduling |
| Events arrive out of order | Compare event versions/timestamps and reconcile authoritative state |
| Expired token | Refresh when permitted; otherwise notify admin |
| Payment mismatch | Quarantine transaction for finance review |
| Duplicate contacts | Identity matching and manual merge review |
| Unavailable salesperson | Escalate to backup owner or unassigned queue |
| Concurrent quote edits | Version checks and immutable approved versions |
| Automation misconfiguration | Test mode, permission checks, audit and disable switch |
| Database or storage outage | Backups, monitoring and tested restoration procedure |

Monitor queue depth, retry counts, failed webhook processing, provider error rates, notification delivery and sync lag. Configure alert thresholds using actual operational requirements.

### Operational exceptions

No CRM can guarantee complete automation across every communication channel. Maintain an exception center listing failed or ambiguous events, stale connections, unassigned leads, conflicts and payment discrepancies with suggested recovery actions. Human operators resolve business exceptions and confirm uncertain external results.

---

## 15. Testing and acceptance criteria

The following are required end-to-end tests, not completed or verified implementation results.

| Test | Expected result |
|---|---|
| New website inquiry | One contact/lead, one assignment and one response task |
| Existing contact inquiry | Existing contact linked; no unnecessary duplicate profile |
| Duplicate webhook | Replaying identical event creates no duplicate message or lead |
| Ambiguous identities | Review task created; no automatic unsafe merge |
| Human reply | Correct provider called once under correct tenant; message status reflects actual state |
| Failed send | Message marked failed or uncertain; user has safe recovery path |
| Lead qualification | Only authorized human can make qualification decision |
| Repeated conversion | Exactly one deal created for one lead conversion |
| Pipeline transition | Valid stage update recorded in stage history |
| Approval enforcement | Unauthorized discount or unapproved quote cannot be sent |
| Quote edited after approval | New version requires approval; original preserved |
| No response follow-up | One task created when conditions still apply |
| Reply arrives before follow-up | Pending follow-up rule suppressed according to policy |
| Deal won | Approved post-sale workflows triggered once |
| Payment replay | No duplicate payment or balance reduction |
| Partial/reversed payment | Correct balance and payment history |
| Cross-tenant API request | Access denied; no record details leaked |
| Cross-tenant export/socket/file URL | Data cannot be retrieved by another organization |
| Provider outage | Events retried appropriately and administrator alerted |
| Employee disabled | Access revoked; open workload visible for reallocation |
| Import invalid rows | Clear row-level errors; valid records handled according to import policy |
| Database recovery drill | Backup restored and critical history verified |

Use unit tests for pricing and transitions; integration tests for database constraints, adapters, webhooks and queues; end-to-end tests for user journeys and permissions. Mock providers in CI and use authorized sandbox accounts for actual integration testing.

---

## 16. Implementation roadmap

### Phase 1 — Foundation and core CRM

- Multi-tenant authentication, users, roles and permissions.
- Contacts, companies, leads and ownership.
- Lead conversion and customizable pipeline.
- Tasks, notes, dashboard and audit logs.
- Manual lead registration and website form ingestion.

**Exit:** A sales team can manage a lead through closed won/lost without any external messaging provider.

### Phase 2 — Unified inbox

- Conversation data model, message composer and templates.
- One email or messaging connector first.
- Provider-specific webhooks, delivery status and error handling.
- Notifications, internal notes, ownership and real-time updates.
- Expand to WhatsApp and other channels after verified provider access.

**Exit:** An employee can handle supported incoming conversations from the CRM, with reliable history and recoverable failures.

### Phase 3 — Quotes and workflow automation

- Service/product catalog and pricing validation.
- Quotation versions, approval rules, PDF and authorized sending.
- Background jobs, configurable assignment and delayed follow-ups.
- Rule execution history, deduplication, retry and exception review.
- Calendar integration if needed.

**Exit:** Employees prepare and send approved quotes; due follow-ups are generated automatically and decisions remain human-led.

### Phase 4 — Billing and customer retention

- Approved invoice creation and payment provider integration.
- Accounting sync and reconciliation.
- Contract tracking, onboarding, renewal tasks and support features.

**Exit:** Verified payment events and customer records remain consistent, including partial payments and exceptions.

### Phase 5 — Business-ready SaaS

- Organization-level settings, onboarding and subscription plans.
- Advanced reporting and permission-controlled exports.
- Provider health monitoring, backup/restore and operational runbooks.
- Load tests, security review, tenant isolation tests and pilot deployments.
- Add optional assistance features only after core reliability is established.

**Recommended MVP boundary:** Phase 1 plus one communication integration and basic task automation. Add financial integrations and advanced customization after validating the sales workflow with actual users.

---

## 17. Definition of done and limitations

The system is ready for a controlled pilot when a customer can contact a supported business channel, a CRM record is created or linked, an employee can respond and manage the opportunity, and each automated action is traceable and recoverable. All tenant boundaries and approval conditions must pass tests. Features outside the pilot scope should be disabled or clearly marked unavailable.

The product should ultimately let employees focus on:

- Understanding the customer.
- Building relationships.
- Giving advice and negotiating.
- Making accurate business decisions.
- Resolving exceptional situations.

Meanwhile the system should handle:

- Capturing and organizing information.
- Routing inquiries.
- Saving supported communication history.
- Calculating approved pricing.
- Managing administrative documents.
- Creating and monitoring reminders.
- Synchronizing verified records.
- Reporting and maintaining an audit trail.

### Assumptions and decisions

- The proposed CRM is primarily designed for service-based sales teams, with customization for other businesses.
- Multi-tenant SaaS is recommended, but an organization-specific deployment is possible.
- Human sales communication, reasoning, qualification, commercial negotiation and closing are foundational requirements.
- Automated customer-facing transactional notifications are optional and controlled; no autonomous sales communication is assumed.
- Suggested technology stack, schemas, API routes, stages and priorities are design recommendations.
- Provider permissions, pricing, current policies, applicable law and country availability require validation before production.
- This document is a functional specification and implementation blueprint, not a completed system, tested codebase or guarantee of 100% integration coverage.

**The CRM succeeds when the system performs the administrative work reliably and the people perform the relationship-building work effectively.**
