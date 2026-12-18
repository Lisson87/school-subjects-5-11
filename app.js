/* Учебный тренажёр по школьным предметам — каркас и логика.
   Работает офлайн по file://, без фреймворков и внешних зависимостей.
   Данные предметов подключаются до этого файла (data/*.js в index.html). */
(function () {
  'use strict';

  /* ================= утилиты ================= */

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function textOf(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number' && isFinite(v)) return String(v);
    if (typeof v === 'boolean') return String(v);
    return '';
  }

  function plural(n, forms) {
    var n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
    return forms[2];
  }

  function slug(s) {
    var str = String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е');
    str = str.replace(/[^a-z0-9а-я_ -]/gi, ' ').trim();
    str = str.replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return str || 'test';
  }

  /* ================= предметы и оценки ================= */

  var SUBJECTS = [
    { key: 'lit',  name: 'Литература', icon: '\uD83D\uDCDA', color: '#7c5cff', soft: '#f1ecff', desc: 'Классика, поэзия и анализ текстов' },
    { key: 'bio',  name: 'Биология',   icon: '\uD83E\uDDEC', color: '#0f9d6f', soft: '#e4f6ee', desc: 'Растения, животные, человек и экология' },
    { key: 'geo',  name: 'География',  icon: '\uD83C\uDF0D', color: '#2196d9', soft: '#e5f2fb', desc: 'Карты, страны, климат и природа' },
    { key: 'hist', name: 'История',    icon: '\uD83C\uDFDB\uFE0F', color: '#d98b1f', soft: '#fbf1df', desc: 'События, даты и исторические деятели' }
  ];
  var SUBJECT_BY_KEY = {};
  SUBJECTS.forEach(function (s) { SUBJECT_BY_KEY[s.key] = s; });

  var GRADES = [5, 6, 7, 8, 9, 10, 11];
  var LETTERS = ['\u0410', '\u0411', '\u0412', '\u0413', '\u0414', '\u0415'];
  var GRADE_LABELS = { 5: 'Отлично', 4: 'Хорошо', 3: 'Удовлетворительно', 2: 'Нужно повторить' };
  var GRADE_COLORS = { 5: '#189a58', 4: '#65a30d', 3: '#c77b1a', 2: '#d34a4a' };
  var TABS = ['theory', 'tests', 'glossary'];

  function percentFor(correct, total) {
    if (!total) return 0;
    return Math.round((correct / total) * 100);
  }

  function gradeFor(percent) {
    if (percent >= 90) return 5;
    if (percent >= 70) return 4;
    if (percent >= 50) return 3;
    return 2;
  }

  /* ================= сбор и нормализация данных из data/*.js ================= */

  function isPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }

  function findField(obj, names) {
    if (!isPlainObject(obj)) return undefined;
    var keys = Object.keys(obj);
    for (var i = 0; i < names.length; i++) {
      var want = String(names[i]).toLowerCase();
      for (var j = 0; j < keys.length; j++) {
        if (keys[j].toLowerCase() === want) return obj[keys[j]];
      }
    }
    return undefined;
  }

  function firstArrayField(obj, names) {
    var v = findField(obj, names);
    return Array.isArray(v) ? v : null;
  }

  var OPT_NAMES = ['options','choices','variants','answers','answeroptions','optionlist','option','варианты','вариантыответа','вариантыответов','вариантыответов'];
  var Q_NAMES = ['questions','quiz','questionlist','вопросы'];
  var IDX_NAMES = ['correctindex','answerindex','correct_index','correctoption','correctoptionindex','правильныйиндекс'];
  var ANS_NAMES = ['answer','correct','correctanswer','right','rightanswer','правильныйответ','правильныйвариант','ответ'];
  var TERM_KEYS = ['term','word','термин','понятие','слово'];
  var DEF_KEYS = ['def','definition','description','meaning','определение','значение','описание'];
  var BODY_KEYS = ['html','content','body','материал'];
  var TITLE_KEYS = ['title','name','topic','heading','тема','название','заголовок'];

  function classifyItem(o) {
    if (!isPlainObject(o)) return null;
    var opts = firstArrayField(o, OPT_NAMES);
    var marked = opts ? opts.some(function (x) {
      return isPlainObject(x) && (x.correct === true || x.isCorrect === true || x.right === true);
    }) : false;
    var hasAns = findField(o, ANS_NAMES) !== undefined || findField(o, IDX_NAMES) !== undefined;
    if (Array.isArray(opts) && opts.length >= 2 && (marked || hasAns)) return 'question';

    var qs = firstArrayField(o, Q_NAMES);
    if (Array.isArray(qs) && qs.some(function (x) { return classifyItem(x) === 'question'; })) return 'test';

    var hasTerm = findField(o, TERM_KEYS) !== undefined;
    var hasDef = findField(o, DEF_KEYS) !== undefined;
    var hasBodyKey = findField(o, BODY_KEYS) !== undefined;
    if ((hasTerm || hasDef) && !opts && !hasBodyKey) return 'term';

    var hasTitle = findField(o, TITLE_KEYS) !== undefined;
    var bodyVal = findField(o, BODY_KEYS.concat(['text']));
    if (hasTitle && (hasBodyKey || bodyVal != null) && !opts) return 'topic';

    return null;
  }

  function classifyArray(arr) {
    var counts = { question: 0, test: 0, topic: 0, term: 0 };
    var n = Math.min(arr.length, 30), seen = 0;
    for (var i = 0; i < n; i++) {
      var c = classifyItem(arr[i]);
      if (c) { counts[c]++; seen++; }
    }
    if (!seen) return null;
    var best = null, bestC = 0;
    for (var k in counts) { if (counts[k] > bestC) { best = k; bestC = counts[k]; } }
    return best;
  }

  function normOptionText(x) {
    if (typeof x === 'string') return x.trim();
    if (isPlainObject(x)) return textOf(findField(x, ['text','label','value','title','вариант','ответ']));
    return textOf(x);
  }

  var LETTER_INDEX = { '\u0430': 0, '\u0431': 1, '\u0432': 2, '\u0433': 3, '\u0434': 4, 'a': 0, 'b': 1, 'c': 2, 'd': 3, 'e': 4 };

  function normQuestion(o) {
    if (!isPlainObject(o)) return null;
    var rawOpts = firstArrayField(o, OPT_NAMES);
    var qText = textOf(findField(o, ['question','q','text','prompt','title','вопрос','формулировка','задание']));
    if (!rawOpts || rawOpts.length < 2) return null;
    var texts = rawOpts.map(normOptionText);
    var n = texts.length;
    var answer = -1;

    // 1) пометка correct:true у одного из вариантов
    for (var i = 0; i < rawOpts.length; i++) {
      if (isPlainObject(rawOpts[i]) && (rawOpts[i].correct === true || rawOpts[i].isCorrect === true || rawOpts[i].right === true)) { answer = i; break; }
    }

    // 2) явный индекс правильного
    if (answer < 0) {
      var idx = findField(o, IDX_NAMES);
      if (typeof idx === "number" && idx >= 0 && idx < n) answer = idx;
    }

    // 3) поле answer/correct: число, строка или массив флагов
    if (answer < 0) {
      var ans = findField(o, ANS_NAMES);
      if (Array.isArray(ans) && ans.length === n) {
        var t = 0, ti = -1;
        for (var a = 0; a < ans.length; a++) { if (ans[a] === true) { t++; ti = a; } }
        if (t === 1) answer = ti;
      } else if (typeof ans === "string" && /^\d+$/.test(ans.trim())) {
        ans = parseInt(ans.trim(), 10);
      }
      if (answer < 0 && typeof ans === "number") {
        if (ans >= 0 && ans < n) answer = ans;
        else if (ans === n) answer = n - 1;
      } else if (answer < 0 && typeof ans === "string") {
        var s = ans.trim().toLowerCase();
        var exact = -1;
        for (var e1 = 0; e1 < n; e1++) { if (texts[e1].toLowerCase() === s) { exact = e1; break; } }
        if (exact < 0) { for (var e2 = 0; e2 < n; e2++) { if (texts[e2].toLowerCase().indexOf(s) === 0 && s.length > 1) { exact = e2; break; } } }
        if (exact < 0 && LETTER_INDEX.hasOwnProperty(s) && LETTER_INDEX[s] < n) exact = LETTER_INDEX[s];
        if (exact >= 0) answer = exact;
      }
    }

    var explain = textOf(findField(o, ['explain','explanation','hint','comment','why','пояснение','объяснение','комментарий']));
    return { q: qText, options: texts, answer: answer, explain: explain };
  }

  function expandGradeRange(str) {
    var out = [];
    var s = String(str);
    s.replace(/(\d+)\s*[-\u2013\u2014]\s*(\d+)/g, function (m, a, b) {
      a = parseInt(a, 10); b = parseInt(b, 10);
      if (a >= 1 && a <= 11 && b >= 1 && b <= 11 && a <= b) { for (var g = a; g <= b; g++) { if (out.indexOf(g) < 0) out.push(g); } }
      return m;
    });
    s.replace(/\d+/g, function (d) {
      var g = parseInt(d, 10);
      if (g >= 1 && g <= 11 && out.indexOf(g) < 0) out.push(g);
      return d;
    });
    return out;
  }

  function extractGrades(o) {
    if (!isPlainObject(o)) return null;
    var arr = findField(o, ['grades','classes','классы']);
    if (Array.isArray(arr)) {
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var x = arr[i];
        if (typeof x === "number" && x >= 1 && x <= 11) { if (out.indexOf(x) < 0) out.push(x); }
        else if (typeof x === "string") {
          var r = expandGradeRange(x);
          for (var j = 0; j < r.length; j++) { if (out.indexOf(r[j]) < 0) out.push(r[j]); }
        }
      }
      return out.length ? out : null;
    }
    var one = findField(o, ['grade','klass','класс','class']);
    if (typeof one === "number" && one >= 1 && one <= 11) return [one];
    if (typeof one === "string" && one.trim()) {
      var r2 = expandGradeRange(one);
      return r2.length ? r2 : null;
    }
    return null;
  }

  function mergeGrades(a, b) {
    if (b && b.length) return b;
    if (a && a.length) return a.slice();
    return null;
  }

  function htmlize(v) {
    var s = textOf(v);
    if (!s) return '';
    if (/<[a-z][\s\S]*>/i.test(s)) return s;
    var parts = s.split(/\n{2,}|\r\n\r\n/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = esc(parts[i]).replace(/\n/g, "<br>");
      out.push("<p>" + p + "</p>");
    }
    return out.join("");
  }

  function normTopic(o, inhGrades) {
    if (!isPlainObject(o)) return null;
    var title = textOf(findField(o, TITLE_KEYS));
    var body = findField(o, BODY_KEYS.concat(['text']));
    if (body == null) return null;
    return { title: title || "Тема", html: htmlize(body), _grades: mergeGrades(inhGrades, extractGrades(o)) };
  }

  function normTerm(o, inhGrades) {
    if (typeof o === 'string') {
      if (o.trim()) return { term: o.trim(), def: '', _grades: inhGrades || null };
      return null;
    }
    if (!isPlainObject(o)) return null;
    var term = textOf(findField(o, TERM_KEYS.concat(TITLE_KEYS)));
    var def = findField(o, DEF_KEYS);
    if (!term) return null;
    return { term: term, def: textOf(def), _grades: mergeGrades(inhGrades, extractGrades(o)) };
  }

  function normTest(o, inhGrades) {
    if (!isPlainObject(o)) return null;
    var title = textOf(findField(o, TITLE_KEYS)) || 'Тест';
    var rawQ = firstArrayField(o, Q_NAMES) || [];
    var questions = [];
    for (var i = 0; i < rawQ.length; i++) {
      var qn = normQuestion(rawQ[i]);
      if (qn && qn.q && qn.answer >= 0 && qn.options.length >= 2) questions.push(qn);
    }
    if (!questions.length) return null;
    return { title: title, questions: questions, _grades: mergeGrades(inhGrades, extractGrades(o)) };
  }

  /* -------- ключи предметов по именам -------- */

  var ALIASES = [
    ['lit',  ['литератур', 'literature', 'lit']],
    ['bio',  ['биолог', 'biology', 'bio']],
    ['geo',  ['географ', 'geography', 'geo']],
    ['hist', ['истор', 'history', 'hist']]
  ];

  function mapSubjectKey(name) {
    var s = String(name || '').toLowerCase();
    if (!s) return null;
    for (var i = 0; i < ALIASES.length; i++) {
      var al = ALIASES[i][1];
      for (var j = 0; j < al.length; j++) {
        if (s.indexOf(al[j]) >= 0) return ALIASES[i][0];
      }
    }
    return null;
  }

  function subjectHintOf(obj) {
    var h = mapSubjectKey(textOf(findField(obj, ['subject','subjectname','predmet','предмет'])));
    if (h) return h;
    return mapSubjectKey(textOf(findField(obj, ['title','name','topic','тема','название'])));
  }

  function testKeyFor(subjectKey, test) {
    var g = (test._grades && test._grades.length) ? test._grades.join("-") : "all";
    return subjectKey + "|" + g + "|" + slug(test.title);
  }

  /* -------- главный сборщик данных -------- */

  function collectData(src) {
    src = src || (typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : {}));
    var store = {};
    SUBJECTS.forEach(function (s) { store[s.key] = { topics: [], tests: [], terms: [], _testMap: {} }; });
    var seen = new Set();
    var budget = { n: 0 };

    function attach(subjectKey, kind, item) {
      if (!SUBJECT_BY_KEY[subjectKey] || !item) return;
      var bucket = store[subjectKey];
      if (kind === "test") {
        var key = testKeyFor(subjectKey, item);
        if (bucket._testMap[key]) return;
        bucket._testMap[key] = true;
        item.key = key;
        bucket.tests.push(item);
      } else if (kind === "topic") { bucket.topics.push(item); }
      else if (kind === "term") { bucket.terms.push(item); }
    }

    function handleArray(arr, hint, depth, inh) {
      var kind = classifyArray(arr);
      if (!kind || !hint) return;
      var i, x;
      if (kind === "topic") {
        for (i = 0; i < arr.length; i++) { var t = normTopic(arr[i], inh); if (t) attach(hint, "topic", t); }
      } else if (kind === "term") {
        for (i = 0; i < arr.length; i++) { var m = normTerm(arr[i], inh); if (m) attach(hint, "term", m); }
      } else if (kind === "test") {
        for (i = 0; i < arr.length; i++) { var ts = normTest(arr[i], inh); if (ts) attach(hint, "test", ts); }
      } else if (kind === "question") {
        var qs = [];
        for (i = 0; i < arr.length; i++) {
          var q = normQuestion(arr[i]);
          if (q && q.q && q.answer >= 0 && q.options.length >= 2) qs.push(q);
        }
        if (qs.length) attach(hint, "test", { title: "Тест", questions: qs, _grades: inh || null });
      }
    }

    function visit(v, hint, depth, inh) {
      if (v == null) return;
      if (typeof v !== "object") return;
      if (depth > 8 || budget.n > 4000) return;
      if (seen.has(v)) return;
      try {
        if (typeof Node !== "undefined" && v instanceof Node) return;
        if (typeof EventTarget !== "undefined" && v instanceof EventTarget) return;
      } catch (err) { /* нет таких конструкторов — пропускаем */ }
      if (v === src) return;
      seen.add(v);
      budget.n++;

      if (Array.isArray(v)) {
        handleArray(v, hint, depth + 1, inh);
        return;
      }

      var keys = Object.keys(v);
      // 1) ключи, указывающие на предмет (литература/bio/geo/hist и т.п.)
      for (var i = 0; i < keys.length; i++) {
        var mapped = mapSubjectKey(keys[i]);
        if (mapped) visit(v[keys[i]], mapped, depth + 1, inh);
      }

      // 1b) числовые ключи 1..11 — уровень класса (формат grades: { "5": { theory, tests, ... } })
      for (var i3 = 0; i3 < keys.length; i3++) {
        var kn = keys[i3];
        if (!/^\d{1,2}$/.test(kn)) continue;
        var gn = parseInt(kn, 10);
        if (gn < 1 || gn > 11) continue;
        visit(v[kn], hint, depth + 1, [gn]);
      }

      var own = extractGrades(v);
      var inhDown = (own && own.length) ? own : inh;

      // 2) сам объект — элемент данных
      var self = hint || subjectHintOf(v);
      var cls = classifyItem(v);
      if (cls === "test") { var t2 = normTest(v, inhDown); if (t2) attach(self, "test", t2); return; }
      if (cls === "topic") { var t3 = normTopic(v, inhDown); if (t3) attach(self, "topic", t3); return; }
      if (cls === "term") { var t4 = normTerm(v, inhDown); if (t4) attach(self, "term", t4); return; }
      if (cls === "question") { return; }

      // 3) идём глубже
      for (var i2 = 0; i2 < keys.length; i2++) {
        visit(v[keys[i2]], self, depth + 1, inhDown);
      }
    }

    var REGISTRY = ["EDU_DATA", "EDU", "EDUDATA", "EDU_CONTENT", "SCHOOL_DATA", "SITE_DATA"];
    var regSet = {};
    for (var r = 0; r < REGISTRY.length; r++) { regSet[REGISTRY[r]] = true; }
    for (var r2 = 0; r2 < REGISTRY.length; r2++) {
      var rv = null;
      try { rv = src[REGISTRY[r2]]; } catch (err2) { rv = null; }
      if (rv && typeof rv === "object") visit(rv, null, 0, null);
    }

    var SKIP = { window: 1, self: 1, document: 1, top: 1, parent: 1, frames: 1, opener: 1, location: 1, navigator: 1, history: 1, localStorage: 1, sessionStorage: 1, console: 1, performance: 1, screen: 1, external: 1, crypto: 1, caches: 1, indexedDB: 1, visualViewport: 1, speechSynthesis: 1, customElements: 1, trustedTypes: 1, event: 1, styleMedia: 1, chrome: 1, origin: 1, name: 1, length: 1, status: 1, closed: 1 };
    var names = [];
    try { names = Object.getOwnPropertyNames(src); } catch (err3) { names = []; }
    for (var n = 0; n < names.length; n++) {
      var nm = names[n];
      if (regSet[nm] || SKIP[nm]) continue;
      if (/^(webkit|on[a-z]+)/i.test(nm)) continue;
      var val = null;
      try { val = src[nm]; } catch (err4) { continue; }
      if (!val || typeof val !== "object") continue;
      visit(val, mapSubjectKey(nm), 0, null);
    }

    var result = {};
    SUBJECTS.forEach(function (s) {
      result[s.key] = { topics: store[s.key].topics, tests: store[s.key].tests, terms: store[s.key].terms };
    });
    return result;
  }

  /* ================= localStorage ================= */

  var RESULTS_KEY = 'edu_results_v1';
  var LAST_KEY = 'edu_last_v1';

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function lsSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (e) { /* хранилище недоступно */ }
  }

  function loadResults() {
    var raw = lsGet(RESULTS_KEY);
    var out = {};
    if (raw) { try { out = JSON.parse(raw) || {}; } catch (e) { out = {}; } }
    return out && typeof out === "object" ? out : {};
  }

  function saveAttempt(testKey, percent, grade) {
    var all = loadResults();
    var cur = all[testKey] || {};
    cur.attempts = (cur.attempts || 0) + 1;
    cur.lastPercent = percent;
    cur.lastGrade = grade;
    cur.lastDate = new Date().toISOString();
    if (cur.bestGrade == null || grade > cur.bestGrade || (grade === cur.bestGrade && percent > (cur.bestPercent || 0))) {
      cur.bestGrade = grade; cur.bestPercent = percent;
    }
    all[testKey] = cur;
    lsSet(RESULTS_KEY, JSON.stringify(all));
    return cur;
  }

  function loadLast() {
    var raw = lsGet(LAST_KEY);
    if (!raw) return null;
    try {
      var v = JSON.parse(raw);
      if (v && SUBJECT_BY_KEY[v.subject] && GRADES.indexOf(v.grade) >= 0 && TABS.indexOf(v.tab) >= 0) return v;
    } catch (e) { /* битый json */ }
    return null;
  }

  function saveLast(subject, grade, tab) {
    lsSet(LAST_KEY, JSON.stringify({ subject: subject, grade: grade, tab: TABS.indexOf(tab) >= 0 ? tab : "theory" }));
  }

  /* ================= состояние ================= */

  var DATA = null;
  var app = null;
  var lastView = null;
  var lastQPos = -1;

  var state = {
    view: 'home',
    subject: null,
    grade: null,
    tab: 'theory',
    quiz: null,
    result: null,
    openTopics: {},
    glossQuery: ''
  };

  function ensureData() {
    if (!DATA) DATA = collectData();
    return DATA;
  }

  function subjectData(key) {
    ensureData();
    return (DATA && DATA[key]) || { topics: [], tests: [], terms: [] };
  }

  function matchesGrade(item, grade) {
    return !item._grades || item._grades.indexOf(grade) >= 0;
  }

  function filterByGrade(arr, grade) {
    var out = [];
    for (var i = 0; i < arr.length; i++) { if (matchesGrade(arr[i], grade)) out.push(arr[i]); }
    return out;
  }

  function topicsFor(key, grade) { return filterByGrade(subjectData(key).topics, grade); }
  function testsFor(key, grade) { return filterByGrade(subjectData(key).tests, grade); }
  function termsFor(key, grade) { return filterByGrade(subjectData(key).terms, grade); }

  function gradeStats(subjKey, grade) {
    var tests = testsFor(subjKey, grade);
    var res = loadResults();
    var passed = 0, best = 0;
    for (var i = 0; i < tests.length; i++) {
      var r = res[tests[i].key];
      if (r && r.bestGrade) { passed++; if (r.bestGrade > best) best = r.bestGrade; }
    }
    return { total: tests.length, passed: passed, best: best };
  }

  /* ================= рендер ================= */

  function emptyHtml(icon, title, text, slim) {
    return "<div class=\"empty" + (slim ? " slim" : "") + "\">" +
      '<div class="eicon">' + icon + '</div>' +
      "<h3>" + title + "</h3>" +
      "<p>" + esc(text) + "</p>" +
      "</div>";
  }

  function tabEmptyText(kind) {
    var any = subjectData(state.subject);
    var hasAny = any.topics.length + any.tests.length + any.terms.length > 0;
    var kindName = { theory: "Теория", tests: "Тесты", glossary: "Справочник" }[kind] || "Материалы";
    var verb = kind === "theory" ? "появится" : "появятся";
    var where = hasAny ? (" для " + state.grade + " класса") : " по этому предмету";
    return kindName + where + " скоро " + verb + ". Загляните позже.";
  }

  function homeHtml() {
    var cards = SUBJECTS.map(function (s) {
      var d = subjectData(s.key);
      var total = d.topics.length + d.tests.length + d.terms.length;
      var stats;
      if (!total) {
        stats = '<p class="stats is-empty">Материалы готовятся</p>';
      } else {
        stats = '<p class="stats">' +
          d.topics.length + " " + plural(d.topics.length, ["тема", "темы", "тем"]) + " · " +
          d.tests.length + " " + plural(d.tests.length, ["тест", "теста", "тестов"]) + " · " +
          d.terms.length + " " + plural(d.terms.length, ["термин", "термина", "терминов"]) +
          "</p>";
      }
      return '<button type="button" class="scard" data-action="open-subject" data-subject="' + s.key + '" style="--c:' + s.color + ';--c-soft:' + s.soft + '">' +
        '<span class="ico">' + s.icon + "</span>" +
        '<span class="scard__name">' + s.name + "</span>" +
        '<span class="desc">' + s.desc + "</span>" +
        stats +
        '<span class="go">Выбрать класс →</span>' +
        "</button>";
    }).join("");

    var last = loadLast();
    var hasAnyData = SUBJECTS.some(function (s) {
      var d = subjectData(s.key);
      return d.topics.length + d.tests.length + d.terms.length > 0;
    });
    var banner = "";
    if (!hasAnyData) {
      banner = '<div class="notice"><span class="nicon">\u23F3</span><div><b>Материалы готовятся.</b> Теория, тесты и справочники по предметам скоро появятся — эта страница заполнится автоматически, как только данные будут добавлены.</div></div>';
    } else if (last) {
      var sj = SUBJECT_BY_KEY[last.subject];
      banner = '<div class="notice notice--continue"><div><b>Продолжить занятия:</b> последний открытый предмет и класс сохранены.</div>' +
        '<button type="button" class="btn" data-action="continue-last" style="--c:' + sj.color + ';--c-soft:' + sj.soft + '">' +
        sj.icon + " " + sj.name + " · " + last.grade + " класс →" +
        "</button></div>";
    }

    return '<header class="topbar"><div class="logo">\uD83C\uDF93</div><div><h1>Учебный тренажёр</h1><p class="sub">Литература · Биология · География · История · 5–11 класс</p></div></header>' +
      banner +
      '<section class="cards" aria-label="Предметы">' + cards + "</section>";
  }

  function gradesHtml() {
    var s = SUBJECT_BY_KEY[state.subject];
    var chips = GRADES.map(function (g) {
      var st = gradeStats(s.key, g);
      var meta;
      if (!st.total) { meta = "Материалы готовятся"; }
      else if (st.passed) { meta = "\u2713 пройдено " + st.passed + " из " + st.total + " · лучшая: " + st.best; }
      else { meta = "Тестов: " + st.total; }
      return '<button type="button" class="chip" data-action="pick-grade" data-grade="' + g + '" style="--c:' + s.color + ';--c-soft:' + s.soft + '">' +
        '<span class="num">' + g + "</span>" +
        '<span class="lbl">класс</span>' +
        '<span class="meta' + (st.passed ? " ok" : "") + '">' + meta + "</span>" +
        "</button>";
    }).join("");
    return '<div class="subhead"><button type="button" class="btn btn-ghost" data-action="home">\u2190 На главную</button></div>' +
      '<div class="center-head"><h2><span class="ico-sm">' + s.icon + '</span> ' + s.name + '</h2><p class="sub">Выберите класс, чтобы открыть теорию, тесты и справочник</p></div>' +
      '<div class="chips">' + chips + "</div>";
  }

  function theoryHtml() {
    var topics = topicsFor(state.subject, state.grade);
    if (!topics.length) return emptyHtml("\uD83D\uDCD6", "Материалы готовятся", tabEmptyText("theory"));
    var setKey = state.subject + "|" + state.grade;
    var openArr = state.openTopics[setKey] || [];
    var items = topics.map(function (t, i) {
      var open = openArr.indexOf(i) >= 0;
      return '<article class="topic' + (open ? " is-open" : "") + '">' +
        '<button type="button" class="topic__head" data-action="toggle-topic" data-i="' + i + '" aria-expanded="' + (open ? "true" : "false") + '">' +
        '<span class="topic__title">' + esc(t.title) + '</span><span class="chev">\u25BE</span>' +
        "</button>" +
        '<div class="topic__body"' + (open ? "" : " hidden") + '><div class="topic__html">' + t.html + "</div></div>" +
        "</article>";
    }).join("");
    return '<p class="panelnote">Нажмите на тему, чтобы раскрыть или свернуть материал.</p><div class="topics">' + items + "</div>";
  }

  function testsHtml() {
    var tests = testsFor(state.subject, state.grade);
    if (!tests.length) return emptyHtml("\uD83D\uDCDD", "Материалы готовятся", tabEmptyText("tests"));
    var res = loadResults();
    var s = SUBJECT_BY_KEY[state.subject];
    var items = tests.map(function (t, i) {
      var r = res[t.key];
      var badge = "";
      if (r && r.bestGrade) {
        badge = ' · <span class="badge" style="background:' + GRADE_COLORS[r.bestGrade] + '">Оценка ' + r.bestGrade + '</span><span class="done">\u2713 пройдено</span>';
      } else {
        badge = ' · <span class="notdone">ещё не пройден</span>';
      }
      return '<article class="tcard"><div class="tcard__info"><h3>' + esc(t.title) + "</h3>" +
        '<p class="meta">' + t.questions.length + " " + plural(t.questions.length, ["вопрос", "вопроса", "вопросов"]) + badge + "</p></div>" +
        '<button type="button" class="btn btn-primary" data-action="start-test" data-i="' + i + '" style="--c:' + s.color + ';--c-soft:' + s.soft + '">Начать тест</button>' +
        "</article>";
    }).join("");
    return '<div class="tests">' + items + "</div>";
  }

  function glossListHtml(subjKey, grade, query) {
    var q = String(query || "").trim().toLowerCase();
    var terms = termsFor(subjKey, grade).filter(function (t) {
      return !q || t.term.toLowerCase().indexOf(q) >= 0;
    });
    if (!terms.length) {
      if (q) {
        return emptyHtml("\uD83D\uDD0E", "Ничего не найдено", 'По запросу «' + query + '» термины не найдены. Попробуйте изменить запрос.', true);
      }
      return emptyHtml("\uD83D\uDD0E", "Термины ещё не добавлены", "Справочник для этого класса пока пуст.", true);
    }
    return terms.map(function (t) {
      return '<div class="term"><div class="term__word">' + esc(t.term) + '</div><div class="term__def">' + esc(t.def || "—") + "</div></div>";
    }).join("");
  }

  function glossCountText(subjKey, grade, query) {
    var q = String(query || "").trim().toLowerCase();
    var n = termsFor(subjKey, grade).filter(function (t) {
      return !q || t.term.toLowerCase().indexOf(q) >= 0;
    }).length;
    if (q) return "Найдено: " + n;
    return n + " " + plural(n, ["термин", "термина", "терминов"]);
  }

  function glossaryHtml() {
    var terms = termsFor(state.subject, state.grade);
    if (!terms.length) return emptyHtml("\uD83D\uDD0D", "Материалы готовятся", tabEmptyText("glossary"));
    return '<input id="gloss-search" class="gloss__search" type="search" placeholder="Поиск по названию термина…" value="' + esc(state.glossQuery) + '" aria-label="Поиск по справочнику">' +
      '<p class="gloss__count" id="gloss-count">' + glossCountText(state.subject, state.grade, state.glossQuery) + "</p>" +
      '<div class="terms" id="gloss-list">' + glossListHtml(state.subject, state.grade, state.glossQuery) + "</div>";
  }

  function subjectHtml() {
    var s = SUBJECT_BY_KEY[state.subject];
    var tabDefs = [
      ["theory", "Теория", topicsFor(state.subject, state.grade).length],
      ["tests", "Тесты", testsFor(state.subject, state.grade).length],
      ["glossary", "Справочник", termsFor(state.subject, state.grade).length]
    ];
    var tabs = tabDefs.map(function (t) {
      var active = state.tab === t[0];
      var label = t[1] + (t[2] ? ' <span class="tabn">' + t[2] + "</span>" : "");
      return '<button type="button" class="tab' + (active ? " is-active" : "") + '" role="tab" aria-selected="' + (active ? "true" : "false") + '" data-action="set-tab" data-tab="' + t[0] + '">' + label + "</button>";
    }).join("");
    var panel = state.tab === "theory" ? theoryHtml() : (state.tab === "tests" ? testsHtml() : glossaryHtml());
    return '<div class="subhead">' +
      '<button type="button" class="btn btn-ghost" data-action="home">\u2190 На главную</button>' +
      '<nav class="crumbs" aria-label="Хлебные крошки">' +
      '<button type="button" class="crumb" data-action="open-subject" data-subject="' + s.key + '">' + s.name + "</button>" +
      '<span class="sep">\u2192</span>' +
      '<span class="crumb cur">' + state.grade + " класс</span>" +
      "</nav></div>" +
      '<div class="tabs" role="tablist">' + tabs + "</div>" +
      panel;
  }

  function quizHtml() {
    var q = state.quiz;
    var s = SUBJECT_BY_KEY[state.subject];
    var total = q.questions.length;
    var cur = q.current;
    var answered = q.answers[cur] != null;
    var isLast = cur >= total - 1;
    var options = q.questions[cur].options.map(function (opt, i) {
      var sel = q.answers[cur] === i;
      return '<button type="button" class="option' + (sel ? " is-selected" : "") + '" data-action="choose-option" data-i="' + i + '">' +
        '<span class="key">' + (LETTERS[i] || i + 1) + "</span>" +
        '<span class="otext">' + esc(opt) + "</span>" +
        "</button>";
    }).join("");
    return '<section class="quiz">' +
      '<div class="quiz__head">' +
      '<button type="button" class="btn btn-ghost" data-action="quit-quiz">\u2190 К списку тестов</button>' +
      '<span class="quiz__title">' + esc(q.title) + "</span>" +
      "</div>" +
      '<div class="quiz__meta"><span>Вопрос ' + (cur + 1) + " из " + total + "</span><span>Ответлено: " +
      q.answers.filter(function (a) { return a != null; }).length + " из " + total + "</span></div>" +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + (cur + 1) + '">' +
      '<div class="progress__fill" style="width:' + Math.round(((cur + 1) / total) * 100) + '%"></div>' +
      "</div>" +
      '<h2 class="qtext">' + esc(q.questions[cur].q) + "</h2>" +
      '<div class="options">' + options + "</div>" +
      '<div class="quiz__nav">' +
      '<button type="button" class="btn btn-ghost" data-action="quiz-prev"' + (cur === 0 ? " disabled" : "") + '>\u2190 Назад</button>' +
      '<button type="button" class="btn btn-primary" data-action="quiz-next"' + (answered ? "" : " disabled") + ' style="--c:' + s.color + ';--c-soft:' + s.soft + '">' + (isLast ? "Завершить тест" : "Далее →") + "</button>" +
      "</div>" +
      "</section>";
  }

  function resultHtml() {
    var r = state.result;
    var s = SUBJECT_BY_KEY[state.subject];
    var items = r.questions.map(function (q, i) {
      var given = r.answers[i];
      var ok = given === q.answer;
      var givenText = given == null ? "нет ответа" : q.options[given];
      return '<li class="review__item ' + (ok ? "ok" : "bad") + '">' +
        '<p class="review__q">' + (i + 1) + ". " + esc(q.q) + "</p>" +
        '<p class="review__line ' + (ok ? "okl" : "badl") + '">' + (ok ? "\u2713" : "\u2717") + " Ваш ответ: " + esc(givenText) + "</p>" +
        '<p class="review__line okl">Правильный ответ: ' + esc(q.options[q.answer]) + "</p>" +
        (q.explain ? '<p class="review__explain">Пояснение: ' + esc(q.explain) + "</p>" : "") +
        "</li>";
    }).join("");
    var note;
    if (r.grade > r.prevBest) {
      note = '<b>Новый лучший результат</b> — оценка сохранена';
      if (r.prevBest) note += " (было: " + r.prevBest + ")";
      note += ".";
    } else {
      note = "Результат сохранён. Лучшая оценка за этот тест: " + (r.best && r.best.bestGrade ? r.best.bestGrade : r.grade) + ".";
    }
    return '<section class="result">' +
      '<div class="result__top">' +
      '<div class="result__badge" style="background:' + GRADE_COLORS[r.grade] + '">' + r.grade + "</div>" +
      "<div><h2>" + GRADE_LABELS[r.grade] + "</h2>" +
      '<p class="scoreline">' + r.correct + " правильных из " + r.total + " · " + r.percent + "%</p>" +
      '<p class="savenote">' + note + "</p></div>" +
      "</div>" +
      '<p class="scale">Шкала оценок: 90–100% → «5» · 70–89% → «4» · 50–69% → «3» · ниже 50% → «2»</p>' +
      '<div class="result__actions">' +
      '<button type="button" class="btn btn-primary" data-action="restart-test" style="--c:' + s.color + ';--c-soft:' + s.soft + '">Пройти заново</button>' +
      '<button type="button" class="btn btn-ghost" data-action="back-to-tests">К списку тестов</button>' +
      "</div>" +
      '<h3 class="review__h">Разбор ответов</h3>' +
      '<ol class="review">' + items + "</ol>" +
      "</section>";
  }

  function render() {
    if (!app) return;
    if (state.view === "quiz" && !state.quiz) state.view = "home";
    if (state.view === "result" && !state.result) state.view = "home";
    if ((state.view === "subject" || state.view === "grades" || state.view === "quiz" || state.view === "result") && !SUBJECT_BY_KEY[state.subject]) state.view = "home";
    var wrap = "";
    if (state.view === "home") {
      wrap = homeHtml();
    } else if (state.view === "grades") {
      wrap = gradesHtml();
    } else {
      var s = SUBJECT_BY_KEY[state.subject];
      var inner;
      if (state.view === "subject") inner = subjectHtml();
      else if (state.view === "quiz") inner = quizHtml();
      else inner = resultHtml();
      wrap = '<div class="subject" style="--c:' + s.color + ';--c-soft:' + s.soft + '">' + inner + "</div>";
    }
    app.innerHTML = wrap;
    if (lastView !== state.view) {
      window.scrollTo(0, 0);
    } else if (state.view === "quiz" && state.quiz && state.quiz.current !== lastQPos) {
      window.scrollTo(0, 0);
    }
    lastView = state.view;
    lastQPos = state.quiz ? state.quiz.current : -1;
  }

  /* ================= события ================= */

  function toggleTopic(btn) {
    var topic = btn.closest(".topic");
    if (!topic) return;
    var i = parseInt(btn.getAttribute("data-i"), 10);
    var setKey = state.subject + "|" + state.grade;
    var arr = state.openTopics[setKey] || (state.openTopics[setKey] = []);
    var idx = arr.indexOf(i);
    var open = topic.classList.toggle("is-open");
    var body = topic.querySelector(".topic__body");
    if (body) body.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && idx < 0) arr.push(i);
    if (!open && idx >= 0) arr.splice(idx, 1);
  }

  function startQuiz(ref) {
    if (!ref || !ref.questions || !ref.questions.length) return;
    var answers = [];
    for (var i = 0; i < ref.questions.length; i++) answers.push(null);
    state.quiz = { testKey: ref.key, title: ref.title, questions: ref.questions, answers: answers, current: 0 };
    state.view = "quiz";
    render();
  }

  function finishQuiz() {
    var q = state.quiz;
    if (!q) return;
    var correct = 0;
    for (var i = 0; i < q.questions.length; i++) {
      if (q.answers[i] === q.questions[i].answer) correct++;
    }
    var total = q.questions.length;
    var percent = percentFor(correct, total);
    var grade = gradeFor(percent);
    var prev = loadResults()[q.testKey];
    var prevBest = prev && prev.bestGrade ? prev.bestGrade : 0;
    var best = saveAttempt(q.testKey, percent, grade);
    state.result = { testRef: { key: q.testKey, title: q.title, questions: q.questions }, questions: q.questions, answers: q.answers.slice(), correct: correct, total: total, percent: percent, grade: grade, prevBest: prevBest, best: best };
    state.view = "result";
    render();
  }

  function onAppClick(e) {
    var t = e.target;
    if (!t || typeof t.closest !== "function") return;
    var btn = t.closest("[data-action]");
    if (!btn || !app.contains(btn)) return;
    var action = btn.getAttribute("data-action");
    switch (action) {
      case "home":
        state.view = "home";
        render();
        break;
      case "open-subject":
        state.subject = btn.getAttribute("data-subject") || state.subject;
        state.view = "grades";
        render();
        break;
      case "continue-last": {
        var last = loadLast();
        if (last) {
          state.subject = last.subject;
          state.grade = last.grade;
          state.tab = last.tab;
          state.glossQuery = "";
          state.view = "subject";
          render();
        }
        break;
      }
      case "pick-grade": {
        var g = parseInt(btn.getAttribute("data-grade"), 10);
        if (GRADES.indexOf(g) >= 0) {
          state.grade = g;
          state.tab = "theory";
          state.glossQuery = "";
          state.view = "subject";
          saveLast(state.subject, state.grade, state.tab);
          render();
        }
        break;
      }
      case "set-tab": {
        var tb = btn.getAttribute("data-tab");
        if (TABS.indexOf(tb) >= 0) {
          state.tab = tb;
          saveLast(state.subject, state.grade, state.tab);
          render();
        }
        break;
      }
      case "toggle-topic":
        toggleTopic(btn);
        break;
      case "start-test": {
        var tests = testsFor(state.subject, state.grade);
        var test = tests[parseInt(btn.getAttribute("data-i"), 10)];
        if (test && test.questions.length) {
          startQuiz({ key: test.key, title: test.title, questions: test.questions });
        }
        break;
      }
      case "choose-option":
        if (state.quiz) {
          var oi = parseInt(btn.getAttribute("data-i"), 10);
          state.quiz.answers[state.quiz.current] = oi;
          render();
        }
        break;
      case "quiz-prev":
        if (state.quiz && state.quiz.current > 0) {
          state.quiz.current--;
          render();
        }
        break;
      case "quiz-next":
        if (state.quiz && state.quiz.answers[state.quiz.current] != null) {
          if (state.quiz.current < state.quiz.questions.length - 1) {
            state.quiz.current++;
            render();
          } else {
            finishQuiz();
          }
        }
        break;
      case "quit-quiz":
      case "back-to-tests":
        state.quiz = null;
        state.view = "subject";
        state.tab = "tests";
        render();
        break;
      case "restart-test":
        if (state.result) startQuiz(state.result.testRef);
        break;
    }
  }

  function onSearchInput(e) {
    var inp = e.target;
    if (!inp || inp.id !== "gloss-search") return;
    state.glossQuery = inp.value;
    var list = document.getElementById("gloss-list");
    var countEl = document.getElementById("gloss-count");
    if (list) list.innerHTML = glossListHtml(state.subject, state.grade, state.glossQuery);
    if (countEl) countEl.textContent = glossCountText(state.subject, state.grade, state.glossQuery);
  }

  /* ================= запуск ================= */

  function init() {
    app = document.getElementById("app");
    if (!app) return;
    ensureData();
    app.addEventListener("click", onAppClick);
    app.addEventListener("input", onSearchInput);
    render();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  /* ================= экспорт для проверки логики (Node) ================= */
  var API = {
    esc: esc, slug: slug, textOf: textOf, plural: plural,
    percentFor: percentFor, gradeFor: gradeFor,
    classifyItem: classifyItem, classifyArray: classifyArray,
    normQuestion: normQuestion, normTest: normTest, normTopic: normTopic, normTerm: normTerm,
    extractGrades: extractGrades, expandGradeRange: expandGradeRange,
    collectData: collectData, mapSubjectKey: mapSubjectKey, testKeyFor: testKeyFor,
    matchesGrade: matchesGrade, filterByGrade: filterByGrade,
    SUBJECTS: SUBJECTS, GRADES: GRADES
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = API; }
})();