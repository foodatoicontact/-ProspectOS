-- Démo Agence IA — renommage unique (owner decision, 19 Dec. 2026): « Démo, Agence IA, Paris et 30 km » becomes
-- « Démo, Agence IA, Paris et petite couronne », the zone being exactly 75, 92, 93 and 94 (no 30 km radius).
--
-- Written in the OWNER's name, under RLS, like the app's own project update, so the audit trail carries the owner.
-- Guards: ONLY the agency demo project (fixed id AND current exact name AND trade agence-ia); exactly one row changes;
-- the zone, the companies and the demo links are not touched.
--
-- Run first inside a transaction that is rolled back (dry run), report old name, new name and rows changed, then run it
-- as is after the owner's answer. Rollback: run it again with the two names swapped.
begin;

do $$
declare
 target constant uuid:='a90037e5-bfac-481f-9c02-717ad6ca8853';
 owner constant uuid:='fc671477-63f7-46c6-b0ea-527916458e12';
 old_name constant text:='Démo, Agence IA, Paris et 30 km';
 new_name constant text:='Démo, Agence IA, Paris et petite couronne';
 pj public.projects; w public.watch_profiles; changed int;
begin
 select * into pj from public.projects where id=target;
 if not found or pj.name<>old_name then raise exception 'demo_rename_wrong_project'; end if;
 select * into w from public.watch_profiles where project_id=target;
 if not found or w.trade_key<>'agence-ia' then raise exception 'demo_rename_no_profile'; end if;

 perform set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 set local role authenticated;
 update public.projects set name=new_name where id=target and name=old_name;
 get diagnostics changed=row_count;
 reset role;
 if changed<>1 then raise exception 'demo_rename_rows %',changed; end if;
 raise notice 'demo_rename: % -> % (% row)',old_name,new_name,changed;
end $$;

select id,name from public.projects where id='a90037e5-bfac-481f-9c02-717ad6ca8853';

commit;
