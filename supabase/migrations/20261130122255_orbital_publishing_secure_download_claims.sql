alter table public.orbital_orders
  add column if not exists order_token_hash text unique;

create or replace function public.orbital_claim_download(p_order_id uuid)
returns table(claimed_count integer)
language sql
security invoker
set search_path = public
as $$
  update public.orbital_orders
  set download_count = download_count + 1,
      last_download_at = now(),
      updated_at = now()
  where id = p_order_id
    and status = 'paid'
    and download_count < download_limit
  returning download_count;
$$;

revoke all on function public.orbital_claim_download(uuid) from public, anon, authenticated;
grant execute on function public.orbital_claim_download(uuid) to service_role;
