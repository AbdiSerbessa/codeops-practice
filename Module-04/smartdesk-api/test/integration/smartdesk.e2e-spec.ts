import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';

describe('SmartDesk API (integration / e2e)', () => {
  let app: INestApplication<App>;
  let customerToken = '';
  let adminToken = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    const custLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'customer@smartdesk.local',
        password: 'CustomerPassword123!',
      })
      .expect(201);
    customerToken = custLogin.body.accessToken;

    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'admin@smartdesk.local',
        password: 'AdminPassword123!',
      })
      .expect(201);
    adminToken = adminLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks unauthenticated requests with 401 and consistent error shape', async () => {
    const res = await request(app.getHttpServer()).get('/tickets').expect(401);
    expect(res.body.statusCode).toBe(401);
  });

  it('enforces RBAC on staff-only AI reply suggestion and cleans up test ticket', async () => {
    const created = await request(app.getHttpServer())
      .post('/tickets')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        subject: 'Integration RBAC test',
        description: 'Verifying 403 for customer and 201 for admin on AI endpoints',
      })
      .expect(201);

    const ticketId = created.body.id as string;

    await request(app.getHttpServer())
      .post(`/ai/tickets/${ticketId}/suggest-reply`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const analyzed = await request(app.getHttpServer())
      .post(`/ai/tickets/${ticketId}/analyze`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(analyzed.body.ticketId).toBe(ticketId);
    expect(analyzed.body.cached).toBe(false);

    await request(app.getHttpServer())
      .delete(`/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
