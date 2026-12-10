const types = new Set(['idiom', 'grammar']);
const outcomes = new Set(['correct', 'wrong', 'skip', 'timeout']);
export const defaults = { type: 'all', from: '', to: '', units: [], count: '20', order: 'random',
  mode: 'all', timer: 0, auto: 500 };

export function validateBook(data) {
  if (!Array.isArray(data?.items) || !Array.isArray(data?.units) || !data.items.length) {
    throw new Error('items と units を含む教材JSONを選んでください。');
  }
  const unitIds = new Set();
  const units = data.units.map(unit => {
    if (!unit || !Number.isSafeInteger(unit.unit) || unit.unit < 1 || unitIds.has(unit.unit) ||
        typeof unit.title !== 'string') throw new Error('Unit情報に誤りがあります。');
    unitIds.add(unit.unit);
    return {unit: unit.unit, title: unit.title, pages: typeof unit.pages === 'string' ? unit.pages : ''};
  });
  const ids = new Set();
  const items = data.items.map((item, index) => {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
        !types.has(item.type) || !unitIds.has(item.unit) ||
        !Number.isSafeInteger(item.number) || item.number < 1 ||
        typeof item.english !== 'string' || !item.english.trim() ||
        typeof item.japanese !== 'string' || !item.japanese.trim()) {
      throw new Error(`教材の ${index + 1} 件目に欠損または重複があります。`);
    }
    ids.add(item.id);
    const {id, type, unit, number, english, japanese} = item;
    const details = Object.fromEntries(['tag','example_en','example_ja','note','reference']
      .map(key => [key, typeof item[key] === 'string' ? item[key] : '']));
    return {id, type, unit, number, english, japanese, ...details};
  });
  if (new Set(items.map(item => normalize(item.japanese))).size < 4) {
    throw new Error('4択には異なる日本語訳が4種類以上必要です。');
  }
  return {items, units};
}

export async function bookId(book) {
  const bytes = new TextEncoder().encode(JSON.stringify(book.items.map(
    ({id, english, japanese}) => [id, english, japanese]).sort(([a], [b]) => a.localeCompare(b))));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('');
}

export function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}…ー]/gu,'');
}

function glosses(text) {
  return text.split(/[；;／/]/u).map(part => normalize(part.replace(/〔[^〕]*〕|（[^）]*）|\([^)]*\)/g,''))).filter(Boolean);
}

function overlaps(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && short.length / long.length >= .55 && long.includes(short);
}

function related(a, b) {
  if (a.full === b.full || a.gloss.some(one => b.gloss.some(two => overlaps(one, two)))) return true;
  return a.aliases.includes(b.english) || b.aliases.includes(a.english);
}

function shape(text) {
  const labels = [];
  if (/A.*B/.test(text)) labels.push('two');
  if (/^[～〜…]を/u.test(text)) labels.push('object');
  if (/^[～〜…](に|と|から|で)/u.test(text)) labels.push('target');
  if (/[するるうくすつぬぶむぐ]$/u.test(text)) labels.push('verb');
  if (/[いな]$/u.test(text)) labels.push('adjective');
  if (/[こと]$/u.test(text) || /ことが|ことを/u.test(text)) labels.push('clause');
  if (/^(とき|時々|ときどき|たまに|突然|いずれ|いつも)/u.test(text)) labels.push('adverb');
  return labels;
}

// Additional meanings and confusable pairs that surface in this book.
// These IDs only apply when both English headwords match the named pair.
const ambiguous = [
  [/^get in contact with\b/i, /^get in touch with\b/i],
  [/^carry on\b/i, /^go on\b/i],
  [/^mistake A for B$/i, /^take A for B$/i],
  [/^hold on to\b/i, /^hang on to\b/i]
];

export function prepareBook(book) {
  const rows = book.items.map(item => ({item, full: normalize(item.japanese), gloss: glosses(item.japanese),
    english: normalize(item.english), labels: shape(item.japanese),
    aliases: [...item.note.matchAll(/(?:≒|≈|＝|(?<![<>])=)\s*(.+?)(?=\s*[/／\n]|$)/g)]
      .map(match => normalize(match[1].replace(/\*+/g,'')))}));
  return { ...book, byId: new Map(book.items.map(item => [item.id,item])),
    rows, indexed: new Map(rows.map(row => [row.item.id,row])) };
}

export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const fallbackOptions = [
  '清算が済むまで取引を保留する', '見送りの挨拶を交わす', '信号が切り替わるまで立ち止まる',
  '次の候補日を伝える', '引き渡し場所を指定する', '荷物の受け取りを代行する',
  '約束した支払いを延期する', '説明資料を書き直す', '見積もりの金額を修正する'
];

export function makeChoices(book, item, random = Math.random) {
  const answer = book.indexed.get(item.id);
  const candidates = [];
  for (const row of book.rows) {
    if (row === answer || related(answer, row) ||
        ambiguous.some(([a, b]) => (a.test(row.item.english) && b.test(item.english)) ||
          (b.test(row.item.english) && a.test(item.english)))) continue;
    const score = (row.item.type === item.type ? 3 : 0) +
      row.labels.filter(label => answer.labels.includes(label)).length * 2 +
      Math.max(0, 3 - Math.abs(row.item.japanese.length - item.japanese.length) * .21) +
      (row.item.unit === item.unit ? .3 : 0) + random() * 3;
    candidates.push({row, score});
  }
  candidates.sort((a,b) => b.score - a.score);
  const choices = [answer];
  for (const {row} of candidates) {
    if (!choices.some(choice => related(choice,row))) choices.push(row);
    if (choices.length === 4) break;
  }
  const options = choices.map(row => ({id: row.item.id, text: row.item.japanese}));
  for (const [i, text] of fallbackOptions.entries()) {
    if (options.length === 4) break;
    if (!options.some(option => glosses(option.text).some(gloss => overlaps(gloss, normalize(text))))) {
      options.push({id: '', text, fallback: i});
    }
  }
  return shuffle(options, random);
}

export function dayKey(date = new Date()) {
  const pad = number => String(number).padStart(2,'0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function analyze(attempts) {
  const records = new Map();
  for (const attempt of attempts) {
    const {id, time, outcome} = attempt;
    if (!records.has(id)) records.set(id, {correct: 0, wrong: 0, skip: 0, timeout: 0,
      streak: 0, days: new Set(), time: 0, last: '', history: []});
    const record = records.get(id);
    record[outcome]++;
    record.history.push(attempt);
    record.last = outcome;
    record.time = time;
    if (outcome === 'correct') {
      record.streak++;
      record.days.add(dayKey(new Date(time)));
    } else {
      record.streak = 0;
      record.days.clear();
    }
  }
  return records;
}

export function status(record) {
  if (!record) return 'new';
  if (record.last !== 'correct') return 'review';
  if (record.streak >= 3 && record.days.size >= 2) return 'mastered';
  return record.streak >= 2 ? 'learning2' : 'learning';
}

export const statusLabel = {new: '未学習', review: '要復習', learning: '学習中',
  learning2: '定着中', mastered: '習得済み'};

export function filterQuestions(book, settings, records, favorites) {
  return book.items.filter(item => {
    if (settings.type !== 'all' && settings.type !== item.type) return false;
    if (settings.units.length && !settings.units.includes(item.unit)) return false;
    if (settings.from && item.number < Number(settings.from)) return false;
    if (settings.to && item.number > Number(settings.to)) return false;
    const state = status(records.get(item.id));
    if (settings.mode === 'favorite') return favorites.includes(item.id);
    if (settings.mode === 'unmastered') return state !== 'mastered';
    return settings.mode === 'all' || state === settings.mode;
  });
}

export function questionCount(settings, length) {
  return settings.count === 'all' ? length : Math.min(length, Math.max(1, Math.floor(Number(settings.count) || 1)));
}

export function orderQuestions(items, order) {
  return order === 'random' ? shuffle(items) :
    [...items].sort((a,b) => a.type.localeCompare(b.type) || a.number - b.number);
}

export function validateBackup(data, knownIds) {
  if (data?.format !== 'fast-english-study' || data.version !== 1 ||
      !Array.isArray(data.attempts) || !Array.isArray(data.favorites) || !Array.isArray(data.sessions)) {
    throw new Error('Fast Englishの学習記録バックアップを選んでください。');
  }
  const attempts = data.attempts.filter(value => value && knownIds.has(value.id) &&
    outcomes.has(value.outcome) && Number.isFinite(value.time) && value.time >= 0 && value.time <= 8.64e15 &&
    Number.isFinite(value.ms) && value.ms >= 0).map(({id,outcome,time,ms}) => ({id,outcome,time,ms}));
  const favorites = [...new Set(data.favorites.filter(id => knownIds.has(id)))];
  const sessions = data.sessions.filter(value => value && Number.isFinite(value.time) && value.time >= 0 && value.time <= 8.64e15 &&
    Number.isInteger(value.total) && value.total > 0 && Number.isInteger(value.correct) &&
    value.correct >= 0 && value.correct <= value.total && Number.isFinite(value.ms) && value.ms >= 0)
    .map(({time,total,correct,ms}) => ({time,total,correct,ms}));
  attempts.sort((a,b) => a.time-b.time);
  sessions.sort((a,b) => a.time-b.time);
  return {attempts, favorites, sessions};
}
