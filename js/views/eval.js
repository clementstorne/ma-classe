import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { useStore, mutate, classById, studentsOf, groupsOf, etabOf } from '../store.js';
import { Modal, Field, Empty, toast } from './common.js';
import { studentStats, questionAverage, evalAverage } from '../logic.js';
import { fmtNum, parseScore, uid, displayName, seatLabels, classColor, fromISO } from '../util.js';
import { go } from '../router.js';

const f1 = n => (n == null ? '' : (Math.round(n * 10) / 10).toString().replace('.', ','));

const FIRST_W = 160, COL_W = 76;
export function Eval({ id, q }) {
  const d = useStore();
  const ev = d.evals.find(e => e.id === id);
  const [sel, setSel] = useState(null);        // { sid, qid }
  const [struct, setStruct] = useState(q.edit === '1');
  const [meta, setMeta] = useState(false);
  const [bad, setBad] = useState(false);
  const [bilan, setBilan] = useState(false);
  const [transposed, setTransposed] = useState(() => { try { return localStorage.getItem('transposed') === '1'; } catch { return false; } });
  const [printing, setPrinting] = useState(false);
  const [pick, setPick] = useState(false);
  const [pgroup, setPgroup] = useState('');
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 200);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  const inp = useRef();
  const cls = ev && classById(d, ev.classId);

  useEffect(() => { if (sel) { setBad(false); const el = document.querySelector('td.q.sel'); el && el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (inp.current) { inp.current.value = ''; if (matchMedia('(pointer:fine)').matches) inp.current.focus(); } } }, [sel && sel.sid, sel && sel.qid]);

  if (!ev || !cls) return html`<${Empty} title="Évaluation introuvable"><a class="btn" href="#/classes">Retour</a><//>`;
  const classStuds = studentsOf(d, ev.classId);
  const lab = seatLabels(classStuds);
  const sById = Object.fromEntries(classStuds.map(s => [s.id, s]));
  const studs = classStuds;
  const comps = d.settings.comps;
  const usedComps = comps.filter(c => ev.exercises.some(x => x.questions.some(qq => (qq.comps || []).includes(c))));
  const stats = Object.fromEntries(studs.map(s => [s.id, studentStats(ev, s.id, comps, s)]));
  const ids = studs.map(s => s.id);
  const allQ = ev.exercises.flatMap(x => x.questions);
  const maxTotal = ev.exercises.reduce((n, x) => n + x.questions.reduce((m, qq) => m + qq.max, 0), 0);

  /* colonnes / lignes logiques */
  const items = [];
  for (const ex of ev.exercises) { for (const qq of ex.questions) items.push({ kind: 'q', ex, q: qq }); items.push({ kind: 'tot', ex }); }
  items.push({ kind: 'adj' }, { kind: 'note' }, { kind: 'n20' });

  const setScore = (sid, qid, v) => mutate(dd => {
    const e = dd.evals.find(x => x.id === id); const sc = e.scores[sid] ||= {};
    if (v === null) delete sc[qid]; else { sc[qid] = v; if (typeof v === 'number' && e.absent) delete e.absent[sid]; }
  });
  const sIndex = sid => ids.indexOf(sid), qIndex = qid => allQ.findIndex(x => x.id === qid);
  function move(dir) {            // dir: 'next' | 'down' | 'up' | 'left' | 'right'
    if (!sel) return;
    let si = sIndex(sel.sid), qi = qIndex(sel.qid);
    const adv = d.settings.advance;
    if (dir === 'next') {
      if (adv === 'exercise') {
        const ex = ev.exercises.find(x => x.questions.some(qq => qq.id === sel.qid));
        const a = qIndex(ex.questions[0].id), b = a + ex.questions.length - 1;
        qi++;
        if (qi > b) { qi = a; si++; if (si >= ids.length) { si = 0; qi = b + 1; } }
      } else if (adv === 'question') { qi++; if (qi >= allQ.length) { qi = 0; si++; } } else { si++; if (si >= ids.length) { si = 0; qi++; } }
      if (si >= ids.length || qi >= allQ.length) { setSel(null); return; }
    } else {
      // flèches : "vertical" = élèves en lignes → élève ; en colonnes → question
      const vert = dir === 'down' || dir === 'up', sign = (dir === 'down' || dir === 'right') ? 1 : -1;
      if (vert === !transposed) si += sign; else qi += sign;
      si = Math.max(0, Math.min(ids.length - 1, si)); qi = Math.max(0, Math.min(allQ.length - 1, qi));
    }
    setSel({ sid: ids[si], qid: allQ[qi].id });
  }
  function toggleAbsent() {
    if (!sel) return;
    mutate(dd => { const e = dd.evals.find(x => x.id === id); e.absent ||= {}; if (e.absent[sel.sid]) delete e.absent[sel.sid]; else e.absent[sel.sid] = true; });
  }
  function commit(v, advance = true) {
    if (!sel) return;
    const qq = allQ.find(x => x.id === sel.qid);
    if (typeof v === 'number' && v > qq.max + 1e-9) { setBad(true); toast(`Maximum ${fmtNum(qq.max)} pour cette question`); return; }
    setScore(sel.sid, sel.qid, v);
    if (advance) move('next');
  }
  function onKey(e) {
    if (e.key === 'Enter') { const v = parseScore(e.target.value); if (v === undefined) { setBad(true); return; } commit(v === null ? null : v); e.target.value = ''; }
    else if (e.key === 'Escape') setSel(null);
    else if (e.target.value === '' && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); move({ ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }[e.key]); }
    else if (e.target.value === '' && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); toggleAbsent(); }
    else if (e.target.value === '' && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); commit('x'); }
    else if (e.target.value === '' && e.key === '-') { e.preventDefault(); commit('-'); }
    else if (e.key === 'Delete' || (e.key === 'Backspace' && e.target.value === '')) { e.preventDefault(); commit(null, false); }
    else setBad(false);
  }

  function askAdjust(s) {
    const cur = (ev.adjust && ev.adjust[s.id]) || 0;
    const r = prompt(`Bonus / malus de points pour ${displayName(s)} (ex. -1 ou 0,5 ; vide = aucun)`, cur ? fmtNum(cur) : '');
    if (r === null) return;
    const v = r.trim() === '' ? 0 : Number(r.replace(',', '.'));
    if (!Number.isFinite(v)) return toast('Valeur invalide');
    mutate(dd => { const e = dd.evals.find(x => x.id === id); e.adjust ||= {}; if (v) e.adjust[s.id] = v; else delete e.adjust[s.id]; });
  }
  const qcell = (s, item) => {
    const v = (ev.scores[s.id] || {})[item.q.id];
    const on = sel && sel.sid === s.id && sel.qid === item.q.id;
    let c = 'q';
    if (v === 'x') c += ' x'; else if (v === '-') c += ' dash'; else if (v === undefined) c += stats[s.id].absent ? ' absent' : ' blank';
    else if (v === item.q.max && v > 0) c += ' full'; else if (v === 0) c += ' zero';
    if (on) c += ' sel';
    if (sel && (transposed ? sel.sid === s.id : sel.qid === item.q.id)) c += ' colsel';
    if (sel && (transposed ? sel.qid === item.q.id : sel.sid === s.id)) c += ' rowsel';
    return html`<td key=${item.q.id} class=${c} onClick=${() => setSel({ sid: s.id, qid: item.q.id })}>${v === undefined ? '' : v === 'x' ? 'x' : v === '-' ? '–' : fmtNum(v)}</td>`;
  };
  const cell = (s, item) => {
    const st = stats[s.id];
    if (item.kind === 'q') return qcell(s, item);
    if (item.kind === 'tot') { const t = st.perEx[item.ex.id]; return html`<td class="tot">${st.entered ? fmtNum(t.total) : ''}</td>`; }
    if (item.kind === 'adj') return html`<td class="q" title="Bonus / malus" onClick=${() => askAdjust(s)}>${st.adj ? (st.adj > 0 ? '+' : '') + fmtNum(st.adj) : ''}</td>`;
    if (item.kind === 'note') return html`<td class="tot">${st.absent ? 'Abs' : st.entered ? fmtNum(st.final) + '/' + fmtNum(st.max) : ''}</td>`;
    if (item.kind === 'n20') return html`<td class="tot">${st.absent ? 'Abs' : st.note == null ? '' : f1(st.note)}${st.note != null && st.noteMax === 20 && st.max !== 20 ? html`<small class="muted">/20</small>` : ''}</td>`;
    const lv = st.levels[item.c];
    return html`<td class=${'lvl ' + (lv ? 'lv' + lv : '')}>${lv || ''}</td>`;
  };
  const head = item => item.kind === 'q' ? html`${item.q.label}<br /><small class="muted">/${fmtNum(item.q.max)}</small>`
    : item.kind === 'tot' ? 'Total' : item.kind === 'adj' ? '±' : item.kind === 'note' ? 'Points' : item.kind === 'n20' ? 'Note' : item.c.slice(0, 4) + '.';
  const foot = item => {
    if (item.kind === 'q') { const a = questionAverage(ev, item.q, ids); return a ? Math.round(a.pct) + '%' : ''; }
    if (item.kind === 'tot') { const v = studs.map(s => stats[s.id]).filter(x => x.entered).map(x => x.perEx[item.ex.id].total); return v.length ? fmtNum(v.reduce((a, b) => a + b, 0) / v.length) : ''; }
    if (item.kind === 'adj') return '';
    if (item.kind === 'n20') { const a = evalAverage(ev, ids, comps, sById); return a == null ? '' : f1(a); }
    if (item.kind === 'note') { const v = studs.map(s => stats[s.id]).filter(x => x.entered).map(x => x.final); return v.length ? fmtNum(v.reduce((a, b) => a + b, 0) / v.length) : ''; }
    const lv = studs.map(s => stats[s.id].levels[item.c]).filter(Boolean);
    return lv.length ? f1(lv.reduce((a, b) => a + b, 0) / lv.length) : '';
  };

  const avg = evalAverage(ev, ids, comps, sById);
  const nGraded = studs.filter(s => stats[s.id].note != null).length;
  const exSpan = ex => ex.questions.length + 1;
  const selS = sel && d.students.find(s => s.id === sel.sid), selQ = sel && allQ.find(x => x.id === sel.qid);
  const quick = [];
  if (selQ) { const step = selQ.max <= 1 ? 0.25 : 0.5; for (let v = 0; v <= selQ.max + 1e-9; v += step) quick.push(Math.round(v * 1000) / 1000); if (Math.abs(quick[quick.length - 1] - selQ.max) > 1e-9) quick.push(selQ.max); }

  return html`<div class="page fitcol" style="max-width:none">
    <div class="page-head"><a class="btn ghost" href=${'#/class/' + ev.classId + '/evaluations'}>‹ ${cls.name}</a><h1>${ev.name}</h1>
      <span class="sub">${avg == null ? 'aucune note saisie' : `moyenne ${f1(avg)} · ${nGraded}/${studs.length} élèves notés · barème ${fmtNum(maxTotal)}`}</span><span class="grow"></span>
      <select class="inp" style="width:auto;min-height:34px;padding:4px 10px" value=${d.settings.advance} aria-label="Ordre de saisie" onChange=${e => mutate(dd => { dd.settings.advance = e.target.value; })}>
        <option value="student">Saisie par question</option><option value="question">Saisie par élève</option><option value="exercise">Saisie par exercice</option></select>
      <button class="btn small" onClick=${() => { const v = !transposed; setTransposed(v); try { localStorage.setItem('transposed', v ? '1' : '0'); } catch { /* */ } }}>⇄ ${transposed ? 'Élèves en lignes' : 'Élèves en colonnes'}</button>
      <button class="btn small" onClick=${() => setBilan(true)}>Bilan des compétences</button>
      <button class="btn small" onClick=${() => { if (groupsOf(cls).length) setPick(true); else { setPgroup(''); setPrinting(true); } }}>Exporter en PDF</button>
      <button class="btn small" onClick=${() => setStruct(true)}>✎ Barème et compétences</button>
      <button class="btn small" onClick=${() => setMeta(true)}>⚙</button></div>
    ${pick ? html`<${Modal} title="Exporter en PDF" onClose=${() => setPick(false)}><div class="col" style="gap:8px">${['', ...groupsOf(cls)].map(g => html`<button class="btn" key=${g} onClick=${() => { setPgroup(g); setPick(false); setPrinting(true); }}>${g || 'Toute la classe'}</button>`)}</div><//>` : null}
    ${printing ? html`<${PrintEval} ev=${ev} cls=${cls} studs=${pgroup ? studs.filter(x => x.group === pgroup) : studs} stats=${stats} maxTotal=${maxTotal} group=${pgroup} />` : null}
    <div class="gridwrap"><table class="g" style=${{ width: (FIRST_W + (transposed ? studs.length + 1 : items.length) * COL_W) + 'px', '--cc': classColor(cls) }}>
      <colgroup><col style=${{ width: FIRST_W + 'px' }} />${Array.from({ length: transposed ? studs.length + 1 : items.length }, () => html`<col style=${{ width: COL_W + 'px' }} />`)}</colgroup>
      ${!transposed ? html`
        <thead><tr><th class="stk" rowspan="2">Élève</th>
          ${ev.exercises.map(ex => html`<th class="exh" colspan=${exSpan(ex)}><span style=${{ left: FIRST_W + 10 + 'px' }}>${ex.title}</span></th>`)}<th colspan="3">Note</th></tr>
          <tr>${items.map(it => html`<th class=${it.kind === 'q' ? (sel && sel.qid === it.q.id ? 'colsel' : '') : 'tot'}>${head(it)}</th>`)}</tr></thead>
        <tbody>${studs.map(s => html`<tr key=${s.id}><th class=${'stk' + (sel && sel.sid === s.id ? ' rowsel' : '')}>${lab[s.id]}</th>${items.map(it => cell(s, it))}</tr>`)}</tbody>
        <tfoot><tr><th class="stk">Moyenne / réussite</th>${items.map(it => html`<td>${foot(it)}</td>`)}</tr></tfoot>`
      : html`
        <thead><tr><th class="stk"></th>${studs.map(s => html`<th class=${sel && sel.sid === s.id ? 'colsel' : ''} style="height:42px;padding:2px 4px;overflow:hidden;text-overflow:ellipsis">${lab[s.id]}</th>`)}<th class="tot">Moy.</th></tr></thead>
        <tbody>${items.map((it, i) => {
          const first = it.kind === 'q' && (i === 0 || items[i - 1].kind === 'tot');
          return html`${first ? html`<tr><th class="stk exr" colspan=${studs.length + 2}><span>${it.ex.title}</span></th></tr>` : null}
            <tr key=${it.kind + (it.q ? it.q.id : it.ex ? it.ex.id : it.c || '')}><th class=${'stk' + (it.kind === 'q' && sel && sel.qid === it.q.id ? ' rowsel' : '')}>${it.kind === 'q' ? html`${it.q.label} <small class="muted">/${fmtNum(it.q.max)}</small>` : it.kind === 'comp' ? it.c : it.kind === 'adj' ? 'Bonus / malus' : head(it)}</th>
              ${studs.map(s => cell(s, it))}<td class="tot">${foot(it)}</td></tr>`;
        })}</tbody>`}
    </table></div>
    ${sel && selS && selQ ? html`<div class="entry">
      <div class="who"><b>${displayName(selS)}</b><div class="muted small">${selQ.label} · sur ${fmtNum(selQ.max)}${(selQ.comps || []).length ? ' · ' + selQ.comps.join(', ') : ''}</div></div>
      <div class="qk">${quick.map(v => html`<button class=${v === selQ.max ? 'pri' : ''} onClick=${() => commit(v)}>${fmtNum(v)}</button>`)}
        <button class=${stats[sel.sid] && stats[sel.sid].absent ? 'pri' : ''} onClick=${toggleAbsent} title="Élève absent à cette évaluation">Abs</button><button onClick=${() => commit('x')} title="Non évalué">x</button><button onClick=${() => commit('-')} title="Non traité">–</button><button onClick=${() => commit(null, false)} title="Effacer">⌫</button></div>
      <input ref=${inp} class=${bad ? 'bad' : ''} inputmode="decimal" placeholder="points" onKeyDown=${onKey} aria-label="Points" />
      <button class="btn" onClick=${() => move('next')}>Suivant ›</button><button class="btn ghost" onClick=${() => setSel(null)}>✕</button></div>` : null}
    ${bilan ? html`<${Bilan} ev=${ev} studs=${studs} lab=${lab} stats=${stats} comps=${usedComps} onClose=${() => setBilan(false)} />` : null}
    ${struct ? html`<${Structure} ev=${ev} onClose=${() => setStruct(false)} />` : null}
    ${meta ? html`<${Meta} ev=${ev} onClose=${() => setMeta(false)} />` : null}
  </div>`;
}

function Meta({ ev, onClose }) {
  const d = useStore();
  const set = p => mutate(dd => Object.assign(dd.evals.find(e => e.id === ev.id), p));
  function del() {
    if (!confirm(`Supprimer l'évaluation « ${ev.name} » et toutes ses notes ?`)) return;
    mutate(dd => { dd.evals = dd.evals.filter(e => e.id !== ev.id); });
    onClose(); go(`/class/${ev.classId}/evaluations`);
  }
  return html`<${Modal} title="Évaluation" onClose=${onClose} foot=${html`<button class="btn danger" onClick=${del}>Supprimer</button><span class="grow"></span><button class="btn primary" onClick=${onClose}>OK</button>`}>
    <${Field} label="Nom"><input value=${ev.name} onInput=${e => set({ name: e.target.value })} /><//>
    <${Field} label="Date"><input type="date" value=${ev.date} onInput=${e => e.target.value && set({ date: e.target.value })} /><//><//>`;
}

function Structure({ ev, onClose }) {
  const d = useStore();
  const [ex, setEx] = useState(() => JSON.parse(JSON.stringify(ev.exercises)));
  const comps = d.settings.comps;
  const upd = (ei, fn) => { const c = JSON.parse(JSON.stringify(ex)); fn(c[ei]); setEx(c); };
  function save() {
    for (const e of ex) for (const q of e.questions) if (!(q.max > 0)) return toast('Chaque question doit avoir un barème > 0');
    const keep = new Set(ex.flatMap(e => e.questions.map(q => q.id)));
    mutate(dd => {
      const e = dd.evals.find(x => x.id === ev.id);
      e.exercises = ex;
      for (const sc of Object.values(e.scores)) for (const k of Object.keys(sc)) if (!keep.has(k)) delete sc[k];
    });
    onClose();
  }
  return html`<${Modal} title="Barème et compétences" wide onClose=${onClose} foot=${html`<button class="btn" onClick=${onClose}>Annuler</button><button class="btn primary" onClick=${save}>Enregistrer</button>`}>
    ${ex.map((e, ei) => html`<div class="exbox" key=${e.id}>
      <div class="row"><input class="inp" style="flex:1;font-weight:700" value=${e.title} onInput=${v => upd(ei, x => { x.title = v.target.value; })} />
        <button class="btn small danger" onClick=${() => { if (confirm('Supprimer cet exercice ?')) setEx(ex.filter((_, i) => i !== ei)); }}>Supprimer l'exercice</button></div>
      ${e.questions.map((qq, qi) => html`<div key=${qq.id} class="col" style="gap:6px"><div class="qrow">
          <input class="inp" value=${qq.label} aria-label="Libellé" onInput=${v => upd(ei, x => { x.questions[qi].label = v.target.value; })} />
          <input class="inp" inputmode="decimal" key=${qq.id} defaultValue=${fmtNum(qq.max)} aria-label="Barème" onInput=${v => { const n = Number(v.target.value.replace(',', '.')); upd(ei, x => { x.questions[qi].max = Number.isFinite(n) ? n : 0; }); }} />
          <div class="comp-chips">${comps.map(c => html`<button class=${(qq.comps || []).includes(c) ? 'on' : ''} onClick=${() => upd(ei, x => { const a = x.questions[qi].comps ||= []; const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); else a.push(c); })}>${c}</button>`)}</div>
          <button class="btn small ghost" aria-label="Supprimer la question" onClick=${() => upd(ei, x => { x.questions.splice(qi, 1); })}>🗑</button></div></div>`)}
      <div><button class="btn small" onClick=${() => upd(ei, x => { x.questions.push({ id: uid(), label: String(x.questions.length + 1), max: 1, comps: [] }); })}>＋ Question</button></div></div>`)}
    <div><button class="btn" onClick=${() => setEx([...ex, { id: uid(), title: 'Exercice ' + (ex.length + 1), questions: [{ id: uid(), label: '1', max: 1, comps: [] }] }])}>＋ Exercice</button></div><//>`;
}

function Bilan({ ev, studs, lab, stats, comps, onClose }) {
  return html`<${Modal} wide title=${'Bilan des compétences · ' + ev.name} onClose=${onClose} foot=${html`<button class="btn primary" onClick=${onClose}>Fermer</button>`}>
    ${!comps.length ? html`<p class="muted">Aucune compétence n'est rattachée aux questions de cette évaluation.</p>` : html`
    <div class="gridwrap" style="max-height:62dvh"><table class="bilan">
      <thead><tr><th class="stk">Élève</th>${comps.map(c => html`<th>${c}</th>`)}</tr></thead>
      <tbody>${studs.map(s => html`<tr key=${s.id}><th class="stk">${lab[s.id]}</th>${comps.map(c => { const lv = stats[s.id].levels[c]; return html`<td>${lv ? html`<i class=${'lvc lv-' + lv}>${lv}</i>` : null}</td>`; })}</tr>`)}</tbody>
    </table></div>`}<//>`;
}

/* Export PDF (impression) : une ligne par élève, le détail des points par question, regroupé par exercice. */
function PrintEval({ ev, cls, studs, stats, maxTotal, group }) {
  const f = n => (n == null ? '' : (Math.round(n * 100) / 100).toString().replace('.', ','));
  const graded = studs.map(s => stats[s.id]).filter(x => x.entered && !x.absent);
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const avg = mean(graded.map(x => x.final));
  const anyAdj = studs.some(s => stats[s.id].adj);
  const col = classColor(cls);
  const ids = studs.map(s => s.id);
  const date = ev.date ? fromISO(ev.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const cell = (sid, q) => { const v = (ev.scores[sid] || {})[q.id]; return v === '-' ? html`<b class="dash">–</b>` : v === 'x' ? 'x' : typeof v === 'number' ? f(v) : ''; };
  return html`<div class="print-area pe"><style>@media print{@page{size:A4 landscape;margin:0}}</style>
    <h2 style=${{ borderColor: col }}>${ev.name}<small>${cls.name}${group ? ' · ' + group : ''}${date ? ' · ' + date : ''}${avg == null ? '' : ' · moyenne ' + f(avg)} · barème ${fmtNum(maxTotal)}</small></h2>
    <table class="pet">
      <thead><tr><th rowspan="2" class="nm">Élève</th>${ev.exercises.map(ex => html`<th key=${ex.id} colspan=${ex.questions.length + 1}>${ex.title}</th>`)}${anyAdj ? html`<th rowspan="2">±</th>` : null}<th rowspan="2">Note</th></tr>
        <tr>${ev.exercises.map(ex => [...ex.questions.map(q => html`<th key=${q.id} class="q">${q.label}<small>/${fmtNum(q.max)}</small></th>`), html`<th key=${'t' + ex.id} class="t">Total</th>`])}</tr></thead>
      <tbody>${studs.map(s => { const st = stats[s.id]; return html`<tr key=${s.id}><th class="nm">${displayName(s)}</th>
        ${ev.exercises.map(ex => [...ex.questions.map(q => html`<td key=${q.id}>${st.absent ? '' : cell(s.id, q)}</td>`), html`<td key=${'t' + ex.id} class="t">${st.absent || !st.entered ? '' : f(st.perEx[ex.id].total)}</td>`])}
        ${anyAdj ? html`<td>${st.adj ? (st.adj > 0 ? '+' : '') + f(st.adj) : ''}</td>` : null}
        <td class="t">${st.absent ? 'Abs' : st.entered ? f(st.final) + '/' + f(st.max) : ''}</td></tr>`; })}</tbody>
      <tfoot><tr><th class="nm">Moyenne</th>${ev.exercises.map(ex => [...ex.questions.map(q => html`<td key=${q.id}></td>`), html`<td key=${'t' + ex.id} class="t">${f(mean(graded.map(x => x.perEx[ex.id].total)))}</td>`])}${anyAdj ? html`<td></td>` : null}<td class="t">${f(avg)}</td></tr></tfoot>
    </table></div>`;
}
