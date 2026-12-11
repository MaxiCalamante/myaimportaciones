-- Expect zero rows after removal. On inactive rollback compare to preflight,
-- ignoring regenerated jobids, and require active=false on every restored row.
select jobname, jobid, active, schedule, database, username
from cron.job where jobname in (
  'mya-supplier-sync','mya-supplier-details','mya-supplier-market',
  'mya-supplier-plan','mya-supplier-catalog'
) order by jobname;
