import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const sql = (name: string) => readFileSync(name, "utf8");
const removal = sql("supabase/migrations/20261211220000_retire_supplier_crons.sql");
const preflight = sql("scripts/sql/supplier-crons-preflight.sql");
const verify = sql("scripts/sql/supplier-crons-verify.sql");
const closeDispatch = sql("supabase/migrations/20261211220100_retire_supplier_dispatch.sql");

test("retired transports, workers and admin entry points are absent", () => {
  for (const path of [
    "src/app/api/cron/sync-supplier-stock", "src/app/admin/proveedores/rastreador",
    "src/app/admin/proveedores/automation-actions.ts", "src/app/admin/proveedores/catalog-sync-actions.ts",
    "src/app/admin/oportunidades/catalog-actions.ts", "src/lib/supplier-tracker",
    "src/lib/supplier-sync.ts", "src/lib/supplier-automation.ts", "scripts/local-suppliers",
    "scripts/supplier-worker.mts", "supabase/functions/supplier-tracking",
  ]) {
    if (!existsSync(path)) continue;
    assert.ok(statSync(path).isDirectory(),path);
    assert.ok(!readdirSync(path,{recursive:true,withFileTypes:true}).some(f=>f.isFile()),path);
  }
  const crons = JSON.parse(sql("vercel.json")).crons.map((c:{path:string})=>c.path);
  assert.ok(crons.includes("/api/cron/wholesale-prices") && crons.includes("/api/cron/emails"));
  assert.ok(!crons.includes("/api/cron/sync-supplier-stock"));
  for (const name of readdirSync("src",{recursive:true,encoding:"utf8"})) {
    if (/\.tsx?$/.test(name)) assert.doesNotMatch(sql("src/"+name),
      /tracker_(?:request|start|claim|queue|checkout|schedule)|supplier_(?:sync_queue|discovery_jobs|tracker_tasks|cloud_tick)|sync-supplier-stock|supplier-tracking|refreshCheckoutSupplierCatalog|fetchSupplierPage|runSupplierAutomation/, name);
  }
});

test("retire exactly the five original jobs, reject drift and restore only inactive definitions", async () => {
  const db = new PGlite();
  try {
    await db.exec(removal); // No pg_cron in a bare installation.
    // PGlite has no scheduler. Simulate the extension API and use the original SQL calls.
    await db.exec(`
      create schema cron;
      create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text,
        database text default current_database(),username text default current_user,active boolean default true);
      create function cron.unschedule(bigint) returns boolean language sql as $$
        delete from cron.job where jobid=$1 returning true $$;
      create function cron.schedule(text,text,text) returns bigint language sql as $$
        insert into cron.job(jobname,schedule,command) values($1,$2,$3) returning jobid $$;
      create function cron.schedule_in_database(text,text,text,text,text,boolean) returns bigint language sql as $$
        insert into cron.job(jobname,schedule,command,database,username,active)
        values($1,$2,$3,$4,$5,$6) returning jobid $$;
      select cron.schedule('mya-supplier-custom','0 1 * * *','select 1');
      select cron.schedule('release-reservations','* * * * *','select 2');
    `);
    for (const migration of ["20261021182000_supplier_cloud_crons","20261106170028_supplier_tracker_cloud_schedule"]) {
      const calls = sql("supabase/migrations/"+migration+".sql").split("\n").filter(l=>l.startsWith("select cron.schedule"));
      await db.exec(calls.join("\n"));
    }
    assert.equal((await db.query(verify)).rows.length,5);
    await db.exec("update cron.job set command='select 3' where jobname='mya-supplier-plan'");
    await assert.rejects(db.exec(removal),/Unexpected definition/);
    await db.exec("rollback");
    assert.equal((await db.query(verify)).rows.length,5);
    await db.exec("update cron.job set command=$cmd$select public.enqueue_supplier_cloud_tick_v1('plan');$cmd$ where jobname='mya-supplier-plan'");
    await db.exec("update cron.job set active=false where jobid>2");
    const snapshot = async () => (await db.query<{active:boolean}>("select jobname,command,schedule,active,username,database from cron.job order by jobname")).rows;
    const before = await snapshot();
    const rollback = (await db.query<{rollback_sql:string}>(preflight)).rows;
    assert.equal(rollback.length,5);
    await db.exec(removal);
    await db.exec(removal);
    assert.deepEqual((await db.query(verify)).rows,[]);
    assert.deepEqual(await snapshot(),before.filter(row=>row.active));
    for (const row of rollback) {
      assert.match(row.rollback_sql,/,false\);$/);
      await db.exec(row.rollback_sql);
    }
    assert.deepEqual(await snapshot(),before);
  } finally { await db.close(); }
});

test("old RPCs and offer triggers cannot dispatch or claim work, history and manual reads survive", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table supplier_offers(id int);
      create table supplier_sync_queue(id int);
      create table supplier_search_requests(id int);
      create table supplier_discovery_jobs(id int);
      create table supplier_tracker_tasks(id int);
      insert into supplier_sync_queue values(42);
      grant all on all tables in schema public to authenticated, service_role;
      create function enqueue_supplier_cloud_tick_v1(text) returns bigint language sql as $$select 1::bigint$$;
      create function test_enqueue() returns trigger language plpgsql as $$
      begin insert into supplier_sync_queue values(new.id); return new; end $$;
      create trigger queue_verified_supplier_offer after insert on supplier_offers for each row execute function test_enqueue();
      create trigger record_supplier_catalog_sync after update on supplier_sync_queue for each row execute function test_enqueue();
    `);
    // Stub only the pre-existing function bodies, so the test exercises real SQL grants.
    const functions = [...closeDispatch.matchAll(/public\.(\w+\([a-z,\[\]]*\))/g)].map(m=>m[1]).filter(s=>!s.startsWith("enqueue_"));
    for (const fn of functions) await db.exec(`create function ${fn} returns int language sql as $$select 1$$;`);
    await db.exec(closeDispatch);
    await db.exec(closeDispatch);
    for(const fn of functions) {
      const denied=await db.query("select from (values ('authenticated'),('anon'),('service_role')) r(name) where has_function_privilege(name,$1,'execute')",[fn]);
      assert.equal(denied.rows.length,0,fn);
    }
    assert.deepEqual((await db.query(sql("scripts/sql/supplier-dispatch-verify.sql"))).rows,[]);
    await db.exec("set role authenticated; insert into supplier_offers values(7)");
    assert.deepEqual((await db.query("select * from supplier_sync_queue")).rows,[{id:42}]);
    await assert.rejects(db.exec("update supplier_sync_queue set id=8"),/permission denied/);
    await assert.rejects(db.exec("select tracker_request_tick_v1()"),/permission denied/);
    await assert.rejects(db.exec("select enqueue_supplier_cloud_tick_v1('catalog')"),/does not exist/);
  } finally {await db.close();}
});
