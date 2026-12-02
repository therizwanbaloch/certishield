# CertiShield — Project Milestones (MVP-First Roadmap)

This roadmap organizes **CertiShield v1.0** delivery into four progressive milestones, starting with a **working, end-to-end MVP in Milestone 1** that delivers the core issuance and public verification value proposition.

```mermaid
flowchart LR
  M1["M1: Core MVP (Issuance + QR + Public Verify)"] --> M2["M2: Trust, Corrections & Org Lifecycle"]
  M2 --> M3["M3: Audit Console, Analytics & NFR Hardening"]
  M3 --> M4["M4: Phase-2 Scale & SaaS Features (Optional)"]
```

---

## Milestone 1: Core MVP — End-to-End Issuance & Public Verification
**Objective:** Deliver a functional, testable platform where an approved organization can sign in, register a certificate with a unique `Certificate ID` and QR code, and any unauthenticated verifier can check its live status (`Valid`, `Revoked`, or `Invalid / Not Found`).

### Backend Scope (Core Services)
- **API Gateway:** Single entry point (`REST/JSON`), routing, basic rate limiting on auth/verify (`NFR-10`), and safe error responses without stack traces (`NFR-12`).
- **Identity & Access Service:**
  - Salted password hashing (`NFR-04`), sign-in (`FR-07`), and logout with token/session invalidation (`FR-08`).
  - RBAC (`System Administrator`, `Organization Administrator`, `Certificate Operator`) and strict `organization_id` tenant isolation (`FR-09`, `FR-10`, `NFR-05`, `BR-07`).
- **Organization Service:**
  - Organization registration with validation & duplicate prevention (`FR-01`, `FR-02`) starting in `Pending` (`FR-03`).
  - System Admin approval/rejection/suspension (`FR-04`) and enforcement blocking unapproved/suspended orgs from issuing (`FR-05`, `BR-01`).
- **Certificate & QR Services:**
  - Certificate creation with required fields (`holder_name`, `title`, `issue_date`), duplicate ID prevention (`FR-13`, `FR-14`, `FR-16`, `FR-18`), and high-entropy `public_token` (`SRS 2.5`).
  - Official verification URL + downloadable QR code (`FR-17`, `FR-22`–`FR-24`, `BR-03`).
  - Org-scoped certificate list & search (`FR-19`) and revocation with reason (`FR-36`, `FR-37`, `BR-05`).
- **Public Verification Service:**
  - Read-only lookup by scanned QR `public_token` or manual `Certificate ID` (`FR-26`–`FR-30`, `BR-04`, `BR-06`), returning only approved public fields.
- **Audit Hook (Minimal):** Append-only `AuditLog` entries for org approval, certificate creation, and revocation (`FR-20`, `FR-35`).

### Frontend Scope (React Responsive UI)
- Public verification home page (`Certificate ID` input + QR instructions) & result screen (`Valid` / `Revoked` / `Invalid / Not Found` with distinct visual & text indicators, mobile + desktop responsive per `FR-33`).
- Organization registration & user login forms with clear success/error feedback (`FR-48`).
- Organization dashboard: issue certificate form, live QR preview/download, certificate search table, and revoke action.
- System Admin queue: review and approve/reject/suspend organizations.

### MVP Exit Criteria
- Passing tests for **`AT-01`** (issue + QR), **`AT-02`** (QR scan verify), **`AT-03`** (manual ID verify), **`AT-04`** (unknown/malformed ID), **`AT-05`** (revoke + live `Revoked` status), **`AT-06`** & **`AT-07`** (unauthorized & cross-org access denied), and **`AT-09`** (missing required fields rejected).

---

## Milestone 2: Trust Signals, Correction Workflows & Issuer Lifecycle
**Objective:** Add anti-fraud comparison guidance, audited edits/corrections, operator self-management, and dispute reporting (`Must` completions + core `Should` features).

### Deliverables
- **Tamper-Detection Guidance & Printable Labels:**
  - Server verification timestamp (`FR-31`) and explicit verifier notice to compare displayed details against the presented document (`FR-32`, `BR-08`).
  - Downloadable/printable verification label containing QR code + `Certificate ID` (`FR-25`).
- **Certificate Corrections & Optional Metadata:**
  - Support optional fields (`completion_date`, `type`, `description`, `expiry_date` — `FR-15`) and optional `Expired` status handling (`SRS 7.3`).
  - Confirmation modal before revocation (`FR-39`).
  - Permitted field updates and correction workflows preserving full before/after audit history (`FR-34`, `FR-35`, `FR-38`).
- **Organization & Operator Self-Service:**
  - Approved organization profile updates (`FR-06`).
  - `Organization Administrator` activation/deactivation of `Certificate Operator` accounts (`FR-12`).
  - Password reset flow via verified contact method (`FR-11`).
- **Suspected-Error Reporting:**
  - Public/holder form to report a suspected incorrect certificate record (`FR-50`) and admin triage view.

### Exit Criteria
- Passing tests for **`AT-08`** (tampered document image mismatch surfaced cleanly via authoritative record + comparison notice) and **`AT-12`** (material edits restricted and logged in `AuditLog`).

---

## Milestone 3: Verification Analytics, Audit Console & Production Hardening
**Objective:** Complete `Audit & Logging` reporting (`F7`), satisfy all security/reliability/performance `NFRs`, and achieve full Definition of Done (`SRS 10.1`).

### Deliverables
- **Audit & Verification Reporting (`F7`):**
  - Privacy-minimized `VerificationEvent` logging (`FR-40`, `FR-41` — avoid unnecessary verifier PII).
  - Organization dashboard counts by status (`FR-42`) and filters by status, issue date, and credential type (`FR-43`).
  - System Admin security & administrative audit log viewer (`FR-44`, `NFR-09`).
- **Security, Reliability & Accessibility Hardening:**
  - Input validation/sanitization & parameterized queries verification (`NFR-06`, `NFR-07`), HTTPS & secure session/cookie config (`NFR-11`), graceful `503` error handling on DB/service outage (`NFR-13`).
  - Accessibility & cross-browser compatibility check (`SRS 5.5`).
- **Performance & Release Documentation:**
  - Load test proving `p95 <= 3 seconds` on public verification (`NFR-01`) and `<= 3 seconds` on dashboard search (`NFR-02`).
  - Complete `.env.example`, backup/restore test checklist (`NFR-14`), deployment/rollback runbook (`NFR-15`), and known-limitations disclosure (`SRS 10.1`).

### Exit Criteria
- Full automated suite passing **`AT-01`–`AT-12`** (including **`AT-10`** load target and **`AT-11`** safe service-outage error).
- Zero `Must`-priority SRS items outstanding.

---

## Milestone 4: Phase-2 Scale, Automation & Commercial Features *(Optional / Future)*
**Objective:** Layer optional SaaS monetization, bulk workflows, and external integrations onto the decoupled v1.0 architecture without rewriting core services (`SAD Section 2 & 11`).

### Deliverables
- **Notification Service (`FR-49`):** Automated transactional emails for organization approval, password reset, and certificate issuance/revocation.
- **Batch Issuance (`FR-21`):** Validated CSV/spreadsheet upload with duplicate detection and downloadable templates.
- **Subscription & Package Service (`F8`, `FR-45`–`FR-47`):** Quota packages (`50`, `100`, `500`, `1,000+`), remaining capacity indicator, quota enforcement, and approved payment-provider integration.
- **Future Enhancements (`SRS 12`):** Authenticated partner/LMS REST API, issuer trend analytics, optional cryptographic file hashing / digital signatures, and localization.

---

## Milestone-to-Requirement Summary

| Milestone | Features Covered | Key Acceptance Tests |
| :--- | :--- | :--- |
| **M1: Core MVP** | `F1` (`FR-01`–`05`), `F2` (`FR-07`–`10`), `F3` (`FR-13`–`14`, `16`–`19`), `F4` (`FR-22`–`24`), `F5` (`FR-26`–`30`, `33`), `F6` (`FR-36`–`37`), `F9` (`FR-48`) | `AT-01`–`AT-07`, `AT-09` |
| **M2: Trust & Lifecycle** | `F1` (`FR-06`), `F2` (`FR-11`–`12`), `F3` (`FR-15`, `20`), `F4` (`FR-25`), `F5` (`FR-31`–`32`), `F6` (`FR-34`–`35`, `38`–`39`), `F9` (`FR-50`) | `AT-08`, `AT-12` |
| **M3: Audit & Hardening** | `F7` (`FR-40`–`44`), `NFR-01`–`NFR-15`, `SRS 5.5`, `SRS 10.1` | `AT-10`, `AT-11` + full regression |
| **M4: Phase-2 SaaS & Scale** | `F3` (`FR-21`), `F8` (`FR-45`–`47`), `F9` (`FR-49`), `SRS 12` | Quota, batch & integration tests |
