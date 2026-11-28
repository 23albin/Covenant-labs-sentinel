# NEXUS SENTINEL — Analytical Intelligence Workstation

NEXUS SENTINEL is a lawful, educational intelligence analysis and investigation platform inspired by professional analytical workstations. All pre-seeded dossiers, personnel records, and coordinates are strictly fictional training data.

## Architecture Overview

1. **Web Workstation (`app/`, `components/`, `lib/`)**:
   - Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS
   - Cytoscape.js interactive entity relationship graph
   - Leaflet interactive geospatial sector mapping
   - Live SQLite (`node:sqlite`) persistence with automatic schema migration & deterministic fictional training dataset
   - Server-side scrypt password hashing, HMAC-SHA256 bearer sessions, RBAC enforcement, rate limiting, and audit logging

2. **C++20 Analytical Engine (`core/`)**:
   - Standalone C++20 library (`SENTINEL CORE`) with FIPS 180-4 SHA-256 hashing, BFS shortest path, connected components, Tarjan bridge detection, degree centrality, structured validation, and timeline burst clustering
   - Compiled to `core/build/sentinel_core_cli` and invoked directly by server routes, plus `pybind11` bindings (`core/src/pybind_module.cpp`) and `CMakeLists.txt`

3. **Python FastAPI Reference Service (`backend/`)**:
   - FastAPI + Pydantic + SQLAlchemy ORM + ReportLab PDF generation (`backend/app/reports/pdf_generator.py`)

4. **Database Migrations (`migrations/`)**:
   - `migrations/sqlite/001_initial_schema.sql` (live container runtime)
   - `migrations/postgres/001_initial_schema.sql` (PostgreSQL UUID schema + Row Level Security policies)

## Required Environment Variables

See `.env.example` for `SENTINEL_SESSION_SECRET`, `SENTINEL_ADMIN_PASSWORD`, `DATABASE_URL`, and `NEXUS_DB_PATH`.
