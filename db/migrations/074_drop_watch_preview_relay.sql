-- 074 — Retrait du relais watch_preview à 6 arguments (décision du propriétaire, 6 déc. 2026).
--
-- 073 gardait la version à 6 arguments de 072 comme relais (sans codes postaux) pour le code déployé avant son merge.
-- Le code de #143 appelle la version à 7 arguments (src/onboarding/api.ts, p_postal_codes) ; à fusionner une fois ce code
-- en production (déploiement Vercel READY vérifié). Rien d'autre ne change : aucune table, aucune donnée, aucune policy.
-- Rollback : recréer le relais tel qu'écrit dans 073 (create function … language sql security invoker … et ses grants).
begin;

drop function if exists public.watch_preview(uuid,text[],text[],text[],text[],int);

commit;
