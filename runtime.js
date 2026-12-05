// Intérprete mínimo de .dc.html para correr la demo sin servidor (no es el runtime de Claude Design)
// [integración] Lee santa.dc.html por fetch (en el demo era un string en fuente.js) y pasa props.api.
(async function () {
  const src = await (await fetch('santa.dc.html', { cache: 'no-cache' })).text();
  const js = src.split(/<script type="text\/x-dc"[^>]*>/)[1].split('</script>')[0];
  let tpl = src.split('<x-dc>')[1].split('</x-dc>')[0];
  const helmet = tpl.split('<helmet>')[1].split('</helmet>')[0];
  tpl = tpl.split('</helmet>')[1];
  document.head.insertAdjacentHTML('beforeend', helmet);
  const t = document.createElement('template'); t.innerHTML = tpl;
  let id = 0; (function marca(n) { n._id = ++id; n.childNodes.forEach(marca); })(t.content);
  const val = (e, s) => e.split('.').reduce((o, k) => o == null ? o : o[k], Object.assign({ true: true, false: false }, s));
  const txt = (str, s) => str.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_, e) => { const v = val(e, s); return v == null || v === false ? '' : v; });
  const puro = a => { const m = /^\{\{\s*([\w.$]+)\s*\}\}$/.exec(a); return m && m[1]; };
  function virtual(nodes, s, pref, out) {
    for (const n of nodes) {
      const key = pref + n._id;
      if (n.nodeType === 3) out.push({ key, text: txt(n.nodeValue, s) });
      else if (n.nodeType !== 1) continue;
      else if (n.localName === 'sc-if') { if (val(puro(n.getAttribute('value')), s)) virtual(n.childNodes, s, key + '.', out); }
      else if (n.localName === 'sc-for') {
        (val(puro(n.getAttribute('list')), s) || []).forEach((it, i) => virtual(n.childNodes, Object.assign({}, s, { [n.getAttribute('as')]: it }), key + '[' + i + '].', out));
      } else out.push({ key, tpl: n, s, kids: virtual(n.childNodes, s, pref, []) });
    }
    return out;
  }
  const refs = [];
  function aplica(el, v) {
    for (const a of v.tpl.attributes) {
      const name = a.name, p = puro(a.value);
      if (name.startsWith('hint-')) continue;
      if (name === 'ref') { if (!el._ref) { el._ref = true; refs.push([val(p, v.s), el]); } continue; }
      if (name.startsWith('on')) {
        let ev = name.slice(2); if (ev === 'change') ev = 'input';
        el._h = el._h || {};
        if (!(ev in el._h)) el.addEventListener(ev, e => el._h[ev] && el._h[ev](e));
        el._h[ev] = val(p, v.s); continue;
      }
      const value = p ? val(p, v.s) : txt(a.value, v.s);
      el._a = el._a || {};
      if (el._a[name] === value) continue;
      el._a[name] = value;
      if (name === 'value' && el.localName === 'input') { if (el.value !== String(value)) el.value = value; }
      else if (value === false && !name.startsWith('aria-')) el.removeAttribute(name);
      else el.setAttribute(name, value);
    }
  }
  function parcha(dom, vs) {
    const viejos = new Map([...dom.childNodes].filter(n => n._k).map(n => [n._k, n]));
    let cursor = dom.firstChild;
    for (const v of vs) {
      let el = viejos.get(v.key);
      if (el) viejos.delete(v.key);
      else { el = v.tpl ? document.createElementNS(v.tpl.namespaceURI, v.tpl.localName) : document.createTextNode(''); el._k = v.key; }
      if (v.tpl) aplica(el, v); else if (el.nodeValue !== v.text) el.nodeValue = v.text;
      if (el !== cursor) dom.insertBefore(el, cursor); else cursor = cursor.nextSibling;
      if (v.tpl) parcha(el, v.kids);
    }
    viejos.forEach(n => n.remove());
  }
  let inst, pendiente = false;
  const raiz = document.getElementById('app');
  function pinta() { pendiente = false; parcha(raiz, virtual(t.content.childNodes, inst.renderVals(), '', [])); while (refs.length) { const [f, el] = refs.shift(); f && f(el); } }
  class DCLogic { constructor(p) { this.props = p || {}; } setState(u) { Object.assign(this.state, typeof u === 'function' ? u(this.state) : u); if (!pendiente) { pendiente = true; queueMicrotask(pinta); } } }
  const C = new Function('DCLogic', js + ';return Component')(DCLogic);
  const url = new URLSearchParams(location.search);
  const desde = url.get('desde'), nom = url.get('nombre'), idi = url.get('idioma');
  // Los atajos ?desde=... muestran pantallas con datos de ejemplo: ahí no se conecta la API.
  const props = Object.assign(desde ? { desde } : { api: window.SantaApi }, nom ? { nombre: nom } : {}, idi ? { idioma: idi } : {});
  inst = new C(props); window.C = inst;
  pinta(); inst.componentDidMount && inst.componentDidMount();
})();
