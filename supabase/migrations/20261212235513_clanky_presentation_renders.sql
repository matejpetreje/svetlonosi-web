create table public.clanky_presentation_renders (
  post_id uuid not null references public.clanky_posts(id) on delete cascade,
  presentation_path text not null check (presentation_path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.]pptx$'),
  slide_number integer not null check (slide_number > 0),
  webp bytea not null check (octet_length(webp) between 12 and 1048576),
  primary key (presentation_path, slide_number)
);

create index clanky_presentation_renders_post_idx on public.clanky_presentation_renders (post_id);
alter table public.clanky_presentation_renders enable row level security;
revoke all on public.clanky_presentation_renders from public, anon, authenticated;
grant select on public.clanky_presentation_renders to anon, authenticated;
create policy "Clanky preview images follow post visibility"
on public.clanky_presentation_renders for select to anon, authenticated using (exists (
  select 1 from public.clanky_posts post
  where post.id = clanky_presentation_renders.post_id
    and post.status = 'published'
    and post.published_on <= ((now() at time zone 'Europe/Prague')::date)
    and post.media_paths @> array[clanky_presentation_renders.presentation_path]
));

create policy "Clanky editors can preview repaired slides"
on public.clanky_presentation_renders for select to authenticated using (
  (select public.clanky_can_edit())
  and exists (
    select 1 from public.clanky_posts post
    where post.id = clanky_presentation_renders.post_id
      and post.media_paths @> array[clanky_presentation_renders.presentation_path]
  )
);
