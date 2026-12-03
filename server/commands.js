import { audiences, categories, colors, fits, materials, sizes } from './catalog.js';

const categoryWords = {
  jackets: /jackets?|जैकेट(?:्स)?|जैकेटें/u,
  hoodies: /hoodies?|hoody|hooded sweatshirts?|sweatshirts?|ह[ुू]ड[ीि](?:ज़|ज)?|स्वेटशर्ट/u,
  bags: /totes?|bags?|टोट|टोटे|बैग(?:्स)?/u,
  tees: /t(?:ee)?[ -]?shirts?|tees?|टी[ -]?श(?:्व)?र्ट(?:्स)?/u,
  shirts: /overshirts?|shirts?|शर्ट(?:्स)?/u,
  kurtas: /(?:[kc]urth?|quart)[aei]s?|[कख]ुर(?:्त|त|्ट)(?:ा|े|ी|ों|ियाँ|ियां|ियों)/u,
  jeans: /jeans?|जीन[सज़]|जीन्स/u,
  sneakers: /sneakers?|shoes?|trainers?|joot[aei]|jut[aei]|स्नीकर(?:्स)?|जूते|जूता|शूज़/u
};

const colorWords = {
  green: /green|sage|olive|har[aei]|हरा|हरी|हरे|ग्रीन|सेज|ऑलिव/u,
  black: /black|charcoal|kaal[aei]|kal[aei]|काल[ाीे]|ब्लैक/u,
  blue: /blue|indigo|navy|neel[aei]|nil[aei]|नील[ाीे]|नील|ब्ल[ुू]ग?|इंडिगो|नेवी/u,
  beige: /beige|baige|bage|bayge|sand|बेज|बेज़|सैंड/u,
  white: /white|ivory|cream|saf[eé]d|सफेद|सफ़ेद|व्हाइट|क्रीम|आइवरी/u,
  grey: /gr[ae]y|ग्रे|स्लेटी/u,
  pink: /pink|rose|gulabi|gulaabi|गुलाबी|पिंक/u
};

const audienceWords = {
  men: /mens?|man|males?|gents?|gentswear|menswear|mard(?:on)?|purush|aadmi|मर्द(?:ों)?|पुरुष(?:ों)?|आदमी|आदमियों|मेंस|जेंट्स/u,
  women: /womens?|woman|females?|lady|ladies|womenswear|mahila(?:on)?|aurat(?:on)?|महिला(?:एं|एँ|ओं)?|औरत(?:ों)?|विमेन|लेडीज़|लेडीज/u,
  unisex: /uni[ -]?sex|gender[ -]neutral|यूनिसेक्स|यूनिसैक्स/u,
  '': /all genders|everyone|everybody|sabke liye|सबके लिए|सभी के लिए/u
};
const kidsWords = /kids?|child(?:ren)?|boys?|girls?|toddlers?|बच्च(?:ा|े|ों)|लड़के|लड़कियाँ|लड़कियों/u;
const materialWords = {
  cotton: /cotton|quatton|suti|sooti|कॉटन|सूती/u,
  denim: /denim|डेनिम/u,
  canvas: /canvas|कैनवस|कैनवास/u,
  mesh: /mesh|मेश/u
};
const fitWords = {
  oversized: /over[ -]?siz(?:e|ed)(?:[ -]fit)?|ओवरसाइज़(?:्ड)?|ओवरसाइज(?:्ड)?/u,
  relaxed: /relaxed(?:[ -]fit)?|loose(?:[ -]fit(?:ting)?)?|ढील[ाीे]|लूज़(?: फिट)?|लूज(?: फिट)?/u,
  straight: /straight(?:[ -](?:cut|leg|fit))?|स्ट्रेट(?: फिट| कट)?/u
};
const variantPhrases = /(?:change|set|switch)(?: (?:it|(?:the )?(?:colou?r|size)))? to|show it|select|choose|pick|this one|it/u;

const sizesByVoice = {
  XS: /extra small|x small|xs|एक्स्ट्रा स्मॉल|एक्स एस/u,
  S: /small|s|स्मॉल|एस/u,
  M: /medium|m|मीडियम|मिडियम|मेडियम|मध्यम|एम/u,
  L: /large|l|लार्ज|एल/u,
  XL: /extra large|x large|xl|एक्स्ट्रा लार्ज|एक्स एल/u,
  XXL: /double extra large|double xl|xxl|एक्स एक्स एल/u
};

const boundary = '[^\\p{L}\\p{M}\\p{N}]';
const bounded = (pattern) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${pattern.source})(?=${boundary}|$)`, 'gu');
const words = (pattern, text) => text.match(bounded(pattern))?.[0] ?? '';
const sizeContext = /size|sizes|waist|number|साँ?[इई](?:ज़|ज|स)|आकार|कमर|नंबर/u;
const stops = /show me|show|find me|find|look for|search for|i want|can you|please|hey|only|just|also|filter|sort|make it|the|a|an|in|for|and|with|my|me|colour|color|dicao|dikh[a-z]*|chahiye|wala|wali|wale|sirf|bas|mein|mai|mujhe|tak|se|product[s]?|दिखा दो|दिखाओ|दिखाइए|दिखाएं|दिखाएँ|दिखाँ|दिखा|मु[झज]े|भाई|चाहिए|वाला|वाली|वाले|सिर्फ|के|में|का|की|लिए|रंग|और/u;
const scopeWords = /all(?: of(?: the)?)?|every|any|sabhi|sab|saare|sare|सभी|सब|सार[ेी]/u;
const browsingWords = /do you have|you have|are available|in stock|available|browse|list|view|items?|options?|ke liy[ea]|उपलब्ध/u;
const catalogResetRequests = [
  /^(?:clear (?:all(?: filters)?|filters|search)|reset (?:filters|search)|remove (?:all )?filters|फ़िल्टर हटाओ|फिल्टर हटाओ)$/u,
  /^(?:(?:show(?: me)?|view|list|browse) )?(?:all(?: (?:of the |the |available )?(?:products|items))?|everything|(?:the )?(?:catalog|collection))$/u,
  /^(?:(?:sab(?:hi)?|saare|sare) dikhao|(?:सब|सभी|सारे)(?: (?:प्रोडक्ट|उत्पाद))? (?:दिखाओ|दिखाइए))$/u
];

function removeSearchFiller(text) {
  return text.replace(bounded(browsingWords), ' ').replace(bounded(scopeWords), ' ').replace(bounded(stops), ' ');
}

const amountPattern = /(?:\d+(?:\.\d+)?\s*k\b|\d+(?:[ ,]\d{2,3})*(?:\.\d{1,2})?)/u;
const numberWords = new Map(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, pandrah: 15, bees: 20, pachas: 50, pachis: 25,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9,
  'दस': 10, 'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'पन्द्रह': 15, 'पन्दरह': 15, 'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50
}));
const scales = new Map(Object.entries({ hundred: 100, sau: 100, 'सौ': 100, thousand: 1000, hazaar: 1000, hazar: 1000, 'हजार': 1000, 'हज़ार': 1000, lakh: 100000, 'लाख': 100000 }));
const numberTerms = [...numberWords.keys(), ...scales.keys(), 'and', 'aur', 'और', 'dedh', 'डेढ़', 'डेढ़', 'dhai', 'ढाई'];
const spokenValue = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${numberTerms.join('|')})(?:[ -]+(?:${numberTerms.join('|')}))*(?=${boundary}|$)`, 'gu');

function expandNumber(phrase) {
  const terms = phrase.split(/[ -]+/u);
  if (!terms.some((term) => numberWords.has(term) || scales.has(term))) return phrase;
  let total = 0;
  let group = 0;
  for (const term of terms) {
    if (numberWords.has(term)) group += numberWords.get(term);
    if (['dedh', 'डेढ़', 'डेढ़'].includes(term)) group += 1.5;
    if (['dhai', 'ढाई'].includes(term)) group += 2.5;
    if (scales.get(term) === 100) group = (group || 1) * 100;
    if (scales.get(term) > 100) {
      total += (group || 1) * scales.get(term);
      group = 0;
    }
  }
  return String(total + group);
}

function normalizeNumbers(text) {
  return text.replace(spokenValue, (phrase, start) => {
    const prefix = text.slice(0, start);
    if (/\bbetween\s+$/u.test(prefix)) {
      const bounds = phrase.split(' and ');
      if (bounds.length === 2) return bounds.map(expandNumber).join(' and ');
    }
    const betweenMixedAmounts = /\bbetween\s+[₹\d]/u.test(prefix) || /\bbetween\s+$/u.test(prefix);
    if (betweenMixedAmounts) {
      const leading = phrase.match(/^and /u)?.[0] ?? '';
      const trailing = phrase.match(/ and$/u)?.[0] ?? '';
      return leading + expandNumber(phrase) + trailing;
    }
    return expandNumber(phrase);
  });
}

const upper = /no more than|less than|at most|below|under|up to|upto|max(?:imum)?|budget(?: of)?|within|ke andar|se kam|ke niche|ke neeche|के अंदर|के अन्दर|के भीतर|से कम|के नीचे|अधिकतम|तक/u;
const lower = /at least|more than|above|over|min(?:imum)?|se zyada|se jyada|से ज़्यादा|से ज्यादा|से अधिक|से ऊपर|न्यूनतम/u;
const unit = /(?:₹|rs\.?|inr|rupees?|rupaye|rupay|रुप[एये]|रुपये)/u;
const unitAfter = /(?:₹|rs\b\.?|inr\b|rupees?\b|rupaye\b|rupay\b|रुप[एये]|रुपये)/u;
const quotedAmount = `(?:${unit.source}\\s*)?(${amountPattern.source})(?:\\s*${unitAfter.source})?`;
const plainBudget = new RegExp(`(?:₹|\\brs\\.?|\\binr\\b)\\s*(${amountPattern.source})|(?<![\\d.,])(${amountPattern.source})\\s*${bounded(unitAfter).source}`, 'u');
const priceRanges = [
  new RegExp(`\\bbetween\\s+${quotedAmount}\\s+and\\s+${quotedAmount}(?!\\d|[.,]\\d)`, 'u'),
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}.,])(?:from\\s+)?${quotedAmount}\\s*(?:-|\\bto\\b|\\bse\\b|से)\\s*${quotedAmount}(?!\\d)(?:\\s*(?:tak|तक))?`, 'u')
];

function rupees(amount) {
  const raw = amount.replace(/[ ,]/g, '');
  return raw.endsWith('k') ? Number(raw.slice(0, -1)) * 1000 : Number(raw);
}

function priceRange(text) {
  for (const pattern of priceRanges) {
    const match = text.match(pattern);
    if (!match) continue;
    const min = rupees(match[1]);
    const max = rupees(match[2]);
    if (Math.max(min, max) < 100 && !unit.test(match[0])) continue;
    return { segment: match[0], min, max };
  }
  return null;
}

function priceLimit(text, modifier) {
  const bound = bounded(modifier).source;
  const before = text.match(new RegExp(`${bound}\\s*(?:[:=]\\s*)?${quotedAmount}`, 'u'));
  const after = text.match(new RegExp(`(?<![\\d.,])${quotedAmount}\\s*${bound}`, 'u'));
  const match = before ?? after;
  if (!match) return null;
  return { segment: match[0], value: rupees(match[1]) };
}

export function cleanFilters(source = {}) {
  const validFilter = (entry, values) => typeof entry === 'string' && values.includes(entry) ? entry : '';
  const price = (entry) => {
    if (typeof entry !== 'number' && typeof entry !== 'string') return null;
    if (typeof entry === 'string' && !entry.trim()) return null;
    const numeric = Number(entry);
    return Number.isFinite(numeric) && numeric >= 0 && numeric <= 10_000_000 ? numeric : null;
  };
  const availableColors = Object.keys(colors);
  const colorOptions = typeof source.colorOptions === 'string'
    ? [...new Set(source.colorOptions.split(',').filter((color) => availableColors.includes(color)))].join(',')
    : '';
  return {
    q: typeof source.q === 'string' ? source.q.trim().slice(0, 150) : '',
    category: validFilter(source.category, Object.keys(categories)),
    audience: validFilter(source.audience, Object.keys(audiences)),
    material: validFilter(source.material, Object.keys(materials)),
    fit: validFilter(source.fit, Object.keys(fits)),
    color: colorOptions ? '' : validFilter(source.color, availableColors),
    colorOptions,
    size: validFilter(source.size, sizes),
    minPrice: price(source.minPrice),
    maxPrice: price(source.maxPrice),
    sort: validFilter(source.sort, ['price-asc', 'price-desc', 'featured']) || 'featured'
  };
}

function colorSelection(text) {
  const matches = Object.entries(colorWords).flatMap(([color, pattern]) =>
    [...text.matchAll(bounded(pattern))].map((match) => ({ color, term: match[0], start: match.index }))
  ).sort((left, right) => left.start - right.start);
  const [first] = matches;
  if (!first) return null;
  const choices = [...new Set(matches.map(({ color }) => color))];
  const isList = choices.length > 1 && matches.slice(1).every(({ start }, index) => {
    const previous = matches[index];
    return /^(?:,\s*(?:or|या|ya)?|or|या|ya)$/u.test(text.slice(previous.start + previous.term.length, start).trim());
  });
  if (isList) {
    const last = matches.at(-1);
    return { text: `${text.slice(0, first.start)} ${text.slice(last.start + last.term.length)}`, color: '', colorOptions: choices.join(',') };
  }
  return { text: text.replace(bounded(colorWords[first.color]), ' '), color: first.color, colorOptions: '' };
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[०-९]/gu, (digit) => String(digit.codePointAt(0) - 0x966))
    .replace(/[’']/gu, '').replace(/[–—]/gu, '-').replace(/\s+/gu, ' ').trim();
}

export function parseCommand(transcript, previous = {}, activeCategory = '') {
  const original = normalize(transcript);
  const resetText = original.replace(/[,!.?।]+/gu, ' ').replace(bounded(/please/u), ' ').replace(/\s+/gu, ' ').trim();
  if (catalogResetRequests.some((pattern) => pattern.test(resetText))) {
    return { action: 'search', filters: cleanFilters() };
  }
  if (words(/open (?:my |the )?(?:cart|bag)|show (?:me |my |the )*cart|show (?:me )?(?:my|the) bag|view (?:my |the )?(?:cart|bag)|cart dikhao|कार्ट दिखाओ/u, original) || /^show bag[.!?]?$/u.test(original)) {
    return { action: 'cart' };
  }
  if (words(/add(?: this| it| item| to (?:my |the )?(?:cart|bag))|add (?:this|it) to (?:cart|bag)|isko add karo|cart (?:me|mein) (?:add karo|dalo)|इसे जोड़ो|इसे कार्ट में डालो|कार्ट में डालो|कार्ट में ऐड करो/u, original)) {
    return { action: 'add' };
  }

  let text = normalizeNumbers(original.replace(bounded(browsingWords), ' '));
  if (activeCategory) text = text.replace(bounded(variantPhrases), ' ');
  const found = {};
  if (words(kidsWords, original)) {
    return { action: 'clarify', message: 'The catalog has men’s, women’s, and unisex items. Children’s sizes are unavailable.' };
  }
  const requestedAudiences = Object.entries(audienceWords).filter(([, pattern]) => words(pattern, text));
  if (requestedAudiences.length) {
    const selection = requestedAudiences.find(([audience]) => audience === 'unisex');
    found.audience = selection?.[0] ?? (requestedAudiences.length === 1 ? requestedAudiences[0][0] : '');
    for (const [, pattern] of requestedAudiences) text = text.replace(bounded(pattern), ' ');
    if (requestedAudiences.length > 1) text = text.replace(bounded(/both|or|ya|दोनों|या/u), ' ');
  }
  for (const [key, pattern] of Object.entries(categoryWords)) {
    const match = words(pattern, text);
    if (!match) continue;
    found.category = key;
    text = text.replace(bounded(pattern), ' ');
    break;
  }
  for (const [field, vocabulary] of [['material', materialWords], ['fit', fitWords]]) {
    const entry = Object.entries(vocabulary).find(([, pattern]) => words(pattern, text));
    if (entry) {
      found[field] = entry[0];
      text = text.replace(bounded(entry[1]), ' ');
    }
  }
  const selection = colorSelection(text);
  if (selection) {
    found.color = selection.color;
    found.colorOptions = selection.colorOptions;
    text = selection.text;
  }
  const range = priceRange(text);
  if (range) {
    found.minPrice = range.min;
    found.maxPrice = range.max;
    text = text.replace(range.segment, ' ');
  }
  for (const [key, modifier] of [['maxPrice', upper], ['minPrice', lower]]) {
    const result = priceLimit(text, modifier);
    if (!result) continue;
    const compare = key === 'maxPrice' ? Math.min : Math.max;
    found[key] = compare(found[key] ?? result.value, result.value);
    text = text.replace(result.segment, ' ');
  }
  const budget = text.match(plainBudget);
  if (budget && found.minPrice === undefined && found.maxPrice === undefined) {
    found.maxPrice = rupees(budget[1] ?? budget[2]);
    text = text.replace(budget[0], ' ');
  }
  const sortLow = /cheapest(?: first)?|lowest price(?: first)?|(?:price )?low to high|price ascending|sort by price|sast[ae]|सबसे सस्त[ाे]|कम कीमत/u;
  const sortHigh = /most expensive(?: first)?|highest price(?: first)?|(?:price )?high to low|price descending|महंग[ाे]|महँग[ाे]|सबसे महंग[ाे]/u;
  if (words(sortLow, text)) {
    found.sort = 'price-asc';
    text = text.replace(bounded(sortLow), ' ');
  } else if (words(sortHigh, text)) {
    found.sort = 'price-desc';
    text = text.replace(bounded(sortHigh), ' ');
  }

  const category = found.category || activeCategory || previous.category;
  const endOfSize = '(?![\\p{L}\\p{M}\\p{N}]|\\.\\d)';
  const requestedShoe = text.match(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:u\\.?k\\.?|यू\\s*के)\\s*(?:(?:${sizeContext.source})\\s*)?(\\d{1,2}(?:\\.\\d)?)${endOfSize}`, 'u'));
  const waistCode = words(/w[ -]?\d{2}/u, text);
  const oneSize = words(/1[ -]size|free size|वन साइज़|वन साइज/u, text);
  const numericSize = text.match(new RegExp(`(?:${bounded(sizeContext).source}\\s*(\\d{1,2})${endOfSize}|(?<![\\d.])(\\d{1,2})\\s*${bounded(sizeContext).source})`, 'u'));
  const bareSize = removeSearchFiller(text).trim().match(/^\d{1,2}$/u);
  const sizeNumber = numericSize?.[1] ?? numericSize?.[2] ?? bareSize?.[0];
  if (oneSize) {
    found.size = 'One size';
    text = text.replace(oneSize, ' ');
  } else if (requestedShoe) {
    found.size = `UK ${requestedShoe[1]}`;
    text = text.replace(requestedShoe[0], ' ');
  } else if (waistCode) {
    found.size = waistCode.slice(-2);
    text = text.replace(waistCode, ' ');
  } else if (sizeNumber && (category === 'sneakers' || category === 'jeans' || numericSize)) {
    found.size = category === 'sneakers' || Number(sizeNumber) <= 12 ? `UK ${sizeNumber}` : sizeNumber;
    text = text.replace(numericSize?.[0] ?? bareSize[0], ' ');
  } else {
    for (const key of ['XXL', 'XL', 'XS', 'M', 'S', 'L']) {
      const match = words(sizesByVoice[key], text);
      if (!match) continue;
      const hasContext = words(sizeContext, text) || text.trim() === match || /^(?:in |only |sirf |सिर्फ )/u.test(text.trim());
      if (['s', 'm', 'l', 'medium', 'small', 'large'].includes(match) && !hasContext && !found.category && !selection && !found.audience && !activeCategory) continue;
      found.size = key;
      text = text.replace(bounded(sizesByVoice[key]), ' ');
      break;
    }
  }
  if (found.size && !sizes.includes(found.size)) return { action: 'clarify', message: 'That size is outside our catalog. Try XS–XXL, waist 28–38, or UK 5–12.' };

  const q = removeSearchFiller(text).replace(bounded(sizeContext), ' ').replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').replace(/\s+/gu, ' ').trim();
  if (q) found.q = q;
  if (activeCategory && (found.color || found.colorOptions || found.size) &&
      Object.keys(found).every((key) => ['color', 'colorOptions', 'size', 'q'].includes(key))) {
    if (q || found.colorOptions) {
      return { action: 'clarify', message: 'Say one available color or size for this item, like “beige, size M.”' };
    }
    return { action: 'variant', color: found.color ?? '', size: found.size ?? '' };
  }
  if (!Object.keys(found).length) return { action: 'clarify', message: 'Try a product, color or size, like “blue kurtas in medium.”' };
  if (found.minPrice !== undefined && found.maxPrice !== undefined && found.minPrice > found.maxPrice) {
    return { action: 'clarify', message: 'The minimum price is above the maximum. Try a different price range.' };
  }
  const categoryBrowse = found.category && words(scopeWords, original);
  const refine = !categoryBrowse && (words(/only|just|also|filter|make it|sirf|bas|सिर्फ|बस/u, original) || (!found.category && !found.q));
  const filters = cleanFilters({ ...(refine ? previous : {}), ...found });
  if (filters.minPrice !== null && filters.maxPrice !== null && filters.minPrice > filters.maxPrice) {
    return { action: 'clarify', message: 'That price conflicts with your current filters. Clear a price filter first.' };
  }
  return { action: 'search', filters };
}
