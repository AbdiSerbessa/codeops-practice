import 'dotenv/config';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from './../src/app.module.js';

describe('JWT Auth Flow (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-change-me';
    process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-change-me';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  it('keeps public routes open and rejects /auth/me without token', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);

    const restaurantsRes = await request(app.getHttpServer())
      .get('/restaurants')
      .expect(200);
    expect(Array.isArray(restaurantsRes.body)).toBe(true);
  });

  it('rejects duplicate email, out-of-range password, and extra roles field on register', async () => {
    const email = `dup-${Date.now()}@addiseats.et`;
    const password = 'StrongPass123!';

    const createdRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(201);

    expect(createdRes.body.user?.email).toBe(email);
    expect(createdRes.body.user?.passwordHash).toBeUndefined();
    expect(createdRes.body.user?.refreshHash).toBeUndefined();

    // Duplicate email -> 409 Conflict
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(409);

    // Short password (< 8 chars) -> 400 Bad Request
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: `short-${Date.now()}@addiseats.et`, password: '123' })
      .expect(400);

    // Too-long password (> 64 chars) -> 400 Bad Request
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `long-${Date.now()}@addiseats.et`,
        password: 'a'.repeat(65),
      })
      .expect(400);

    // Disallowed roles property -> 400 Bad Request (forbidNonWhitelisted)
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `role-${Date.now()}@addiseats.et`,
        password,
        roles: ['admin'],
      })
      .expect(400);
  });

  it('logs in, accesses /auth/me, rotates refresh tokens, and invalidates session on logout', async () => {
    const email = `student-${Date.now()}@addiseats.et`;
    const password = 'StrongPass123!';

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(201);

    // Unknown email and wrong password both return 401
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'missing@addiseats.et', password })
      .expect(401);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'WrongPassword123!' })
      .expect(401);

    // Valid login
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);

    const { accessToken, refreshToken } = loginRes.body;
    expect(typeof accessToken).toBe('string');
    expect(typeof refreshToken).toBe('string');

    // Protected /auth/me with valid Bearer token
    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body.email).toBe(email);

    // Tampered token -> 401
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}x`)
      .expect(401);

    // Refresh rotation -> 200
    const refreshRes = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    const nextAccessToken = refreshRes.body.accessToken;
    const nextRefreshToken = refreshRes.body.refreshToken;
    expect(typeof nextAccessToken).toBe('string');
    expect(typeof nextRefreshToken).toBe('string');
    expect(nextRefreshToken).not.toBe(refreshToken);

    // Reusing previous refresh token after rotation -> 401
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Logout without token -> 401
    await request(app.getHttpServer()).post('/auth/logout').expect(401);

    // Logout with valid access token -> 200
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${nextAccessToken}`)
      .expect(200);

    // Refresh after logout -> 401
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: nextRefreshToken })
      .expect(401);
  });
});