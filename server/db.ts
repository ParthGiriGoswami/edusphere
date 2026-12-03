import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';

let activeDb: DatabaseSync | null = null;

export function createDatabase(dbPath: string = config.sqlitePath): DatabaseSync {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');

  applySchema(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!activeDb) {
    activeDb = createDatabase(config.sqlitePath);
  }
  return activeDb;
}

export function setDbForTesting(db: DatabaseSync): void {
  activeDb = db;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

export function applySchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('learner', 'instructor', 'course_author', 'assessor', 'administrator')),
      avatar_initials TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('Beginner', 'Intermediate', 'Advanced')),
      price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      thumbnail_url TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      version INTEGER NOT NULL DEFAULT 1,
      author_id TEXT NOT NULL REFERENCES users(id),
      pass_threshold_pct INTEGER NOT NULL DEFAULT 70 CHECK (pass_threshold_pct BETWEEN 1 AND 100),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_courses_status_cat ON courses(status, category);

    CREATE TABLE IF NOT EXISTS course_prerequisites (
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      prerequisite_course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      PRIMARY KEY (course_id, prerequisite_course_id),
      CHECK (course_id <> prerequisite_course_id)
    );

    CREATE TABLE IF NOT EXISTS topics (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_topics_course ON topics(course_id, sort_order);

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content_type TEXT NOT NULL CHECK (content_type IN ('video', 'article', 'lab')),
      duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
      body_markdown TEXT NOT NULL,
      video_asset_id TEXT,
      sort_order INTEGER NOT NULL,
      is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1))
    );
    CREATE INDEX IF NOT EXISTS idx_lessons_course_order ON lessons(course_id, sort_order);

    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'dropped')),
      payment_status TEXT NOT NULL CHECK (payment_status IN ('free', 'paid', 'pending')),
      payment_ref TEXT,
      enrolled_at TEXT NOT NULL,
      completed_at TEXT,
      UNIQUE (user_id, course_id)
    );
    CREATE INDEX IF NOT EXISTS idx_enrollments_user ON enrollments(user_id);

    CREATE TABLE IF NOT EXISTS lesson_progress (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('not_started', 'in_progress', 'completed')),
      watched_seconds INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      PRIMARY KEY (user_id, lesson_id)
    );
    CREATE INDEX IF NOT EXISTS idx_progress_user_course ON lesson_progress(user_id, course_id);

    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
      time_limit_minutes INTEGER NOT NULL DEFAULT 30 CHECK (time_limit_minutes > 0),
      pass_score_pct INTEGER NOT NULL DEFAULT 70 CHECK (pass_score_pct BETWEEN 1 AND 100),
      due_at TEXT,
      rubric_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS idx_assessments_course ON assessments(course_id);

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_option_index INTEGER NOT NULL CHECK (correct_option_index >= 0),
      points INTEGER NOT NULL DEFAULT 10 CHECK (points > 0),
      explanation TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_questions_assessment ON questions(assessment_id, sort_order);

    CREATE TABLE IF NOT EXISTS assessment_attempts (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      assessment_version INTEGER NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
      status TEXT NOT NULL CHECK (status IN ('in_progress', 'submitted', 'graded', 're_evaluated')),
      answers_json TEXT NOT NULL,
      score_pct REAL NOT NULL DEFAULT 0,
      points_earned REAL NOT NULL DEFAULT 0,
      points_possible REAL NOT NULL DEFAULT 0,
      feedback TEXT NOT NULL DEFAULT '',
      graded_by TEXT,
      idempotency_key TEXT,
      started_at TEXT NOT NULL,
      submitted_at TEXT,
      UNIQUE (assessment_id, user_id, attempt_number)
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_user_assessment ON assessment_attempts(user_id, assessment_id);

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL,
      max_points INTEGER NOT NULL DEFAULT 100 CHECK (max_points > 0),
      due_at TEXT,
      rubric_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      artifact_key TEXT,
      artifact_filename TEXT,
      notes TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('submitted', 'under_review', 'graded', 'returned')),
      score_points REAL,
      rubric_scores_json TEXT,
      feedback TEXT,
      graded_by TEXT REFERENCES users(id),
      idempotency_key TEXT,
      submitted_at TEXT NOT NULL,
      graded_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id, user_id);

    CREATE TABLE IF NOT EXISTS certificates (
      id TEXT PRIMARY KEY,
      certificate_code TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      final_score_pct REAL NOT NULL,
      issued_at TEXT NOT NULL,
      verification_hash TEXT NOT NULL,
      revoked_at TEXT,
      UNIQUE (user_id, course_id)
    );
    CREATE INDEX IF NOT EXISTS idx_certificates_code ON certificates(certificate_code);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'calendar')),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

    CREATE TABLE IF NOT EXISTS object_storage (
      key TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_audit_logs (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      diff_json TEXT NOT NULL,
      request_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON course_audit_logs(entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS idempotency_records (
      idempotency_key TEXT NOT NULL,
      route TEXT NOT NULL,
      user_id TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (idempotency_key, route, user_id)
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
      webhook_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}
