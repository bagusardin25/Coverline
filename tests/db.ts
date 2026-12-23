import { connect, isLocal, PostgresStore, type Sql } from "@/lib/server/postgres-store";
import { MemoryStore, type Store } from "@/lib/server/store";

/** Set only by `npm run test:db`. These tests empty the tables, so they refuse any database that isn't on this machine. */
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocal(url)) throw new Error("The storage tests only run on a local database.");

export const onPostgres = !!url;
let shared: Sql | null = null;
export const testSql = (): Sql => (shared ??= connect(url!));
export const emptyDb = async () => { if (url) { await testSql()`delete from coverline.parties`; await testSql()`delete from coverline.slots`; await testSql()`delete from coverline.notes`; } };
export const newStore = (): Store => (url ? new PostgresStore(testSql()) : new MemoryStore());
