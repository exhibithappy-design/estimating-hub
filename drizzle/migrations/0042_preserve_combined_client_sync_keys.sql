create or replace function public.upsert_hub_client(_hub_client_id text,_name text,_doc json default null) returns uuid language plpgsql security definer set search_path=public as $$declare i uuid;begin
 if coalesce(auth.role(),'')<>'service_role' and not public.is_admin() then raise exception 'Only an admin or the sync may change Hub clients';end if;
 select public.hub_canonical('client',id) into i from clients where hub_client_id=_hub_client_id;
 i:=coalesce(i,public.hub_known_name('client',_name));if i is null then raise exception 'Name check required before creating this client';end if;
 update public.clients set hub_client_id=case when not exists(select 1 from public.clients c where c.hub_client_id=_hub_client_id and c.id<>i) then coalesce(hub_client_id,_hub_client_id) else hub_client_id end,source='client-solutions-hub',synced_at=now(),doc=coalesce(_doc,doc) where id=i;return i;end$$;
create or replace function public.link_project_client() returns trigger language plpgsql security definer set search_path=public as $$declare i uuid;begin
 if new.dataset<>'live' then new.client_id:=null;return new;end if;
 if public.hub_internal_edit() and new.client_id is not null then new.client_id:=public.hub_canonical('client',new.client_id);return new;end if;
 if tg_op='UPDATE' and new.client is not distinct from old.client then new.client_id:=public.hub_canonical('client',old.client_id);else new.client_id:=public.hub_known_name('client',new.client);end if;
 if tg_op='INSERT' then new.show_id:=public.hub_known_name('show',new.show);new.filing_year:=case when new.doc->>'filingYear'~'^(19|20)[0-9]{2}$' then (new.doc->>'filingYear')::integer else null end;
 elsif new.show is distinct from old.show then new.show_id:=public.hub_known_name('show',new.show);end if;
 return new;end$$;
