create table public.clanky_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.clanky_editors enable row level security;
revoke all on public.clanky_editors from public, anon, authenticated;
grant select on public.clanky_editors to authenticated;
create policy "Clanky editors can read own membership" on public.clanky_editors
  for select to authenticated using (user_id = (select auth.uid()));

insert into public.clanky_editors (user_id)
select user_id from public.spark_profiles
where lower(kick_username) = 'caraca_cz' and kick_user_id is not null
and (select count(*) from public.spark_profiles
     where lower(kick_username) = 'caraca_cz' and kick_user_id is not null) = 1;

create function public.clanky_can_edit()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.clanky_editors where user_id = auth.uid()
  );
$$;
revoke all on function public.clanky_can_edit() from public, anon;
grant execute on function public.clanky_can_edit() to authenticated;

create table public.clanky_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_on date not null default ((now() at time zone 'Europe/Prague')::date),
  content jsonb not null check (
    jsonb_typeof(content) = 'object' and
    coalesce(content->>'type' in ('article', 'event'), false) and
    length(btrim(coalesce(content->>'title', ''))) between 1 and 150 and
    coalesce(jsonb_typeof(content->'blocks') = 'array', false) and
    octet_length(content::text) <= 400000
  ),
  media_paths text[] not null default '{}',
  edit_version integer not null default 1,
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (
    length(btrim(coalesce(content->>'summary', ''))) > 0 and
    length(btrim(coalesce(content->>'author', ''))) > 0 and
    length(btrim(coalesce(content->>'category', ''))) > 0 and
    (content->>'type' <> 'event' or coalesce(content #>> '{event,startDate}' ~ '^\d{4}-\d{2}-\d{2}$', false))
  ))
);
create index clanky_posts_publication_idx on public.clanky_posts (published_on desc, id)
  where status = 'published';
create index clanky_posts_media_idx on public.clanky_posts using gin (media_paths);

create function public.clanky_update_post()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.slug := old.slug;
    new.edit_version := old.edit_version + 1;
  else
    new.edit_version := 1;
  end if;

  new.updated_at := now();
  new.media_paths := array(
    select distinct file_path from (
      select new.content #>> '{cover,media}' as file_path
      union all
      select item->>'media' from jsonb_array_elements(new.content->'blocks') as items(item)
    ) as files
    where file_path is not null and file_path <> ''
  );

  return new;
end;
$$;
revoke all on function public.clanky_update_post() from public, anon, authenticated;
create trigger clanky_post_before_write before insert or update on public.clanky_posts
  for each row execute function public.clanky_update_post();

alter table public.clanky_posts enable row level security;
revoke all on public.clanky_posts from public, anon, authenticated;
grant select on public.clanky_posts to anon, authenticated;
grant insert, update, delete on public.clanky_posts to authenticated;

create policy "Clanky published posts" on public.clanky_posts
  for select to anon, authenticated
  using (status = 'published' and published_on <= ((now() at time zone 'Europe/Prague')::date));
create policy "Clanky editor writes" on public.clanky_posts
  for all to authenticated
  using ((select public.clanky_can_edit()))
  with check ((select public.clanky_can_edit()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clanky-media', 'clanky-media', false, 20971520,
        array['image/jpeg','image/png','image/webp','image/gif','text/plain']);

create policy "Clanky published attachments" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'clanky-media' and exists (
    select 1 from public.clanky_posts as post
    where post.status = 'published'
      and post.published_on <= ((now() at time zone 'Europe/Prague')::date)
      and post.media_paths @> array[storage.objects.name]
  ));
create policy "Clanky editors read attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'clanky-media' and (select public.clanky_can_edit()));
create policy "Clanky editors upload attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'clanky-media' and (select public.clanky_can_edit())
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp|gif|html)$'
  );
create policy "Clanky editors remove unused attachments" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'clanky-media' and (select public.clanky_can_edit()) and not exists (
      select 1 from public.clanky_posts as post where post.media_paths @> array[storage.objects.name]
    )
  );

insert into public.clanky_posts (slug, status, published_on, content) values
  ('fantasticka-knihovna-dobruska', 'published', '2026-12-12', '{"type":"event","title":"Fantastická knihovna v Dobrušce","category":"Besedy","author":"Světlonoši","showInNews":true,"summary":"Beseda o stolních hrách na hrdiny v Městské knihovně Dobruška.","event":{"startDate":"2026-12-12","endsAt":"2026-12-12T17:00:00+01:00","location":"Městská knihovna Dobruška, Na Budíně 850"},"blocks":[{"type":"text","text":"Na programu Fantastické knihovny v Dobrušce jsme měli besedu Úvod do světa D&D. Byla určená všem, kdo chtějí zjistit, jak fungují stolní hry na hrdiny a jak se do nich pustit."},{"type":"link","url":"https://www.mestodobruska.cz/e_download.php?file=%2Fdata%2Feditor%2F2622cs_13.pdf&original=DZ_11-2026_web.pdf#page=15","label":"Program Fantastické knihovny"}]}'::jsonb),
  ('hra-717', 'published', '2026-12-12', '{"type":"article","title":"Zahraj si Hru 717","category":"Hry","author":"Světlonoši","summary":"Příběh družiny ze Světa 717 si můžeš zahrát přímo v prohlížeči.","cover":{"src":"/assets/kampane/svet-717/mapa.webp","alt":"Mapa kampaně Svět 717"},"blocks":[{"type":"text","text":"Ve Hře 717 se vydáš po stopách družiny z naší kampaně. Prozkoumej, co skrývá mlha, a vystřídej postavy podle toho, čí schopnosti zrovna potřebuješ."},{"type":"text","text":"Na stránce kampaně Svět 717 najdeš po přihlášení tlačítko Hrát Hru 717."},{"type":"link","url":"/kampane/svet-717/","label":"Otevřít kampaň Svět 717"}]}'::jsonb);
