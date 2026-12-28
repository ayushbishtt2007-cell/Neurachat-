import datetime
import time
from typing import Any, Dict, Optional
from app.services.tools.base import BaseTool

class SystemClockTool(BaseTool):
    """
    Provides real-time date, time, timezone offsets, and temporal calculations.
    """

    def __init__(self):
        super().__init__(
            name="system_clock",
            description="Returns current accurate date, UTC/local time, day of week, epoch timestamp, and performs date interval calculations.",
            category="utility",
            parameters_schema={
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["current_time", "date_diff"],
                        "description": "Whether to get 'current_time' or calculate 'date_diff'."
                    },
                    "date_a": {
                        "type": "string",
                        "description": "Start date for date_diff in ISO format (YYYY-MM-DD)."
                    },
                    "date_b": {
                        "type": "string",
                        "description": "End date for date_diff in ISO format (YYYY-MM-DD)."
                    }
                },
                "required": []
            },
            requires_approval=False,
            source="builtin"
        )

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        action = params.get("action", "current_time")

        if action == "date_diff":
            date_a_str = params.get("date_a")
            date_b_str = params.get("date_b")
            if not date_a_str or not date_b_str:
                return {
                    "status": "error",
                    "error": "Both 'date_a' and 'date_b' are required for date_diff."
                }
            try:
                d_a = datetime.date.fromisoformat(date_a_str)
                d_b = datetime.date.fromisoformat(date_b_str)
                diff = abs((d_b - d_a).days)
                return {
                    "status": "success",
                    "action": "date_diff",
                    "date_a": str(d_a),
                    "date_b": str(d_b),
                    "days_difference": diff,
                    "weeks": round(diff / 7, 2)
                }
            except Exception as e:
                return {"status": "error", "error": f"Invalid date format: {str(e)}"}

        now_utc = datetime.datetime.now(datetime.timezone.utc)
        now_local = datetime.datetime.now()

        return {
            "status": "success",
            "action": "current_time",
            "utc_iso": now_utc.isoformat(),
            "local_iso": now_local.isoformat(),
            "date": now_local.strftime("%Y-%m-%d"),
            "time_24h": now_local.strftime("%H:%M:%S"),
            "day_of_week": now_local.strftime("%A"),
            "month": now_local.strftime("%B"),
            "year": now_local.year,
            "epoch_timestamp": int(time.time()),
            "timezone_name": time.tzname[0] if time.tzname else "Local"
        }
