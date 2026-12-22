import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/generated/prisma/client";
import { getMariaDbConfig } from "./db-config";

/**
 * Prisma client singleton.
 *
 * Prisma 7 has no built-in query engine — the connection is provided by the
 * mariadb driver adapter, which is where TiDB's TLS/timeout tuning lives
 * (src/lib/db-config.ts). A single instance is cached on `globalThis` in
 * development so Next.js Fast Refresh does not exhaust the connection pool.
 */
function createPrismaClient() {
  // db-config returns the root `mariadb` PoolConfig; the adapter bundles its own
  // mariadb copy whose PoolConfig type differs only in an optional `stream`
  // callback signature. They are structurally compatible for the fields we set,
  // so bridge the duplicate-package type mismatch at this single call site.
  //
  // useTextProtocol: by default the adapter sends every query through the
  // binary protocol (`execute`) AND turns the driver's prepared-statement cache
  // off, so each query is a PREPARE round trip followed by an EXECUTE round
  // trip. Against a database ~220 ms away that doubled the cost of every query.
  // The text protocol sends the query once (values escaped by the driver), one
  // round trip. Measured from the VPS: ~680 ms → ~218 ms per query.
  const adapter = new PrismaMariaDb(
    getMariaDbConfig() as ConstructorParameters<typeof PrismaMariaDb>[0],
    { useTextProtocol: true },
  );
  const client = new PrismaClient({
    adapter,
    log:
      process.env.DEBUG_SQL === "1"
        ? [{ emit: "event", level: "query" }, "error", "warn"]
        : process.env.NODE_ENV === "development"
          ? ["error", "warn"]
          : ["error"],
  });
  if (process.env.DEBUG_SQL === "1") {
    // Round-trip counter for perf work: `DEBUG_SQL=1 npm start` prints one line
    // per query, so a page's true round-trip count is greppable from the log.
    client.$on("query", (e: { query: string; duration: number }) => {
      console.log(`[sql ${e.duration}ms] ${e.query.slice(0, 120)}`);
    });
  }
  return client;
}

type PrismaClientSingleton = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined;
};

export const prisma: PrismaClientSingleton =
  globalForPrisma.prisma ?? createPrismaClient();

// Cache on `globalThis` in EVERY environment, not just dev. Next compiles route
// handlers and pages into separate module graphs, so without this each graph
// built its own PrismaClient — and therefore its own connection pool. Across a
// region, that was the hidden tax: a request landing on a second pool paid the
// full cold TLS+auth handshake and re-prepared every statement (~686 ms) instead
// of reusing a warm, prepared connection (~230 ms). One shared pool lets the
// heartbeat below keep connections warm for the whole process.
globalForPrisma.prisma = prisma;

/**
 * Keep one pooled connection warm.
 *
 * The database is a cross-region hop (the app box and TiDB are on opposite sides
 * of the world), and TiDB Serverless drops a connection that sits idle. So under
 * light traffic the first query of a request keeps landing on a COLD pool and
 * pays the full TLS+auth handshake — measured at ~686 ms, versus ~230 ms once a
 * connection is warm. A tiny `SELECT 1` on a timer keeps a live connection in
 * the pool, so real requests inherit a warm one. That single change takes ~450ms
 * off the first query of essentially every page, which is most of what a light,
 * well-cached page spends.
 *
 * Server process only, once, and the timer is `unref`'d so it never holds the
 * process open (build or shutdown). Failures are swallowed — the next real query
 * will surface a genuine outage.
 */
const globalForHeartbeat = globalThis as unknown as { __dbHeartbeat?: boolean };
if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  !globalForHeartbeat.__dbHeartbeat
) {
  globalForHeartbeat.__dbHeartbeat = true;
  const beat = () => {
    void prisma.$queryRaw`SELECT 1`.catch(() => {});
  };
  const timer = setInterval(beat, 8_000);
  if (typeof timer.unref === "function") timer.unref();
  beat();
}
