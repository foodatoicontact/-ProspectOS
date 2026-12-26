-- Post-migration check for 099 (run inside the migration's transaction; any exception rolls it back). Read only.
do $verify$ declare r record; bad text; n int;
begin
 select rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit into r from pg_roles where rolname='data_runner';
 if not found then raise exception 'check 099: role data_runner missing'; end if;
 if r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls or r.rolinherit then raise exception 'check 099: data_runner has an attribute it must not have'; end if;
 select string_agg(g.rolname,',') into bad from pg_auth_members m join pg_roles g on g.oid=m.roleid join pg_roles u on u.oid=m.member where u.rolname='data_runner';
 if bad is not null then raise exception 'check 099: data_runner is a member of %',bad; end if;
 -- Schemas: the three PUBLIC ones and its own. No structure right anywhere.
 select string_agg(nspname,',') into bad from pg_namespace where has_schema_privilege('data_runner',oid,'usage') and nspname not in ('pg_catalog','information_schema','public','data_runner') and nspname !~ '^pg_(toast_)?temp_';
 if bad is not null then raise exception 'check 099: data_runner may use the schema %',bad; end if;
 select string_agg(nspname,',') into bad from pg_namespace where has_schema_privilege('data_runner',oid,'create') and nspname !~ '^pg_(toast_)?temp_';
 if bad is not null then raise exception 'check 099: data_runner may create in %',bad; end if;
 -- Tables of the app: five, by named columns; never a deletion.
 select string_agg(c.relname||':'||p.priv,',' order by c.relname,p.priv) into bad from pg_class c join pg_namespace s on s.oid=c.relnamespace and s.nspname in ('public','prospectos_private')
  cross join (values('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(priv)
  where c.relkind in ('r','p','v','m','f') and has_table_privilege('data_runner',c.oid,p.priv);
 if bad is not null then raise exception 'check 099: table-wide rights %',bad; end if;
 select string_agg(distinct table_name||':'||privilege_type,',' order by table_name||':'||privilege_type) into bad from information_schema.column_privileges where grantee='data_runner';
 if bad is distinct from 'company_cache:SELECT,projects:INSERT,projects:SELECT,projects:UPDATE,prospects:INSERT,prospects:SELECT,prospects:UPDATE,public_events:SELECT,watch_profiles:INSERT,watch_profiles:SELECT,watch_profiles:UPDATE' then
  raise exception 'check 099: unexpected column rights %',bad; end if;
 -- Functions of the app: none but its own; and its own to nobody else.
 select string_agg(p.oid::regprocedure::text,',') into bad from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and has_function_privilege('data_runner',p.oid,'execute');
 if bad is not null then raise exception 'check 099: data_runner may call %',bad; end if;
 select string_agg(p.oid::regprocedure::text||'/'||x.who,',') into bad from pg_proc p join pg_namespace s on s.oid=p.pronamespace cross join (values('anon'),('authenticated'),('service_role')) x(who)
  where s.nspname='data_runner' and has_function_privilege(x.who,p.oid,'execute');
 if bad is not null then raise exception 'check 099: % callable by another role',bad; end if;
 -- The mark: out of the members' rights, everything else as before.
 if has_column_privilege('authenticated','public.projects','is_demo','INSERT') or has_column_privilege('authenticated','public.projects','is_demo','UPDATE') then raise exception 'check 099: a member may write is_demo'; end if;
 select string_agg(a.attname,',') into bad from pg_attribute a where a.attrelid='public.projects'::regclass and a.attnum>0 and not a.attisdropped and a.attname<>'is_demo'
  and not (has_column_privilege('authenticated','public.projects',a.attname,'INSERT') and has_column_privilege('authenticated','public.projects',a.attname,'UPDATE'));
 if bad is not null then raise exception 'check 099: the members lost %',bad; end if;
 -- The four demos (production), or none (staging, an empty database); never one of another organization.
 select count(*) into n from public.projects where is_demo;
 if n not in (0,4) or exists(select 1 from public.projects where is_demo and organization_id<>'4ea4f313-557b-4bfb-84ac-ea106a06e97b') then raise exception 'check 099: % project(s) marked',n; end if;
end $verify$;
