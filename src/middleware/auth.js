// JWT verification will be added before deployment.
export function requireAuth(request, response, next) {
  next();
}

// Role verification will use the authenticated user after JWT support is added.
export function requireAdmin(request, response, next) {
  next();
}
