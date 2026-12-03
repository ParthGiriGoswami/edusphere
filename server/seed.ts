import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';
import { generateVerificationHash } from './engine.ts';

export function seedDatabase(db: DatabaseSync): void {
  const existingUsers = db.prepare(`SELECT COUNT(*) as cnt FROM users`).get() as { cnt: number };
  if (existingUsers.cnt > 0) return;

  const now = new Date().toISOString();
  const demoPass = hashPassword('EduSphere#2026');

  const users = [
    {
      id: 'usr-learner-1',
      email: 'maya.lin@edusphere.edu',
      name: 'Maya Lin',
      role: 'learner',
      initials: 'ML',
    },
    {
      id: 'usr-learner-2',
      email: 'alex.rivera@edusphere.edu',
      name: 'Alex Rivera',
      role: 'learner',
      initials: 'AR',
    },
    {
      id: 'usr-instructor-1',
      email: 'elena.vance@edusphere.edu',
      name: 'Dr. Elena Vance',
      role: 'instructor',
      initials: 'EV',
    },
    {
      id: 'usr-author-1',
      email: 'marcus.chen@edusphere.edu',
      name: 'Marcus Chen',
      role: 'course_author',
      initials: 'MC',
    },
    {
      id: 'usr-assessor-1',
      email: 'priya.nair@edusphere.edu',
      name: 'Priya Nair',
      role: 'assessor',
      initials: 'PN',
    },
    {
      id: 'usr-admin-1',
      email: 'admin@edusphere.edu',
      name: 'Jordan Mercer',
      role: 'administrator',
      initials: 'JM',
    },
  ];

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, avatar_initials, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const u of users) {
    insertUser.run(u.id, u.email, u.name, demoPass, u.role, u.initials, now);
  }

  const courses = [
    {
      id: 'crs-dist-sys',
      slug: 'distributed-systems-foundations',
      title: 'Distributed Systems & Consensus Architecture',
      subtitle: 'Design fault-tolerant state machines, replication logs, and idempotent APIs.',
      description:
        'A systems engineering course covering consensus protocols, partition tolerance, transactional outboxes, and deterministic recovery strategies for production microservices.',
      category: 'Systems Engineering',
      level: 'Advanced',
      price_cents: 0,
      thumbnail: '/src/assets/images/course_distributed_systems_1796269691822.jpg',
      status: 'published',
      author_id: 'usr-instructor-1',
      pass_threshold: 70,
    },
    {
      id: 'crs-fullstack',
      slug: 'production-typescript-fullstack',
      title: 'Production TypeScript & Express API Engineering',
      subtitle: 'Build typed REST services, SQL transactions, RBAC middleware, and containerized apps.',
      description:
        'Master end-to-end TypeScript architecture from validated React interfaces to transactional Node.js backends, automated testing, and Docker Compose orchestration.',
      category: 'Backend & APIs',
      level: 'Intermediate',
      price_cents: 0,
      thumbnail: '/src/assets/images/course_fullstack_engineering_1796269693021.jpg',
      status: 'published',
      author_id: 'usr-author-1',
      pass_threshold: 70,
    },
    {
      id: 'crs-analytics',
      slug: 'learning-analytics-fastapi',
      title: 'Learning Analytics & Cohort Modeling with Python',
      subtitle: 'Build deterministic grading engines and cohort risk indicators with FastAPI.',
      description:
        'Design clearly bounded Python FastAPI services using Pydantic schemas, transparent scoring heuristics, CSV ingestion pipelines, and pytest verification.',
      category: 'Data & Analytics',
      level: 'Intermediate',
      price_cents: 4900,
      thumbnail: '/src/assets/images/course_data_analytics_1796269693927.jpg',
      status: 'published',
      author_id: 'usr-instructor-1',
      pass_threshold: 75,
    },
    {
      id: 'crs-security',
      slug: 'application-security-governance',
      title: 'Application Security, RBAC & Incident RCA',
      subtitle: 'Enforce server-side authorization, webhook verification, and root-cause analysis.',
      description:
        'Learn how to prevent privilege escalation, duplicate submission races, and certificate spoofing while establishing structured RCA incident playbooks.',
      category: 'Security & DevOps',
      level: 'Advanced',
      price_cents: 7900,
      thumbnail: '/src/assets/images/course_cloud_security_1796269693331.jpg',
      status: 'published',
      author_id: 'usr-author-1',
      pass_threshold: 80,
    },
  ];

  const insertCourse = db.prepare(
    `INSERT INTO courses (id, slug, title, subtitle, description, category, level, price_cents, currency, thumbnail_url, status, version, author_id, pass_threshold_pct, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, 1, ?, ?, ?, ?)`
  );
  for (const c of courses) {
    insertCourse.run(
      c.id,
      c.slug,
      c.title,
      c.subtitle,
      c.description,
      c.category,
      c.level,
      c.price_cents,
      c.thumbnail,
      c.status,
      c.author_id,
      c.pass_threshold,
      now,
      now
    );
  }

  // Prerequisite: Security course requires Production TypeScript course completion
  db.prepare(`INSERT INTO course_prerequisites (course_id, prerequisite_course_id) VALUES (?, ?)`).run(
    'crs-security',
    'crs-fullstack'
  );

  // Topics & Lessons
  const insertTopic = db.prepare(
    `INSERT INTO topics (id, course_id, title, summary, sort_order) VALUES (?, ?, ?, ?, ?)`
  );
  const insertLesson = db.prepare(
    `INSERT INTO lessons (id, topic_id, course_id, title, content_type, duration_minutes, body_markdown, video_asset_id, sort_order, is_required)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );

  // Course 1 Topics & Lessons (Distributed Systems)
  insertTopic.run('top-ds-1', 'crs-dist-sys', '01. Consensus & State Replication', 'Quorums, leader leases, and deterministic state machines.', 1);
  insertTopic.run('top-ds-2', 'crs-dist-sys', '02. Idempotency & Outbox Reliability', 'Preventing duplicate writes under network retries.', 2);

  insertLesson.run(
    'les-ds-1',
    'top-ds-1',
    'crs-dist-sys',
    'Quorum Intersections & Split-Brain Prevention',
    'video',
    18,
    '### Quorum Fundamentals\n\nIn a replicated cluster of $N$ nodes, read quorum $R$ and write quorum $W$ must satisfy $R + W > N$ to guarantee linearizable overlap.\n\n- **Strict Majority**: For $N = 5$, setting $W = 3$ and $R = 3$ tolerates up to 2 node failures.\n- **Leader Leases**: Bounded clock drift prevents two leaders from serving stale reads simultaneously.\n- **Transaction Boundaries**: Always commit state mutations and audit records inside one atomic database transaction.',
    'vid-ds-quorum',
    1
  );
  insertLesson.run(
    'les-ds-2',
    'top-ds-1',
    'crs-dist-sys',
    'Raft Log Replication & Term Elections',
    'article',
    14,
    '### Log Matching Invariant\n\nRaft guarantees that if two logs contain an entry with the same index and term, then the logs are identical in all entries up through that index.\n\n1. Followers reject AppendEntries RPCs when `prevLogIndex` / `prevLogTerm` diverge.\n2. Leaders step down immediately upon observing a higher term.\n3. Committed entries are never overwritten.',
    null,
    2
  );
  insertLesson.run(
    'les-ds-3',
    'top-ds-2',
    'crs-dist-sys',
    'Idempotency Keys & Retry-Safe Mutations',
    'lab',
    22,
    '### Safe Retries Under Partial Failure\n\nClients retrying timed-out `POST` mutations must include an `Idempotency-Key` header.\n\n- The server stores `(idempotency_key, route, user_id)` atomically alongside the business write.\n- Replayed requests return the original response payload without duplicating attempts, charges, or certificates.',
    null,
    3
  );

  // Course 2 Topics & Lessons (Fullstack TypeScript)
  insertTopic.run('top-fs-1', 'crs-fullstack', '01. Schema Validation & Transactions', 'Validating untrusted payloads with Zod and SQL constraints.', 1);
  insertTopic.run('top-fs-2', 'crs-fullstack', '02. RBAC & Resource Ownership', 'Enforcing server-side authorization across REST endpoints.', 2);

  insertLesson.run(
    'les-fs-1',
    'top-fs-1',
    'crs-fullstack',
    'Typed Request Contracts with Zod',
    'video',
    15,
    '### Server-Side Input Validation\n\nNever trust client validation alone. Every `POST`, `PUT`, and `PATCH` handler parses `req.body` through a strict Zod schema and strips unknown fields before touching persistence.',
    'vid-fs-zod',
    1
  );
  insertLesson.run(
    'les-fs-2',
    'top-fs-2',
    'crs-fullstack',
    'Atomic Enrollment & Attempt Guards',
    'article',
    16,
    '### Concurrency Control\n\nUsing `BEGIN IMMEDIATE` and composite `UNIQUE(assessment_id, user_id, attempt_number)` constraints guarantees two parallel requests cannot exceed the maximum attempt cap.',
    null,
    2
  );

  // Course 3 Topics & Lessons (Analytics)
  insertTopic.run('top-an-1', 'crs-analytics', '01. FastAPI Boundaries & Pydantic Models', 'Designing a standalone Python scoring and analytics service.', 1);
  insertLesson.run(
    'les-an-1',
    'top-an-1',
    'crs-analytics',
    'Deterministic Rubric Aggregation & At-Risk Rules',
    'video',
    20,
    '### Transparent Cohort Rules\n\nInstead of opaque heuristics, EduSphere flags at-risk learners using auditable thresholds: lesson completion below 40% or best graded assessment below the course pass threshold.',
    'vid-an-fastapi',
    1
  );

  // Course 4 Topics & Lessons (Security)
  insertTopic.run('top-sec-1', 'crs-security', '01. Webhook Signatures & Certificate Integrity', 'HMAC-SHA256 verification and server-side eligibility checks.', 1);
  insertLesson.run(
    'les-sec-1',
    'top-sec-1',
    'crs-security',
    'Preventing Certificate Spoofing & Privilege Escalation',
    'article',
    18,
    '### Server-Authoritative Verification\n\nCertificate issuance checks enrollment status, 100% required lesson completion, passing assessment scores, and graded assignments exclusively on the server.',
    null,
    1
  );

  // Assessments & Questions
  db.prepare(
    `INSERT INTO assessments (id, course_id, topic_id, title, version, max_attempts, time_limit_minutes, pass_score_pct, due_at, rubric_json)
     VALUES (?, ?, ?, ?, 1, 3, 25, 70, ?, '[]')`
  ).run('asmt-ds-1', 'crs-dist-sys', 'top-ds-1', 'Consensus & Idempotency Mastery Check', new Date(Date.now() + 14 * 86400000).toISOString());

  const insertQuestion = db.prepare(
    `INSERT INTO questions (id, assessment_id, prompt, options_json, correct_option_index, points, explanation, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertQuestion.run(
    'q-ds-1',
    'asmt-ds-1',
    'For a 5-node cluster requiring strict read/write quorum overlap, which (W, R) pair satisfies W + R > N?',
    JSON.stringify(['W = 2, R = 2', 'W = 3, R = 3', 'W = 1, R = 4', 'W = 2, R = 3']),
    1,
    25,
    'With N = 5, W = 3 and R = 3 yields 6 > 5 while tolerating up to 2 node outages for both reads and writes.',
    1
  );
  insertQuestion.run(
    'q-ds-2',
    'asmt-ds-1',
    'What prevents duplicate assessment submissions when a client retries a timed-out POST request?',
    JSON.stringify([
      'Disabling the submit button in React state only',
      'Persisting an Idempotency-Key atomically with the attempt mutation on the server',
      'Increasing HTTP keep-alive timeouts',
      'Storing attempt counts in browser localStorage',
    ]),
    1,
    25,
    'Browser-only guards are bypassed by network retries or API manipulation; server-side idempotency keys inside the transaction ensure exactly-once semantics.',
    2
  );
  insertQuestion.run(
    'q-ds-3',
    'asmt-ds-1',
    'In Raft consensus, when must a leader node immediately step down to follower state?',
    JSON.stringify([
      'Whenever a client disconnects mid-request',
      'Whenever it receives an RPC response or request carrying a higher term number',
      'Every 30 seconds for lease rotation',
      'When disk latency exceeds 10ms',
    ]),
    1,
    25,
    'Raft terms act as logical clocks; observing a strictly higher term proves a newer election has superseded the current leader.',
    3
  );
  insertQuestion.run(
    'q-ds-4',
    'asmt-ds-1',
    'Which database constraint prevents concurrent requests from creating duplicate enrollments for the same learner and course?',
    JSON.stringify([
      'FOREIGN KEY (course_id)',
      'CHECK (status IN (\'active\', \'completed\'))',
      'UNIQUE (user_id, course_id)',
      'INDEX (enrolled_at)',
    ]),
    2,
    25,
    'A composite UNIQUE constraint on (user_id, course_id) enforces uniqueness at the storage engine level under concurrency.',
    4
  );

  // Fullstack Assessment
  db.prepare(
    `INSERT INTO assessments (id, course_id, topic_id, title, version, max_attempts, time_limit_minutes, pass_score_pct, due_at, rubric_json)
     VALUES (?, ?, ?, ?, 1, 2, 20, 70, ?, '[]')`
  ).run('asmt-fs-1', 'crs-fullstack', 'top-fs-1', 'TypeScript & RBAC Verification Quiz', new Date(Date.now() + 21 * 86400000).toISOString());

  insertQuestion.run(
    'q-fs-1',
    'asmt-fs-1',
    'Where must role-based access control (RBAC) and course ownership checks be enforced?',
    JSON.stringify([
      'Only in React route guards',
      'Inside Express middleware and service handlers on the server',
      'In CSS visibility classes',
      'Inside browser sessionStorage flags',
    ]),
    1,
    50,
    'Client-side UI hiding is convenience only; authoritative access checks must run on the server for every API endpoint.',
    1
  );
  insertQuestion.run(
    'q-fs-2',
    'asmt-fs-1',
    'Why use crypto.timingSafeEqual when comparing HMAC signatures or tokens?',
    JSON.stringify([
      'It compresses the token payload',
      'It prevents timing side-channel leaks during byte-by-byte comparison',
      'It automatically hashes passwords with scrypt',
      'It bypasses UTF-8 encoding',
    ]),
    1,
    50,
    'Constant-time comparison ensures attackers cannot infer signature bytes from response latency.',
    2
  );

  // Analytics & Security Assessments
  db.prepare(
    `INSERT INTO assessments (id, course_id, topic_id, title, version, max_attempts, time_limit_minutes, pass_score_pct, due_at, rubric_json)
     VALUES (?, ?, ?, ?, 1, 3, 20, 75, ?, '[]')`
  ).run('asmt-an-1', 'crs-analytics', 'top-an-1', 'Cohort Risk & Scoring Pipeline Quiz', new Date(Date.now() + 20 * 86400000).toISOString());

  insertQuestion.run(
    'q-an-1',
    'asmt-an-1',
    'Which criterion makes an analytics indicator transparent and auditable?',
    JSON.stringify([
      'Opaque black-box weights without thresholds',
      'Explicit numeric rules such as progress < 40% or best score below pass threshold',
      'Randomly sampled cohort percentiles',
      'Client-computed estimates',
    ]),
    1,
    100,
    'Transparent rule-based indicators allow instructors and learners to inspect exact reasons why a learner was flagged.',
    1
  );

  db.prepare(
    `INSERT INTO assessments (id, course_id, topic_id, title, version, max_attempts, time_limit_minutes, pass_score_pct, due_at, rubric_json)
     VALUES (?, ?, ?, ?, 1, 2, 20, 80, ?, '[]')`
  ).run('asmt-sec-1', 'crs-security', 'top-sec-1', 'Security & Certificate Integrity Check', new Date(Date.now() + 30 * 86400000).toISOString());

  insertQuestion.run(
    'q-sec-1',
    'asmt-sec-1',
    'What must the backend verify before issuing a course completion certificate?',
    JSON.stringify([
      'A client-supplied scorePct field in the POST body',
      'Server-side enrollment, all required lessons, passing assessments, and graded assignments',
      'Only that the user is signed in',
      'Whether the user clicked Download PDF',
    ]),
    1,
    100,
    'Server-side eligibility calculation guarantees learners cannot forge grades or bypass requirements.',
    1
  );

  // Assignments with Rubrics
  const dsRubric = JSON.stringify([
    { id: 'crit-arch', label: 'Architecture & Failure Boundaries', description: 'Clearly defines node roles, quorums, and retry boundaries.', maxPoints: 40 },
    { id: 'crit-idemp', label: 'Idempotency & Transaction Safety', description: 'Demonstrates atomic key storage and rollback behavior.', maxPoints: 40 },
    { id: 'crit-docs', label: 'Operational Clarity', description: 'Documents trade-offs and recovery steps.', maxPoints: 20 },
  ]);

  db.prepare(
    `INSERT INTO assignments (id, course_id, topic_id, title, instructions, max_points, due_at, rubric_json)
     VALUES (?, ?, ?, ?, ?, 100, ?, ?)`
  ).run(
    'asgn-ds-1',
    'crs-dist-sys',
    'top-ds-2',
    'Design an Idempotent Enrollment & Outbox Flow',
    'Submit an architecture brief or diagram attachment explaining how your service prevents duplicate enrollments and double-graded attempts under concurrent retries.',
    new Date(Date.now() + 10 * 86400000).toISOString(),
    dsRubric
  );

  const fsRubric = JSON.stringify([
    { id: 'crit-schema', label: 'Relational Schema & Constraints', description: 'Proper foreign keys, unique constraints, and indexes.', maxPoints: 50 },
    { id: 'crit-auth', label: 'RBAC Middleware Coverage', description: 'Server-side role and resource ownership checks.', maxPoints: 50 },
  ]);

  db.prepare(
    `INSERT INTO assignments (id, course_id, topic_id, title, instructions, max_points, due_at, rubric_json)
     VALUES (?, ?, ?, ?, ?, 100, ?, ?)`
  ).run(
    'asgn-fs-1',
    'crs-fullstack',
    'top-fs-2',
    'REST API Contract & RBAC Matrix',
    'Provide a concise API contract summary detailing how learner, instructor, and admin permissions are enforced.',
    new Date(Date.now() + 12 * 86400000).toISOString(),
    fsRubric
  );

  // Seed Enrollments & Realistic Progress
  // Maya Lin (usr-learner-1):
  // - Completed 'crs-fullstack' and earned verified certificate (unlocks crs-security!)
  // - Active in 'crs-dist-sys' with lesson 1 completed, lesson 2 unlocked, and 1 graded quiz attempt + submitted assignment awaiting grading!
  const insertEnrollment = db.prepare(
    `INSERT INTO enrollments (id, user_id, course_id, status, payment_status, payment_ref, enrolled_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertEnrollment.run('enr-1', 'usr-learner-1', 'crs-fullstack', 'completed', 'free', null, now, now);
  insertEnrollment.run('enr-2', 'usr-learner-1', 'crs-dist-sys', 'active', 'free', null, now, null);
  // Alex Rivera (usr-learner-2): active in crs-dist-sys with low progress (at-risk indicator!)
  insertEnrollment.run('enr-3', 'usr-learner-2', 'crs-dist-sys', 'active', 'free', null, now, null);

  // Progress for Maya on crs-fullstack (all 2 lessons complete)
  const insertProg = db.prepare(
    `INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, watched_seconds, completed_at)
     VALUES (?, ?, ?, 'completed', ?, ?)`
  );
  insertProg.run('usr-learner-1', 'les-fs-1', 'crs-fullstack', 900, now);
  insertProg.run('usr-learner-1', 'les-fs-2', 'crs-fullstack', 960, now);
  // Progress for Maya on crs-dist-sys (lesson 1 complete, lesson 2 ready, lesson 3 locked)
  insertProg.run('usr-learner-1', 'les-ds-1', 'crs-dist-sys', 1080, now);

  // Graded attempt for Maya on crs-fullstack
  db.prepare(
    `INSERT INTO assessment_attempts (id, assessment_id, assessment_version, user_id, attempt_number, status, answers_json, score_pct, points_earned, points_possible, feedback, graded_by, idempotency_key, started_at, submitted_at)
     VALUES (?, ?, 1, ?, 1, 'graded', ?, 100, 100, 100, 'All answers verified by deterministic grading engine.', 'system', 'seed-attempt-1', ?, ?)`
  ).run('att-seed-1', 'asmt-fs-1', 'usr-learner-1', JSON.stringify({ 'q-fs-1': 1, 'q-fs-2': 1 }), now, now);

  // Low-scoring attempt for Alex on crs-dist-sys (triggers transparent at-risk alert!)
  db.prepare(
    `INSERT INTO assessment_attempts (id, assessment_id, assessment_version, user_id, attempt_number, status, answers_json, score_pct, points_earned, points_possible, feedback, graded_by, idempotency_key, started_at, submitted_at)
     VALUES (?, ?, 1, ?, 1, 'graded', ?, 25, 25, 100, 'Review quorum math and idempotency boundaries before your next attempt.', 'system', 'seed-attempt-2', ?, ?)`
  ).run('att-seed-2', 'asmt-ds-1', 'usr-learner-2', JSON.stringify({ 'q-ds-1': 0, 'q-ds-2': 1, 'q-ds-3': 0, 'q-ds-4': 0 }), now, now);

  // Graded assignment for Maya on crs-fullstack
  db.prepare(
    `INSERT INTO submissions (id, assignment_id, user_id, artifact_key, artifact_filename, notes, status, score_points, rubric_scores_json, feedback, graded_by, idempotency_key, submitted_at, graded_at)
     VALUES (?, ?, ?, NULL, NULL, ?, 'graded', 94, ?, ?, 'usr-assessor-1', 'seed-sub-1', ?, ?)`
  ).run(
    'sub-seed-1',
    'asgn-fs-1',
    'usr-learner-1',
    'Submitted RBAC matrix separating learner, instructor, course_author, assessor, and administrator boundaries with server-side ownership checks.',
    JSON.stringify({ 'crit-schema': 46, 'crit-auth': 48 }),
    'Strong separation of service boundaries and clear ownership validation.',
    now,
    now
  );

  // Pending assignment submission for Maya on crs-dist-sys (ready for Instructor/Assessor to grade in UI!)
  db.prepare(
    `INSERT INTO submissions (id, assignment_id, user_id, artifact_key, artifact_filename, notes, status, score_points, rubric_scores_json, feedback, graded_by, idempotency_key, submitted_at, graded_at)
     VALUES (?, ?, ?, NULL, NULL, ?, 'submitted', NULL, NULL, NULL, NULL, 'seed-sub-2', ?, NULL)`
  ).run(
    'sub-seed-2',
    'asgn-ds-1',
    'usr-learner-1',
    'Implemented atomic BEGIN IMMEDIATE transactions with composite UNIQUE(assessment_id, user_id, attempt_number) and Idempotency-Key response caching.',
    now
  );

  // Certificate for Maya on crs-fullstack
  const certCode = 'EDU-2026-FS01';
  const verHash = generateVerificationHash({
    certificateCode: certCode,
    userId: 'usr-learner-1',
    courseId: 'crs-fullstack',
    finalScorePct: 97,
    issuedAt: now,
  });
  db.prepare(
    `INSERT INTO certificates (id, certificate_code, user_id, course_id, final_score_pct, issued_at, verification_hash, revoked_at)
     VALUES (?, ?, ?, ?, 97, ?, ?, NULL)`
  ).run('cert-seed-1', certCode, 'usr-learner-1', 'crs-fullstack', now, verHash);

  // Notifications
  const insertNotif = db.prepare(
    `INSERT INTO notifications (id, user_id, channel, title, body, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  );
  insertNotif.run(
    'ntf-1',
    'usr-learner-1',
    'in_app',
    'Certificate Issued: Production TypeScript & Express API Engineering',
    `Verification code ${certCode} is now active and unlocks Application Security, RBAC & Incident RCA.`,
    now
  );
  insertNotif.run(
    'ntf-2',
    'usr-learner-1',
    'email',
    'Assignment Submitted: Design an Idempotent Enrollment & Outbox Flow',
    'Your submission is queued for assessor rubric review.',
    now
  );
  insertNotif.run(
    'ntf-3',
    'usr-instructor-1',
    'in_app',
    '1 Submission Pending Rubric Review',
    'Maya Lin submitted "Design an Idempotent Enrollment & Outbox Flow" in Distributed Systems.',
    now
  );

  // Initial Course Audit Log
  db.prepare(
    `INSERT INTO course_audit_logs (id, entity_type, entity_id, action, actor_id, diff_json, request_id, created_at)
     VALUES (?, 'course', 'crs-dist-sys', 'COURSE_PUBLISHED', 'usr-instructor-1', ?, 'seed-init', ?)`
  ).run('aud-seed-1', JSON.stringify({ version: 1, status: 'published', passThresholdPct: 70 }), now);
}
