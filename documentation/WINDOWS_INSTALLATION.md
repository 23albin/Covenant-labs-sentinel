# NEXUS SENTINEL — Windows Installation & Build Guide

This guide covers building the **SENTINEL CORE (C++20)** engine, running the **PostgreSQL** database with Row Level Security migrations, launching the **Python FastAPI** analytical service, and running the **Next.js / React** workstation on Windows 10/11.

## 1. Prerequisites (Windows)
1. **Node.js 22 LTS** (`winget install OpenJS.NodeJS.LTS`)
2. **Python 3.11+** (`winget install Python.Python.3.11`)
3. **CMake 3.20+** (`winget install Kitware.CMake`)
4. **Visual Studio Build Tools 2022** with *Desktop development with C++* (MSVC v143+ for C++20)
5. **PostgreSQL 16** (`winget install PostgreSQL.PostgreSQL.16`)

## 2. Build SENTINEL CORE (C++20 + pybind11)
```powershell
cd core
pip install pybind11
cmake -B build -G "Visual Studio 17 2022" -A x64
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
```
Copy the compiled `sentinel_core_py*.pyd` into `backend/` (or install via `pip install .`) and ensure `core\build\Release\sentinel_core_cli.exe` is built.

## 3. Configure PostgreSQL & Apply Migrations
```powershell
psql -U postgres -c "CREATE USER nexus_user WITH PASSWORD 'your_strong_password';"
psql -U postgres -c "CREATE DATABASE nexus_sentinel OWNER nexus_user;"
psql -U nexus_user -d nexus_sentinel -f migrations\postgres\001_initial_schema.sql
```

## 4. Launch Python FastAPI Backend
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
set DATABASE_URL=postgresql://nexus_user:your_strong_password@localhost:5432/nexus_sentinel
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## 5. Launch Frontend Workstation
```powershell
npm install
npm run build
npm run start
```
Open `http://localhost:3000` and complete the first-run Administrator claim form.
