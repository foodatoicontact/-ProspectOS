-- Démo Agence IA — renommage unique (owner decision, 19 Dec. 2026): « Démo, Agence IA, Paris et 30 km » becomes « Démo,
-- Agence IA, Paris et petite couronne », the zone being exactly 75, 92, 93 and 94 (no 30 km radius). Applied on 19 Dec. 2026:
-- the script now refuses to run again (demo_rename_wrong_project).
-- Runs through .github/workflows/production-data.yml only, as the database role data_runner (docs/DATA_SCRIPTS.md): a dry
-- run first, then the application, each approved by the owner. The runner opens the transaction, gives the figures and
-- writes the line of the audit trail.
--
-- Guards: ONLY the agency demo project (fixed id AND current exact name AND trade agence-ia); exactly one row changes; the
-- zone, the companies and the demo links are not touched. To go back: the same script with the two names swapped.
do $script$
declare
 target constant uuid:='a90037e5-bfac-481f-9c02-717ad6ca8853';
 old_name constant text:='Démo, Agence IA, Paris et 30 km';
 new_name constant text:='Démo, Agence IA, Paris et petite couronne';
 changed int;
begin
 perform data_runner.demo_project(target);
 if not exists(select 1 from public.projects x where x.id=target and x.name=old_name) then raise exception 'demo_rename_wrong_project'; end if;
 if not exists(select 1 from public.watch_profiles w where w.project_id=target and w.trade_key='agence-ia') then raise exception 'demo_rename_no_profile'; end if;
 update public.projects set name=new_name where id=target and name=old_name;
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'demo_rename_rows'; end if;
end $script$;
