---
name: project-it-portal
description: IT Inventory & Helpdesk Portal — full stack app being built for internal company use
metadata:
  type: project
---

Full stack IT Portal app being built at `c:\Users\mmaze\OneDrive\Desktop\Test\`.

**Why:** Company needs internal IT portal to automate device inventory via Excel uploads and provide bilingual (English/Arabic) helpdesk ticketing.

**Stack:**
- Frontend: React + Vite + Tailwind CSS (dark navy + orange accent theme)
- Backend: Python + FastAPI
- Database: Neon PostgreSQL (hosted, credentials in backend/.env)
- Distribution: PWA via browser

**Design:** Dark navy background (#0B0B1A), orange accent (#F97316), glassmorphism cards — inspired by the finance app mockup the user shared.

**Structure:**
- `backend/` — FastAPI app, all routers in `app/routers/`
- `frontend/` — React + Vite app, pages in `src/pages/`, components in `src/components/`

**Default admin:** admin@company.com / admin123

**Status:** All code written, frontend npm deps installed. Python not yet installed on machine — user needs to install Python 3.11+ to run the backend.

**How to apply:** When resuming work on this project, check backend/ and frontend/ structure first. The Neon DB is already set up and the schema is created on first backend startup via SQLAlchemy.
