// Filtragem da lista iptv-org. Funciona no browser (app) e em Node (testes).
(function (root) {
  const CATEGORIES = ['general']; // acrescenta 'news', 'kids', ... se quiseres

  function hasLabel(s, label) {
    return (s.labels || []).some((l) => String(l).toLowerCase() === label.toLowerCase());
  }
  function qualityValue(q) {
    const n = parseInt(String(q || '').replace(/\D/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  function buildChannels(channelsJson, streamsJson) {
    const infos = new Map();
    for (const c of channelsJson) {
      if (!c || !c.id || !c.name || !c.country) continue;
      if (c.is_nsfw || c.closed) continue;
      if (!(c.categories || []).some((cat) => CATEGORIES.includes(cat))) continue;
      infos.set(c.id, { id: c.id, name: c.name, country: c.country, website: c.website || null });
    }

    const byChannel = new Map();
    for (const s of streamsJson) {
      if (!s || !s.channel || !s.url || !infos.has(s.channel)) continue;
      const list = byChannel.get(s.channel) || [];
      if (list.some((x) => x.url === s.url)) continue;
      list.push({
        url: s.url,
        quality: s.quality || null,
        referrer: s.referrer || null,
        userAgent: s.user_agent || null,
        geo: hasLabel(s, 'Geo-blocked'),
        not247: hasLabel(s, 'Not 24/7'),
      });
      byChannel.set(s.channel, list);
    }

    const out = [];
    for (const [id, streams] of byChannel) {
      streams.sort(
        (a, b) => a.geo - b.geo || a.not247 - b.not247 || qualityValue(b.quality) - qualityValue(a.quality)
      );
      out.push({ ...infos.get(id), streams });
    }
    return out;
  }

  const api = { buildChannels, qualityValue, CATEGORIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TVData = api;
})(this);
