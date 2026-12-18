# LeadFlow CRM — Security, Reliability & Performance Audit (`/clients/new`)

**Target Application:** LeadFlow CRM (`https://ivr-workspace.vercel.app` & `https://ivr-backend-six.vercel.app`)  
**Focus Route:** `/clients/new` ("Add New Client") and supporting auth, client, status, and API dependencies  
**Final Phase:** Phase 3 Complete — Code deployed to GitHub `main` (`86f3ede` + `AUDIT.md`) & verified live on Vercel (`bom1`)

---

## 1. Stack & Architecture Detection

| Layer | Technology & Version | Details Observed |
|---|---|---|
| **Frontend Framework & Router** | Next.js `15.5.29` (App Router), React `19.3.1`, TypeScript `5.7.2` | Pages under `frontend/src/app/`; forms use React Hook Form `7.54.2`, `@hookform/resolvers`, `zod` `3.24.1`, `@tanstack/react-query` `5.62.7`, `zustand` `5.0.2`, `axios` `1.22.0`, `sonner` `1.7.1`, Tailwind CSS `3.4.17`. |
| **Authentication Method** | HS256 JWT (`PyJWT[crypto]==2.15.1`, `passlib[bcrypt]==1.7.4`) via `HttpOnly` Cookies (+ Bearer for Swagger/API) | FastAPI `/auth/login`, `/auth/admin-login`, and `/auth/refresh` issue `HttpOnly`, `Secure` (on HTTPS), `SameSite=Lax` cookies (`leadflow_access_token`, `leadflow_refresh_token`) plus `leadflow_csrf_token` (`X-CSRF-Token` double-submit guard). Browser Web Storage (`localStorage`/`sessionStorage`) stores **no tokens**. Swagger OAuth2 Password flow continues to work via Bearer header. |
| **Database** | Supabase PostgreSQL `17.12.0.002` (SQLAlchemy `2.0.36`, `psycopg2-binary`) | Supabase project `wfubvvplrisaamuctses` in **`ap-southeast-2` (Sydney)**. Local dev/CI uses SQLite (`leadflow_dev.db`). Migration `002_client_uniqueness_idempotency_and_rls` is ready in Alembic & SQL (`backend/migrations/002_client_uniqueness_idempotency_and_rls.sql`). |
| **API Layer** | FastAPI `0.168.1` + Starlette `1.10.0` | Mounted at `/api/v1` (`backend/app/api/v1/router.py`). Frontend proxies `/api/:path*` to `${NEXT_PUBLIC_API_URL}/api/:path*` via `frontend/next.config.ts`. |
| **Deploy Config & Regions** | Vercel Frontend + Vercel Python Serverless (`@vercel/python`) | Both `frontend/vercel.json` and `backend/vercel.json` pin execution to **`bom1` (Mumbai)** (`X-Vercel-Id: bom1::bom1::...` verified live on backend health). |

---

## 2. Role Matrix Implemented (`ASSUMPTION` Documented)

> **ASSUMPTION:** Code originally had only `admin` and `user` (`backend/app/models/user.py`). `UserRole` now supports `admin`, `manager`, `user` (agent), and `viewer`, mapping `workspace` to the existing `branch` scope (`chennai` / `hosur` / `both`), keeping all existing `admin` and `user` accounts intact while enforcing strict RBAC in code & migration `002`.

| Role | Create Client (`/clients/new`, `POST /clients`) | Read Client (`GET /clients`, `GET /clients/{id}`) | Update / Status (`PUT /clients/{id}*`) | Delete Client (`DELETE /clients/{id}`) | Branch Override (`branch` in body) |
|---|---|---|---|---|---|
| **`admin`** | Any branch (`chennai`, `hosur`) | All branches | All branches | All branches | Allowed (`chennai` / `hosur`) |
| **`manager`** *(ASSUMPTION)* | Assigned branch(es) (`chennai` / `hosur` / `both`) | All clients in assigned branch(es); `404` outside branch | Clients in assigned branch(es); `404` outside branch | Clients in assigned branch(es) | Only if assigned `both` (`403` on mismatch) |
| **`user` / `agent`** | Own assigned branch only (`403` on branch mismatch) | Own records (`created_by == user.id` or `assigned_to == user.id`); `404` for another user's client | Own records only; `404` for another user's client | **`403 Forbidden`** | `403` on mismatch / server-enforced |
| **`viewer`** *(ASSUMPTION)* | **`403 Forbidden`** | Read-only within assigned branch | **`403 Forbidden`** | **`403 Forbidden`** | **`403 Forbidden`** |

---

## 3. Final Findings Status Table

| ID | Severity | File:Line | Problem | Fix Applied | Final Status |
|---|---|---|---|---|---|
| `P0-A` | Critical | `frontend/src/middleware.ts`, `frontend/src/components/auth/RequireAuth.tsx` | CRM routes (`/clients/*`, `/leads/*`, `/dashboard`, etc.) checked session only in browser JS (`sessionStorage`), flashing `"Checking session…"`. | Enforced server-side auth in `frontend/src/middleware.ts` via `/api/v1/auth/me` & `/auth/refresh` on `leadflow_*` cookies; unauthenticated requests return `307` redirect to `/login?next=<original path>` preserving host/port; `/login` returns user to safe relative `next`. | **Fixed** |
| `P0-B` | Critical | `backend/app/core/dependencies.py`, `backend/app/api/v1/routes/clients.py`, `backend/app/api/v1/routes/statuses.py`, `backend/app/repositories/client_repo.py` | Missing shared `require_auth`/`require_role` helpers; `/api/v1/statuses` unauthenticated; inconsistent role/ownership checks. | Implemented `require_auth` (`401`), `require_role(...)` (`403`), and scoped `client_repo` (`404` on foreign/out-of-branch record so no existence leak). Protected `GET /api/v1/statuses` with `require_auth`. | **Fixed** |
| `P0-C` | High | `frontend/src/lib/validation/clientSchema.ts`, `backend/app/schemas/client.py` | Weak client-only validation, unnormalized phones/emails, missing max lengths, risk of mass assignment (`role`, `owner_id`, `workspace_id`). | Added mirrored Zod + Pydantic schemas (`extra="forbid"` rejecting `role`/`owner_id`/`workspace_id`), trimmed/lowercased email (`max 254`), normalized Indian phones (`+91XXXXXXXXXX`), `max_length` limits, and preserved Tamil/Unicode names. | **Fixed** |
| `P0-D` | High | `frontend/next.config.ts`, `backend/app/schemas/client.py` | Missing CSP and SVG/script data-URL validation on uploaded docs. | Added strict CSP (`object-src 'none'`, `frame-ancestors 'none'`) and backend regex restricting uploaded document URLs to raster `data:image/(jpeg|jpg|png|webp);base64,...`. *(Zero `dangerouslySetInnerHTML` present in `frontend/src/`.)* | **Fixed** |
| `P0-E` | Critical | `backend/app/api/v1/routes/auth.py`, `frontend/src/lib/api.ts`, `frontend/src/store/authStore.ts`, `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/app/login/page.tsx` | Tokens stored in JS-readable `sessionStorage`; no CSRF protection. | Switched auth to `HttpOnly + Secure + SameSite=Lax` cookies + double-submit `X-CSRF-Token` verified on cookie-authenticated mutations. Removed all JWT token reads/writes from `localStorage`/`sessionStorage`. | **Fixed** |
| `P0-F` | Critical | `backend/alembic/versions/002_client_uniqueness_idempotency_and_rls.py`, `backend/migrations/002_client_uniqueness_idempotency_and_rls.sql` | Supabase `public.*` had `rowsecurity=true` with 0 `pg_policies`. | Authored Alembic & SQL migration adding role-matrix RLS policies on `public.clients` and `public.statuses`, verified secret scan clean (`0` leaks in `.next/static`, `.env` untracked). **Live Supabase DB migration awaits user confirmation before running.** | **Partially fixed** *(Needs decision to run migration 002 on live Supabase)* |
| `P0-G` | High | `frontend/next.config.ts`, `backend/app/main.py` | Missing CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`. | Configured security headers in `next.config.ts` `headers()` + FastAPI middleware (`X-Content-Type-Options: nosniff`, `Referrer-Policy`) and verified live on `https://ivr-workspace.vercel.app`. | **Fixed** |
| `P0-H` | High | `backend/app/core/rate_limit.py`, `backend/app/api/v1/routes/auth.py`, `backend/app/api/v1/routes/clients.py` | No per-IP `5/min` login limit (`Retry-After` missing) and no `20/min` create limit. | Added sliding-window rate limiter enforcing `5/min` per IP on `/auth/login` & `/auth/admin-login` and `20/min` per user on `POST /clients`, returning `429` + `Retry-After`. *(In-process memory resets on serverless cold starts.)* | **Partially fixed** *(In-memory serverless store)* |
| `P1-I` | High | `frontend/src/app/clients/new/page.tsx`, `frontend/src/app/clients/page.tsx`, `backend/app/repositories/client_repo.py`, `backend/alembic/versions/002_...py` | No `Idempotency-Key`, no unique `(branch, phone)` / `(branch, email)` index (`409`), `refetchOnMount: false` hid new clients until manual Reload. | Added `Idempotency-Key` header/dedup + disabled submit while pending, pre-insert active duplicate check + `IntegrityError` -> `409 Conflict`, partial unique index in migration `002`, `await invalidateQueries(["clients"])` before navigation, and `refetchOnMount: true` on `/clients`. **Live Supabase index creation awaits migration approval.** | **Partially fixed** *(App-level dedup/409 live; DB unique index in migration 002 awaits approval)* |
| `P1-J` | High | `frontend/src/store/authStore.ts`, `frontend/src/components/auth/RequireAuth.tsx` | Hanging `"Checking session…"` spinner with no timeout or retry UI. | Added 8s AbortController timeout on `/auth/me` session verification with clear Retry & Sign-in error screen and layout skeleton. | **Fixed** |
| `P1-K` | Medium | `frontend/src/app/clients/error.tsx`, `backend/app/core/logging_utils.py`, `backend/app/main.py`, `backend/app/services/client_service.py` | No React error boundary for `/clients/*`; PII in logs/unstructured errors. | Added `clients/error.tsx` with toast notification, safe structured JSON server logging omitting PII, and generic `500` error response without stack traces. | **Fixed** |
| `P1-L` | Medium | `frontend/src/components/ui/input.tsx`, `frontend/src/app/clients/new/page.tsx` | Missing `aria-invalid`/`aria-describedby`, first-invalid focus, `beforeunload` warning, and `360px` polish. | Wired `aria-invalid` & `aria-describedby` (`role="alert"`), `setFocus` on first invalid field, `beforeunload` dirty-form warning, `360px` padding/button wrapping verified via Playwright. | **Fixed** |
| `P2-M` | High | `backend/vercel.json`, `frontend/vercel.json`, `backend/app/main.py` | Backend ran in `iad1` talking to `ap-southeast-2` Sydney DB; cold starts ran DDL + background loop. | Pinned backend & frontend Vercel regions to **`bom1` (Mumbai)** (`X-Vercel-Id: bom1::bom1::...` verified live) and skipped heavy startup DDL & scheduler loop on Vercel serverless. **Database in Supabase (`ap-southeast-2`) still needs user decision to migrate to `ap-south-1` (Mumbai).** | **Partially fixed** *(Compute in `bom1`; DB still `ap-southeast-2`)* |
| `P2-N` | High | `frontend/src/middleware.ts`, `frontend/src/components/auth/RequireAuth.tsx`, `frontend/src/app/clients/new/page.tsx` | Auth waterfall & blocking spinner. | Moved auth gate to Next.js middleware (`307`), replaced blocking spinner with layout skeleton, parallelized status loading cleanly. | **Fixed** |
| `P2-O` | Medium | `frontend/src/app/clients/new/page.tsx`, `frontend/src/components/clients/DocumentPreviewModal.tsx`, `frontend/eslint.config.mjs` | Eager document/modal code; ESLint prompted interactively. | Lazy-loaded `DocumentPreviewModal` (`next/dynamic`) & `documentUtils` on file pick; added ESLint flat config (`npm run lint` runs non-interactively cleanly). | **Fixed** |

---

## 4. Before / After Mobile Lighthouse (`https://ivr-workspace.vercel.app`)

Measured via headless Chrome (`lighthouse --form-factor=mobile --only-categories=performance`):

| Route | Metric | Phase 1 Baseline | Phase 3 After Deploy | Target |
|---|---|---:|---:|---|
| `/login` | Performance Score | `0.86` | **`0.95`** | — |
| `/login` | **LCP** | `1.9 s` (`1851 ms`) | **`1.9 s`** (`1877.5 ms`) | `<= 2.5 s` ✅ |
| `/login` | **INP** *(TBT fallback)* | `N/A` *(TBT `500 ms`)* | `N/A` *(TBT **`220 ms`**)* | — |
| `/login` | **CLS** | `0` | **`0`** | `<= 0.1` ✅ |
| `/login` | **TTFB** | `30 ms` | **`30 ms`** | — |
| `/clients/new` *(logged-out redirect -> `/login?next=%2Fclients%2Fnew`)* | Performance Score | `0.89` | **`0.95`** | — |
| `/clients/new` | **LCP** | `3.3 s` (`3260 ms`) ❌ | **`2.2 s`** (`2201.2 ms`) | `<= 2.5 s` ✅ |
| `/clients/new` | **INP** *(TBT fallback)* | `N/A` *(TBT `170 ms`)* | `N/A` *(TBT **`130 ms`**)* | — |
| `/clients/new` | **CLS** | `0` | **`0`** | `<= 0.1` ✅ |
| `/clients/new` | **TTFB** | `40 ms` | **`30 ms`** | — |

---

## 5. Changed & Added Files

- **Backend:**
  - `backend/vercel.json`, `backend/app/main.py`
  - `backend/app/core/dependencies.py`, `backend/app/core/rate_limit.py`, `backend/app/core/logging_utils.py`
  - `backend/app/models/user.py`, `backend/app/schemas/client.py`, `backend/app/repositories/client_repo.py`
  - `backend/app/services/auth_service.py`, `backend/app/services/client_service.py`
  - `backend/app/api/v1/routes/auth.py`, `backend/app/api/v1/routes/clients.py`, `backend/app/api/v1/routes/statuses.py`
  - `backend/alembic/versions/002_client_uniqueness_idempotency_and_rls.py`, `backend/migrations/002_client_uniqueness_idempotency_and_rls.sql`
  - `backend/tests/test_clients_security.py`
- **Frontend:**
  - `frontend/vercel.json`, `frontend/next.config.ts`, `frontend/eslint.config.mjs`, `frontend/tsconfig.json`, `frontend/package.json`, `frontend/package-lock.json`
  - `frontend/src/middleware.ts`, `frontend/src/lib/api.ts`, `frontend/src/lib/types.ts`, `frontend/src/store/authStore.ts`
  - `frontend/src/lib/validation/clientSchema.ts`, `frontend/src/lib/validation/clientSchema.test.ts`
  - `frontend/src/components/auth/RequireAuth.tsx`, `frontend/src/components/layout/Sidebar.tsx`, `frontend/src/components/ui/input.tsx`, `frontend/src/components/clients/DocumentPreviewModal.tsx`
  - `frontend/src/app/login/page.tsx`, `frontend/src/app/clients/page.tsx`, `frontend/src/app/clients/new/page.tsx`, `frontend/src/app/clients/error.tsx`
  - `frontend/tests/e2e/clients-new.spec.mjs`, `frontend/tests/e2e/run_e2e_local.py`

---

## 6. How to Run Tests & Checks

```powershell
# 1. Backend API & security tests (9 tests, isolated temp SQLite DB with migration 002)
cd backend
python -m pytest tests/test_clients_security.py -v

# 2. Frontend Zod validation unit tests (4 tests)
cd frontend
node --experimental-strip-types --test src/lib/validation/clientSchema.test.ts

# 3. Frontend typecheck, lint & production build
npx tsc --noEmit
npm run lint
npm run build

# 4. Playwright E2E test suite (spins up isolated temp SQLite FastAPI + built Next.js)
python tests/e2e/run_e2e_local.py
```

All 9 backend `pytest` tests, 4 Zod unit tests, `tsc --noEmit`, `npm run lint`, `npm run build`, bundle secret scan, and Playwright E2E suite passed after the code edits.

---

## 7. Remaining Risks & Decisions Needed From You

1. **Apply DB Migration `002` on Live Supabase (`Needs decision`):**  
   `backend/migrations/002_client_uniqueness_idempotency_and_rls.sql` adds `userrole` (`manager`, `viewer`), `clients.idempotency_key`, partial unique indexes on `(branch, phone)` & `(branch, lower(email))`, and PostgreSQL RLS policies. As requested, I have **not** run DDL against your real database (`wfubvvplrisaamuctses`). Confirm `"apply migration 002"` when ready (after verifying your 18 existing client rows have no duplicate phones/emails in the same branch).
2. **Database Region Alignment (`Needs decision`):**  
   Vercel backend & frontend now execute in **`bom1` (Mumbai)**, while Supabase project `wfubvvplrisaamuctses` remains in **`ap-southeast-2` (Sydney)**. To achieve `< 500 ms` end-to-end p95 on DB-heavy client creates from India, restore/migrate the Supabase project to **`ap-south-1` (Mumbai)**.
3. **Serverless Rate-Limit Persistence:**  
   Current rate limiting (`5/min` per IP on login, `20/min` per user on `POST /clients`) runs in memory per serverless instance (`backend/app/core/rate_limit.py`) so cold starts reset counters unless backed by a shared store (Redis/Postgres).
4. **In-page `INP` & Authenticated E2E on Prod:**  
   Headless Lighthouse does not simulate clicks/typing (`INP: None`, TBT reported). Real `POST /clients` p95 from India will remain constrained by cross-region latency to Sydney until DB region matches `bom1`.
