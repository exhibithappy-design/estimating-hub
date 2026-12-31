CREATE OR REPLACE FUNCTION public.hub_combine_names(k text, from_id uuid, to_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare batch uuid:=gen_random_uuid();m json;oldname text;begin
 if not public.is_admin() then raise exception 'Only admins can combine';end if;if k not in('client','show') or from_id=to_id then raise exception 'Pick two different names';end if;
 to_id:=public.hub_canonical(k,to_id);if from_id=to_id then raise exception 'Already combined';end if;
 if k='client' then select name into oldname from clients where id=from_id;else select name into oldname from shows where id=from_id;end if;if oldname is null then raise exception 'Name not found';end if;
 perform set_config('eh.hub_internal','yes',true);
 if k='client' then
  select coalesce(json_agg(json_build_object('dataset',dataset,'id',id,'from',client_id,'at',updated_at)),'[]'::json) into m from projects where client_id=from_id;
  update projects set client_id=to_id where client_id=from_id;
 else
  select coalesce(json_agg(json_build_object('dataset',dataset,'id',id,'from',show_id,'at',updated_at)),'[]'::json) into m from projects where show_id=from_id;
  update projects set show_id=to_id where show_id=from_id;
 end if;
 if k='client' then update clients set combined_into=to_id where id=from_id;else update shows set combined_into=to_id where id=from_id;end if;
 insert into name_combinations(id,kind,from_id,to_id,moved,actor) values(batch,k,from_id,to_id,m,auth.uid());
 insert into name_aliases(kind,name_key,name,target_id,confirmed_by) values(k,public.hub_name_key(oldname),oldname,to_id,auth.uid()) on conflict(kind,name_key) do update set target_id=excluded.target_id,confirmed_by=excluded.confirmed_by,confirmed_at=now();
 update name_checks set status='same',confirmed_by=auth.uid(),confirmed_at=now() where kind=k and ((a_id=from_id and b_id=to_id) or (b_id=from_id and a_id=to_id));
 insert into audit_log(actor,actor_name,tool,table_name,record_id,action,after,batch_id) values(auth.uid(),public.current_profile_name(),'Combine names','name_combinations',batch::text,'combine',json_build_object('kind',k,'from',from_id,'to',to_id,'moved',m),batch::text);
 return batch;end$function$;

CREATE OR REPLACE FUNCTION public.hub_undo_names(batch uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare c name_combinations;r json;n integer:=0;begin
 if not public.is_admin() then raise exception 'Only admins can undo';end if;select * into c from name_combinations where id=batch for update;if c.id is null or c.undone_at is not null then raise exception 'Combination not available';end if;
 perform set_config('eh.hub_internal','yes',true);
 if c.kind='client' then update clients set combined_into=null where id=c.from_id;else update shows set combined_into=null where id=c.from_id;end if;
 for r in select * from json_array_elements(c.moved) loop
  if c.kind='client' then update projects set client_id=c.from_id where dataset=r->>'dataset' and id=r->>'id' and client_id=c.to_id;
  else update projects set show_id=c.from_id where dataset=r->>'dataset' and id=r->>'id' and show_id=c.to_id;end if;
  get diagnostics n=row_count;end loop;
 update name_aliases set target_id=c.from_id,confirmed_by=auth.uid(),confirmed_at=now() where kind=c.kind and target_id=c.to_id and name_key=(select public.hub_name_key(name) from clients where id=c.from_id union all select public.hub_name_key(name) from shows where id=c.from_id limit 1);
 update name_combinations set undone_at=now() where id=batch;
 insert into audit_log(actor,actor_name,tool,table_name,record_id,action,batch_id) values(auth.uid(),public.current_profile_name(),'Undo names','name_combinations',batch::text,'undo_combine',batch::text);return n;end$function$;