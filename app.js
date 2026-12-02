{
/* ---------- sample database ---------- */
const SEED = `
CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, major TEXT, year INTEGER, city TEXT);
CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT, department TEXT, credits INTEGER);
CREATE TABLE enrollments (student_id INTEGER, course_id INTEGER, grade INTEGER);
INSERT INTO students VALUES
 (1,'Sara','CS',3,'Riyadh'),(2,'Omar','IS',2,'Jeddah'),(3,'Lina','CS',4,'Dammam'),
 (4,'Faisal','IT',1,'Hafr Al-Batin'),(5,'Noura','Data Science',3,'Riyadh'),(6,'Khalid','CS',2,'Hafr Al-Batin'),
 (7,'Maha','IS',4,'Jeddah'),(8,'Yousef','IT',3,'Riyadh'),(9,'Reem','Data Science',2,'Dammam'),
 (10,'Turki','CS',1,'Riyadh'),(11,'Hana','IT',4,'Hafr Al-Batin'),(12,'Majed','IS',3,NULL);
INSERT INTO courses VALUES
 (1,'Intro to Programming','CS',3),(2,'Databases','IS',3),(3,'Data Structures','CS',4),
 (4,'Web Development','IT',3),(5,'Networks','IT',3),(6,'Machine Learning','Data Science',4),
 (7,'Operating Systems','CS',3),(8,'Statistics','Data Science',3);
INSERT INTO enrollments VALUES
 (1,1,95),(1,2,88),(1,3,91),(1,7,NULL),
 (2,2,79),(2,4,85),(2,1,72),
 (3,3,97),(3,6,93),(3,7,89),(3,2,90),
 (4,1,68),(4,4,NULL),
 (5,6,94),(5,8,90),(5,2,84),
 (6,1,81),(6,3,76),
 (7,2,92),(7,4,88),(7,5,NULL),
 (8,4,83),(8,5,79),(8,1,87),
 (9,8,86),(9,6,NULL),
 (11,5,91),(11,4,95),(11,7,84),
 (12,2,65),(12,1,NULL);`;

const NOTES = {
  students: '12 students. Majed has no city (NULL).',
  courses: '8 courses across 4 departments.',
  enrollments: 'Who took what. grade is NULL while a course is in progress. Turki has no rows here.'
};

const PRESETS = [
  {name:'Basics', sql:`SELECT name, major\nFROM students\nWHERE year >= 3\nORDER BY name;`},
  {name:'JOIN', sql:`SELECT s.name, c.title, e.grade\nFROM enrollments e\nJOIN students s ON s.id = e.student_id\nJOIN courses c ON c.id = e.course_id\nWHERE e.grade >= 90\nORDER BY e.grade DESC;`},
  {name:'GROUP BY', sql:`SELECT major, COUNT(*) AS students\nFROM students\nGROUP BY major\nORDER BY students DESC;`},
  {name:'HAVING + LIMIT', sql:`SELECT c.title, ROUND(AVG(e.grade), 1) AS avg_grade, COUNT(*) AS taken\nFROM enrollments e\nJOIN courses c ON c.id = e.course_id\nWHERE e.grade IS NOT NULL\nGROUP BY c.title\nHAVING COUNT(*) >= 4\nORDER BY avg_grade DESC\nLIMIT 2;`},
  {name:'LEFT JOIN', sql:`SELECT s.name, COUNT(e.course_id) AS courses\nFROM students s\nLEFT JOIN enrollments e ON e.student_id = s.id\nGROUP BY s.name\nORDER BY courses, s.name;`},
  {name:'NULL trap', sql:`SELECT name, city\nFROM students\nWHERE city <> 'Riyadh';`},
  {name:'Alias mistake', sql:`SELECT name, year * 10 AS score\nFROM students\nWHERE score > 20;`}
];

const RUN_ORDER = ['FROM','JOIN','WHERE','GROUP BY','HAVING','SELECT','ORDER BY','LIMIT'];
const WRITTEN = ['SELECT','FROM','JOIN','WHERE','GROUP BY','HAVING','ORDER BY','LIMIT'];

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let db = null, steps = [], cur = 0, srcSQL = '';

/* ---------- query splitting ---------- */
const MAIN = ['select','from','where','group by','having','order by','limit'];
function scan(sql) {
  const marks = [];
  let i = 0, depth = 0;
  const n = sql.length;
  const word = /[A-Za-z0-9_]/;
  const re = /^(select|from|where|group\s+by|having|order\s+by|limit|union|intersect|except|with|(?:natural\s+)?(?:(?:left|right|full)(?:\s+outer)?\s+|inner\s+|cross\s+)?join)\b/i;
  while (i < n) {
    const ch = sql[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      i++;
      while (i < n && sql[i] !== close) i++;
      i++; continue;
    }
    if (ch === '-' && sql[i + 1] === '-') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (ch === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (ch === '(') { depth++; i++; continue; }
    if (ch === ')') { depth--; i++; continue; }
    if (depth === 0 && word.test(ch) && (i === 0 || !word.test(sql[i - 1]))) {
      const m = sql.slice(i, i + 40).match(re);
      if (m) {
        const kw = m[1].toLowerCase().replace(/\s+/g, ' ');
        marks.push({kw: /join$/.test(kw) ? 'join' : kw, text: m[1], start: i, end: i + m[1].length});
        i += m[1].length; continue;
      }
    }
    i++;
  }
  return marks;
}

function splitTop(text, sepRe) {
  // split on a separator regex only at paren depth 0 and outside strings
  const out = []; let depth = 0, last = 0, q = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"') { q = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0) {
      const m = text.slice(i).match(sepRe);
      if (m && m.index === 0) { out.push(text.slice(last, i)); i += m[0].length - 1; last = i + 1; }
    }
  }
  out.push(text.slice(last));
  return out.map(s => s.trim()).filter(Boolean);
}

function parse(sqlIn) {
  let sql = sqlIn.replace(/\s+$/, '');
  if (sql.endsWith(';')) sql = sql.slice(0, -1);
  if (!sql.trim()) throw {friendly: 'Type a query first.'};
  const marks = scan(sql);
  if (marks.some(m => ['union','intersect','except','with'].includes(m.kw)))
    throw {friendly: 'This tool shows one SELECT at a time. UNION, INTERSECT, EXCEPT and WITH aren’t supported yet.'};
  const main = marks.filter(m => MAIN.includes(m.kw));
  if (!main.length || main[0].kw !== 'select' || sql.slice(0, main[0].start).trim())
    throw {friendly: 'Start with SELECT. This tool explains SELECT queries (it never changes the data).'};
  if (/;/.test(sql.replace(/'[^']*'/g, '')))
    throw {friendly: 'Run one query at a time (remove the extra semicolon).'};
  const cl = {};
  let lastIdx = -1;
  main.forEach((m, k) => {
    const idx = MAIN.indexOf(m.kw);
    if (cl[m.kw]) throw {friendly: `${m.kw.toUpperCase()} appears twice.`};
    if (idx < lastIdx) throw {friendly: `${m.kw.toUpperCase()} is in the wrong place. The written order is SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT.`};
    lastIdx = idx;
    const end = k + 1 < main.length ? main[k + 1].start : sql.length;
    cl[m.kw] = {start: m.start, end, body: sql.slice(m.end, end).trim()};
  });
  if (!cl.from) throw {friendly: 'Add a FROM clause so SQL knows which table to read.'};
  for (const k of Object.keys(cl)) if (!cl[k].body) throw {friendly: `${k.toUpperCase()} needs something after it.`};

  // FROM: base + joins
  const joins = marks.filter(m => m.kw === 'join' && m.start > cl.from.start && m.start < cl.from.end);
  const baseEnd = joins.length ? joins[0].start : cl.from.end;
  const base = {start: cl.from.start, end: baseEnd, text: sql.slice(cl.from.start + 4, baseEnd).trim()};
  const js = joins.map((j, k) => {
    const end = k + 1 < joins.length ? joins[k + 1].start : cl.from.end;
    const seg = sql.slice(j.end, end).trim();
    const parts = splitTop(seg, /^\s(on|using)\b/i);
    return {start: j.start, end, type: j.text.replace(/\s+/g, ' ').toUpperCase(), seg, table: parts[0], full: sql.slice(j.start, end).trim()};
  });
  return {sql, cl, base, joins: js};
}

function sourceOf(text) {
  const m = text.trim().match(/^([A-Za-z_]\w*)(?:\s+(?:as\s+)?([A-Za-z_]\w*))?$/i);
  if (!m) return null;
  return {table: m[1], ref: m[2] || m[1]};
}

function tableCols(t) {
  const r = db.exec(`PRAGMA table_info("${t.replace(/"/g, '')}")`);
  return r.length ? r[0].values.map(v => v[1]) : null;
}

function colsExpr(sources, qualify) {
  if (sources.some(s => !s || !s.cols)) return '*';
  return sources.map(s => s.cols.map(c => qualify ? `${s.ref}."${c}" AS "${s.ref}.${c}"` : `${s.ref}."${c}" AS "${c}"`).join(', ')).join(', ');
}

function q(sql) {
  const r = db.exec(sql);
  if (!r.length) return {cols: [], rows: []};
  return {cols: r[0].columns, rows: r[0].values};
}

function aliases(selectBody) {
  const a = []; const re = /\bas\s+("?)([A-Za-z_]\w*)\1/gi; let m;
  while ((m = re.exec(selectBody))) a.push(m[2].toLowerCase());
  return a;
}

function friendlyError(e, stepKey, p) {
  const msg = (e && e.message) || String(e);
  const nc = msg.match(/no such column: ([\w.]+)/i);
  if (nc) {
    const col = nc[1].split('.').pop().toLowerCase();
    if (p.cl.select && aliases(p.cl.select.body).includes(col) && ['WHERE','GROUP BY','HAVING'].includes(stepKey))
      return {title: `“${nc[1]}” doesn’t exist yet at ${stepKey}.`, text: `<code>${esc(nc[1])}</code> is an alias made in SELECT, and SELECT runs <b>after</b> ${stepKey}. Repeat the expression instead (for example <code>WHERE year * 10 &gt; 20</code>). SQLite and MySQL quietly allow some of these, but SQL Server and PostgreSQL don’t, so it’s a good habit to avoid it.`, raw: msg};
    return {title: `There’s no column called “${nc[1]}”.`, text: 'Check the spelling and which table it belongs to. All tables and columns are listed under Sample tables.', raw: msg};
  }
  const amb = msg.match(/ambiguous column name: ([\w.]+)/i);
  if (amb) return {title: `“${amb[1]}” is in more than one table.`, text: `After a JOIN, two tables can share a column name. Say which one you mean, like <code>s.${esc(amb[1])}</code> or <code>e.${esc(amb[1])}</code>.`, raw: msg};
  const nt = msg.match(/no such table: (\w+)/i);
  if (nt) return {title: `There’s no table called “${nt[1]}”.`, text: 'The tables here are students, courses and enrollments.', raw: msg};
  if (/misuse of aggregate/i.test(msg)) return {title: 'Aggregate used too early.', text: 'COUNT(), SUM(), AVG() work on groups, and groups only exist after GROUP BY. Use them in SELECT or HAVING, not in WHERE.', raw: msg};
  return {title: 'SQLite couldn’t run this.', text: 'Check for a missing comma, bracket or quote near the part shown below.', raw: msg};
}

/* ---------- build steps ---------- */
function build(sqlText) {
  const p = parse(sqlText);
  const {cl} = p;
  const out = [];
  // full query check first (syntax)
  let finalRes;
  try { finalRes = q(p.sql); } catch (e) {
    const f = friendlyError(e, 'SELECT', p);
    // still try steps so the error lands on the right step
    p.finalError = f;
  }

  const baseSrcs = splitTop(p.base.text, /^,/).map(sourceOf);
  baseSrcs.forEach(s => s && (s.cols = tableCols(s.table)));
  const joinSrcs = p.joins.map(j => { const s = sourceOf(j.table); if (s) s.cols = tableCols(s.table); return s; });
  const all = [...baseSrcs, ...joinSrcs];
  const qualify = all.length > 1;
  const fullFrom = p.sql.slice(cl.from.start + 4, cl.from.end).trim();
  const fromCols = colsExpr(all, qualify);
  const W = cl.where ? cl.where.body : null;
  const G = cl['group by'] ? cl['group by'].body : null;
  const H = cl.having ? cl.having.body : null;
  const S = cl.select.body;
  const O = cl['order by'] ? cl['order by'].body : null;
  const L = cl.limit ? cl.limit.body : null;
  const whereSql = W ? ` WHERE ${W}` : '';
  const gx = G ? splitTop(G, /^,/) : [];

  const push = s => { out.push(s); return s; };
  const guard = (key, fn) => {
    try { return fn(); } catch (e) {
      push({key, error: friendlyError(e, key, p), ranges: []});
      throw {stop: true};
    }
  };

  try {
    // FROM
    guard('FROM', () => {
      const bc = colsExpr(baseSrcs, baseSrcs.length > 1);
      const r = q(`SELECT ${bc} FROM ${p.base.text}`);
      const names = baseSrcs.map(s => s ? s.table : '?');
      push({key: 'FROM', label: 'FROM', ranges: [[p.base.start, p.base.end]], ...r,
        title: baseSrcs.length > 1 ? 'Combine every row with every row' : `Start with the ${names[0]} table`,
        text: (baseSrcs.length > 1 ? `Listing tables with commas pairs every row with every row. ` : '') +
          `SQL doesn’t start at SELECT. It first grabs ${baseSrcs.length > 1 ? 'the tables' : `the whole <code>${esc(names[0])}</code> table`}: ${plural(r.rows.length, 'row')}, every column.` +
          (p.joins.length ? ` Other tables get joined next.` : ''),
        before: null, after: r.rows.length});
    });

    // JOINs
    p.joins.forEach((j, k) => {
      guard('JOIN', () => {
        const fromK = p.sql.slice(cl.from.start + 4, j.end).trim();
        const srcs = [...baseSrcs, ...joinSrcs.slice(0, k + 1)];
        const r = q(`SELECT ${colsExpr(srcs, true)} FROM ${fromK}`);
        const prev = out[out.length - 1].after;
        const left = /^LEFT/.test(j.type);
        const t = joinSrcs[k] ? joinSrcs[k].table : 'the next table';
        push({key: 'JOIN', label: j.type, ranges: [[j.start, j.end]], ...r,
          title: `${j.type} ${t}`,
          text: left
            ? `Each row on the left is matched with rows in <code>${esc(t)}</code> where the ON condition is true. A LEFT JOIN keeps left rows with <b>no</b> match too, filling the right side with NULL.`
            : /CROSS/.test(j.type) ? `Every row is paired with every row of <code>${esc(t)}</code>.`
            : `Each row is matched with the rows in <code>${esc(t)}</code> where the ON condition is true. Rows with no match disappear. Columns are now labelled by table so you can tell them apart.`,
          before: prev, after: r.rows.length, nullCols: left});
      });
    });

    // WHERE
    let afterWhere = out[out.length - 1].after;
    if (W) guard('WHERE', () => {
      const r = q(`SELECT ${fromCols}, CASE WHEN (${W}) THEN 1 ELSE 0 END AS __k FROM ${fullFrom}`);
      const kept = r.rows.filter(x => x[x.length - 1] === 1).length;
      const unknown = q(`SELECT COUNT(*) FROM ${fullFrom} WHERE (${W}) IS NULL`).rows[0][0];
      push({key: 'WHERE', label: 'WHERE', ranges: [[cl.where.start, cl.where.end]],
        cols: r.cols.slice(0, -1), rows: r.rows.map(x => x.slice(0, -1)), state: r.rows.map(x => x[x.length - 1] === 1 ? '' : 'drop'),
        title: 'Filter the rows',
        text: `Every row is checked against <code>${esc(W)}</code>. Rows where it isn’t true are thrown away.` +
          (unknown ? ` <b>${plural(unknown, 'row')}</b> ${unknown === 1 ? 'was' : 'were'} dropped because the check gave NULL (unknown), not false. NULL never equals or differs from anything, so use <code>IS NULL</code> / <code>IS NOT NULL</code> to test for it.` : ''),
        before: r.rows.length, after: kept});
      afterWhere = kept;
    });

    // GROUP BY
    let groupKeep = null, groupCount = null, grouped = null;
    if (G) guard('GROUP BY', () => {
      const r = q(`SELECT ${fromCols}, ${gx.map((g, i) => `(${g}) AS __g${i}`).join(', ')} FROM ${fullFrom}${whereSql} ORDER BY ${gx.map((g, i) => `__g${i}`).join(', ')}`);
      const ng = gx.length;
      const keys = r.rows.map(x => JSON.stringify(x.slice(-ng)));
      const labels = r.rows.map(x => gx.map((g, i) => `${g} = ${x[x.length - ng + i] === null ? 'NULL' : x[x.length - ng + i]}`).join(', '));
      groupCount = new Set(keys).size;
      grouped = {cols: r.cols.slice(0, -ng), rows: r.rows.map(x => x.slice(0, -ng)), keys, labels};
      push({key: 'GROUP BY', label: 'GROUP BY', ranges: [[cl['group by'].start, cl['group by'].end]], ...grouped,
        title: `Put rows into ${plural(groupCount, 'group')}`,
        text: `Rows with the same <code>${esc(G)}</code> go into the same bucket. From here on, each bucket will become <b>one</b> row, which is why SELECT can only show the grouped column(s) or aggregates like <code>COUNT(*)</code>, <code>AVG()</code>, <code>SUM()</code>.`,
        before: afterWhere, after: groupCount, afterUnit: 'group'});
    });

    // HAVING
    if (H && G) guard('HAVING', () => {
      const r = q(`SELECT ${gx.map((g, i) => `(${g}) AS __g${i}`).join(', ')}, CASE WHEN (${H}) THEN 1 ELSE 0 END AS __h FROM ${fullFrom}${whereSql} GROUP BY ${G}`);
      const pass = new Map(r.rows.map(x => [JSON.stringify(x.slice(0, -1)), x[x.length - 1] === 1]));
      groupKeep = pass;
      const keptG = [...pass.values()].filter(Boolean).length;
      push({key: 'HAVING', label: 'HAVING', ranges: [[cl.having.start, cl.having.end]], ...grouped,
        state: grouped.keys.map(k => pass.get(k) ? '' : 'drop'),
        title: 'Filter the groups',
        text: `HAVING is WHERE for groups. It checks <code>${esc(H)}</code> once per group, so it can use <code>COUNT()</code> or <code>AVG()</code>. WHERE couldn’t, because groups didn’t exist yet when it ran.`,
        before: groupCount, after: keptG, afterUnit: 'group'});
    });

    // SELECT
    const coreSql = `SELECT ${S} FROM ${fullFrom}${whereSql}${G ? ` GROUP BY ${G}` : ''}${H ? ` HAVING ${H}` : ''}`;
    let selRows;
    guard('SELECT', () => {
      const r = q(coreSql);
      selRows = r.rows.length;
      const agg = /\b(count|sum|avg|min|max|group_concat|total)\s*\(/i.test(S);
      const al = aliases(S);
      const distinct = /^distinct\b/i.test(S);
      const prev = out[out.length - 1];
      push({key: 'SELECT', label: 'SELECT', ranges: [[cl.select.start, cl.select.end]], ...r,
        title: 'Now pick the columns',
        text: `Only now does SQL work out the columns you asked for` +
          (G ? `, one row per group` : agg ? `. There’s no GROUP BY, so the aggregate squashes all rows into one` : '') + `.` +
          (al.length ? ` Aliases like <code>${esc(al[0])}</code> are created here, which is why WHERE and GROUP BY can’t use them, but ORDER BY can.` : '') +
          (distinct ? ' DISTINCT then removes duplicate rows.' : ''),
        before: prev.afterUnit === 'group' ? prev.after : prev.after, beforeUnit: prev.afterUnit, after: r.rows.length});
    });

    // ORDER BY
    if (O) guard('ORDER BY', () => {
      const r = q(`${coreSql} ORDER BY ${O}`);
      const orderCols = splitTop(O, /^,/).map(x => x.replace(/\s+(asc|desc)$/i, '').trim().toLowerCase());
      push({key: 'ORDER BY', label: 'ORDER BY', ranges: [[cl['order by'].start, cl['order by'].end]], ...r,
        hl: r.cols.map(c => orderCols.includes(c.toLowerCase()) || orderCols.some(o => o.split('.').pop() === c.toLowerCase())),
        title: 'Sort the result',
        text: `Rows are sorted by <code>${esc(O)}</code>. Without ORDER BY, the order isn’t guaranteed, even if it looks sorted.`,
        before: selRows, after: r.rows.length});
    });

    // LIMIT
    if (L) guard('LIMIT', () => {
      const r = q(`${coreSql}${O ? ` ORDER BY ${O}` : ''}`);
      let n = null, off = 0, m;
      if ((m = L.match(/^(\d+)\s*$/))) n = +m[1];
      else if ((m = L.match(/^(\d+)\s+offset\s+(\d+)$/i))) { n = +m[1]; off = +m[2]; }
      else if ((m = L.match(/^(\d+)\s*,\s*(\d+)$/))) { off = +m[1]; n = +m[2]; }
      const real = q(p.sql).rows.length;
      const state = r.rows.map((_, i) => n === null ? '' : (i >= off && i < off + n ? '' : 'drop'));
      push({key: 'LIMIT', label: 'LIMIT', ranges: [[cl.limit.start, cl.limit.end]], ...r, state,
        title: n !== null ? `Keep ${off ? `rows ${off + 1}–${off + n}` : `the first ${plural(n, 'row')}`}` : 'Limit the rows',
        text: `LIMIT runs last. It doesn’t make the query smarter, it just cuts the finished list.` + (O ? '' : ' Without ORDER BY, which rows you get isn’t guaranteed.'),
        before: r.rows.length, after: real});
    });
  } catch (e) { if (!e.stop) throw e; }

  return {p, steps: out};
}

/* ---------- render ---------- */
function renderStrips() {
  const present = new Set(steps.filter(s => !s.error).map(s => s.key));
  const errKey = (steps.find(s => s.error) || {}).key;
  const now = steps[cur] ? steps[cur].key : null;
  const chip = (k, clickable) => {
    const has = present.has(k) || k === errKey;
    const cls = `kw${has ? ' on' : ' off'}${k === now ? ' now' : ''}`;
    if (clickable && has) {
      const idx = steps.findIndex(s => s.key === k);
      return `<button class="${cls}" type="button" data-go="${idx}">${k}</button>`;
    }
    return `<span class="${cls}">${k}</span>`;
  };
  $('written').innerHTML = WRITTEN.map(k => chip(k, false)).join('');
  $('runorder').innerHTML = RUN_ORDER.map(k => chip(k, true)).join('<span class="arr" aria-hidden="true">→</span>');
}

function cell(v) {
  if (v === null) return '<td><span class="null">NULL</span></td>';
  if (typeof v === 'number') return `<td class="num">${esc(Number.isInteger(v) ? v : Math.round(v * 100) / 100)}</td>`;
  return `<td>${esc(v)}</td>`;
}

function tableHTML(s) {
  if (!s.cols || !s.cols.length) return '<div class="empty">No columns.</div>';
  if (!s.rows.length) return `<table><thead><tr>${s.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead></table><div class="empty">No rows.</div>`;
  const MAX = 300;
  let body = '', lastKey = null, band = 0;
  s.rows.slice(0, MAX).forEach((r, i) => {
    const st = s.state ? s.state[i] : '';
    if (s.keys) {
      if (s.keys[i] !== lastKey) {
        band++; lastKey = s.keys[i];
        const size = s.keys.filter(k => k === s.keys[i]).length;
        body += `<tr class="gsep ${st}"><td colspan="${s.cols.length}">${esc(s.labels[i])} · ${plural(size, 'row')}</td></tr>`;
      }
    }
    const g = s.keys ? (band % 2 ? ' ga' : ' gb') : '';
    body += `<tr class="${st}${g}">${r.map(cell).join('')}</tr>`;
  });
  const more = s.rows.length > MAX ? `<div class="empty">Showing ${MAX} of ${s.rows.length} rows.</div>` : '';
  const numCol = s.cols.map((_, i) => s.rows.some(r => r[i] !== null) && s.rows.every(r => r[i] === null || typeof r[i] === 'number'));
  return `<table><thead><tr>${s.cols.map((c, i) => `<th class="${s.hl && s.hl[i] ? 'hl' : ''}${numCol[i] ? ' num' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>${more}`;
}

function qviewHTML(ranges) {
  const t = srcSQL;
  if (!ranges || !ranges.length) return esc(t);
  const [a, b] = ranges[0];
  const hit = t.slice(a, b).replace(/\s+$/, '');
  const e = a + hit.length;
  return `<span class="dim">${esc(t.slice(0, a))}</span><mark>${esc(hit)}</mark><span class="dim">${esc(t.slice(e))}</span>`;
}

function renderStep(animate) {
  renderStrips();
  const s = steps[cur];
  const box = $('step');
  if (!s) { box.innerHTML = '<div class="empty">Nothing to show.</div>'; return; }
  const total = steps.length;
  const navHTML = `<div class="nav">
      <button class="ghost" type="button" id="prev" ${cur === 0 ? 'disabled' : ''}>← Previous</button>
      <span class="pos">Step ${cur + 1} of ${total}</span>
      <button class="run" type="button" id="next" ${cur === total - 1 ? 'disabled' : ''}>Next step →</button>
    </div>`;
  if (s.error) {
    box.innerHTML = `<div class="stephead"><div><p class="stepname">Stopped at ${esc(s.key)}</p><h2>${esc(s.error.title)}</h2></div></div>
      <div class="err"><b>What happened</b>${s.error.text}<code class="raw">${esc(s.error.raw)}</code></div>${navHTML}`;
  } else {
    const unit = s.afterUnit || 'row';
    const beforeUnit = s.beforeUnit || (s.key === 'HAVING' ? 'group' : 'row');
    const countHTML = `<div class="count">${s.before !== null && s.before !== undefined && (s.before !== s.after || beforeUnit !== unit) ? `<span class="was">${plural(s.before, beforeUnit)}</span>` : ''}<b>${s.after}</b><span>${unit}${s.after === 1 ? '' : 's'}${s.key === 'WHERE' || s.key === 'HAVING' || s.key === 'LIMIT' ? ' kept' : ''}</span></div>`;
    box.innerHTML = `<div class="stephead">
        <div><p class="stepname">Step ${cur + 1} · ${esc(s.label)}</p><h2>${esc(s.title)}</h2><p class="explain">${s.text}</p></div>
        ${countHTML}
      </div>
      <pre class="qview">${qviewHTML(s.ranges)}</pre>
      ${navHTML}
      <div class="tablebox${animate ? ' fresh' : ''}">${tableHTML(s)}</div>
      ${cur === total - 1 ? '<p class="note">That’s the final result. Change the query above and run it again, or try another example.</p>' : ''}`;
  }
  $('prev').onclick = () => go(cur - 1);
  $('next').onclick = () => go(cur + 1);
}

function go(i) {
  if (i < 0 || i >= steps.length || i === cur) return;
  cur = i; renderStep(true);
}

function fit() {
  const t = $('sql');
  t.style.height = 'auto';
  t.style.height = Math.max(150, t.scrollHeight + 2) + 'px';
}

function run(fromHash) {
  fit();
  srcSQL = $('sql').value;
  let res;
  try { res = build(srcSQL); }
  catch (e) {
    steps = []; cur = 0; renderStrips();
    $('step').innerHTML = `<div class="err"><b>${esc(e.friendly || 'Couldn’t read this query.')}</b>${e.friendly ? '' : `<code class="raw">${esc(e.message || e)}</code>`}</div>`;
    return;
  }
  steps = res.steps; cur = 0;
  // the full query failed but every step ran: show the SQLite error at the end
  if (res.p.finalError && !steps.some(s => s.error)) steps.push({key: 'SELECT', error: res.p.finalError, ranges: []});
  renderStep(true);
  if (!fromHash) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
}

function renderPresets(active) {
  $('presets').innerHTML = PRESETS.map((p, i) => `<button class="chip" type="button" data-p="${i}" aria-pressed="${i === active}">${esc(p.name)}</button>`).join('');
}

function renderSchema() {
  $('schema').innerHTML = ['students','courses','enrollments'].map(t => {
    const info = db.exec(`PRAGMA table_info(${t})`)[0].values;
    const n = db.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0];
    return `<div class="tcard"><h4>${t}<small>${n} rows</small></h4>
      <ul>${info.map(c => `<li>${esc(c[1])}<span>${esc(c[2].toLowerCase())}</span></li>`).join('')}</ul>
      <p class="note" style="margin:0 0 12px">${esc(NOTES[t])}</p>
      <button class="chip" type="button" data-browse="${t}">Show all rows</button></div>`;
  }).join('');
}

/* hash sharing: #q=<base64url> */
const enc = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.p !== undefined) {
    const i = +t.dataset.p;
    $('sql').value = PRESETS[i].sql; renderPresets(i); run();
  } else if (t.dataset.go !== undefined) go(+t.dataset.go);
  else if (t.dataset.browse) {
    $('sql').value = `SELECT *\nFROM ${t.dataset.browse};`; renderPresets(-1); run();
    $('sql').scrollIntoView({behavior: 'smooth', block: 'center'});
  }
});
$('run').addEventListener('click', () => { renderPresets(-1); run(); });
$('sql').addEventListener('input', fit);
$('sql').addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); renderPresets(-1); run(); }
});
document.addEventListener('keydown', e => {
  if (e.target.closest('textarea,input')) return;
  if (e.key === 'ArrowRight') go(cur + 1);
  if (e.key === 'ArrowLeft') go(cur - 1);
});
$('share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}#q=${enc($('sql').value)}`;
  try { history.replaceState(null, '', url); } catch (e) {}
  try { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; }
  catch (e) { $('share').textContent = 'Link is in the address bar'; }
  setTimeout(() => { $('share').textContent = 'Copy link'; }, 2200);
});

/* ---------- start ---------- */
initSqlJs({locateFile: f => f}).then(SQL => {
  db = new SQL.Database();
  db.run(SEED);
  renderSchema();
  let start = 3, fromHash = false;
  const h = location.hash.match(/^#q=([\w-]+)/);
  if (h) { try { $('sql').value = dec(h[1]); start = -1; fromHash = true; } catch (e) {} }
  if (start >= 0) $('sql').value = PRESETS[start].sql;
  renderPresets(start);
  run(fromHash);
}).catch(err => {
  $('step').innerHTML = `<div class="err"><b>The database couldn’t load.</b>Try refreshing the page. <code class="raw">${esc(err && err.message || err)}</code></div>`;
});
}
