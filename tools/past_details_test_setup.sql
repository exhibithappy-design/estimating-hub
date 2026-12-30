
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
CREATE TABLE public.projects(dataset text,id text,job_no text,client text,show text,estimator text,status text,show_open date,due date,doc json,updated_at timestamptz,updated_by uuid,PRIMARY KEY(dataset,id));
CREATE TABLE public.workbooks(dataset text,id text,project_id text,vno integer,phase text,round integer,status text,rate_card_version text,doc json,updated_at timestamptz,updated_by uuid,PRIMARY KEY(dataset,id));
CREATE TABLE public.profiles(user_id uuid,name text);
CREATE TABLE public.user_roles(user_id uuid,role text);
CREATE TABLE public.audit_log(actor uuid,actor_name text,tool text,table_name text,record_id text,dataset text,action text,before json,after json);
CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1 AND role=$2)$$;
CREATE FUNCTION public.current_profile_name() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$SELECT name FROM profiles WHERE user_id=auth.uid()$$;
CREATE FUNCTION public.is_staff() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid())$$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$SELECT public.has_role(auth.uid(),'admin')$$;
CREATE FUNCTION public.apply_past_plan(json,uuid DEFAULT NULL,text DEFAULT NULL) RETURNS json LANGUAGE sql AS $$SELECT '{}'::json$$;
CREATE TABLE public.mcp_changes(id uuid,user_id uuid,dataset text,tool text,applied_at timestamptz,created_at timestamptz,args_hash text,patch json,base_updated_at timestamptz);
CREATE TABLE public.rate_cards(version text,status text,published_at timestamptz,updated_at timestamptz);
CREATE TABLE public.notifications(id text,kind text,target text,dataset text,doc json);
CREATE TABLE storage.objects(bucket_id text,name text);
