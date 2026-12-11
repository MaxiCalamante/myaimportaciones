-- Separate from pg_cron. Keep history, manual offer entry, inventory, exchange,
-- product and checkout functions. No cascade. Do not restore queue producers.
begin;
drop trigger if exists queue_verified_supplier_offer on public.supplier_offers;
drop trigger if exists record_supplier_catalog_sync on public.supplier_sync_queue;

-- No NEW dispatch, even from old security-definer RPCs. A previously deployed
-- Edge function also needs consume permission to accept a one-use ticket.
drop function if exists public.enqueue_supplier_cloud_tick_v1(text);
revoke execute on function
  public.consume_supplier_cloud_tick_v1(text),
  public.start_supplier_catalog_sync_v1(),
  public.claim_supplier_query_v1(uuid),
  public.claim_supplier_jobs_v1(integer),
  public.claim_supplier_discovery_v1(integer),
  public.claim_supplier_cloud_details_v1(integer),
  public.reserve_supplier_source_slot_v1(uuid,integer),
  public.tracker_request_tick_v1(),
  public.tracker_start_source_v1(uuid),
  public.tracker_start_catalog_v1(uuid,uuid),
  public.tracker_queue_catalog_item_v1(uuid),
  public.tracker_claim_catalog_item_v1(uuid),
  public.tracker_claim_tasks_v1(integer),
  public.tracker_schedule_sources_v1(),
  public.tracker_save_source_v1(jsonb),
  public.tracker_save_supplier_v1(uuid,boolean,integer,integer),
  public.tracker_control_v1(text,uuid,text),
  public.tracker_item_interval_v1(uuid,integer),
  public.tracker_fail_task_v1(uuid,uuid,text,integer),
  public.tracker_record_page_v1(uuid,uuid,jsonb),
  public.tracker_record_monitor_v1(uuid,uuid,jsonb),
  public.tracker_record_catalog_page_v1(uuid,uuid,jsonb),
  public.tracker_commit_observation_v1(uuid,uuid,jsonb,jsonb),
  public.tracker_auto_candidates_v1(uuid),
  public.tracker_queue_drafts_v1(uuid,uuid[],jsonb),
  public.tracker_reprice_offer_v1(uuid)
from public, anon, authenticated, service_role;
revoke insert, update, delete on
  public.supplier_sync_queue, public.supplier_discovery_jobs,
  public.supplier_search_requests, public.supplier_tracker_tasks
from public, anon, authenticated, service_role;
commit;
