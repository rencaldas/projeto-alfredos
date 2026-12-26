-- Vitrine de DLCs em promoção: mais um catálogo na mesma tabela, com as mesmas permissões das vitrines co-op.
alter table public.game_catalog drop constraint game_catalog_name_valid;
alter table public.game_catalog add constraint game_catalog_name_valid check (name in ('coop', 'dlc'));
