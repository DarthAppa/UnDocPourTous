-- Compteur de connexions anonyme : des totaux par jour et par page, rien sur les visiteurs
-- (ni compte, ni pseudo, ni adresse IP). Lisible seulement par les administrateurs, avec mes_statistiques().
-- Rejouable.

create table if not exists public.visites (
    jour date not null,
    page text not null check (page in ('site', 'accueil', 'pts', 'encyclopedie', 'builder', 'combats')),
    ouvertures integer not null default 0,
    connexions integer not null default 0,
    primary key (jour, page)
);
alter table public.visites enable row level security;
revoke all on public.visites from public, anon, authenticated;

-- Comptes qui peuvent lire les statistiques. Rempli à la main (SQL Editor), jamais par le site.
create table if not exists public.administrateurs (
    user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.administrateurs enable row level security;
revoke all on public.administrateurs from public, anon, authenticated;

-- Ajoute 1 à la page et au total du site. Connexion = arrivée, ou retour après 30 minutes (décidé par visites.js).
-- Plafond de 20 000 ouvertures par page et par jour (contre les abus).
create or replace function public.compter_visite(p_page text, p_connexion_page boolean, p_connexion_site boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_jour date := (now() at time zone 'Europe/Paris')::date;
begin
    if p_page is null or p_page not in ('accueil', 'pts', 'encyclopedie', 'builder', 'combats') then
        raise exception 'page_inconnue' using errcode = '22023';
    end if;
    insert into public.visites as v (jour, page, ouvertures, connexions)
    values
        (v_jour, 'site', 1, coalesce(p_connexion_site, false)::int),
        (v_jour, p_page, 1, coalesce(p_connexion_page, false)::int)
    on conflict (jour, page) do update
        set ouvertures = v.ouvertures + 1, connexions = v.connexions + excluded.connexions
        where v.ouvertures < 20000;
end
$$;
revoke all on function public.compter_visite(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.compter_visite(text, boolean, boolean) to anon, authenticated;

-- Totaux pour la page « Statistiques », refusés à tout autre compte qu'un administrateur.
-- depart : point de départ du compteur, choisi par Cyril le 29/12/2026.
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
        'connexions', (select coalesce(sum(v.connexions), 0) from public.visites v where v.page = 'site'),
        'ouvertures', (select coalesce(sum(v.ouvertures), 0) from public.visites v where v.page = 'site'),
        'visites', (
            select coalesce(jsonb_agg(jsonb_build_array(v.jour, v.page, v.ouvertures, v.connexions)), '[]'::jsonb)
            from public.visites v
            where v.jour > (now() at time zone 'Europe/Paris')::date - 30
        )
    );
end
$$;
revoke all on function public.mes_statistiques() from public, anon, authenticated;
grant execute on function public.mes_statistiques() to authenticated;
