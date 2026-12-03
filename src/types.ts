export type UserRole =
  | 'learner'
  | 'instructor'
  | 'course_author'
  | 'assessor'
  | 'administrator';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarInitials: string;
  createdAt: string;
}

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  price_cents: number;
  currency: string;
  thumbnail_url: string;
  status: 'draft' | 'published' | 'archived';
  version: number;
  author_id: string;
  author_name: string;
  pass_threshold_pct: number;
  lessonCount: number;
  totalMinutes: number;
  prerequisites: Array<{ id: string; title: string }>;
  prerequisiteStatus: { satisfied: boolean; missing: Array<{ id: string; title: string }> };
  enrollment: {
    id: string;
    status: string;
    payment_status: string;
    enrolled_at: string;
    completed_at: string | null;
  } | null;
  progressPct: number;
}

export interface TopicItem {
  id: string;
  course_id: string;
  title: string;
  summary: string;
  sort_order: number;
}

export interface LessonItem {
  id: string;
  topic_id: string;
  course_id: string;
  title: string;
  content_type: 'video' | 'article' | 'lab';
  duration_minutes: number;
  body_markdown: string;
  video_asset_id: string | null;
  mediaStreamUrl: string | null;
  sort_order: number;
  is_required: number;
  status: 'not_started' | 'in_progress' | 'completed';
  locked: boolean;
  lockReason: string | null;
  completed_at: string | null;
}

export interface QuestionItem {
  id: string;
  prompt: string;
  options: string[];
  points: number;
  sort_order: number;
  correct_option_index?: number;
  explanation?: string;
}

export interface AttemptItem {
  id: string;
  assessment_id: string;
  assessment_version: number;
  user_id: string;
  attempt_number: number;
  status: string;
  score_pct: number;
  points_earned: number;
  points_possible: number;
  feedback: string;
  graded_by: string;
  submitted_at: string;
}

export interface AssessmentItem {
  id: string;
  course_id: string;
  topic_id: string | null;
  title: string;
  version: number;
  max_attempts: number;
  time_limit_minutes: number;
  pass_score_pct: number;
  due_at: string | null;
  questions: QuestionItem[];
  attempts: AttemptItem[];
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string;
  maxPoints: number;
}

export interface SubmissionItem {
  id: string;
  assignment_id: string;
  user_id: string;
  artifact_key: string | null;
  artifact_filename: string | null;
  notes: string;
  status: 'submitted' | 'under_review' | 'graded' | 'returned';
  score_points: number | null;
  rubric_scores_json: string | null;
  feedback: string | null;
  submitted_at: string;
  graded_at: string | null;
}

export interface AssignmentItem {
  id: string;
  course_id: string;
  topic_id: string | null;
  title: string;
  instructions: string;
  max_points: number;
  due_at: string | null;
  rubric: RubricCriterion[];
  submissions: SubmissionItem[];
}

export interface CertificateEligibility {
  eligible: boolean;
  reasons: string[];
  requiredLessonsTotal: number;
  requiredLessonsCompleted: number;
  assessmentsTotal: number;
  assessmentsPassed: number;
  assignmentsTotal: number;
  assignmentsPassed: number;
  finalScorePct: number;
}

export interface CertificateRecord {
  id: string;
  certificate_code: string;
  user_id: string;
  course_id: string;
  course_title?: string;
  category?: string;
  level?: string;
  learner_name?: string;
  final_score_pct: number;
  issued_at: string;
  verification_hash: string;
  revoked_at: string | null;
}

export interface CourseDetailPayload {
  course: CourseSummary;
  topics: TopicItem[];
  lessons: LessonItem[];
  assessments: AssessmentItem[];
  assignments: AssignmentItem[];
  enrollment: CourseSummary['enrollment'];
  prerequisiteStatus: { satisfied: boolean; missing: Array<{ id: string; title: string }> };
  eligibility: CertificateEligibility | null;
  certificate: CertificateRecord | null;
}

export interface CohortAnalyticsResponse {
  totals: {
    totalLearners: number;
    totalEnrollments: number;
    avgCompletionRatePct: number;
    certificatesIssued: number;
    atRiskCount: number;
  };
  cohorts: Array<{
    courseId: string;
    courseTitle: string;
    enrolledCount: number;
    completedCount: number;
    completionRatePct: number;
    averageQuizScorePct: number;
    certificatesIssued: number;
    atRiskLearners: Array<{
      userId: string;
      name: string;
      email: string;
      progressPct: number;
      bestQuizScorePct: number | null;
      riskLevel: 'HIGH' | 'MEDIUM';
      reasons: string[];
    }>;
  }>;
}

export interface NotificationItem {
  id: string;
  channel: 'in_app' | 'email' | 'calendar';
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}
