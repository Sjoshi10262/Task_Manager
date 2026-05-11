# TaskFlow – Smart Task Management System

A Python/Flask web application built for the Sankar Group Python Development Internship assignment.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.11+, Flask 3.x |
| Real-time | Flask-SocketIO (WebSockets) |
| Database | PostgreSQL |
| Analytics | Pandas & NumPy |
| Frontend | HTML5, CSS3, Vanilla JS |

---

## Project Structure

```
task_manager/
├── app.py                  # Flask app, REST APIs, WebSocket events
├── schema.sql              # PostgreSQL schema (run once)
├── requirements.txt        # Python dependencies
├── analytics/
│   ├── __init__.py
│   └── stats.py            # Pandas/NumPy analytics module
├── templates/
│   ├── login.html
│   ├── register.html
│   └── dashboard.html
└── static/
    ├── css/style.css
    └── js/dashboard.js
```

---

## Setup Instructions

### 1. Clone / unzip the project

```bash
cd task_manager
```

### 2. Create a virtual environment

```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Set up PostgreSQL

```bash
# Create database
psql -U postgres -c "CREATE DATABASE taskdb;"

# Run schema
psql -U postgres -d taskdb -f schema.sql
```

### 5. Configure environment variables

```bash
export DB_HOST=localhost
export DB_NAME=taskdb
export DB_USER=postgres
export DB_PASSWORD=your_password
export SECRET_KEY=a-strong-random-secret
```

On Windows use `set` instead of `export`.

### 6. Run the app

```bash
python app.py
```

Open http://localhost:5000 in your browser.

---

## REST API Reference

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/register` | Register new user |
| POST | `/api/login` | Login |
| POST | `/api/logout` | Logout |

**Register / Login body:**
```json
{ "username": "alice", "email": "alice@example.com", "password": "secret123" }
```

### Tasks (require login session)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tasks` | Get all tasks for current user |
| POST | `/api/tasks` | Create a new task |
| PUT | `/api/tasks/<id>` | Update a task |
| DELETE | `/api/tasks/<id>` | Delete a task |

**Task fields:**
```json
{
  "title": "My Task",
  "description": "Optional details",
  "priority": "low | medium | high",
  "status": "pending | in_progress | completed"
}
```

### Analytics

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/analytics` | Get Pandas/NumPy computed stats |

**Response:**
```json
{
  "total": 10,
  "completed": 4,
  "pending": 5,
  "in_progress": 1,
  "completion_percentage": 40.0,
  "by_priority": { "low": 2, "medium": 5, "high": 3 },
  "avg_tasks_per_priority": 3.33
}
```

---

## WebSocket Events

| Event (client→server) | Event (server→client) | Description |
|-----------------------|-----------------------|-------------|
| `connect` | `connected` | Initial handshake |
| `ping_server` | `pong_server` | Heartbeat |
| – | `task_update` | Broadcast on add/update/delete |

`task_update` payload:
```json
{ "action": "added | updated | deleted", "task": { ... } }
```

---

## Evaluation Coverage

| Criteria | Implementation |
|----------|---------------|
| Flask & REST APIs (25) | Full CRUD + auth endpoints in `app.py` |
| PostgreSQL Integration (20) | `schema.sql` + psycopg2, normalised users/tasks tables |
| Code Quality (20) | Decorators, separation of concerns, error handling |
| Pandas & NumPy (15) | `analytics/stats.py` – groupby, reindex, np.mean/round |
| WebSocket Feature (10) | Flask-SocketIO broadcasts on every task mutation |
| Frontend UI (10) | Responsive dark-theme dashboard with live updates |
