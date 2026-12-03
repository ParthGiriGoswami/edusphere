import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server.ts';
import { createDatabase } from '../server/db.ts';
import { config } from '../server/config.ts';

process.env.NODE_ENV = 'test';

async function loginAs(app: ReturnType<typeof createApp>['app'], email: string): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'EduSphere#2026' });
  expect(res.status).toBe(200);
  return res.body.data.token as string;
}

describe('EduSphere LMS API & Learning Workflow Engine', () => {
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(() => {
    const db = createDatabase(':memory:');
    app = createApp(db).app;
  });

  it('exposes health, readiness, and metrics endpoints with request IDs', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-request-id']).toBeTruthy();
    expect(health.body.data.status).toBe('healthy');

    const ready = await request(app).get('/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.database).toBe('connected');
  });

  it('prevents sequential lesson bypass and enforces server-side locks', async () => {
    const learnerToken = await loginAs(app, 'maya.lin@edusphere.edu');

    // Maya completed les-ds-1; les-ds-2 is unlocked, les-ds-3 is locked
    const skipRes = await request(app)
      .post('/api/v1/lessons/les-ds-3/complete')
      .set('Authorization', `Bearer ${learnerToken}`);
    expect(skipRes.status).toBe(403);
    expect(skipRes.body.error.code).toBe('LESSON_LOCKED');

    // Completing les-ds-2 unlocks les-ds-3
    const step2 = await request(app)
      .post('/api/v1/lessons/les-ds-2/complete')
      .set('Authorization', `Bearer ${learnerToken}`);
    expect(step2.status).toBe(200);

    const step3 = await request(app)
      .post('/api/v1/lessons/les-ds-3/complete')
      .set('Authorization', `Bearer ${learnerToken}`);
    expect(step3.status).toBe(200);
  });

  it('enforces prerequisite courses and duplicate enrollment conflicts', async () => {
    // Alex has NOT completed crs-fullstack, so crs-security must reject enrollment
    const alexToken = await loginAs(app, 'alex.rivera@edusphere.edu');
    const prereqFail = await request(app)
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${alexToken}`)
      .send({ courseId: 'crs-security' });
    expect(prereqFail.status).toBe(403);
    expect(prereqFail.body.error.code).toBe('PREREQUISITE_NOT_MET');

    // Alex is already enrolled in crs-dist-sys -> 409 conflict
    const dupEnroll = await request(app)
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${alexToken}`)
      .send({ courseId: 'crs-dist-sys' });
    expect(dupEnroll.status).toBe(409);
    expect(dupEnroll.body.error.code).toBe('ALREADY_ENROLLED');
  });

  it('enforces paid sandbox checkout idempotency and HMAC webhook verification', async () => {
    const mayaToken = await loginAs(app, 'maya.lin@edusphere.edu');

    // Direct free enrollment on paid course crs-analytics must fail with 402
    const unpaid = await request(app)
      .post('/api/v1/enrollments')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ courseId: 'crs-analytics' });
    expect(unpaid.status).toBe(402);

    const idempKey = 'pay-idemp-001';
    const checkout1 = await request(app)
      .post('/api/v1/payments/checkout')
      .set('Authorization', `Bearer ${mayaToken}`)
      .set('Idempotency-Key', idempKey)
      .send({ courseId: 'crs-analytics', cardLast4: '4242' });
    expect(checkout1.status).toBe(201);
    expect(checkout1.body.data.webhookVerified).toBe(true);

    // Replay with same Idempotency-Key returns cached response cleanly
    const checkout2 = await request(app)
      .post('/api/v1/payments/checkout')
      .set('Authorization', `Bearer ${mayaToken}`)
      .set('Idempotency-Key', idempKey)
      .send({ courseId: 'crs-analytics', cardLast4: '4242' });
    expect(checkout2.status).toBe(201);
    expect(checkout2.body.data.idempotentReplay).toBe(true);

    // Invalid webhook signature rejected
    const badWebhook = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-edusphere-signature', 'invalid')
      .send({ event: 'payment.succeeded' });
    expect(badWebhook.status).toBe(401);

    // Valid webhook signature accepted
    const payload = { event: 'payment.succeeded', tx: 'tx-1' };
    const validSig = crypto
      .createHmac('sha256', config.paymentWebhookSecret)
      .update(JSON.stringify(payload))
      .digest('hex');
    const okWebhook = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-edusphere-signature', validSig)
      .send(payload);
    expect(okWebhook.status).toBe(200);
  });

  it('grades attempts deterministically, enforces attempt limits, and deduplicates retries', async () => {
    const mayaToken = await loginAs(app, 'maya.lin@edusphere.edu');

    // Submit with Idempotency-Key twice -> only 1 attempt created
    const res1 = await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .set('Idempotency-Key', 'att-retry-1')
      .send({ answers: { 'q-ds-1': 1, 'q-ds-2': 1, 'q-ds-3': 1, 'q-ds-4': 2 } });
    expect(res1.status).toBe(201);
    expect(res1.body.data.attempt.score_pct).toBe(100);
    expect(res1.body.data.attempt.attempt_number).toBe(1);

    const retry = await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .set('Idempotency-Key', 'att-retry-1')
      .send({ answers: { 'q-ds-1': 1, 'q-ds-2': 1, 'q-ds-3': 1, 'q-ds-4': 2 } });
    expect(retry.status).toBe(201);
    expect(retry.body.data.idempotentReplay).toBe(true);

    // Attempt 2 and 3 succeed; attempt 4 blocked by max_attempts = 3
    await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ answers: { 'q-ds-1': 0 } });
    await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ answers: { 'q-ds-1': 0 } });

    const attempt4 = await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ answers: { 'q-ds-1': 1 } });
    expect(attempt4.status).toBe(403);
    expect(attempt4.body.error.code).toBe('ATTEMPT_LIMIT_REACHED');
  });

  it('enforces RBAC and server-side certificate eligibility end-to-end', async () => {
    const mayaToken = await loginAs(app, 'maya.lin@edusphere.edu');
    const assessorToken = await loginAs(app, 'priya.nair@edusphere.edu');

    // Learner cannot grade submissions or access cohort analytics
    const learnerGrade = await request(app)
      .post('/api/v1/submissions/sub-seed-2/grade')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ rubricScores: { 'crit-arch': 40, 'crit-idemp': 40, 'crit-docs': 20 }, feedback: 'Self grade' });
    expect(learnerGrade.status).toBe(403);

    const learnerAnalytics = await request(app)
      .get('/api/v1/analytics/cohorts')
      .set('Authorization', `Bearer ${mayaToken}`);
    expect(learnerAnalytics.status).toBe(403);

    // Maya tries to issue certificate for crs-dist-sys before finishing lessons, quiz, and graded assignment -> 422
    const prematureCert = await request(app)
      .post('/api/v1/certificates/issue')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ courseId: 'crs-dist-sys' });
    expect(prematureCert.status).toBe(422);
    expect(prematureCert.body.error.code).toBe('ELIGIBILITY_NOT_MET');

    // Complete remaining lessons, pass quiz, and have Assessor grade her submission
    await request(app).post('/api/v1/lessons/les-ds-2/complete').set('Authorization', `Bearer ${mayaToken}`);
    await request(app).post('/api/v1/lessons/les-ds-3/complete').set('Authorization', `Bearer ${mayaToken}`);
    await request(app)
      .post('/api/v1/assessments/asmt-ds-1/attempts')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ answers: { 'q-ds-1': 1, 'q-ds-2': 1, 'q-ds-3': 1, 'q-ds-4': 2 } });
    const gradeRes = await request(app)
      .post('/api/v1/submissions/sub-seed-2/grade')
      .set('Authorization', `Bearer ${assessorToken}`)
      .send({
        rubricScores: { 'crit-arch': 38, 'crit-idemp': 38, 'crit-docs': 18 },
        feedback: 'Well-structured idempotent outbox design.',
      });
    expect(gradeRes.status).toBe(200);

    // Now certificate issuance succeeds and verifies publicly
    const issued = await request(app)
      .post('/api/v1/certificates/issue')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ courseId: 'crs-dist-sys' });
    expect(issued.status).toBe(201);
    const code = issued.body.data.certificate.certificate_code as string;

    const verifyRes = await request(app).get(`/api/v1/certificates/verify/${code}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.valid).toBe(true);
  });

  it('rejects tampered or unauthorized signed media stream tokens', async () => {
    const res = await request(app).get('/api/v1/media/stream/vid-ds-quorum?streamToken=tampered.token');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MEDIA_ACCESS_DENIED');
  });
});
