import { execFileSync } from 'node:child_process';
import { test, expect } from './console-guard';

const LOGIN_LOCKOUT_FAILURES = 10;

function composeContainer(service) {
  return execFileSync(
    'docker',
    ['ps', '-q', '--filter', `label=com.docker.compose.service=${service}`],
    { encoding: 'utf8' },
  ).trim();
}

function loginStatusFromAnotherAddress(credentials) {
  return execFileSync(
    'docker',
    [
      'exec', composeContainer('geolang-api'),
      'curl', '-s', '-o', '/dev/null', '-w', '%{http_code}',
      '-H', 'content-type: application/json',
      '-d', JSON.stringify(credentials),
      'http://viewtopia:5174/api/v1/auth/login',
    ],
    { encoding: 'utf8' },
  );
}

test('wrong passwords lock an account for the address they came from', async ({ request }) => {
  const credentials = { email: `lockout-${Date.now()}@example.com`, password: 'right-password' };
  const signup = await request.post('/api/v1/auth/signup', {
    data: { ...credentials, name: 'Lockout' },
  });
  expect(signup.status()).toBe(201);

  const logInWithForgedAddress = (attempt, password) =>
    request.post(attempt % 2 ? '/api/v1/auth/login' : '/tiles/v1/auth/login', {
      headers: { 'X-Forwarded-For': `203.0.113.${attempt}` },
      data: { email: credentials.email, password },
    });

  for (let attempt = 1; attempt <= LOGIN_LOCKOUT_FAILURES; attempt++) {
    expect((await logInWithForgedAddress(attempt, 'wrong-password')).status()).toBe(401);
  }
  for (const attempt of [101, 102]) {
    expect((await logInWithForgedAddress(attempt, credentials.password)).status()).toBe(429);
  }

  expect(loginStatusFromAnotherAddress(credentials)).toBe('200');
});

test('tiletopia is published on localhost only', () => {
  const published = execFileSync('docker', ['port', composeContainer('tiletopia'), '3000'], {
    encoding: 'utf8',
  });
  expect(published.trim()).toBe('127.0.0.1:3100');
});
