-- Read only. Save rollback_sql privately, one row per existing definition.
-- Missing jobs must stay missing. Stop on unexpected definitions or active jobs.
with allowed(name,kind) as (values
      ('mya-supplier-sync','sync'),
      ('mya-supplier-details','details'),
      ('mya-supplier-market','market'),
      ('mya-supplier-plan','plan'),
      ('mya-supplier-catalog','catalog')
)
select a.name, j.jobid, j.active, j.schedule,
  case when j.database=current_database() and j.username=current_user
    and not j.active and btrim(j.command)=format('select public.enqueue_supplier_cloud_tick_v1(%L);',a.kind)
  then format('select cron.schedule_in_database(%L,%L,%L,%L,%L,false);',
    j.jobname,j.schedule,j.command,j.database,j.username)
  end as rollback_sql
from allowed a left join cron.job j on j.jobname=a.name order by a.name;
