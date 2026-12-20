# MediFlow Pharmacy — Multi-Tenant Pharmacy ERP & POS

<p align="center">
  <strong>Multi-Tenant Enterprise Pharmacy Management, Clinical Inventory &amp; Point of Sale (POS) Platform</strong><br>
  <em>Standalone Pharmacy Ready &bull; Optional Hospital/OPD Integration in Settings &bull; Live Medidata Hub Master Data</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%7C%20TypeScript%20%7C%20Vite%205-3484bf?style=flat-square&logo=react&logoColor=white" alt="Frontend" />
  <img src="https://img.shields.io/badge/UI-Tailwind%20CSS%20%7C%20Radix%20%2F%20shadcn%2Fui-1f6fb2?style=flat-square&logo=tailwindcss&logoColor=white" alt="UI" />
  <img src="https://img.shields.io/badge/Backend-Python%20FastAPI%20%7C%20SQLAlchemy%202-009688?style=flat-square&logo=fastapi&logoColor=white" alt="Backend" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL%2015%2B-336791?style=flat-square&logo=postgresql&logoColor=white" alt="Database" />
  <img src="https://img.shields.io/badge/Master%20Data-Medidata%20Hub%20Live%20API-0ba4a2?style=flat-square" alt="Medidata Hub" />
</p>

---

## Overview

**MediFlow Pharmacy** is a full-stack, **multi-tenant** Pharmacy ERP & Point of Sale (POS) platform built for standalone retail and chain pharmacies, with **optional Hospital & OPD Integration** configurable per tenant from **Settings → Hospital & OPD**.

Medicine master data (46,744+ products, dosage forms, generic names, manufacturers, UOM, and strengths) is powered live (read-only) by **Medidata Hub**, seamlessly merged with local inventory, batches, POS sales, procurement, and double-entry accounting.

---

## Key Capabilities

- **Multi-Tenant Architecture**: Workspace/Company ID isolation, custom organization branding & logo upload, per-tenant feature flags, and multi-branch/store switching.
- **Standalone Pharmacy by Default + Optional Hospital/OPD Mode**: Clean pharmacy-only navigation out of the box; hospital-connected pharmacies can toggle **Hospital & OPD Integration** in **Settings** to unlock OPD patient and hospital prescription modules.
- **Live Medidata Hub Integration (Read-Only)**: Real-time medicine catalog, dosage forms (`DF-…`), generics (`GEN-…`), manufacturers (`MFG-…`), units of measure (`UOM-…`), and brand strengths via JWT-authenticated `GET` requests with 60s TTL caching and automatic local fallback.
- **High-Speed Sales POS (`F10`)**: Barcode/name/generic search, FEFO/FIFO batch selection, split payments, and thermal/A4 receipt printing.
- **Inventory, Batches, Audits & Returns**: Opening stock workflows, stock reconciliation, batch/expiry updates, physical audits, and sales returns with automatic ledger reversal.
- **Procurement & Accounting**: Purchase Orders, GRN receiving, supplier returns, supplier discount matrix, double-entry accounts, and 29 pharmacy & audit reports.

---

## Quick Start (Local Development)

```bash
# 1. Clone repository
git clone https://github.com/mashkurulalamohi37/popular-pharmacy.git
cd popular-pharmacy

# 2. Install frontend & backend dependencies
npm install
pip install -r backend-api/requirements.txt

# 3. Start PostgreSQL
npm run docker:db   # or: npm run db:embedded

# 4. Run FastAPI backend (port 3001) + Vite frontend concurrently
npm run dev
```

## Docker Server Deployment

```bash
docker compose -f docker-compose.server.yml up -d --build
```

- **Web App**: `http://<server>:3019`
- **FastAPI Docs**: `http://<server>:9102/api/docs`
- **Default Workspace / Admin**: `DEFAULT` / `admin@mediflow.com` / `admin123`

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | `localhost` / `5432` / `mediflow` | PostgreSQL connection |
| `JWT_SECRET` | *(set in prod)* | JWT signing secret |
| `MEDIDATA_ENABLED` | `true` | Enable live read-only Medidata Hub API |
| `MEDIDATA_API_URL` | `http://103.168.140.89:9086/api/v1` | Medidata Hub API base URL |
| `MEDIDATA_USERNAME` / `MEDIDATA_PASSWORD` | `admin` / `admin123` | Medidata Hub read-only credentials |
