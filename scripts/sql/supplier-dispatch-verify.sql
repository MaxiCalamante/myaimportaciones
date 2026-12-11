-- Expect zero rows. No invocation of legacy RPCs.
select 'dispatcher' as issue where to_regprocedure('public.enqueue_supplier_cloud_tick_v1(text)') is not null
union all
select tgname::text from pg_trigger where
  (tgrelid='public.supplier_offers'::regclass and tgname='queue_verified_supplier_offer')
  or (tgrelid='public.supplier_sync_queue'::regclass and tgname='record_supplier_catalog_sync')
union all
select r.rolname || ' can call ' || p.oid::regprocedure::text
from pg_proc p cross join pg_roles r
where p.pronamespace='public'::regnamespace and r.rolname in ('authenticated','anon','service_role')
  and p.proname in (
    'consume_supplier_cloud_tick_v1','start_supplier_catalog_sync_v1','claim_supplier_query_v1',
    'claim_supplier_jobs_v1','claim_supplier_discovery_v1','claim_supplier_cloud_details_v1',
    'reserve_supplier_source_slot_v1','tracker_request_tick_v1','tracker_start_source_v1',
    'tracker_start_catalog_v1','tracker_queue_catalog_item_v1','tracker_claim_catalog_item_v1',
    'tracker_claim_tasks_v1','tracker_schedule_sources_v1','tracker_save_source_v1',
    'tracker_save_supplier_v1','tracker_control_v1','tracker_item_interval_v1','tracker_fail_task_v1',
    'tracker_record_page_v1','tracker_record_monitor_v1','tracker_record_catalog_page_v1',
    'tracker_commit_observation_v1','tracker_auto_candidates_v1','tracker_queue_drafts_v1',
    'tracker_reprice_offer_v1'
  ) and has_function_privilege(r.oid,p.oid,'execute')
union all
select r.rolname || ' can write ' || c.relname
from pg_class c cross join pg_roles r
where c.relnamespace='public'::regnamespace and r.rolname in ('authenticated','anon','service_role')
  and c.relname in ('supplier_sync_queue','supplier_discovery_jobs','supplier_search_requests','supplier_tracker_tasks')
  and has_table_privilege(r.oid,c.oid,'insert, update, delete');
