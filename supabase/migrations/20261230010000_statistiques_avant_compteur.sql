-- Statistiques : ajoute les inscriptions du 26 au 29/12/2026, avant la mise en place du compteur (rejouable).
create or replace function public.mes_statistiques()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administrateurs a where a.user_id = auth.uid()) then
        raise exception 'reserve' using errcode = '42501';
    end if;
    return jsonb_build_object(
        'depart', 142,
        -- [jour, nombre] avant le compteur : inscriptions relevées par Cyril, montrées seulement sur la courbe du site
        'avant', '[["2026-12-26", 4], ["2026-12-27", 9], ["2026-12-28", 29], ["2026-12-29", 77]]'::jsonb,
        -- [page, connexions, ouvertures] depuis le début
        'totaux', (
            select coalesce(jsonb_agg(jsonb_build_array(x.page, x.c, x.o)), '[]'::jsonb)
            from (select v.page, sum(v.connexions) c, sum(v.ouvertures) o from public.visites v group by 1) x
        ),
        -- [heure, page, connexions] des dernières 24 heures
        'heures', (
            select coalesce(jsonb_agg(jsonb_build_array(v.heure, v.page, v.connexions)), '[]'::jsonb)
            from public.visites v
            where v.heure > now() - interval '25 hours'
        ),
        -- [jour à Paris, page, connexions] des 13 derniers mois
        'jours', (
            select coalesce(jsonb_agg(jsonb_build_array(x.jour, x.page, x.c)), '[]'::jsonb)
            from (
                select (v.heure at time zone 'Europe/Paris')::date as jour, v.page, sum(v.connexions) c
                from public.visites v
                where v.heure > now() - interval '400 days'
                group by 1, 2
            ) x
        )
    );
end
$$;
revoke all on function public.mes_statistiques() from public, anon, authenticated;
grant execute on function public.mes_statistiques() to authenticated;
