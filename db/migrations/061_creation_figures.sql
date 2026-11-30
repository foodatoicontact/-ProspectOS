-- 061 — Pages « Créations d'entreprises » : les chiffres en base (plan BODACC, étape 3 ; décision du propriétaire du
-- 30 nov. 2026). Les pages /creations-entreprises ne lisent plus que cette table ; le build et le rendu ne dépendent
-- jamais d'une source extérieure. Elle est remplie une fois par jour par /api/cron/creations/<slot> (aujourd'hui depuis le
-- BODACC ; étape 2 : depuis les fichiers quotidiens de la DILA).
--
-- public.creation_figures — une ligne par zone (département, région, France) : le dernier calcul réussi, tel que la page
-- l'affiche. Uniquement des agrégats publics (nombres par mois, par activité, par forme juridique, par commune) : aucun
-- nom, aucun SIREN, aucune annonce. Un calcul qui échoue ne remplace jamais la ligne : la dernière version reste servie.
--
-- Qui peut quoi : lecture pour tous (anon et authenticated : ce sont les chiffres de pages publiques) ; écriture par le
-- serveur seulement (public.save_creation_figures, service_role). Rien d'autre ne change.
--
-- Rollback : drop function public.save_creation_figures(text,text,text,jsonb); drop table public.creation_figures;
begin;

create table if not exists public.creation_figures (
 zone text primary key check(zone ~ '^[a-z0-9-]{2,60}$'),
 kind text not null check(kind in ('department','region','france')),
 month text not null check(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=300000),
 computed_at timestamptz not null default now()
);

alter table public.creation_figures enable row level security;
revoke all on public.creation_figures from public,anon,authenticated;
grant select on public.creation_figures to anon,authenticated;
drop policy if exists creation_figures_public_read on public.creation_figures;
create policy creation_figures_public_read on public.creation_figures for select to anon,authenticated using (true);

-- Saves the figures of one zone (server only). The month never goes backwards: an older computation is refused.
create or replace function public.save_creation_figures(p_zone text,p_kind text,p_month text,p_data jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.creation_figures(zone,kind,month,data,computed_at) values(p_zone,p_kind,p_month,p_data,now())
 on conflict(zone) do update set kind=excluded.kind,month=excluded.month,data=excluded.data,computed_at=excluded.computed_at
  where public.creation_figures.month<=excluded.month;
end $$;
revoke all on function public.save_creation_figures(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_creation_figures(text,text,text,jsonb) to service_role;

commit;
