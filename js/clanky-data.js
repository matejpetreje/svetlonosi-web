export const mediaBucket = 'clanky-media';
export const powerpointMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const maxMediaSize = 20 * 1024 * 1024;
export const fields = 'id,slug,status,published_on,content,media_paths,edit_version,updated_at';

export function editorialClient(anonymous = false) {
  const config = window.SVETLONOSI_CONFIG;
  return window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, anonymous ? {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'svetlonosi-clanky-public' },
  } : undefined);
}

export function postFromRow(row) {
  return { ...row.content, slug: row.slug, publishedAt: row.published_on };
}

export function pragueToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date());
}

export async function loadPosts(db, publicOnly = false) {
  const rows = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    let request = db.from('clanky_posts').select(fields);
    if (publicOnly) request = request.eq('status', 'published').lte('published_on', pragueToday());
    const { data, error } = await request.order(publicOnly ? 'published_on' : 'updated_at', { ascending: false })
      .order('id').range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export async function downloadAttachment(db, path) {
  const { data, error } = await db.storage.from(mediaBucket).download(path);
  if (error) throw error;
  return data;
}
