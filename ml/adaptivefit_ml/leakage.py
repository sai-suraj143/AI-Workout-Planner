from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterable


class FutureDataLeakageError(ValueError):
    """Raised when a feature calculation observes data at or after prediction_date."""


def parse_utc(value: str | datetime) -> datetime:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def assert_strictly_before(
    event_timestamps: Iterable[datetime],
    prediction_date: datetime,
    context: str = "feature_builder",
) -> None:
    """Fails immediately if any event timestamp is >= prediction_date."""
    cutoff = parse_utc(prediction_date)
    for ts in event_timestamps:
        event_utc = parse_utc(ts)
        if event_utc >= cutoff:
            raise FutureDataLeakageError(
                f"Future data leakage detected in {context}: "
                f"event timestamp {event_utc.isoformat()} >= prediction_date {cutoff.isoformat()}"
            )


def assert_strict_time_split(
    train_dates: Iterable[datetime],
    test_dates: Iterable[datetime],
) -> None:
    """Verifies max(train_dates) < min(test_dates) when both splits are non-empty."""
    train_list = [parse_utc(d) for d in train_dates]
    test_list = [parse_utc(d) for d in test_dates]
    if not train_list or not test_list:
        return
    max_train = max(train_list)
    min_test = min(test_list)
    if max_train >= min_test:
        raise FutureDataLeakageError(
            f"Time split leakage detected: max(train) {max_train.isoformat()} >= "
            f"min(test) {min_test.isoformat()}"
        )


def assert_disjoint_users(
    train_users: Iterable[str],
    holdout_users: Iterable[str],
) -> None:
    overlap = set(train_users) & set(holdout_users)
    if overlap:
        raise FutureDataLeakageError(
            f"Held-out user leakage detected: {len(overlap)} overlapping pseudonymous user(s)."
        )
