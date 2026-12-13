export function articleLayout(post, editor = false) {
  const hasCover = Boolean(post.cover?.src || post.cover?.media);
  const allowed = new Set(['intro']);
  if (hasCover || editor) allowed.add('cover');
  (post.blocks || []).forEach((_, index) => allowed.add(index));

  if (!Array.isArray(post.layout)) return Array.from(allowed, key => [[key]]);

  const rows = post.layout.filter(Array.isArray).map(row =>
    row.filter(Array.isArray).map(column =>
      column.filter(key => allowed.delete(key))
    ).filter(column => column.length)
  ).filter(row => row.length);
  if (allowed.delete('intro')) rows.unshift([['intro']]);
  for (const key of allowed) rows.push([[key]]);
  return rows;
}

export function withStandaloneMediaText(post) {
  const blocks = [...(post.blocks || [])];
  const companions = new Map();
  blocks.forEach((block, index) => {
    if (!['image', 'instagram'].includes(block.type) || !block.sideText?.trim()) return;
    const { sideText, ...media } = block;
    blocks[index] = media;
    companions.set(index, blocks.length);
    blocks.push({ type: 'text', text: sideText });
  });
  if (!companions.size) return post;

  const layout = articleLayout(post, true).map(row => row.map(column =>
    column.flatMap(key => companions.has(key) ? [key, companions.get(key)] : [key])
  ));
  return { ...post, blocks, layout };
}
