create or replace function public.reject_summary_document() returns trigger language plpgsql set search_path=public as $$declare c json;r json;pending boolean;begin
 if coalesce((new.doc->>'_summary')::boolean,false) then raise exception 'A summary can never replace a full workbook';end if;
 if new.doc->>'past' is null and new.status in ('issued','signed') and (tg_op='INSERT' or old.status='draft') and json_typeof(new.doc->'pastPriceChecks')='array' then
 for c in select * from json_array_elements(new.doc->'pastPriceChecks') loop
 pending:=false;
 for r in select * from json_array_elements(coalesce(new.doc->'items','[]'::json)) loop
 if r->>'sku'=c->>'sku' and coalesce(nullif(r->>'qty','')::numeric,0)>0 and coalesce(nullif(r->>'ur','')::numeric,0)<=0 then pending:=true;end if;
 end loop;if pending then raise exception '% needs a price before issuing',c->>'sku';end if;end loop;end if;
 return new;end$$;
