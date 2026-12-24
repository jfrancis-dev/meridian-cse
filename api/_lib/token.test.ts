import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, expect, test } from 'vitest';
import { createVerifyToken, type VerifyToken } from './token.js';

const base = 'https://auth.test/neondb/auth';
const issuer = 'https://auth.test';
let verify: VerifyToken;
let key: CryptoKey;
let otherKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair('EdDSA');
  key = pair.privateKey;
  otherKey = (await generateKeyPair('EdDSA')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'EdDSA' };
  verify = createVerifyToken(base, createLocalJWKSet({ keys: [jwk] }));
});

const token = (options: { iss?: string; exp?: string; key?: CryptoKey } = {}) =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'k1' })
    .setSubject('user-1')
    .setIssuer(options.iss ?? issuer)
    .setAudience(issuer)
    .setIssuedAt()
    .setExpirationTime(options.exp ?? '15m')
    .sign(options.key ?? key);

test('a good token gives the user id', async () => {
  expect(await verify(`Bearer ${await token()}`)).toBe('user-1');
});

test('refuses a missing, malformed, expired, foreign or forged token', async () => {
  const unsigned = `${btoa('{"alg":"none"}')}.${btoa('{"sub":"user-1"}')}.`;
  const bad = [
    undefined,
    'Bearer nonsense',
    `Basic ${await token()}`,
    `Bearer ${unsigned}`,
    `Bearer ${await token({ exp: '-1m' })}`,
    `Bearer ${await token({ iss: 'https://evil.test' })}`,
    `Bearer ${await token({ key: otherKey })}`,
  ];
  for (const header of bad) {
    await expect(verify(header)).rejects.toMatchObject({ code: 'signed_out' });
  }
});

test('a key server that is down is not reported as signed out', async () => {
  const down = createVerifyToken(base, async () => {
    throw new TypeError('fetch failed');
  });
  await expect(down(`Bearer ${await token()}`)).rejects.toThrow('fetch failed');
});
