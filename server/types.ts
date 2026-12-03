export type UserRole =
  | 'learner'
  | 'instructor'
  | 'course_author'
  | 'assessor'
  | 'administrator';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  avatar_initials: string;
  created_at: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarInitials: string;
  createdAt: string;
}

export interface CourseRecord {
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
  pass_threshold_pct: number;
  created_at: string;
  updated_at: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string;
  maxPoints: number;
}

export interface ApiEnvelope<T = unknown> {
  ok: boolean;
  data: T | null;
  error: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
  requestId: string;
  meta?: Record<string, unknown>;
}
