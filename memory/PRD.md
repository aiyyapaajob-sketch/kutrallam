# RockGuard AI — PRD

## Original problem statement
ROCKGUARD AI — FINAL BUILD, TEST & VALIDATION. Fully functional, responsive web app for Courtallam Waterfalls, Tamil Nadu with TWO separate web interfaces (mobile-first Visitor app via QR/link; secure Authority dashboard with role-based permissions) on ONE shared backend & database. Visitor: zone statuses GREEN SAFE / YELLOW CAUTION / RED CLOSED, prominent rockfall & flash-flood alerts, affected zones, warning time, safety instructions, hazard reports (description, photo, zone), emergency announcements, AI assistant "Guard", never change official statuses; closures appear automatically without refresh (real-time + polling fallback). Authority: zones + statuses, simulated rock displacement / vibration / rainfall / water level, visitor reports, Simulate Rock Movement / Rising Water / Reset, threshold alerts with type, severity, zone, timestamp, recommended response, acknowledge, mark zones GREEN/CAUTION/CLOSED with confirmation for close/reopen, AI-written emergency warning, audit history. Critical rockfall & flash-flood end-to-end workflows, full test matrix, PASS/FAIL report, QR code, navy/green/yellow/red design, clear SIMULATED labelling and limitation disclaimers.
User choices: Claude Opus 5.5; roles Admin, Operator, Viewer; English + Tamil toggle (extensible incl. RTL, English fallback); zones Main, Five, Old, Tiger, Honey Falls; live updates, emergency priority, independent zones, mobile-first/slow networks, demo mode labelled, security, reliability (last update time, never stale-as-live).

## Architecture
- FastAPI (`/app/backend/server.py`) + MongoDB; Clerk (Emergent-managed) auth in `clerk_auth.py`; object storage for report photos (`storage.py`); Claude `claude-opus-5-5` via Emergent LLM key (Guard streaming SSE, warning drafts).
- Live: SSE `/api/public/stream` (version counter in `meta`) + polling 8s (visitor) / 5s (authority); offline detection & NOT LIVE flags; localStorage cache.
- Background simulated sensor ticker (10s, jitter around base), pausable.
- Frontend React: `/` visitor (`src/visitor/*`), `/authority` dashboard (`src/authority/*`), `/sign-in`, `/sign-up`. i18n in `src/lib/i18n.js` (en, ta full; hi, ar partial; RTL).

## Personas
Visitors (phones, no login); Operators (field/control room staff); Viewers (read-only officials); Admin (aiyyapaajob@gmail.com via ADMIN_EMAIL).

## Implemented (2026-11-01)
- All visitor & authority features above; reopen blocked (409) while unresolved critical alert; repeated alerts increment occurrences; manual validated readings; feed pause → stale indicator; audit log; users/roles; QR tab + `/rockguard-visitor-qr.png`.
- Testing iteration 1: 21/21 scenarios PASS incl. both acceptance workflows; fixed water-sim first-click severity, reset race (lock), toast position, friendly manual-reading errors, reopen sensor warning.

## Backlog
- P1: Visitor-facing translations for authority-written notes/announcements (AI translate to Tamil).
- P1: Browser push notifications (opt-in) for visitors who grant permission.
- P2: Split server.py into routers; SMS alerts to staff; real sensor ingest API keys.

## Next tasks
- Owner signs up at /sign-up with aiyyapaajob@gmail.com to become admin.
