import {
  createAuthServer,
  handleAuthProxyRequest,
  extractNeonAuthCookies,
  serializeSetCookie,
} from "@neondatabase/auth/server";
export function neonAuth(env) {
  const config = {
    baseUrl: env.NEON_AUTH_BASE_URL,
    cookieSecret: env.NEON_AUTH_COOKIE_SECRET,
    sessionDataTtl: 60,
    sameSite: "lax",
  };
  return {
    proxy: (request, path) =>
      handleAuthProxyRequest({ ...config, request, path }),
    async session(request) {
      const cookies = [];
      const server = createAuthServer({
        ...config,
        context: () => ({
          getCookies: () =>
            extractNeonAuthCookies(request.headers.get("cookie") || ""),
          setCookie: (name, value, options) =>
            cookies.push(serializeSetCookie({ name, value, ...options })),
          getHeader: (name) => request.headers.get(name),
          getOrigin: () => new URL(request.url).origin,
          getFramework: () => "yahtzee-vercel",
        }),
      });
      const result = await server.getSession();
      if (result.error && result.error.status !== 401)
        throw Error("Session lookup failed");
      return { user: result.data?.user || null, cookies };
    },
  };
}
