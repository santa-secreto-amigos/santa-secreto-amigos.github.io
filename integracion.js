/*
 * Adaptador entre la experiencia "Santa Secreto" (santa.dc.html) y el backend de Google Apps Script.
 * Traduce los datos al vocabulario del diseño. El componente lo recibe como props.api.
 * Sesión: un token guardado en este teléfono (localStorage). El acceso es nombre y apellido + PIN de 4 números.
 */
(function () {
  var LLAVE = 'santa.token';
  var memoria = '';

  function direccion() {
    var url = (window.SANTA_CONFIG && window.SANTA_CONFIG.url) || '';
    // Solo en pruebas locales se puede apuntar a otro backend con ?api=
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      var m = /[?&]api=([^&]+)/.exec(location.search);
      if (m) url = decodeURIComponent(m[1]);
    }
    return url;
  }

  function leeToken() { try { return localStorage.getItem(LLAVE) || memoria; } catch (e) { return memoria; } }
  function ponToken(t) { memoria = t || ''; try { if (t) localStorage.setItem(LLAVE, t); else localStorage.removeItem(LLAVE); } catch (e) {} }

  /* Errores de la conexión: siempre dicen qué pasó, que lo escrito sigue ahí y qué hacer (español e inglés). */
  var E = {
    sinInternet: { codigo: 'sin-internet', red: true,
      mensaje: 'Tu teléfono no tiene internet en este momento. Conéctate a Wi-Fi o a tus datos y vuelve a intentarlo; lo que escribiste sigue en tu pantalla.',
      mensajeEn: 'Your phone has no internet right now. Connect to Wi-Fi or mobile data and try again; what you typed is still on your screen.' },
    lento: { codigo: 'lento', red: true,
      mensaje: 'El servidor tardó demasiado en responder (pasa cuando hay muchas personas al mismo tiempo). Espera unos segundos y vuelve a intentarlo; lo que escribiste sigue en tu pantalla.',
      mensajeEn: 'The server took too long to answer (it happens when many people are on at once). Wait a few seconds and try again; what you typed is still on your screen.' },
    conexion: { codigo: 'conexion', red: true,
      mensaje: 'No pudimos conectarnos con el servidor. Revisa tu conexión (Wi-Fi o datos) y vuelve a intentarlo; lo que escribiste sigue en tu pantalla.',
      mensajeEn: "We couldn't reach the server. Check your connection (Wi-Fi or mobile data) and try again; what you typed is still on your screen." },
    inesperada: { codigo: 'inesperada', red: true,
      mensaje: 'El servidor contestó algo que no entendimos (suele pasar si Google está saturado). Espera un minuto y vuelve a intentarlo. Si sigue igual, avisa al organizador.',
      mensajeEn: "The server answered with something we didn't understand (it usually happens when Google is busy). Wait a minute and try again. If it keeps happening, tell the organizer." },
    sinDireccion: { codigo: 'config', red: true,
      mensaje: 'La página no tiene configurada la dirección del servidor. Avisa al organizador.',
      mensajeEn: 'The page has no server address configured. Tell the organizer.' }
  };
  function deServidor(d) { return { codigo: d.codigo || 'datos', mensaje: d.mensaje || E.inesperada.mensaje, mensajeEn: d.mensajeEn || d.mensaje || E.inesperada.mensajeEn }; }
  function ES(e) { return e && e.mensaje ? e : E.conexion; }

  /* POST con cuerpo text/plain: es una "solicitud simple" y no dispara preflight de CORS (Apps Script no lo contesta). */
  function pide(cuerpo) {
    var url = direccion();
    if (!url || /PEGA-AQUI/.test(url)) return Promise.reject(E.sinDireccion);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.reject(E.sinInternet);
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var vencio = false;
    var plazo = setTimeout(function () { vencio = true; if (ctl) ctl.abort(); }, 30000);
    return fetch(url, {
      method: 'POST', redirect: 'follow', signal: ctl ? ctl.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cuerpo)
    }).then(function (r) {
      return r.text().then(function (txt) {
        var datos;
        try { datos = JSON.parse(txt); } catch (e) { throw E.inesperada; }
        if (!datos.ok) throw deServidor(datos);
        return datos;
      });
    }, function () { throw vencio ? E.lento : (typeof navigator !== 'undefined' && navigator.onLine === false ? E.sinInternet : E.conexion); })
      .then(function (d) { clearTimeout(plazo); return d; }, function (e) { clearTimeout(plazo); throw e; });
  }

  function aSesion(d) {
    var g = d.general || {};
    var reglas = g.reglas || {};
    return {
      estado: 'ok', devMode: false, esAdmin: false, identidad: d.yo.nombre,
      reglas: { min: reglas.min, max: reglas.max, casillas: 3, minimo: 2 },
      fechaLimite: g.fechaLimite || null, horaLimite: g.horaLimite || '', horaRevela: g.horaRevela || '', cerrado: !!g.cerrado, sorteoHecho: !!g.sorteoHecho, fechaRevela: g.fechaRevela || null,
      fechaEvento: g.fechaEvento || null, lugarEvento: g.lugarEvento || '', momentoEs: '', momentoEn: '',
      yo: { nombre: d.yo.nombre, guardados: d.yo.ideas, vision: d.yo.vision || '', bloqueado: !!g.sorteoHecho }
    };
  }

  window.SantaApi = {
    /* estado: 'ok' | 'sin-identidad' | 'sin-red' */
    sesion: function () {
      var token = leeToken();
      if (!token) return Promise.resolve({ estado: 'sin-identidad' });
      return pide({ a: 'sesion', token: token }).then(function (d) {
        if (d.estado !== 'ok') { ponToken(''); return { estado: 'sin-identidad', vencida: true }; }
        return aSesion(d);
      }, function (e) { return e && e.red ? { estado: 'sin-red', mensaje: e.mensaje, mensajeEn: e.mensajeEn } : { estado: 'sin-identidad', vencida: !!(e && e.codigo === 'sesion') }; });
    },

    /* { nuevo, nombre, pin } -> { estado: 'ok', ... } | { estado: 'error', mensaje } */
    acceso: function (datos) {
      return pide({ a: 'acceso', nuevo: !!datos.nuevo, nombre: datos.nombre, apellido: datos.apellido, pin: datos.pin }).then(function (d) {
        ponToken(d.token);
        return aSesion(d);
      }, function (e) { e = ES(e); return { estado: 'error', codigo: e.codigo, mensaje: e.mensaje, mensajeEn: e.mensajeEn }; });
    },

    /* Guarda las casillas (null = vacía) y, si se pasa, el texto "algo de mí". Rechaza con { mensaje }. */
    guardar: function (guardados, vision) {
      var cuerpo = {
        a: 'guardar', token: leeToken(),
        ideas: guardados.map(function (g) {
          return g ? { titulo: g.titulo, link: g.link || '', link2: g.link2 || '', razon: g.razon || '', precio: g.precio } : null;
        })
      };
      if (vision !== undefined && String(vision).trim()) cuerpo.vision = vision;
      return pide(cuerpo).then(function () { return {}; }, function (e) { throw ES(e); });
    },

    /* { sorteo: false, sorteoHecho } o { sorteo: true, persona: { nombre, departamento, listo, vision, obsequios } } */
    miSanta: function () {
      return pide({ a: 'miSanta', token: leeToken() }).then(function (d) {
        if (!d.sorteo) return { sorteo: false, sorteoHecho: !!d.sorteoHecho };
        var p = d.persona;
        return {
          sorteo: true,
          persona: {
            nombre: p.nombre, departamento: '', listo: p.listo, vision: p.vision || '',
            obsequios: p.obsequios.map(function (g) { return { titulo: g.titulo, precio: g.precio, razon: g.razon || '', link: g.link || '', link2: g.link2 || '' }; })
          }
        };
      });
    },

    salir: function () { var t = leeToken(); ponToken(''); return t ? pide({ a: 'salir', token: t }).then(function () { return {}; }, function () { return {}; }) : Promise.resolve({}); },
    irAlLoginDePrueba: function () {}
  };
})();
