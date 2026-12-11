-- Only the five dispatchers from 20261021182000 and 20261106170028.
-- Run the read-only preflight and save its inactive rollback BEFORE applying.
begin;
do $retire$
declare
  target record;
begin
  if to_regclass('cron.job') is null then return; end if;
  for target in
    select j.*, allowed.kind
    from cron.job j join (values
      ('mya-supplier-sync','sync'),
      ('mya-supplier-details','details'),
      ('mya-supplier-market','market'),
      ('mya-supplier-plan','plan'),
      ('mya-supplier-catalog','catalog')
    ) allowed(name,kind) on j.jobname = allowed.name
    for update of j
  loop
    -- Historical migrations recreate active jobs on a clean database replay.
    -- Never remove a same-name job belonging to another dispatcher or database.
    if target.database is distinct from current_database()
       or target.username is distinct from current_user
       or btrim(target.command) is distinct from
          format('select public.enqueue_supplier_cloud_tick_v1(%L);',target.kind)
    then raise exception 'Unexpected definition for %, review before retiring', target.jobname;
    end if;
    if cron.unschedule(target.jobid) is not true then
      raise exception 'Could not unschedule %',target.jobname;
    end if;
  end loop;
  if exists (select from cron.job where jobname in (
    'mya-supplier-sync','mya-supplier-details','mya-supplier-market',
    'mya-supplier-plan','mya-supplier-catalog'
  )) then raise exception 'Supplier jobs still registered'; end if;
end $retire$;
commit;
