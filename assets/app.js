import { demo } from './demo.js';
import { openStorage, read, write } from './storage.js';
import { defaults, validateBook, bookId, prepareBook, makeChoices, dayKey, analyze,
  status, statusLabel, filterQuestions, questionCount, orderQuestions, validateBackup } from './quiz.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const integer = new Intl.NumberFormat('ja-JP');
const dateLabel = new Intl.DateTimeFormat('ja-JP', {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const kind = {idiom:'英熟語', grammar:'英文法'};
const outcomeLabel = {correct:'正解', wrong:'不正解', skip:'わからない', timeout:'時間切れ'};
let book;
let channel = 'demo';
let fileName = '';
let view = 'home';
let version = 0;
let records = new Map();
let settings = {...defaults};
let prefs = {theme:'system'};
let data = {};
let quiz = null;
let answerStarted = 0;
let clock = 0;
let advanceTimer = 0;
let selectedId = '';
let query = '';
let listMode = 'all';
let page = 0;
let historyRange = 'daily';
let busy = false;

function blank() {
  return {attempts:[], favorites:[], sessions:[], settings:{...defaults}, quiz:null};
}

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => (
    {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]
  ));
}

function rich(value) {
  return escape(value).replace(/\*\*([^*]+)\*\*|\*([^*]+)\*/g,
    (_, strong, marked) => '<strong>' + (strong ?? marked) + '</strong>');
}

function icon(name) {
  const symbols = {home:'⌂', quiz:'↗', history:'▤', library:'▥', settings:'⚙', arrow:'→',
    back:'←', check:'✓', cross:'×', star:'☆', starred:'★', down:'↓', upload:'↑', retry:'↻'};
  return `<span class="icon" aria-hidden="true">${symbols[name]}</span>`;
}

function alertMessage(message, error = false) {
  notice.textContent = message;
  notice.className = error ? 'notice error' : 'notice';
  const current = ++version;
  setTimeout(() => { if (current === version) notice.className = ''; }, error ? 6500 : 3300);
}

function save(progress = true) {
  if (progress) Object.assign(data, {settings, quiz});
  return write({['study:' + channel]:data}).catch(() => {
    alertMessage('端末への保存に失敗しました。このタブを閉じる前に設定から記録を出力してください。', true);
  });
}

function useBook(nextBook, nextChannel, nextName, state) {
  book = prepareBook(validateBook(nextBook));
  channel = nextChannel;
  fileName = nextName;
  data = {...blank(), ...state};
  settings = {...defaults, ...data.settings};
  records = analyze(data.attempts);
  quiz = data.quiz?.questions?.every(question => book.byId.has(question.id)) ? data.quiz : null;
  query = '';
  listMode = 'all';
  page = 0;
  selectedId = '';
}

function button(label, action, className = '', extra = '') {
  return `<button type="button" class="btn ${className}" data-action="${action}" ${extra}>${label}</button>`;
}

function title(kicker, heading, intro = '') {
  return `<header class="section-title"><p class="eyebrow">${kicker}</p><h1 tabindex="-1">${heading}</h1>
    ${intro ? `<p class="muted">${intro}</p>` : ''}</header>`;
}

function badge(record) {
  const state = status(record);
  return `<span class="badge ${state}">${statusLabel[state]}</span>`;
}

function layout(content) {
  const tabs = [['home','ホーム'], ['quiz','練習'], ['library','問題一覧'], ['history','記録'], ['settings','設定']];
  const nav = tabs.map(([id,label]) => {
    const current = view === id || (id === 'quiz' && ['setup','result'].includes(view));
    const action = id === 'quiz' ? 'setup' : id;
    return `<button class="nav-link ${current ? 'active' : ''}" data-action="${action}"
      ${current ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span></button>`;
  }).join('');
  return `<aside class="rail">
    <button class="brand" data-action="home"><img src="./assets/icon.png" width="37" height="37" alt=""><span>Fast English</span></button>
    <nav aria-label="メインメニュー">${nav}</nav>
    <div class="rail-bottom"><span class="rail-dot"></span><div><strong>${channel === 'demo' ? 'サンプル教材' : 'マイ教材'}</strong>
      <small>${integer.format(book.items.length)} 問収録</small></div></div>
  </aside><main id="main" class="main ${view === 'quiz' ? 'quiz-main' : ''}">${content}</main>
  <input hidden id="book-input" type="file" accept=".json,application/json">
  <input hidden id="backup-input" type="file" accept=".json,application/json">`;
}

function render(focus = false) {
  document.documentElement.dataset.theme = prefs.theme;
  const screens = {home, setup, quiz: quizScreen, result, history, library, settings: settingsScreen};
  app.innerHTML = layout(screens[view]());
  if (view === 'setup') refreshSetup();
  if (view === 'quiz') paintClock();
  if (focus) app.querySelector('h1')?.focus({preventScroll:true});
}

function navigate(next) {
  pauseClock();
  view = next;
  save();
  if (next === 'quiz') resumeClock();
  window.scrollTo(0,0);
  render(true);
}

function stat(label, amount, detail = '') {
  return `<div class="stat"><span>${label}</span><strong>${amount}</strong>${detail ? `<small>${detail}</small>` : ''}</div>`;
}

function percent(correct, total) {
  return total ? Math.round(correct * 1000 / total) / 10 + '%' : '—';
}

function duration(ms) {
  const seconds = Math.round(ms / 1000);
  return seconds >= 60 ? Math.floor(seconds / 60) + '分' + seconds % 60 + '秒' : seconds + '秒';
}

function home() {
  const today = data.attempts.filter(attempt => dayKey(new Date(attempt.time)) === dayKey());
  const reviewCount = [...records.values()].filter(record => status(record) === 'review').length;
  const mastered = [...records.values()].filter(record => status(record) === 'mastered').length;
  const canResume = quiz && !quiz.finished;
  const scope = channel === 'demo' ? 'サンプル' : `Unit ${book.units[0].unit}–${book.units.at(-1).unit}`;
  return `<header class="home-top"><div><p class="eyebrow">STUDY ROOM</p><h1 tabindex="-1">ダッシュボード</h1></div>
    <span class="scope-tag">${escape(scope)} <b>·</b> ${integer.format(book.items.length)}問</span></header>
    <section class="hero"><div class="hero-copy"><p class="eyebrow">英熟語・英文法トレーニング</p>
    <h2>英語を見て、<br>意味を選ぶ。</h2>
    <div class="hero-actions">${button('練習を始める '+icon('arrow'),'setup','primary')}
    ${canResume ? button('続きから再開','resume','hero-secondary') : ''}</div></div>
    <div class="hero-art" aria-hidden="true"><div class="art-grid"></div><div class="art-slip art-back"></div>
      <div class="art-slip"><span>ENGLISH</span><strong>Aa</strong><span>日本語</span></div><i>✓</i></div></section>
    ${channel === 'demo' ? `<section class="import-strip"><div><strong>教材JSONから練習する</strong>
      <p>初回にファイルを選ぶと、このブラウザに保存されます。</p></div>
      ${button(icon('upload')+' 教材を読み込む','import','outline')}</section>` : ''}
    <section class="section"><div class="section-heading"><h2>学習状況</h2>
    ${button('記録を見る '+icon('arrow'),'history','link')}</div>
    <div class="stats">${stat('今日の解答',integer.format(today.length)+'<em>問</em>')}
    ${stat('今日の正答率',percent(today.filter(row => row.outcome === 'correct').length,today.length))}
    ${stat('学習済み',integer.format(records.size)+'<em> / '+integer.format(book.items.length)+'</em>')}
    ${stat('習得済み',integer.format(mastered)+'<em>問</em>')}</div></section>
    <div class="quick-grid">
      <section class="quick"><span class="quick-icon coral">${icon('retry')}</span>
      <div><h2>要復習</h2><p>${integer.format(reviewCount)}問 · 直近で間違えた問題</p></div>
      ${button('復習','review','outline',reviewCount ? '' : 'disabled')}</section>
      <section class="quick"><span class="quick-icon lavender">${icon('library')}</span>
      <div><h2>問題一覧</h2><p>番号や意味で検索</p></div>${button('開く','library','outline')}</section>
    </div>`;
}

function checked(condition) { return condition ? 'checked' : ''; }

function segments(name, labels, current) {
  return `<div class="segments">${labels.map(([value,label]) => `<label>
    <input type="radio" name="${name}" value="${value}" ${checked(String(current) === value)}>
    <span>${label}</span></label>`).join('')}</div>`;
}

function options(labels, current) {
  return labels.map(([value,label]) => `<option value="${escape(value)}"
    ${String(current) === String(value) ? 'selected' : ''}>${escape(label)}</option>`).join('');
}

function setup() {
  const presets = ['5','10','20','30','50','100','all'];
  const custom = !presets.includes(settings.count);
  const selectedCount = custom ? 'custom' : settings.count;
  return `${title('PRACTICE','練習設定','出題範囲と問題数を選んでスタート。')}
    <form id="setup-form" class="settings-layout">
      <div class="form-stack">
        <section class="panel form-panel">
          <h2>出題範囲</h2>
          <fieldset><legend>教材の種類</legend>${segments('type',[['all','すべて'],['idiom','英熟語'],['grammar','英文法']],settings.type)}</fieldset>
          <fieldset><legend>教材番号</legend><div class="range-fields">
          <input class="field" name="from" type="number" min="1" inputmode="numeric" placeholder="最初" aria-label="開始番号" value="${escape(settings.from)}">
          <span>～</span><input class="field" name="to" type="number" min="1" inputmode="numeric" placeholder="最後" aria-label="終了番号" value="${escape(settings.to)}"></div>
          <p class="hint">英熟語と英文法にはそれぞれ固有の番号があります。</p></fieldset>
          <details class="unit-picker"><summary id="unit-summary">Unitを選択</summary>
          <div class="unit-options">${book.units.map(unit => `<label class="unit"><input type="checkbox" name="unit" value="${unit.unit}"
            ${checked(settings.units.includes(unit.unit))}><strong>${String(unit.unit).padStart(2,'0')}</strong><span>${escape(unit.title)}</span></label>`).join('')}</div></details>
          <label class="field-label">学習状況
            <select class="field" name="mode">${options([['all','すべて'],['new','未学習'],['review','要復習'],
              ['unmastered','未習得'],['mastered','習得済み'],['favorite','お気に入り']],settings.mode)}</select></label>
        </section>
        <section class="panel form-panel">
          <h2>出題設定</h2>
          <fieldset><legend>問題数</legend>${segments('count',[...presets.map(n => [n,n === 'all' ? '全問' : n+'問']),['custom','自由入力']],selectedCount)}
          <label id="custom-wrap" class="field-label compact" ${custom ? '' : 'hidden'}>問題数を入力
          <input class="field" name="custom" type="number" min="1" max="${book.items.length}" inputmode="numeric" value="${custom ? escape(settings.count) : '20'}"></label></fieldset>
          <div class="form-columns">
          <label class="field-label">出題順<select name="order" class="field">${options([['random','ランダム'],['number','番号順']],settings.order)}</select></label>
          <label class="field-label">1問の制限時間<select name="timer" class="field">${options([[0,'なし'],[3,'3秒'],[5,'5秒'],[10,'10秒'],[-1,'自由入力']],([0,3,5,10].includes(settings.timer) ? settings.timer : -1))}</select>
          <input name="custom-timer" type="number" min="1" max="600" inputmode="numeric" class="field"
            aria-label="秒数を入力" value="${settings.timer || 15}" ${[0,3,5,10].includes(settings.timer) ? 'hidden' : ''}></label>
          <label class="field-label">正解時の次の問題へ<select name="auto" class="field">${options([[0,'手動'],[300,'0.3秒後'],[500,'0.5秒後'],[1000,'1秒後']],settings.auto)}</select></label>
          </div>
        </section>
      </div>
      <aside class="panel start-box"><p class="eyebrow">今回の練習</p><p class="start-count"><strong id="set-total">—</strong> 問</p>
        <p id="pool-info" class="muted" aria-live="polite"></p>
        <button class="btn primary fill" type="submit" id="start-button">スタート ${icon('arrow')}</button>
        ${quiz && !quiz.finished ? button('進行中の練習を再開','resume','outline fill') : ''}</aside>
    </form>`;
}

function setupValues() {
  const form = document.querySelector('#setup-form');
  const values = new FormData(form);
  const count = values.get('count') === 'custom' ? (values.get('custom') || '1') : values.get('count');
  const timer = Number(values.get('timer'));
  return {type:values.get('type'),from:values.get('from'),to:values.get('to'),
    units:values.getAll('unit').map(Number), mode:values.get('mode'),count,order:values.get('order'),
    timer:timer < 0 ? Math.min(600,Math.max(1, Number(values.get('custom-timer')) || 1)) : timer,
    auto:Number(values.get('auto'))};
}

function refreshSetup() {
  const form = document.querySelector('#setup-form');
  form.querySelector('#custom-wrap').hidden = form.elements.count.value !== 'custom';
  form.elements.custom.disabled = form.elements.count.value !== 'custom';
  form.elements['custom-timer'].hidden = form.elements.timer.value !== '-1';
  form.elements['custom-timer'].disabled = form.elements.timer.value !== '-1';
  const next = setupValues();
  form.querySelector('#unit-summary').textContent = next.units.length ? `Unitを選択（${next.units.length}件）` : 'Unitを選択（全範囲）';
  const rangeError = next.from && next.to && Number(next.from) > Number(next.to);
  const pool = rangeError ? [] : filterQuestions(book,next,records,data.favorites);
  const count = questionCount(next,pool.length);
  form.querySelector('#set-total').textContent = integer.format(count);
  form.querySelector('#pool-info').textContent = rangeError ? '開始番号を終了番号以下にしてください。' :
    pool.length ? `${integer.format(pool.length)}問から出題` : '条件に合う問題がありません。';
  form.querySelector('#start-button').disabled = !count;
}

function start(items, configuration) {
  if (!items.length) return;
  pauseClock();
  settings = configuration;
  quiz = {questions:items.map(item => ({id:item.id, choices:makeChoices(book,item)})),
    index:0, responses:[], finished:false, settings:{timer:configuration.timer, auto:configuration.auto},
    remaining:configuration.timer * 1000, elapsed:0};
  navigate('quiz');
}

function activeQuestion() { return quiz?.questions[quiz.index]; }
function activeResponse() { return quiz?.responses[quiz.index]; }

function favoriteButton(item) {
  const active = data.favorites.includes(item.id);
  return `<button type="button" class="favorite ${active ? 'on' : ''}" data-action="favorite"
    data-id="${escape(item.id)}" aria-label="お気に入り" aria-pressed="${active}">${icon(active ? 'starred' : 'star')}</button>`;
}

function explanation(item) {
  return (item.example_en || item.example_ja || item.note || item.reference) ? `<div class="explanation">
    ${item.example_en ? `<p lang="en" class="example-en">${rich(item.example_en)}</p>` : ''}
    ${item.example_ja ? `<p class="muted">${rich(item.example_ja)}</p>` : ''}
    ${item.note ? `<p class="note">${rich(item.note)}</p>` : ''}
    ${item.reference ? `<p class="reference muted">${escape(item.reference)}</p>` : ''}</div>` : '';
}

function quizScreen() {
  const question = activeQuestion();
  if (!question) return setup();
  const item = book.byId.get(question.id);
  const response = activeResponse();
  const count = quiz.questions.length;
  const correct = quiz.responses.filter(a => a.outcome === 'correct').length;
  const success = response?.outcome === 'correct';
  const feedback = response ? `<section class="feedback ${success ? 'success' : 'review'}">
    <p tabindex="-1" id="feedback-heading" role="status" class="feedback-state">${icon(success?'check':'cross')} ${outcomeLabel[response.outcome]}</p>
    ${!success ? `<p class="answer-emphasis">${escape(item.japanese)}</p>` : ''}
    ${response.choice >= 0 && !success && question.choices[response.choice].id ?
      `<p class="muted">選んだ訳に対応する表現　<span lang="en">${escape(book.byId.get(question.choices[response.choice].id)?.english)}</span></p>` : ''}
    ${!success || !quiz.settings.auto ? explanation(item) : ''}</section>` : '';
  return `<div class="quiz-container">
    <div class="quiz-top">${button(icon('back')+' 中断','home','link')}
      <span>正解 <strong>${correct}</strong></span>${quiz.settings.timer ? '<span id="clock" aria-label="残り時間"></span>' : ''}</div>
    <div class="progress-head"><span>問題 <strong>${quiz.index+1}</strong><em> / ${count}</em></span></div>
    <progress max="${count}" value="${quiz.responses.length}" aria-label="解答済みの問題数"></progress>
    <section class="prompt"><div class="prompt-meta"><p>${kind[item.type]} <b>·</b> No.${item.number} <b>·</b> Unit ${item.unit}</p>${favoriteButton(item)}</div>
      <h1 tabindex="-1" lang="en">${escape(item.english)}</h1>
      <p class="muted">${item.tag ? escape(item.tag)+' · ' : ''}正しい日本語を選んでください</p></section>
    <div class="choices" aria-label="選択肢">${question.choices.map((choice,i) => {
      const correctChoice = response && choice.id === question.id;
      const wrongChoice = response && response.choice === i && !correctChoice;
      return `<button type="button" data-action="answer" data-index="${i}" class="choice ${correctChoice ? 'correct' : wrongChoice ? 'wrong' : ''}"
        ${response ? 'aria-disabled="true"' : ''}><span class="key">${'ABCD'[i]}</span><span>${escape(choice.text)}</span>
        ${correctChoice || wrongChoice ? `<span class="choice-state">${correctChoice ? '✓ 正解' : '× 選択'}</span>` : ''}</button>`;
    }).join('')}</div>
    ${feedback}
    <div class="quiz-bottom">${response ? button((quiz.index+1 === count ? '結果を見る' : '次の問題')+' '+icon('arrow'),'next','primary') :
      button('わからない','skip','outline')}</div>
    <p class="keyboard muted">キーボード　1–4で解答 ・ Enterで次へ</p>
  </div>`;
}

function paintClock() {
  const element = document.querySelector('#clock');
  if (!element || !quiz) return;
  const remaining = activeResponse() ? quiz.remaining :
    Math.max(0, quiz.remaining - (answerStarted ? Date.now() - answerStarted : 0));
  element.textContent = Math.ceil(remaining / 1000) + '秒';
  element.classList.toggle('short', remaining <= 3000);
  if (!remaining && !activeResponse() && view === 'quiz') answer(-1,'timeout');
}

function pauseClock() {
  clearInterval(clock);
  clearTimeout(advanceTimer);
  if (quiz && answerStarted && !activeResponse()) {
    const elapsed = Math.max(0,Date.now()-answerStarted);
    quiz.elapsed += elapsed;
    if (quiz.settings.timer) quiz.remaining = Math.max(0,quiz.remaining-elapsed);
  }
  answerStarted = 0;
}

function resumeClock() {
  if (!quiz || quiz.finished || activeResponse()) return;
  answerStarted = Date.now();
  if (quiz.settings.timer) clock = setInterval(paintClock,100);
}

function answer(choice, forced) {
  if (view !== 'quiz' || !quiz || quiz.finished || activeResponse()) return;
  const question = activeQuestion();
  if (!forced && !question.choices[choice]) return;
  pauseClock();
  if (!forced && quiz.settings.timer && !quiz.remaining) {
    forced = 'timeout';
    choice = -1;
  }
  const outcome = forced || (question.choices[choice].id === question.id ? 'correct' : 'wrong');
  const attempt = {id:question.id,time:Date.now(),ms:quiz.elapsed,outcome};
  quiz.responses.push({...attempt,choice});
  data.attempts.push(attempt);
  records = analyze(data.attempts);
  save();
  render();
  if (outcome === 'correct' && quiz.settings.auto) {
    advanceTimer = setTimeout(nextQuestion,quiz.settings.auto);
  } else {
    document.querySelector('#feedback-heading')?.focus();
  }
}

function nextQuestion() {
  if (view !== 'quiz' || !quiz || quiz.finished || !activeResponse()) return;
  pauseClock();
  if (quiz.index === quiz.questions.length-1) {
    quiz.finished = true;
    data.sessions.push({time:Date.now(),total:quiz.questions.length,
      correct:quiz.responses.filter(row => row.outcome === 'correct').length,
      ms:quiz.responses.reduce((sum,row) => sum+row.ms,0)});
    navigate('result');
    return;
  }
  quiz.index++;
  quiz.elapsed = 0;
  quiz.remaining = quiz.settings.timer * 1000;
  navigate('quiz');
}

function responseRow(item, response) {
  return `<details class="review-row"><summary><span class="result-mark ${response.outcome}">${outcomeLabel[response.outcome]}</span>
    <span><strong lang="en">${escape(item.english)}</strong><span class="translation">${escape(item.japanese)}</span></span></summary>${explanation(item)}</details>`;
}

function result() {
  if (!quiz?.finished) return home();
  const {questions,responses} = quiz;
  const total = questions.length;
  const correct = responses.filter(row => row.outcome === 'correct').length;
  const wrong = responses.filter(row => row.outcome === 'wrong').length;
  const skip = responses.filter(row => row.outcome === 'skip').length;
  const timeout = total-correct-wrong-skip;
  const time = responses.reduce((sum,row) => sum+row.ms,0);
  return `${title('RESULTS','練習結果')}
    <section class="result-hero panel"><div><span>正答率</span><strong>${percent(correct,total)}</strong><p>${correct} / ${total}問 正解</p></div>
    <div class="result-breakdown"><span>不正解 <b>${wrong}</b></span><span>わからない <b>${skip}</b></span>
      <span>時間切れ <b>${timeout}</b></span><span>解答時間 <b>${duration(time)}</b></span><span>平均 <b>${(time/total/1000).toFixed(1)}秒</b></span></div></section>
    <div class="result-actions">
      ${button('正解できなかった問題を解き直す','retry-wrong','primary',correct === total ? 'disabled' : '')}
      ${button('同じ問題に再挑戦','retry-all','outline')}${button('同じ条件で出題','restart','outline')}
    </div>
    <section class="panel review-list"><h2>全解答</h2>${responses.map(row => responseRow(book.byId.get(row.id),row)).join('')}</section>`;
}

function history() {
  const total = data.attempts.length;
  const correct = data.attempts.filter(row => row.outcome === 'correct').length;
  const groups = new Map();
  for (const attempt of data.attempts) {
    const key = dayKey(new Date(attempt.time));
    const day = groups.get(key) ?? {total:0,correct:0};
    day.total++;
    if (attempt.outcome === 'correct') day.correct++;
    groups.set(key,day);
  }
  let streak = 0;
  const cursor = new Date();
  if (!groups.has(dayKey(cursor))) cursor.setDate(cursor.getDate()-1);
  while (groups.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate()-1);
  }
  const groupsPerPeriod = historyRange === 'monthly' ? 6 : historyRange === 'weekly' ? 6 : 7;
  const period = Array.from({length:groupsPerPeriod},(_,index) => {
    const offset = groupsPerPeriod-1-index;
    const end = new Date();
    const first = new Date(end);
    if (historyRange === 'monthly') {
      first.setDate(1);
      first.setMonth(first.getMonth()-offset);
      end.setFullYear(first.getFullYear(),first.getMonth()+1,0);
    } else {
      const block = historyRange === 'weekly' ? 7 : 1;
      end.setDate(end.getDate()-offset*block);
      first.setDate(first.getDate()-offset*block-block+1);
    }
    let total = 0;
    let correct = 0;
    const scan = new Date(first);
    while (dayKey(scan) <= dayKey(end)) {
      const day = groups.get(dayKey(scan));
      total += day?.total || 0;
      correct += day?.correct || 0;
      scan.setDate(scan.getDate()+1);
    }
    const month = first.getMonth()+1;
    const label = historyRange === 'monthly' ? month+'月' : month+'/'+first.getDate();
    return {label,total,correct};
  });
  const review = book.items.filter(item => status(records.get(item.id)) === 'review').sort((a,b) => {
    const one = records.get(a.id);
    const two = records.get(b.id);
    return (two.wrong+two.skip+two.timeout) - (one.wrong+one.skip+one.timeout) || two.time-one.time;
  }).slice(0,5);
  const max = Math.max(1,...period.map(day => day.total || 0));
  const units = book.units.map(unit => {
    const items = book.items.filter(row => row.unit === unit.unit);
    const done = items.filter(row => records.has(row.id)).length;
    const mastered = items.filter(row => status(records.get(row.id)) === 'mastered').length;
    return `<tr><th scope="row">Unit ${unit.unit}</th><td>${escape(unit.title)}</td><td>${done} / ${items.length}</td><td>${mastered}</td></tr>`;
  }).join('');
  return `${title('PROGRESS','学習記録')}
    <div class="stats">${stat('累計解答',integer.format(total)+'<em>問</em>')}${stat('正答率',percent(correct,total))}
    ${stat('連続学習',integer.format(streak)+'<em>日</em>')}${stat('完了した練習',data.sessions.length+'<em>回</em>')}</div>
    <div class="history-grid">
      <section class="panel history-panel"><div class="history-heading"><h2>解答数と正答率</h2>
        <select class="field" id="history-range" aria-label="集計期間">${options([
          ['daily','日別・7日'],['weekly','週別・6週'],['monthly','月別・6か月']],historyRange)}</select></div>
        <div class="bars" style="--columns:${period.length}">${period.map(day => `<div class="bar-column">
          <strong aria-label="${day.label} ${day.total || 0}問">${day.total || 0}</strong>
          <div class="bar-track"><div class="bar" style="--level:${Math.round((day.total||0)*100/max)}%"></div></div><small>${day.label}</small></div>`).join('')}</div>
        <div class="daily-scores" style="--columns:${period.length}">${period.map(day=>`<span aria-label="${day.label}の正答率">${percent(day.correct,day.total)}</span>`).join('')}</div></section>
      <section class="panel history-panel"><h2>練習履歴</h2>
        ${data.sessions.length ? `<div class="sessions">${data.sessions.slice().reverse().map(session =>
          `<div><time datetime="${new Date(session.time).toISOString()}">${dateLabel.format(session.time)}</time><span>${session.correct} / ${session.total}問</span><strong>${percent(session.correct,session.total)}</strong></div>`).join('')}</div>` :
          '<p class="muted empty-text">練習を完了すると結果が記録されます。</p>'}</section>
    </div>
    <section class="panel unit-progress"><div class="section-heading"><h2>要復習の問題</h2>
      ${review.length ? button('復習を設定 '+icon('arrow'),'review','link') : ''}</div>
      ${review.length ? review.map(item =>
        `<p class="review-summary"><span lang="en">${escape(item.english)}</span><span>${escape(item.japanese)}</span></p>`).join('') :
        '<p class="muted">直近で不正解、わからない、または時間切れの問題がここに表示されます。</p>'}</section>
    <section class="panel unit-progress"><h2>Unit別の進み具合</h2><div class="table-wrap"><table>
      <thead><tr><th>Unit</th><th>タイトル</th><th>学習済み</th><th>習得済み</th></tr></thead>
      <tbody>${units}</tbody></table></div></section>`;
}

function listRows() {
  const term = query.trim().normalize('NFKC').toLowerCase();
  const rows = book.items.filter(item => {
    if (listMode === 'favorite' && !data.favorites.includes(item.id)) return false;
    if (!['all','favorite'].includes(listMode) && status(records.get(item.id)) !== listMode) return false;
    if (!term) return true;
    return /^[0-9]+$/.test(term) ? item.number === Number(term) :
      `${item.english} ${item.japanese} unit ${item.unit}`.normalize('NFKC').toLowerCase().includes(term);
  });
  const size = 24;
  const lastPage = Math.max(0,Math.ceil(rows.length/size)-1);
  page = Math.min(page,lastPage);
  return `<p class="list-count muted" aria-live="polite">${integer.format(rows.length)}件</p>
    ${rows.length ? `<div class="word-list">${rows.slice(page*size,page*size+size).map(item => {
      const record = records.get(item.id);
      return `<article class="word"><button data-action="word" data-id="${escape(item.id)}" class="word-link">
        <span class="word-number">${kind[item.type]} No.${item.number}</span><span class="word-title" lang="en">${escape(item.english)}</span>
        <span class="translation">${escape(item.japanese)}</span></button><div class="word-aside">${badge(record)}${favoriteButton(item)}</div></article>`;
    }).join('')}</div><div class="pagination">${button('前へ','previous-page','outline',page ? '' : 'disabled')}
      <span>${page+1} / ${lastPage+1}</span>${button('次へ','next-page','outline',page < lastPage ? '' : 'disabled')}</div>` :
      '<p class="empty-text">一致する問題がありません。</p>'}`;
}

function wordDetail(item) {
  const record = records.get(item.id);
  const attempts = record?.history ?? [];
  const ms = attempts.reduce((sum,row) => sum+row.ms,0);
  return `<dialog id="word-dialog"><div class="dialog-content">
    <header class="dialog-header"><p class="eyebrow">${kind[item.type]} · No.${item.number} · Unit ${item.unit}</p>
      ${button('閉じる','close-word','link')}</header>
    <h2 lang="en">${escape(item.english)}</h2><p class="answer-emphasis">${escape(item.japanese)}</p>
    ${explanation(item)}
    <section class="word-stats">${badge(record)}<p>正解 ${record?.correct||0} · 不正解 ${record?.wrong||0} · わからない ${record?.skip||0} · 時間切れ ${record?.timeout||0}</p>
    ${attempts.length ? `<p>正答率 ${percent(record.correct,attempts.length)} · 連続正解 ${record.streak}回 · 平均 ${(ms/attempts.length/1000).toFixed(1)}秒</p>
      <details><summary>解答履歴（${attempts.length}件）</summary><ul>${[...attempts].reverse().map(row => `<li>
        ${dateLabel.format(row.time)}　${outcomeLabel[row.outcome]}　${(row.ms/1000).toFixed(1)}秒</li>`).join('')}</ul></details>` :
      '<p class="muted">まだ解答がありません。</p>'}
    </section></div></dialog>`;
}

function library() {
  return `${title('COLLECTION','問題一覧')}
    <div class="panel list-panel"><div class="list-controls">
      <label class="field-label">検索<input type="search" id="search" class="field"
        placeholder="英語・日本語・教材番号" value="${escape(query)}"></label>
      <label class="field-label">学習状況<select id="list-mode" class="field">${options([['all','すべて'],
        ['new','未学習'],['review','要復習'],['learning','学習中'],['learning2','定着中'],['mastered','習得済み'],['favorite','お気に入り']],listMode)}</select></label>
    </div><div id="word-rows">${listRows()}</div></div><div id="dialog-root"></div>`;
}

function settingsScreen() {
  return `${title('SETTINGS','設定')}
    <div class="form-stack narrow">
      <section class="panel form-panel"><h2>教材</h2>
      <p class="muted">${channel === 'demo' ? 'サンプル教材を使用中' : escape(fileName)} · ${integer.format(book.items.length)}問</p>
      <p class="hint">教材JSONはこのブラウザに保存されます。読み込んだファイルはサーバーに送信されません。</p>
      <div class="inline-buttons">${button(icon('upload')+' 教材を読み込む','import','primary')}
        ${channel === 'demo' ? '' : button('サンプルに切り替え','demo','outline')}</div>
      ${channel === 'demo' ? button('保存済み教材に戻る','saved-book','outline','id="saved-book"') : ''}</section>
      <section class="panel form-panel"><h2>表示</h2>
        <label class="field-label">テーマ<select id="theme" class="field">${options([['system','端末の設定に合わせる'],['light','ライト'],['dark','ダーク']],prefs.theme)}</select></label>
      </section>
      <section class="panel form-panel"><h2>学習記録</h2>
      <p class="hint">同じ教材の記録を別の端末で利用できます。復元すると、この教材の現在の記録がバックアップで置き換わります。</p>
      <div class="inline-buttons">${button(icon('down')+' バックアップを保存','export','outline')}
      ${button(icon('upload')+' バックアップを復元','restore','outline')}</div></section>
    </div>`;
}

async function importBook(file) {
  const parsed = validateBook(JSON.parse(await file.text()));
  const id = await bookId(parsed);
  const existing = await read('study:'+id);
  const entry = {book:parsed,id,name:file.name};
  await write({book:entry,channel:id});
  pauseClock();
  useBook(parsed,id,file.name,existing);
  navigate('home');
  alertMessage(`${integer.format(book.items.length)}問の教材を読み込みました。`);
}

async function switchBook(toDemo) {
  const entry = toDemo ? {book:demo,id:'demo',name:''} : await read('book');
  if (!entry) { alertMessage('保存済みの教材はありません。'); return; }
  const existing = await read('study:'+entry.id);
  await write({channel:entry.id});
  pauseClock();
  useBook(entry.book,entry.id,entry.name,existing);
  navigate('home');
}

function download() {
  const backup = {format:'fast-english-study',version:1,book:channel,
    attempts:data.attempts,favorites:data.favorites,sessions:data.sessions};
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fast-english-study-'+dayKey()+'.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

async function restoreBackup(file) {
  const parsed = JSON.parse(await file.text());
  if (parsed.book !== channel) throw new Error('先にバックアップを作成したときと同じ教材を読み込んでください。');
  const restored = validateBackup(parsed,new Set(book.byId.keys()));
  if (!window.confirm('この教材の学習記録をバックアップの内容に置き換えますか？')) return;
  const next = {...data,...restored,quiz:null};
  await write({['study:'+channel]:next});
  pauseClock();
  data = next;
  quiz = null;
  records = analyze(data.attempts);
  render();
  alertMessage('学習記録を復元しました。');
}

function showWord(id) {
  const root = document.querySelector('#dialog-root');
  const item = book.byId.get(id);
  if (!root || !item) return;
  selectedId = id;
  root.innerHTML = wordDetail(item);
  root.querySelector('dialog').showModal();
}

function repeat(onlyIncorrect) {
  const items = quiz.responses.filter(row => !onlyIncorrect || row.outcome !== 'correct')
    .map(row => book.byId.get(row.id));
  start(items,settings);
}

function startConfigured(configuration) {
  const items = orderQuestions(filterQuestions(book,configuration,records,data.favorites),configuration.order);
  start(items.slice(0,questionCount(configuration,items.length)),configuration);
}

function toggleFavorite(element) {
  const id = element.dataset.id;
  const existing = data.favorites.includes(id);
  data.favorites = existing ? data.favorites.filter(value => value !== id) : [...data.favorites,id];
  save();
  if (view === 'library' && listMode === 'favorite') {
    document.querySelector('#word-rows').innerHTML = listRows();
    document.querySelector('#list-mode').focus();
    return;
  }
  element.classList.toggle('on',!existing);
  element.setAttribute('aria-pressed',String(!existing));
  element.innerHTML = icon(existing ? 'star' : 'starred');
}

app.addEventListener('click',async event => {
  const element = event.target.closest('[data-action]');
  if (!element || busy || element.disabled || element.getAttribute('aria-disabled') === 'true') return;
  const {action,id,index} = element.dataset;
  if (['home','setup','history','library','settings'].includes(action)) {
    navigate(action);
    return;
  }
  switch (action) {
    case 'resume': if (quiz && !quiz.finished) navigate('quiz'); break;
    case 'answer': answer(Number(index)); break;
    case 'skip': answer(-1,'skip'); break;
    case 'next': nextQuestion(); break;
    case 'retry-all': repeat(false); break;
    case 'retry-wrong': repeat(true); break;
    case 'restart': startConfigured(settings); break;
    case 'review':
      settings = {...settings,type:'all',units:[],from:'',to:'',mode:'review',count:'all'};
      navigate('setup');
      break;
    case 'favorite': toggleFavorite(element); break;
    case 'import': document.querySelector('#book-input').click(); break;
    case 'restore': document.querySelector('#backup-input').click(); break;
    case 'export': download(); break;
    case 'demo':
    case 'saved-book':
      busy = true;
      try { await switchBook(action === 'demo'); }
      catch { alertMessage('教材の切り替えに失敗しました。',true); }
      finally { busy = false; }
      break;
    case 'word': showWord(id); break;
    case 'close-word':
      document.querySelector('#word-dialog')?.close();
      [...app.querySelectorAll('.word-link')].find(link => link.dataset.id === selectedId)?.focus();
      break;
    case 'previous-page':
    case 'next-page':
      page += action === 'previous-page' ? -1 : 1;
      document.querySelector('#word-rows').innerHTML = listRows();
      app.querySelector('.word-link')?.focus();
      break;
  }
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'setup-form') return;
  event.preventDefault();
  const configuration = setupValues();
  if (configuration.from && configuration.to && Number(configuration.from) > Number(configuration.to)) return;
  if (quiz && !quiz.finished && quiz.responses.length &&
      !window.confirm('進行中の練習を終了して、新しい練習を開始しますか？ 解答済みの記録は残ります。')) return;
  startConfigured(configuration);
});

app.addEventListener('input', event => {
  if (event.target.closest('#setup-form')) refreshSetup();
  if (event.target.id === 'search') {
    query = event.target.value;
    page = 0;
    document.querySelector('#word-rows').innerHTML = listRows();
  }
});

app.addEventListener('change', async event => {
  const input = event.target;
  if (input.id === 'list-mode') {
    listMode = input.value;
    page = 0;
    document.querySelector('#word-rows').innerHTML = listRows();
  }
  if (input.id === 'history-range') {
    historyRange = input.value;
    render();
    document.querySelector('#history-range')?.focus();
  }
  if (input.id === 'theme') {
    prefs.theme = input.value;
    document.documentElement.dataset.theme = prefs.theme;
    write({prefs}).catch(() => alertMessage('テーマ設定を保存できませんでした。',true));
  }
  if (['book-input','backup-input'].includes(input.id) && input.files[0] && !busy) {
    busy = true;
    try {
      const file = input.files[0];
      if (file.size > 20_000_000) throw new Error('20MB以下のJSONファイルを選んでください。');
      if (input.id === 'book-input') await importBook(file);
      else await restoreBackup(file);
    } catch (error) {
      alertMessage(error instanceof SyntaxError ? 'JSONを読み取れませんでした。ファイルを確認してください。' :
        (error?.message || 'ファイルの読み込みに失敗しました。'),true);
    } finally {
      input.value = '';
      busy = false;
    }
  }
});

document.addEventListener('keydown',event => {
  if (view !== 'quiz' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.matches('input, select, textarea')) return;
  if (!activeResponse() && /^[1-4]$/.test(event.key)) {
    event.preventDefault();
    answer(Number(event.key)-1);
  } else if (activeResponse() && event.key === 'Enter' &&
      (!event.target.closest('button') || event.target.getAttribute('aria-disabled') === 'true')) {
    event.preventDefault();
    nextQuestion();
  }
});

window.addEventListener('pagehide',() => {
  if (view === 'quiz' && quiz && !quiz.finished) {
    pauseClock();
    save();
  }
});
window.addEventListener('pageshow', event => {
  if (event.persisted && view === 'quiz') resumeClock();
});

async function init() {
  try {
    await openStorage();
    const [entry,active,storedPrefs] = await Promise.all([read('book'),read('channel'),read('prefs')]);
    prefs = {...prefs,...storedPrefs};
    const saved = entry && active === entry.id;
    const id = saved ? entry.id : 'demo';
    useBook(saved ? entry.book : demo,id,saved ? entry.name : '', await read('study:'+id));
  } catch {
    useBook(demo,'demo','',null);
    alertMessage('ブラウザの保存領域を開けませんでした。教材の読み込みや記録の保存には通常のブラウズモードをご利用ください。',true);
  }
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
init();
