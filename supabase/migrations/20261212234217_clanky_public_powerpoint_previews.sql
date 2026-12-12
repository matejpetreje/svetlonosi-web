create or replace function public.clanky_update_post()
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
      union all
      select slide #>> '{}' from jsonb_array_elements(new.content->'blocks') as items(item)
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(item->'slides') = 'array' then item->'slides' else '[]'::jsonb end
      ) as previews(slide)
      where item->>'type' = 'presentation' and jsonb_typeof(slide) = 'string'
    ) as files
    where file_path is not null and file_path <> ''
  );

  return new;
end;
$$;

alter policy "Clanky published attachments" on storage.objects
using (bucket_id = 'clanky-media' and storage.extension(name) <> 'pptx' and exists (
  select 1 from public.clanky_posts as post
  where post.status = 'published'
    and post.published_on <= ((now() at time zone 'Europe/Prague')::date)
    and post.media_paths @> array[storage.objects.name]
));

create policy "Clanky signed-in PowerPoint downloads" on storage.objects
for select to authenticated
using (
  bucket_id = 'clanky-media' and storage.extension(name) = 'pptx'
  and (select auth.uid()) is not null
  and not coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false)
  and exists (
    select 1 from public.clanky_posts as post
    where post.status = 'published'
      and post.published_on <= ((now() at time zone 'Europe/Prague')::date)
      and post.media_paths @> array[storage.objects.name]
  )
);
