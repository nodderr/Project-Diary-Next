/**
 * S P Spices — Next.js Application Route Middleware Protection
 * Safeguards app-level paths, redirecting unauthenticated sessions to the /login page.
 */

import { withAuth } from "next-auth/middleware";

export default withAuth({
  pages: {
    signIn: "/login",
    error: "/login",
  },
});

export const config = {
  // Guard all sub-paths under /app and /api (except the public auth endpoint)
  matcher: [
    "/app/:path*",
    "/api/((?!auth).*)", // Protect all API routes except /api/auth
  ],
};
