from __future__ import annotations

import csv
import hashlib
import io
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, field_validator

app = FastAPI(
    title="EduSphere Grading & Analytics Service",
    version="1.0.0",
    description="Bounded Python microservice for deterministic MCQ grading, rubric aggregation, CSV ingestion, and cohort analytics.",
)


class McqQuestion(BaseModel):
    id: str
    correct_option_index: int = Field(ge=0)
    points: float = Field(gt=0)
    explanation: str = ""


class McqGradeRequest(BaseModel):
    questions: List[McqQuestion] = Field(min_length=1)
    answers: Dict[str, int]


class McqBreakdownItem(BaseModel):
    questionId: str
    selectedIndex: Optional[int]
    correctIndex: int
    isCorrect: bool
    pointsAwarded: float
    explanation: str


class McqGradeResponse(BaseModel):
    pointsEarned: float
    pointsPossible: float
    scorePct: float
    breakdown: List[McqBreakdownItem]


class RubricCriterion(BaseModel):
    id: str
    label: str
    maxPoints: float = Field(gt=0)


class RubricGradeRequest(BaseModel):
    rubric: List[RubricCriterion] = Field(min_length=1)
    scores: Dict[str, float]


class RubricGradeResponse(BaseModel):
    totalPoints: float
    maxPoints: float
    percentage: float


class CsvImportRequest(BaseModel):
    csv_text: str = Field(min_length=10)


class ParsedCsvQuestion(BaseModel):
    prompt: str
    options: List[str]
    correct_option_index: int
    points: float
    explanation: str


class LearnerCohortRecord(BaseModel):
    user_id: str
    name: str
    progress_pct: float = Field(ge=0, le=100)
    best_quiz_score_pct: Optional[float] = Field(default=None, ge=0, le=100)
    completed: bool = False


class CohortAnalyticsRequest(BaseModel):
    course_id: str
    course_title: str
    pass_threshold_pct: float = Field(ge=1, le=100)
    learners: List[LearnerCohortRecord]


class AtRiskLearner(BaseModel):
    user_id: str
    name: str
    progress_pct: float
    best_quiz_score_pct: Optional[float]
    risk_level: Literal["HIGH", "MEDIUM"]
    reasons: List[str]


class CohortAnalyticsResponse(BaseModel):
    course_id: str
    course_title: str
    enrolled_count: int
    completed_count: int
    completion_rate_pct: float
    average_quiz_score_pct: float
    at_risk_learners: List[AtRiskLearner]


class CertificatePrepRequest(BaseModel):
    certificate_code: str = Field(min_length=4)
    user_id: str
    learner_name: str
    course_id: str
    course_title: str
    final_score_pct: float = Field(ge=0, le=100)

    @field_validator("learner_name", "course_title")
    @classmethod
    def non_empty(cls, v: str) -> str:
        stripped = v.strip()
        if not stripped:
            raise ValueError("Field must not be blank")
        return stripped


@app.get("/health")
def health() -> dict:
    return {"status": "healthy", "service": "edusphere-analytics"}


@app.get("/ready")
def ready() -> dict:
    return {"status": "ready", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.post("/v1/grade/mcq", response_model=McqGradeResponse)
def grade_mcq(payload: McqGradeRequest) -> McqGradeResponse:
    points_earned = 0.0
    points_possible = 0.0
    breakdown: List[McqBreakdownItem] = []

    for q in payload.questions:
        points_possible += q.points
        selected = payload.answers.get(q.id)
        is_correct = selected is not None and selected == q.correct_option_index
        awarded = q.points if is_correct else 0.0
        points_earned += awarded
        breakdown.append(
            McqBreakdownItem(
                questionId=q.id,
                selectedIndex=selected,
                correctIndex=q.correct_option_index,
                isCorrect=is_correct,
                pointsAwarded=awarded,
                explanation=q.explanation,
            )
        )

    score_pct = round((points_earned / points_possible) * 100.0, 2) if points_possible > 0 else 0.0
    return McqGradeResponse(
        pointsEarned=round(points_earned, 2),
        pointsPossible=round(points_possible, 2),
        scorePct=score_pct,
        breakdown=breakdown,
    )


@app.post("/v1/grade/rubric", response_model=RubricGradeResponse)
def grade_rubric(payload: RubricGradeRequest) -> RubricGradeResponse:
    total = 0.0
    max_total = 0.0
    for crit in payload.rubric:
        max_total += crit.maxPoints
        if crit.id not in payload.scores:
            raise HTTPException(status_code=400, detail=f"Missing score for rubric criterion '{crit.id}'.")
        score = payload.scores[crit.id]
        if score < 0 or score > crit.maxPoints:
            raise HTTPException(
                status_code=400,
                detail=f"Score {score} for '{crit.id}' must be between 0 and {crit.maxPoints}.",
            )
        total += score
    pct = round((total / max_total) * 100.0, 2) if max_total > 0 else 0.0
    return RubricGradeResponse(totalPoints=round(total, 2), maxPoints=round(max_total, 2), percentage=pct)


@app.post("/v1/import/csv", response_model=List[ParsedCsvQuestion])
def import_csv_questions(payload: CsvImportRequest) -> List[ParsedCsvQuestion]:
    reader = csv.reader(io.StringIO(payload.csv_text.strip()))
    rows = [row for row in reader if any(cell.strip() for cell in row)]
    if len(rows) < 2:
        raise HTTPException(status_code=400, detail="CSV requires a header row and at least one data row.")

    parsed: List[ParsedCsvQuestion] = []
    for idx, row in enumerate(rows[1:], start=2):
        if len(row) < 8:
            raise HTTPException(status_code=400, detail=f"Row {idx} expected 8 columns.")
        prompt, opt_a, opt_b, opt_c, opt_d, correct_raw, points_raw, explanation = [c.strip() for c in row[:8]]
        options = [o for o in (opt_a, opt_b, opt_c, opt_d) if o]
        if not prompt or len(options) < 2:
            raise HTTPException(status_code=400, detail=f"Row {idx} missing prompt or at least 2 options.")
        try:
            correct_idx = int(correct_raw)
            points = float(points_raw)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"Row {idx} has invalid numeric values.") from exc

        if correct_idx < 0 or correct_idx >= len(options) or points <= 0:
            raise HTTPException(status_code=400, detail=f"Row {idx} has out-of-range index or points.")

        parsed.append(
            ParsedCsvQuestion(
                prompt=prompt,
                options=options,
                correct_option_index=correct_idx,
                points=points,
                explanation=explanation or "Verified against course material.",
            )
        )
    return parsed


@app.post("/v1/analytics/cohort", response_model=CohortAnalyticsResponse)
def analyze_cohort(payload: CohortAnalyticsRequest) -> CohortAnalyticsResponse:
    enrolled = len(payload.learners)
    completed = sum(1 for l in payload.learners if l.completed or l.progress_pct >= 100.0)
    scored = [l.best_quiz_score_pct for l in payload.learners if l.best_quiz_score_pct is not None]
    avg_score = round(sum(scored) / len(scored), 1) if scored else 0.0
    completion_rate = round((completed / enrolled) * 100.0, 1) if enrolled > 0 else 0.0

    at_risk: List[AtRiskLearner] = []
    for learner in payload.learners:
        reasons: List[str] = []
        if learner.progress_pct < 40.0:
            reasons.append(f"Low lesson progression ({learner.progress_pct:.0f}%)")
        if learner.best_quiz_score_pct is not None and learner.best_quiz_score_pct < payload.pass_threshold_pct:
            reasons.append(
                f"Below passing score ({learner.best_quiz_score_pct:.1f}% < {payload.pass_threshold_pct:.0f}%)"
            )
        if reasons:
            high_risk = len(reasons) >= 2 or (
                learner.best_quiz_score_pct is not None and learner.best_quiz_score_pct < 50.0
            )
            at_risk.append(
                AtRiskLearner(
                    user_id=learner.user_id,
                    name=learner.name,
                    progress_pct=learner.progress_pct,
                    best_quiz_score_pct=learner.best_quiz_score_pct,
                    risk_level="HIGH" if high_risk else "MEDIUM",
                    reasons=reasons,
                )
            )

    return CohortAnalyticsResponse(
        course_id=payload.course_id,
        course_title=payload.course_title,
        enrolled_count=enrolled,
        completed_count=completed,
        completion_rate_pct=completion_rate,
        average_quiz_score_pct=avg_score,
        at_risk_learners=at_risk,
    )


@app.post("/v1/certificates/prepare")
def prepare_certificate(payload: CertificatePrepRequest) -> dict:
    issued_at = datetime.now(timezone.utc).isoformat()
    digest_input = f"{payload.certificate_code}|{payload.user_id}|{payload.course_id}|{payload.final_score_pct}|{issued_at}"
    checksum = hashlib.sha256(digest_input.encode("utf-8")).hexdigest()[:24].upper()
    return {
        "certificateCode": payload.certificate_code,
        "recipient": payload.learner_name,
        "courseTitle": payload.course_title,
        "finalScorePct": round(payload.final_score_pct, 2),
        "issuedAt": issued_at,
        "checksum": checksum,
    }
