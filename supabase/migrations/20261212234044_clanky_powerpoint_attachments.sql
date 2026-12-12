update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
where id = 'clanky-media'
and not ('application/vnd.openxmlformats-officedocument.presentationml.presentation' = any (allowed_mime_types));

alter policy "Clanky editors upload attachments" on storage.objects
with check (
  bucket_id = 'clanky-media' and (select public.clanky_can_edit())
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|webp|gif|html|pptx)$'
);
