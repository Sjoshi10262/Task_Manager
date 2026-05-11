"""
analytics/stats.py
Computes task statistics using Pandas & NumPy.
"""

import pandas as pd
import numpy as np


def compute_analytics(tasks: list[dict]) -> dict:
    """
    Accept a list of task dicts from the DB and return a summary dict.
    Uses pandas for grouping and numpy for numerical aggregations.
    """
    if not tasks:
        return {
            "total": 0,
            "completed": 0,
            "pending": 0,
            "in_progress": 0,
            "completion_percentage": 0.0,
            "by_priority": {"low": 0, "medium": 0, "high": 0},
            "by_status": {},
            "avg_tasks_per_priority": 0.0,
        }

    df = pd.DataFrame(tasks)

    # ── Basic counts (numpy) ──────────────────────────────────────────────────
    total = int(np.int64(len(df)))
    status_counts = df["status"].value_counts().to_dict()

    completed = int(status_counts.get("completed", 0))
    pending = int(status_counts.get("pending", 0))
    in_progress = int(status_counts.get("in_progress", 0))

    completion_pct = float(np.round((completed / total) * 100, 2)) if total > 0 else 0.0

    # ── By priority (pandas groupby) ─────────────────────────────────────────
    priority_counts = (
        df.groupby("priority")["id"]
        .count()
        .reindex(["low", "medium", "high"], fill_value=0)
        .to_dict()
    )
    priority_counts = {k: int(v) for k, v in priority_counts.items()}

    # ── Average tasks per priority level (numpy mean) ────────────────────────
    avg_tasks_per_priority = float(
        np.mean(list(priority_counts.values()))
    ) if priority_counts else 0.0

    return {
        "total": total,
        "completed": completed,
        "pending": pending,
        "in_progress": in_progress,
        "completion_percentage": completion_pct,
        "by_priority": priority_counts,
        "by_status": {k: int(v) for k, v in status_counts.items()},
        "avg_tasks_per_priority": round(avg_tasks_per_priority, 2),
    }
