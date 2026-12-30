function videoFrom(url) {
  if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password) return null;
  if (!['www.bilibili.com', 'bilibili.com', 'm.bilibili.com'].includes(url.hostname)) return null;
  const match = url.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10}|av[1-9]\d{0,15})\/?$/);
  if (!match) return null;
  const key = match[1];
  const part = Number(url.searchParams.get('p')) || 1;
  const page = Number.isInteger(part) && part > 0 && part <= 999 ? part : 1;
  return { key, page, url: 'https://www.bilibili.com/video/' + key + (page > 1 ? '?p=' + page : '') };
}

export async function parseBilibili(input) {
  const matcher = String(input ?? '').slice(0, 1200).match(/https?:\/\/[^\s<>"，。！？]+/i);
  const entered = matcher?.[0] ?? String(input ?? '').trim();
  const url = new URL(entered.startsWith('http') ? entered : 'https://www.bilibili.com/video/' + entered);
  if (url.protocol === 'https:' && url.host === 'b23.tv' && !url.username && !url.password) {
    const response = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5000) });
    const destination = response.headers.get('location');
    return destination ? videoFrom(new URL(destination)) : null;
  }
  return videoFrom(url);
}
