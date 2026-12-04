import { createRemoteJWKSet, jwtVerify } from 'jose';

import { env } from '../config/env.js';

// BetterAuth publishes the public signing keys at /api/auth/jwks.
// `createRemoteJWKSet` downloads them once and caches them, so we only need the
// client URL here. No shared secret is required.
const jwks = createRemoteJWKSet(new URL('/api/auth/jwks', env.clientUrl));

function readBearerToken(request) {
  const header = request.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return '';
  }
  return header.slice('Bearer '.length).trim();
}

// Step 1 for every protected route: a valid JWT must be sent.
// Missing, invalid or expired tokens get 401 and never reach the handler.
export async function verifyToken(request, response, next) {
  const token = readBearerToken(request);
  if (!token) {
    return response.status(401).json({ success: false, message: 'You must be signed in.' });
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    });

    request.user = {
      userId: typeof payload.id === 'string' ? payload.id : payload.sub,
      email: payload.email,
      role: payload.role,
      name: payload.name,
    };

    if (!request.user.email || !request.user.role) {
      return response.status(401).json({ success: false, message: 'This token is missing required claims.' });
    }

    return next();
  } catch {
    return response.status(401).json({ success: false, message: 'Your session has expired. Please sign in again.' });
  }
}

// Step 2: the token must also have the right role.
function verifyRole(role) {
  return async function roleMiddleware(request, response, next) {
    if (!request.user) {
      return response.status(401).json({ success: false, message: 'You must be signed in.' });
    }
    if (request.user.role !== role) {
      return response.status(403).json({ success: false, message: `Only ${role}s can do this.` });
    }
    return next();
  };
}

export const verifyCustomer = verifyRole('customer');
export const verifyTechnician = verifyRole('technician');
export const verifyAdmin = verifyRole('admin');
