// Settings that differ between local development and production (behind the server's nginx, over https).

export const isProduction = () => process.env.NODE_ENV === "production";

const PUBLIC_URLS = ["https://baraka.best", "https://www.baraka.best"];
const DEV_URLS = ["http://localhost:3000", "http://127.0.0.1:3000"];

/** Websites allowed to call the API with cookies. FRONTEND_URL (comma separated) replaces the defaults. */
export const allowedOrigins = (): string[] => {
  const fromEnv = (process.env.FRONTEND_URL ?? "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;
  return isProduction() ? PUBLIC_URLS : DEV_URLS;
};

/** Used by cors() and socket.io. Requests without an Origin header (same site, curl, health checks) pass. */
export const corsOrigin = (
  origin: string | undefined,
  done: (err: Error | null, allow?: boolean) => void
) => done(null, !origin || allowedOrigins().includes(origin));

/** The https cookies only travel over https. Needs `trust proxy`, because nginx talks plain http to the app. */
export const cookieSecurity = () =>
  isProduction() ? { secure: true, sameSite: "lax" as const } : {};

/** In production the app must not start with a missing secret or a database that is not Atlas. */
export const productionProblems = (env: NodeJS.ProcessEnv = process.env): string[] => {
  if (env.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  for (const name of ["MONGO_URL", "SESSION_SECRET", "SECRET_TOKEN"])
    if (!env[name]) problems.push(`${name} is not set`);
  const url = env.MONGO_URL ?? "";
  if (url && /\/\/([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\]|mongo)(:|\/|\?|$)/i.test(url))
    problems.push("MONGO_URL points to a local database, production must use MongoDB Atlas");
  if (url && !/^mongodb(\+srv)?:\/\//.test(url)) problems.push("MONGO_URL is not a mongodb:// or mongodb+srv:// address");
  return problems;
};
