/**
 * Creates Coverline's tables and the role the app signs in as. Safe to run again. Usage: npm run db:setup
 * DATABASE_URL must belong to the database's owner here. The app itself only needs coverline_app.
 */
import { readFile } from "node:fs/promises";
import { connect } from "../lib/server/postgres-store.ts";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const stop = (why: string): never => { console.error(why); process.exit(1); };
if (!url) stop("DATABASE_URL belum ada di .env.");
let host = "";
try { host = new URL(url!).host; } catch { stop("DATABASE_URL tidak terbaca sebagai alamat. Kalau password-nya berisi simbol seperti @ # / ?, ganti dengan password huruf dan angka saja."); }
if (/\[|\]|YOUR-PASSWORD/i.test(decodeURIComponent(url!))) stop("DATABASE_URL masih berisi [YOUR-PASSWORD]. Ganti dengan password database-nya.");

const sql = connect(url!);
try {
  await sql.unsafe(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const tables = await sql`select table_name from information_schema.tables where table_schema = 'coverline' order by 1`;
  console.log(`Siap di ${host}: ${tables.map((t) => t.tableName as string).join(", ")}`);
} catch (e) {
  const { code, message } = e as { code?: string; message: string };
  // A password with @ or / in it is misread as part of the address, so that address isn't printed.
  if (code === "42501") stop("Akun di DATABASE_URL bukan pemilik database, jadi tidak bisa membuat tabel. Jalankan db/schema.sql lewat Supabase.");
  if (code === "ENOTFOUND") stop("Alamat database tidak ditemukan. Salin lagi dari Supabase, dan pastikan password-nya hanya huruf dan angka.");
  stop(code === "28P01" || /password|Tenant or user/i.test(message) ? `Database menolak password atau nama user-nya (${host}).` : `Gagal di ${host}: ${code ?? ""} ${message}`);
} finally { await sql.end({ timeout: 5 }); }
