import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { BindParams, Database as SqlJsDatabase } from 'sql.js';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';

export interface RunResult {
  changes: number;
}

export interface SqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): RunResult;
}

export interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  pragma(pragmaStr: string): unknown;
  transaction<T extends (...args: any[]) => any>(fn: T): T;
  close(): void;
}

function normalizeParams(params: unknown[]): BindParams | undefined {
  if (params.length === 0) return undefined;
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p as string | number | Uint8Array | null;
  });
}

function createSqlJsAdapter(rawDb: SqlJsDatabase, dbPath: string): SqliteDatabase {
  let txDepth = 0;

  const persist = () => {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const bytes = rawDb.export();
    fs.writeFileSync(dbPath, Buffer.from(bytes));
  };

  const adapter: SqliteDatabase = {
    prepare(sql: string): SqliteStatement {
      return {
        get(...params: unknown[]): unknown {
          const stmt = rawDb.prepare(sql);
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            if (!stmt.step()) return undefined;
            return stmt.getAsObject();
          } finally {
            stmt.free();
          }
        },
        all(...params: unknown[]): unknown[] {
          const stmt = rawDb.prepare(sql);
          const rows: unknown[] = [];
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            while (stmt.step()) {
              rows.push(stmt.getAsObject());
            }
            return rows;
          } finally {
            stmt.free();
          }
        },
        run(...params: unknown[]): RunResult {
          const stmt = rawDb.prepare(sql);
          try {
            const bound = normalizeParams(params);
            if (bound) stmt.bind(bound);
            stmt.step();
          } finally {
            stmt.free();
          }
          const changes = rawDb.getRowsModified();
          if (txDepth === 0) {
            persist();
          }
          return { changes };
        },
      };
    },
    exec(sql: string): void {
      rawDb.exec(sql);
      if (txDepth === 0) {
        persist();
      }
    },
    pragma(pragmaStr: string): unknown {
      if (pragmaStr.toLowerCase().includes('journal_mode')) {
        return 'memory';
      }
      rawDb.exec(`PRAGMA ${pragmaStr};`);
      return undefined;
    },
    transaction<T extends (...args: any[]) => any>(fn: T): T {
      const wrapped = ((...args: any[]) => {
        const isOuter = txDepth === 0;
        txDepth += 1;
        if (isOuter) {
          rawDb.run('BEGIN TRANSACTION');
        }
        try {
          const result = fn(...args);
          if (isOuter) {
            rawDb.run('COMMIT');
            persist();
          }
          return result;
        } catch (err) {
          if (isOuter) {
            try {
              rawDb.run('ROLLBACK');
            } catch {
              // Ignore rollback failure
            }
          }
          throw err;
        } finally {
          txDepth -= 1;
        }
      }) as T;
      return wrapped;
    },
    close(): void {
      try {
        persist();
      } finally {
        rawDb.close();
      }
    },
  };

  return adapter;
}

export async function openSqliteDatabase(
  dbPath: string,
  options: { preferNative: boolean }
): Promise<{ db: SqliteDatabase; engine: 'better-sqlite3' | 'sql.js' }> {
  if (options.preferNative) {
    try {
      const req = createRequire(path.resolve(process.cwd(), 'package.json'));
      const nativePkg = ['better', 'sqlite3'].join('-');
      const BetterSqlite = req(nativePkg) as new (file: string) => SqliteDatabase;
      const nativeDb = new BetterSqlite(dbPath);
      return { db: nativeDb, engine: 'better-sqlite3' };
    } catch {
      // Fall through cleanly to pure-JS WASM SQLite
    }
  }

  const resolvedInitSqlJs =
    typeof initSqlJs === 'function'
      ? initSqlJs
      : (initSqlJs as unknown as { default?: typeof initSqlJs })?.default;
  if (typeof resolvedInitSqlJs !== 'function') {
    throw new Error('Gagal memuat modul SQL.js WASM.');
  }
  const SQL = await resolvedInitSqlJs();
  let existingData: Uint8Array | undefined;
  if (fs.existsSync(dbPath)) {
    existingData = new Uint8Array(fs.readFileSync(dbPath));
  }
  const sqlJsDb = existingData ? new SQL.Database(existingData) : new SQL.Database();
  return {
    db: createSqlJsAdapter(sqlJsDb, dbPath),
    engine: 'sql.js',
  };
}
