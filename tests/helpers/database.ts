// A real Postgres database that lives in memory, built from supabase/schema.sql,
// and a small stand-in for the Supabase client that runs on it.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

// What Supabase provides before our own setup runs.
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
`;

export const readSql = (file: string) =>
  readFileSync(new URL(`../../supabase/${file}`, import.meta.url), "utf8");

export type Database = Awaited<ReturnType<typeof createDatabase>>;

export async function createDatabase() {
  const pg = new PGlite({ extensions: { vector } });
  await pg.exec(SUPABASE);
  await pg.exec(readSql("schema.sql"));
  // This database's clock stops at milliseconds. Real Postgres goes to microseconds, which
  // is what tells apart interviews that start together, so add them back.
  await pg.exec(`
    create sequence test_tick cycle maxvalue 999;
    alter table interview_usage alter started_at set default now() + nextval('test_tick') * interval '1 microsecond';
  `);

  const one = async <T>(sql: string, values: unknown[] = []) => (await pg.query<T>(sql, values)).rows[0];
  const companyId = (await one<{ id: string }>("select id from companies where slug = 'stripe'")).id;

  return {
    pg,
    one,
    companyId,

    /** A signed-up user. Their id doubles as their sign-in token. */
    async addUser(plan: "free" | "pack" | "admin" = "free", packDaysLeft = 30) {
      const { id } = await one<{ id: string }>("insert into auth.users default values returning id");
      await pg.query(
        `update profiles set plan = $2,
           pack_started_at = case when $2 = 'pack' then now() + ($3 - 30) * interval '1 day' end,
           pack_expires_at = case when $2 = 'pack' then now() + $3 * interval '1 day' end
         where id = $1`,
        [id, plan, packDaysLeft]
      );
      return id;
    },

    async addInterview(userId: string) {
      return (await one<{ id: string }>(
        "insert into sessions (user_id, company_id, role) values ($1, $2, 'Engineer') returning id",
        [userId, companyId]
      )).id;
    },

    async addQuestion(sessionId: string, order = 1) {
      return (await one<{ id: string }>(
        `insert into questions (session_id, type, prompt_text, order_index)
         values ($1, 'technical', 'How does an index work?', $2) returning id`,
        [sessionId, order]
      )).id;
    },

    async count(table: string, where = "true", values: unknown[] = []) {
      return (await one<{ n: number }>(`select count(*)::int as n from ${table} where ${where}`, values)).n;
    },

    /** Runs SQL the way a signed-in visitor's browser could. */
    async asUser<T>(userId: string, sql: string, values: unknown[] = []) {
      return pg.transaction(async (tx) => {
        await tx.query("select set_config('test.user_id', $1, true)", [userId]);
        await tx.exec("set local role authenticated");
        return (await tx.query<T>(sql, values)).rows;
      });
    },

    client: () => createClient(pg),
  };
}

type Result = { data: any; error: any; count: number | null };

/** Only the parts of the Supabase client that the server code uses. */
class Query implements PromiseLike<Result> {
  private action: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private columns: string | null = null;
  private row: Record<string, unknown> = {};
  private where: string[] = [];
  private values: unknown[] = [];
  private tail = "";
  private options: { count?: string; head?: boolean } = {};
  private rows: "many" | "one" | "maybe" = "many";

  private pg: PGlite;
  private table: string;

  constructor(pg: PGlite, table: string) {
    this.pg = pg;
    this.table = table;
  }

  select(columns = "*", options: { count?: string; head?: boolean } = {}) {
    this.columns = columns;
    this.options = options;
    return this;
  }
  private write(action: "insert" | "upsert" | "update" | "delete", row: Record<string, unknown> = {}) {
    this.action = action;
    this.row = row;
    return this;
  }
  insert(row: Record<string, unknown>) { return this.write("insert", row); }
  upsert(row: Record<string, unknown>) { return this.write("upsert", row); }
  update(row: Record<string, unknown>) { return this.write("update", row); }
  delete() { return this.write("delete"); }

  private filter(column: string, sign: string, value: unknown) {
    this.where.push(`t.${column} ${sign} $${this.values.push(value)}`);
    return this;
  }
  eq(column: string, value: unknown) { return this.filter(column, "=", value); }
  gte(column: string, value: unknown) { return this.filter(column, ">=", value); }
  lt(column: string, value: unknown) { return this.filter(column, "<", value); }
  in(column: string, list: unknown[]) {
    this.where.push(`t.${column} = any($${this.values.push(list)})`);
    return this;
  }
  order(column: string, { ascending = true } = {}) {
    this.tail += ` order by t.${column} ${ascending ? "asc" : "desc"}`;
    return this;
  }
  limit(n: number) {
    this.tail += ` limit ${n}`;
    return this;
  }
  single() { this.rows = "one"; return this; }
  maybeSingle() { this.rows = "maybe"; return this; }

  private async run(): Promise<Result> {
    const where = this.where.length ? ` where ${this.where.join(" and ")}` : "";
    const columns = (this.columns ?? "*").replace(
      /companies\(name\)/,
      "(select json_build_object('name', c.name) from companies c where c.id = t.company_id) as companies"
    );
    const keys = Object.keys(this.row);
    const set = () => keys.map((k) => `${k} = $${this.values.push(this.row[k])}`).join(", ");
    const add = () =>
      `insert into ${this.table} as t (${keys.join(", ")}) values (${keys.map((k) => `$${this.values.push(this.row[k])}`).join(", ")})`;

    try {
      let count: number | null = null;
      if (this.options.count) {
        const { rows } = await this.pg.query<{ n: number }>(`select count(*)::int as n from ${this.table} t${where}`, this.values);
        count = rows[0].n;
        if (this.options.head) return { data: null, error: null, count };
      }

      let sql: string;
      if (this.action === "select") {
        sql = `select ${columns} from ${this.table} t${where}${this.tail}`;
      } else {
        if (this.action === "insert") sql = add();
        else if (this.action === "upsert") {
          sql = `${add()} on conflict (id) do update set ${keys.map((k) => `${k} = excluded.${k}`).join(", ")}`;
        } else if (this.action === "update") sql = `update ${this.table} t set ${set()}${where}`;
        else sql = `delete from ${this.table} t${where}`;
        sql += ` returning ${columns}`;
      }

      // As JSON, like Supabase, which keeps every digit of a time.
      const { rows } = await this.pg.query<{ row: string }>(
        `with r as (${sql}) select row_to_json(r)::text as row from r`,
        this.values
      );
      const data = rows.map((r) => JSON.parse(r.row));
      if (this.rows === "many") return { data: this.columns ? data : null, error: null, count };
      if (data.length === 1 || (data.length === 0 && this.rows === "maybe")) {
        return { data: data[0] ?? null, error: null, count };
      }
      return { data: null, error: { code: "PGRST116", message: `Expected one row, got ${data.length}` }, count };
    } catch (error) {
      return { data: null, error, count: null };
    }
  }

  then<A = Result, B = never>(
    ok?: ((value: Result) => A | PromiseLike<A>) | null,
    fail?: ((reason: unknown) => B | PromiseLike<B>) | null
  ) {
    return this.run().then(ok, fail);
  }
}

function createClient(pg: PGlite) {
  return {
    from: (table: string) => new Query(pg, table),
    async rpc(name: string, args: Record<string, unknown>): Promise<Result> {
      const list = Object.keys(args).map((key, i) => `${key} => $${i + 1}`).join(", ");
      try {
        const { rows } = await pg.query(`select * from ${name}(${list})`, Object.values(args));
        return { data: rows, error: null, count: null };
      } catch (error) {
        return { data: null, error, count: null };
      }
    },
    auth: {
      async getUser(token: string) {
        const { rows } = await pg.query<{ id: string }>("select id from auth.users where id::text = $1", [token]);
        return { data: { user: rows[0] ?? null }, error: rows[0] ? null : { message: "bad token" } };
      },
    },
  };
}
