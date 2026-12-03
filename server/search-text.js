const equivalents = [
  [/crew[ -]?necks?/gu, 'crewneck'],
  [/button[ -]?(?:up|down)s?/gu, 'buttonup'],
  [/low[ -]?tops?/gu, 'lowtop'],
  [/(?:loose|relaxed)(?:[ -]fit)?/gu, 'relaxed'],
  [/straight[ -]legs?/gu, 'straight'],
  [/t[ -]?shirts?/gu, 'tshirt'],
  [/कॉटन|सूती|suti/gu, 'cotton'],
  [/कैनवस|कैनवास/gu, 'canvas']
];

function terms(text) {
  let normalized = text.normalize('NFKC').toLowerCase();
  for (const [pattern, replacement] of equivalents) {
    normalized = normalized.replace(pattern, replacement);
  }
  const words = normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return [...new Set(words.map((word) => word.replace(/(?<=[a-z]{3})(?:ies|s)$/u, (suffix) => suffix === 'ies' ? 'y' : '')))];
}

function oneEdit(term, candidate) {
  if (!/^[a-z]{4,32}$/u.test(term) || !/^[a-z]{3,33}$/u.test(candidate)) return false;
  if (Math.abs(term.length - candidate.length) > 1) return false;
  let index = 0;
  while (index < term.length && term[index] === candidate[index]) index++;
  if (term.length === candidate.length) {
    return term.slice(index + 1) === candidate.slice(index + 1) ||
      (term[index] === candidate[index + 1] && term[index + 1] === candidate[index] && term.slice(index + 2) === candidate.slice(index + 2));
  }
  const [shorter, longer] = term.length < candidate.length ? [term, candidate] : [candidate, term];
  return shorter.slice(index) === longer.slice(index + 1);
}

export function matchCatalogText(query, productText, { allowTypos = false } = {}) {
  const keywords = terms(query);
  const productTerms = terms(productText);
  let typos = 0;
  for (const keyword of keywords) {
    if (productTerms.some((word) => word === keyword || (keyword.length >= 3 && word.startsWith(keyword)))) continue;
    if (!allowTypos || typos === 1 || !productTerms.some((word) => oneEdit(keyword, word))) return false;
    typos++;
  }
  return keywords.length > 0;
}
