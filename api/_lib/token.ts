import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AppError } from './errors.js';

export type VerifyToken = (authorization: string | undefined) => Promise<string>;

// These mean the keys could not be fetched, not that the token is bad.
const keyServerProblems = [errors.JWKSTimeout, errors.JWKSInvalid];

/** Returns a function that turns an Authorization header into a verified user id. */
export function createVerifyToken(
  baseUrl: string,
  keys: JWTVerifyGetKey | URL,
): VerifyToken {
  const getKey = keys instanceof URL ? createRemoteJWKSet(keys) : keys;
  const issuer = new URL(baseUrl).origin; // Neon Auth uses it as the audience too

  return async (authorization) => {
    const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new AppError('signed_out');
    try {
      const { payload } = await jwtVerify(token, getKey, {
        issuer,
        audience: issuer,
        algorithms: ['EdDSA'],
        requiredClaims: ['sub', 'exp'],
      });
      if (!payload.sub) throw new AppError('signed_out');
      return payload.sub;
    } catch (error) {
      const badToken =
        error instanceof errors.JOSEError &&
        error.code !== 'ERR_JOSE_GENERIC' && // the key server answered with an error
        !keyServerProblems.some((type) => error instanceof type);
      throw badToken ? new AppError('signed_out') : error;
    }
  };
}
