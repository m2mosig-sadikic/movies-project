import assert from 'node:assert/strict';
import request from 'supertest';
import { after, describe, it } from 'mocha';
import { createApp } from '../../src/server.js';
import { pool } from '../../src/db/pool.js';

const app = createApp();
const testEmails = new Set();

function uniqueSuffix() {
  return `${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
}

function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, 'string');
}

async function registerTestUser() {
  const suffix = uniqueSuffix();
  const credentials = {
    username: `u${suffix}`,
    email: `test${suffix}@example.test`,
    password: 'test-password-123',
  };

  testEmails.add(credentials.email);

  const response = await request(app)
    .post('/api/v1/auth/register')
    .send(credentials);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return { ...credentials, user: response.body };
}

async function login(emailOrUsername, password) {
  return request(app)
    .post('/api/v1/auth/login')
    .send({ login: emailOrUsername, password });
}

describe('Health route', () => {
  it('reports that the service is running', async () => {
    const response = await request(app).get('/health');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'ok' });
  });
});

describe('POST /api/v1/auth/register', () => {
  it('registers a user without returning the password hash', async () => {
    const { user, email } = await registerTestUser();

    assert.equal(user.email, email);
    assert.equal(user.role, 'user');
    assert.equal(typeof user.id, 'number');
    assert.equal(typeof user.createdAt, 'string');
    assert.equal('passwordHash' in user, false);
    assert.equal('password_hash' in user, false);
  });

  it('rejects invalid registration bodies', async () => {
    const invalidBodies = [
      {},
      { username: 'validname', email: 'person@example.test' },
      {
        username: 'ab',
        email: 'person@example.test',
        password: 'test-password-123',
      },
      {
        username: 'a'.repeat(31),
        email: 'person@example.test',
        password: 'test-password-123',
      },
      {
        username: 'validname',
        email: 'not-an-email',
        password: 'test-password-123',
      },
      {
        username: 'validname',
        email: 'person@example.test',
        password: 'short',
      },
      {
        username: 'validname',
        email: 'person@example.test',
        password: 'p'.repeat(73),
      },
      {
        username: 'validname',
        email: 'person@example.test',
        password: 'test-password-123',
        unexpected: true,
      },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .post('/api/v1/auth/register')
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('rejects a username that is already in use', async () => {
    const existing = await registerTestUser();
    const suffix = uniqueSuffix();
    const duplicateEmail = `duplicate${suffix}@example.test`;
    testEmails.add(duplicateEmail);

    const response = await request(app).post('/api/v1/auth/register').send({
      username: existing.username,
      email: duplicateEmail,
      password: 'test-password-123',
    });

    assertError(response, 409, 'USERNAME_OR_EMAIL_TAKEN');
  });

  it('rejects an email that is already in use', async () => {
    const existing = await registerTestUser();

    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        username: `u${uniqueSuffix()}`,
        email: existing.email,
        password: 'test-password-123',
      });

    assertError(response, 409, 'USERNAME_OR_EMAIL_TAKEN');
  });
});

describe('POST /api/v1/auth/login', () => {
  it('logs in with an email and returns a bearer token', async () => {
    const user = await registerTestUser();
    const response = await login(user.email, user.password);

    assert.equal(response.status, 200);
    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.tokenType, 'Bearer');
    assert.equal(response.body.expiresIn, 86400);
  });

  it('logs in with a username', async () => {
    const user = await registerTestUser();
    const response = await login(user.username, user.password);

    assert.equal(response.status, 200);
    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.tokenType, 'Bearer');
  });

  it('returns the same unauthorized error for an unknown account or wrong password', async () => {
    const user = await registerTestUser();

    const wrongPassword = await login(user.email, 'wrong-password');
    const unknownAccount = await login(
      `unknown${uniqueSuffix()}@example.test`,
      user.password
    );

    assertError(wrongPassword, 401, 'INVALID_CREDENTIALS');
    assertError(unknownAccount, 401, 'INVALID_CREDENTIALS');
  });

  it('rejects invalid login bodies', async () => {
    const invalidBodies = [
      {},
      { login: 'person@example.test' },
      { password: 'test-password-123' },
      { login: '', password: 'test-password-123' },
      { login: 'person@example.test', password: '' },
      {
        login: 'person@example.test',
        password: 'test-password-123',
        unexpected: true,
      },
    ];

    for (const body of invalidBodies) {
      const response = await request(app).post('/api/v1/auth/login').send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

describe('GET /api/v1/users/me', () => {
  it('returns the authenticated user without a password hash', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);

    const response = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.id, user.user.id);
    assert.equal(response.body.username, user.username);
    assert.equal(response.body.email, user.email);
    assert.equal(response.body.role, 'user');
    assert.equal(typeof response.body.createdAt, 'string');
    assert.equal('passwordHash' in response.body, false);
    assert.equal('password_hash' in response.body, false);
  });

  it('rejects a missing token', async () => {
    const response = await request(app).get('/api/v1/users/me');

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects an invalid token', async () => {
    const response = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer invalid.token');

    assertError(response, 401, 'UNAUTHORIZED');
  });
});

describe('PATCH /api/v1/users/me', () => {
  it('updates username and email while preserving the password', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);
    const newEmail = `updated${uniqueSuffix()}@example.test`;
    testEmails.add(newEmail);
    const newUsername = `u${uniqueSuffix()}`;

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ username: newUsername, email: newEmail });

    assert.equal(response.status, 200);
    assert.equal(response.body.username, newUsername);
    assert.equal(response.body.email, newEmail);
    assert.equal('passwordHash' in response.body, false);

    const newLogin = await login(newEmail, user.password);
    assert.equal(newLogin.status, 200);
  });

  it('rejects a missing token', async () => {
    const response = await request(app)
      .patch('/api/v1/users/me')
      .send({ username: 'newusername' });

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects empty or invalid update bodies', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);
    const invalidBodies = [
      {},
      { unexpected: true },
      { username: 'ab' },
      { email: 'not-an-email' },
      { password: 'short' },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${auth.body.token}`)
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('requires the current password when changing the password', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ password: 'a-new-password-123' });

    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('rejects a wrong current password', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({
        password: 'a-new-password-123',
        currentPassword: 'wrong-password',
      });

    assertError(response, 401, 'WRONG_PASSWORD');
  });

  it('changes the password after verifying the current password', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);
    const newPassword = 'a-new-password-123';

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ password: newPassword, currentPassword: user.password });

    assert.equal(response.status, 200);
    assert.equal('passwordHash' in response.body, false);

    const oldLogin = await login(user.email, user.password);
    const newLogin = await login(user.email, newPassword);

    assertError(oldLogin, 401, 'INVALID_CREDENTIALS');
    assert.equal(newLogin.status, 200);
  });

  it('rejects a username already used by another account', async () => {
    const first = await registerTestUser();
    const second = await registerTestUser();
    const auth = await login(first.email, first.password);

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ username: second.username });

    assertError(response, 409, 'USERNAME_OR_EMAIL_TAKEN');
  });

  it('rejects an email already used by another account', async () => {
    const first = await registerTestUser();
    const second = await registerTestUser();
    const auth = await login(first.email, first.password);

    const response = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ email: second.email });

    assertError(response, 409, 'USERNAME_OR_EMAIL_TAKEN');
  });
});

describe('DELETE /api/v1/users/me', () => {
  it('rejects a missing token', async () => {
    const response = await request(app)
      .delete('/api/v1/users/me')
      .send({ password: 'test-password-123' });

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects a missing or malformed password confirmation', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);
    const invalidBodies = [
      {},
      { password: '' },
      { password: user.password, extra: true },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .delete('/api/v1/users/me')
        .set('Authorization', `Bearer ${auth.body.token}`)
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('rejects a wrong password', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);

    const response = await request(app)
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ password: 'wrong-password' });

    assertError(response, 401, 'WRONG_PASSWORD');
  });

  it('deletes the account after password confirmation', async () => {
    const user = await registerTestUser();
    const auth = await login(user.email, user.password);

    const response = await request(app)
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`)
      .send({ password: user.password });

    assert.equal(response.status, 204);
    assert.equal(response.text, '');

    const profile = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${auth.body.token}`);

    assertError(profile, 401, 'UNAUTHORIZED');
  });
});

describe('GET /api/v1/users/{id}', () => {
  it('returns only the public profile fields', async () => {
    const user = await registerTestUser();

    const response = await request(app).get(`/api/v1/users/${user.user.id}`);

    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(response.body).sort(), [
      'createdAt',
      'username',
    ]);
    assert.equal(response.body.username, user.username);
    assert.equal(typeof response.body.createdAt, 'string');
  });

  it('returns 400 for invalid IDs', async () => {
    for (const id of ['0', 'abc', '1.5']) {
      const response = await request(app).get(`/api/v1/users/${id}`);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('returns 404 for an unknown user ID', async () => {
    const response = await request(app).get('/api/v1/users/2147483647');

    assertError(response, 404, 'USER_NOT_FOUND');
  });
});

after(async () => {
  if (testEmails.size > 0) {
    await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [
      [...testEmails],
    ]);
  }

  await pool.end();
});
