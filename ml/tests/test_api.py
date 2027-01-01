from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from adaptivefit_ml.api import create_app
from adaptivefit_ml.synthetic import generate_synthetic_export
from adaptivefit_ml.train import run_training


TEST_TOKEN = "test-ml-private-service-token-123456"


def _prepare_bundle(tmp_path: Path) -> None:
    payload = generate_synthetic_export(n_users=14, sessions_per_user=12, seed=99)
    run_training(payload, artifacts_dir=tmp_path, version="v-api-test", seed=99, data_source="synthetic")


def test_fastapi_fails_closed_without_token_config(tmp_path: Path) -> None:
    app = create_app(service_token="", artifacts_dir=tmp_path)
    client = TestClient(app)
    res = client.get("/internal/v1/health")
    assert res.status_code == 503
    assert res.headers["x-shadow-mode"] == "true"


def test_fastapi_rejects_missing_or_wrong_bearer_token(tmp_path: Path) -> None:
    _prepare_bundle(tmp_path)
    app = create_app(service_token=TEST_TOKEN, artifacts_dir=tmp_path)
    client = TestClient(app)

    assert client.get("/internal/v1/health").status_code == 401
    assert (
        client.get(
            "/internal/v1/health",
            headers={"Authorization": "Bearer wrong-token-value-123456"},
        ).status_code
        == 401
    )
    assert client.post("/internal/v1/shadow/predict", json={}).status_code == 401


def test_fastapi_serves_authenticated_shadow_predictions(tmp_path: Path) -> None:
    _prepare_bundle(tmp_path)
    app = create_app(service_token=TEST_TOKEN, artifacts_dir=tmp_path)
    client = TestClient(app)
    headers = {"Authorization": f"Bearer {TEST_TOKEN}"}

    health = client.get("/internal/v1/health", headers=headers)
    assert health.status_code == 200
    assert health.json()["model_version"] == "v-api-test"
    assert health.json()["shadow_mode"] is True

    # Reject email-like identifiers
    bad = client.post(
        "/internal/v1/shadow/predict",
        headers=headers,
        json={
            "pseudo_user_id": "alice@example.com",
            "prediction_date": "2026-04-01T08:00:00Z",
        },
    )
    assert bad.status_code == 422

    # Valid pseudonymous shadow prediction request
    res = client.post(
        "/internal/v1/shadow/predict",
        headers=headers,
        json={
            "pseudo_user_id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
            "prediction_date": "2026-04-01T08:00:00Z",
            "strength_requests": [
                {
                    "exercise_key": "barbell_bench_press",
                    "features": {
                        "prev_e1rm_1": 90.0,
                        "prev_e1rm_2": 88.0,
                        "prev_e1rm_3": 86.0,
                        "rolling_mean_e1rm_3": 88.0,
                        "rolling_mean_e1rm_6": 86.0,
                        "rolling_max_e1rm_6": 90.0,
                        "rolling_std_e1rm_6": 2.0,
                        "e1rm_slope_per_week": 1.2,
                        "prev_weight_kg": 75.0,
                        "prev_reps": 6.0,
                        "prev_rpe": 7.5,
                        "prev_completed_sets": 3.0,
                        "prev_volume_kg": 1350.0,
                        "prev_pain_reported": 0.0,
                        "prior_pain_rate": 0.0,
                        "exercise_session_count": 8.0,
                        "days_since_last_exercise_session": 3.0,
                        "total_prior_sessions_30d": 10.0,
                        "experience_level_code": 1.0,
                        "goal_strength": 1.0,
                        "planned_reps": 6.0,
                        "planned_sets": 3.0,
                    },
                }
            ],
            "adherence_features": {
                "prior_total_sessions": 12.0,
                "prior_completed_sessions": 10.0,
                "prior_adherence_rate": 0.8333,
                "prior_adherence_rate_7d": 1.0,
                "prior_adherence_rate_28d": 0.8,
                "prior_consecutive_completed": 3.0,
                "prior_consecutive_missed": 0.0,
                "days_since_last_session": 2.0,
                "days_since_last_completed": 2.0,
                "prior_pain_rate_28d": 0.0,
                "prior_skip_rate_28d": 0.05,
                "prior_avg_duration_ratio": 1.0,
                "day_of_week": 2.0,
                "planned_duration_min": 45.0,
                "available_days_count": 3.0,
                "experience_level_code": 1.0,
                "has_current_injury": 0.0,
            },
        },
    )
    assert res.status_code == 200
    assert res.headers["x-shadow-mode"] == "true"
    assert res.headers["cache-control"] == "no-store"
    body = res.json()
    assert body["shadow_mode"] is True
    assert body["model_version"] == "v-api-test"
    assert len(body["strength_predictions"]) == 1
    assert body["strength_predictions"][0]["predicted_e1rm_kg"] is not None
    assert 0.0 <= body["adherence_prediction"]["completion_probability"] <= 1.0
