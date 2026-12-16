# LeadFlow — Client & Business Lead Follow-up Management System

LeadFlow is a modern, responsive full-stack CRM application designed to replace spreadsheet-based lead tracking. It provides structured client management, status pipelines, scheduled follow-ups with notifications, and full interaction activity history.

---

## 🌟 Key Features

- **Lead & Client Management**: Full CRUD operations for contacts, companies, lead sources, and priority levels (`low`, `medium`, `high`, `urgent`).
- **Dynamic Status Pipeline**: Track progress through stages (New Lead, Contacted, Interested, Demo Scheduled, Proposal Sent, Negotiation, Won, Lost, etc.).
- **Follow-up Reminders**: Schedule exact follow-up dates and times. Filter by *Overdue*, *Today*, and *Upcoming*.
- **Interaction History & Notes**: Automatically log status changes and manual notes after conversations with clients.
- **In-App Notifications**: Real-time reminders for follow-ups that are due or overdue.
- **Analytics & Dashboard**: Summary metric cards, pipeline distributions, and prioritized action lists.
- **Modern Responsive UI**: Built with Next.js 15, Tailwind CSS, Radix UI primitives, Lucide icons, and TanStack Query.
- **Robust REST API**: Built with FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, and JWT Bearer authentication.

---

## 🚀 Quick Start (Local Development)

### 1. Prerequisites
- **Python 3.11+**
- **Node.js 18+** & **npm**
- (Optional) **Docker & Docker Compose**

---

### 2. Backend Setup

```bash
cd backend

# Create & activate a virtual environment (optional but recommended)
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux / macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
# Copy .env.example to .env (defaults use SQLite for instant local dev)
cp .env.example .env

# Run FastAPI backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API Docs (Swagger UI): [http://127.0.0.1:8000/api/docs](http://127.0.0.1:8000/api/docs)
- Alternative Docs (ReDoc): [http://127.0.0.1:8000/api/redoc](http://127.0.0.1:8000/api/redoc)
- Health Check: [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

---

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Run Next.js development server
npm run dev
```

- Web App: [http://localhost:3000](http://localhost:3000)

---

### 4. Running with Docker Compose

To run both services and PostgreSQL in Docker containers:

```bash
docker compose up --build
```

- Web Application: [http://localhost:3000](http://localhost:3000)
- Backend API: [http://localhost:8000](http://localhost:8000)
- Swagger Docs: [http://localhost:8000/api/docs](http://localhost:8000/api/docs)

---

## 📂 Project Architecture

```
deshbroad/
├── backend/
│   ├── app/
│   │   ├── api/v1/routes/     # Auth, Clients, Follow-ups, Statuses, Notifications, Dashboard
│   │   ├── core/              # Config, Security, JWT utilities
│   │   ├── db/                # Database engine & session management
│   │   ├── models/            # SQLAlchemy models (User, Client, FollowUp, Status, Activity, Notification)
│   │   ├── repositories/      # Database queries & data access layer
│   │   ├── schemas/           # Pydantic v2 validation models
│   │   ├── services/          # Business logic layer
│   │   └── main.py            # FastAPI application entrypoint & startup seed
│   ├── alembic/               # Database migrations
│   ├── Dockerfile             # Container image for FastAPI
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── app/               # Next.js App Router (dashboard, clients, follow-ups, notifications, login, register)
│   │   ├── components/        # Layout, modals, forms, metrics, status badges
│   │   ├── lib/               # Axios API client, TanStack Query client, utility functions
│   │   └── store/             # Zustand auth state
│   ├── Dockerfile             # Multi-stage production container image
│   └── package.json
├── docker-compose.yml         # Full-stack composition with PostgreSQL
└── README.md
```

---

## 🛡️ License
MIT License.
