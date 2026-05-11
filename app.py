from flask import Flask, request, jsonify, session, render_template, redirect, url_for
from flask_socketio import SocketIO, emit
from werkzeug.security import generate_password_hash, check_password_hash
from functools import wraps
import psycopg2
import psycopg2.extras
from datetime import datetime
from analytics.stats import compute_analytics
import os

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "dev-secret-change-in-prod")
socketio = SocketIO(app, cors_allowed_origins="*")

# ─── DB Connection ────────────────────────────────────────────────────────────

def get_db():
    return psycopg2.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        database=os.environ.get("DB_NAME", "taskdb"),
        user=os.environ.get("DB_USER", "postgres"),
        password=os.environ.get("DB_PASSWORD", "1@Andheri"),
        cursor_factory=psycopg2.extras.RealDictCursor,
    )

# ─── Auth Helpers ─────────────────────────────────────────────────────────────

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Unauthorized"}), 401
        return f(*args, **kwargs)
    return decorated

def login_required_html(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login_page"))
        return f(*args, **kwargs)
    return decorated

# ─── HTML Pages ───────────────────────────────────────────────────────────────

@app.route("/")
def index():
    if "user_id" in session:
        return redirect(url_for("dashboard"))
    return redirect(url_for("login_page"))

@app.route("/login")
def login_page():
    return render_template("login.html")

@app.route("/register")
def register_page():
    return render_template("register.html")

@app.route("/dashboard")
@login_required_html
def dashboard():
    return render_template("dashboard.html", username=session.get("username"))

# ─── Auth APIs ────────────────────────────────────────────────────────────────

@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json()
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    email = (data.get("email") or "").strip()

    if not username or not password or not email:
        return jsonify({"error": "All fields are required"}), 400

    hashed = generate_password_hash(password)
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO users (username, email, password_hash) VALUES (%s, %s, %s) RETURNING id",
            (username, email, hashed),
        )
        user_id = cur.fetchone()["id"]
        conn.commit()
        conn.close()
        session["user_id"] = user_id
        session["username"] = username
        return jsonify({"message": "Registered successfully", "user_id": user_id}), 201
    except psycopg2.errors.UniqueViolation:
        return jsonify({"error": "Username or email already exists"}), 409
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json()
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400

    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT * FROM users WHERE username = %s", (username,))
        user = cur.fetchone()
        conn.close()
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid credentials"}), 401

    session["user_id"] = user["id"]
    session["username"] = user["username"]
    return jsonify({"message": "Login successful", "username": user["username"]}), 200

@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out"}), 200

# ─── Task APIs ────────────────────────────────────────────────────────────────

@app.route("/api/tasks", methods=["GET"])
@login_required
def get_tasks():
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM tasks WHERE user_id = %s ORDER BY created_at DESC",
            (session["user_id"],),
        )
        tasks = cur.fetchall()
        conn.close()
        return jsonify([dict(t) for t in tasks]), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/tasks", methods=["POST"])
@login_required
def add_task():
    data = request.get_json()
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    priority = data.get("priority", "medium")
    status = data.get("status", "pending")

    if not title:
        return jsonify({"error": "Title is required"}), 400
    if priority not in ("low", "medium", "high"):
        return jsonify({"error": "Priority must be low / medium / high"}), 400
    if status not in ("pending", "in_progress", "completed"):
        return jsonify({"error": "Invalid status"}), 400

    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            """INSERT INTO tasks (user_id, title, description, priority, status)
               VALUES (%s, %s, %s, %s, %s) RETURNING *""",
            (session["user_id"], title, description, priority, status),
        )
        task = dict(cur.fetchone())
        conn.commit()
        conn.close()
        # broadcast via WebSocket
        socketio.emit("task_update", {"action": "added", "task": task})
        return jsonify(task), 201
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/tasks/<int:task_id>", methods=["PUT"])
@login_required
def update_task(task_id):
    data = request.get_json()
    allowed_fields = {"title", "description", "priority", "status"}
    updates = {k: v for k, v in data.items() if k in allowed_fields}

    if not updates:
        return jsonify({"error": "No valid fields to update"}), 400

    set_clause = ", ".join(f"{k} = %s" for k in updates)
    values = list(updates.values()) + [task_id, session["user_id"]]

    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            f"UPDATE tasks SET {set_clause}, updated_at = NOW() WHERE id = %s AND user_id = %s RETURNING *",
            values,
        )
        task = cur.fetchone()
        conn.commit()
        conn.close()

        if not task:
            return jsonify({"error": "Task not found"}), 404

        task = dict(task)
        socketio.emit("task_update", {"action": "updated", "task": task})
        return jsonify(task), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
@login_required
def delete_task(task_id):
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            "DELETE FROM tasks WHERE id = %s AND user_id = %s RETURNING id",
            (task_id, session["user_id"]),
        )
        deleted = cur.fetchone()
        conn.commit()
        conn.close()

        if not deleted:
            return jsonify({"error": "Task not found"}), 404

        socketio.emit("task_update", {"action": "deleted", "task_id": task_id})
        return jsonify({"message": "Task deleted", "id": task_id}), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ─── Analytics API ────────────────────────────────────────────────────────────

@app.route("/api/analytics", methods=["GET"])
@login_required
def analytics():
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT * FROM tasks WHERE user_id = %s", (session["user_id"],))
        tasks = [dict(t) for t in cur.fetchall()]
        conn.close()
        return jsonify(compute_analytics(tasks)), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ─── WebSocket Events ─────────────────────────────────────────────────────────

@socketio.on("connect")
def on_connect():
    emit("connected", {"message": "WebSocket connected"})

@socketio.on("ping_server")
def on_ping(data):
    emit("pong_server", {"message": "pong", "received": data})

# ─── Entry Point ──────────────────────────────────────────────────────────────

if __name__ == "__main__":
    socketio.run(app, debug=True, host="0.0.0.0", port=5000, allow_unsafe_werkzeug=True)
