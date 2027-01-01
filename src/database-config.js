// Render private Postgres endpoints use self-signed certificates. The scoped
// opt-in implements required TLS for one explicitly authorized internal host.
// No global Node TLS settings are changed.
export function databasePoolConfig(env = process.env) {
  const connectionString = env.DATABASE_URL;
  const approvedRenderHost = env.RENDER_INTERNAL_DB_HOST?.trim();
  if (!connectionString) {
    if (approvedRenderHost) throw new Error("DATABASE_URL is required for the Render internal TLS mode");
    return null;
  }
  const max = Number(env.DB_POOL_MAX || 10);
  if (!approvedRenderHost) {
    return {
      connectionString,
      ssl: env.PGSSL === "disable" ? false : env.NODE_ENV === "production" ? {rejectUnauthorized:env.PGSSL_REJECT_UNAUTHORIZED !== "false"} : undefined,
      max
    };
  }

  if (!/^dpg-[a-z0-9]+-a$/.test(approvedRenderHost)) throw new Error("Render internal TLS mode requires a valid private database hostname");
  let url;
  try { url = new URL(connectionString); } catch { throw new Error("Invalid DATABASE_URL for Render internal TLS mode"); }
  if (!["postgres:","postgresql:"].includes(url.protocol) || url.hostname !== approvedRenderHost ||
      (url.port && url.port !== "5432") || url.hash) {
    throw new Error("DATABASE_URL must point to the explicitly approved Render internal PostgreSQL endpoint");
  }
  // Disallow query parameters that can replace the TLS object or redirect the
  // pg client. The standard Render internal URL needs no query parameters.
  const entries = [...url.searchParams.entries()];
  if (entries.length > 1 || entries.some(([key,value]) => key !== "sslmode" || value !== "require")) {
    throw new Error("Unsupported connection options for Render internal TLS mode");
  }
  url.search = "";
  return {
    connectionString:url.toString(),
    ssl:{rejectUnauthorized:false,minVersion:"TLSv1.2"},
    max
  };
}
