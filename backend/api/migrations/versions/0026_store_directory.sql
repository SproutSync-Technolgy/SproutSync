-- Keep the buyer field allowlist in one projection. Only guarded read RPCs can
-- select it; no anonymous/authenticated direct view/table privileges are added.
create view public.published_store_projection with(security_barrier=true) as
select l.id,l.store_name,l.city,l.pickup,l.hours,l.price_per_kg,l.min_order_kg,
  l.availability,l.next_harvest_at,l.contact_phone,l.contact_email,l.description,
  l.photo_key,l.updated_at,r.rating_average,r.rating_count
from public.store_listings l join public.users u on u.id=l.owner_id
cross join lateral (
  select round(avg(e.rating)::numeric,1) rating_average,count(e.id) rating_count
  from public.evaluations e join public.batches b on b.id=e.batch_id
  join public.users reviewer on reviewer.id=e.evaluator_id
  where b.owner_id=l.owner_id and reviewer.role='evaluator' and reviewer.is_active
    and e.evaluator_id<>b.owner_id
) r
where l.published and l.moderation='visible' and u.is_active and u.role='operator';
revoke all on public.published_store_projection from public,anon,authenticated;

create or replace function public.public_store_directory(page_limit integer default 60,page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset<0 then
    raise exception using errcode='22023',message='Invalid directory page';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(rows) order by rows.store_name,rows.id),'[]'::jsonb)
    from (select * from public.published_store_projection order by store_name,id limit page_limit offset page_offset) rows);
end $$;

create function public.public_store_details(target_store_id text) returns jsonb
language sql stable security definer set search_path='' as $$
  select to_jsonb(store) from public.published_store_projection store where id=target_store_id
$$;
revoke all on function public.public_store_details(text) from public;
grant execute on function public.public_store_details(text) to anon,authenticated;
notify pgrst,'reload schema';
