// Single-password gate for the API routes.
// Enabled only when APP_PASSWORD is set; if it is missing the app stays open
// (useful for local development).
export function authError(req) {
  const validToken = process.env.APP_PASSWORD;
  if (!validToken) return null;

  const token =
    req.headers.get('x-db-token') ||
    new URL(req.url).searchParams.get('dbToken');

  if (!token || token !== validToken) {
    return Response.json(
      { error: 'Unauthorized. Check your Database Token in settings.' },
      { status: 401 }
    );
  }
  return null;
}
