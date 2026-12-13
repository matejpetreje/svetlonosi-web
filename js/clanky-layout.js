export function articleLayout(post, editor = false) {
  const blocks = post.blocks || [];
  const hasCover = Boolean(post.cover?.src || post.cover?.media);
  const allowed = new Set(['intro', ...blocks.map((_, index) => index)]);
  if (hasCover || editor) allowed.add('cover');

  if (Array.isArray(post.layout)) {
    const rows = post.layout.filter(Array.isArray).map(row =>
      row.filter(Array.isArray).map(column =>
        column.filter(key => allowed.delete(key))
      ).filter(column => column.length)
    ).filter(row => row.length);
    if (allowed.delete('intro')) rows.unshift([['intro']]);
    for (const key of allowed) rows.push([[key]]);
    return rows;
  }

  let offset = 0;
  const rows = [];
  if (hasCover) {
    const left = ['intro'];
    const right = ['cover'];
    while (['text', 'heading'].includes(blocks[offset]?.type)) left.push(offset++);
    let next = offset;
    while (blocks[next]?.type === 'link') next++;
    if (blocks[next]?.type === 'instagram') {
      while (offset < next) left.push(offset++);
      while (blocks[offset]?.type === 'instagram') right.push(offset++);
    }
    rows.push([left, right]);
  } else {
    rows.push([['intro']]);
    if (editor) rows.push([['cover']]);
  }

  for (; offset < blocks.length; offset++) rows.push([[offset]]);
  return rows;
}
