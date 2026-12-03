import time
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health_and_readiness():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"
    assert client.get("/ready").status_code == 200


def test_deterministic_mcq_grading_success_and_benchmark():
    questions = [
        {"id": f"q{i}", "correct_option_index": i % 4, "points": 10, "explanation": "ok"}
        for i in range(100)
    ]
    answers = {f"q{i}": i % 4 for i in range(75)}  # 75/100 correct
    start = time.perf_counter()
    res = client.post("/v1/grade/mcq", json={"questions": questions, "answers": answers})
    elapsed_ms = (time.perf_counter() - start) * 1000
    assert res.status_code == 200
    body = res.json()
    assert body["scorePct"] == 75.0
    assert body["pointsEarned"] == 750.0
    assert body["pointsPossible"] == 1000.0
    assert elapsed_ms < 250


def test_rubric_out_of_range_rejected():
    res = client.post(
        "/v1/grade/rubric",
        json={
            "rubric": [{"id": "c1", "label": "Clarity", "maxPoints": 40}],
            "scores": {"c1": 45},
        },
    )
    assert res.status_code == 400


def test_csv_import_and_invalid_row_failure_path():
    valid_csv = (
        "prompt,opt_a,opt_b,opt_c,opt_d,correct_index,points,explanation\n"
        '"What is 2+2?",3,4,5,6,1,10,"Basic arithmetic"'
    )
    ok = client.post("/v1/import/csv", json={"csv_text": valid_csv})
    assert ok.status_code == 200
    assert len(ok.json()) == 1
    assert ok.json()[0]["correct_option_index"] == 1

    bad_csv = "prompt,opt_a,opt_b,opt_c,opt_d,correct_index,points,explanation\nbad_row_missing_cols"
    fail = client.post("/v1/import/csv", json={"csv_text": bad_csv})
    assert fail.status_code == 400


def test_cohort_at_risk_indicators():
    res = client.post(
        "/v1/analytics/cohort",
        json={
            "course_id": "crs-1",
            "course_title": "Systems",
            "pass_threshold_pct": 70,
            "learners": [
                {"user_id": "u1", "name": "Maya", "progress_pct": 100, "best_quiz_score_pct": 95, "completed": True},
                {"user_id": "u2", "name": "Alex", "progress_pct": 25, "best_quiz_score_pct": 40, "completed": False},
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["completion_rate_pct"] == 50.0
    assert len(data["at_risk_learners"]) == 1
    assert data["at_risk_learners"][0]["risk_level"] == "HIGH"
