// ADM-23: the published landing text from GET /api/landing-content, block by block. A block that is missing keeps its
// built-in text, so a failed or empty answer changes nothing. The values are printed as React text (escaped), never as HTML.
export const pick = (cms, key, fallback) => typeof cms?.[key] === 'string' && cms[key].trim() ? cms[key] : fallback;
export const pickFaqs = (cms, fallback) => {
  const list = Array.isArray(cms?.faqs) ? cms.faqs.filter(f => typeof f?.q === 'string' && typeof f?.a === 'string' && f.q && f.a).map(f => [f.q, f.a]) : [];
  return list.length ? {items: list, published: true} : {items: fallback, published: false};
};
