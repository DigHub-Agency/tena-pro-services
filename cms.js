/* Tena Pro Services — conteúdo editável pelo /admin.
   Lê o JSON salvo no Supabase (tabela site_content) e aplica por cima do HTML.
   Dentro do iframe do /admin (?cms-preview=1) também recebe edições ao vivo. */
(function () {
  var SITE = 'tena-pro-services';
  var SB_URL = 'https://ismevncqzkdybmuepfvh.supabase.co';
  var SB_KEY = 'sb_publishable_4ReC_ujpwdPOh4fn41To8w__-kJBkOO';
  var PREVIEW = /[?&]cms-preview=1/.test(location.search) && window.parent !== window;
  var TEXT_SEL = 'h1,h2,h3,h4,p,li,.btn,.eyebrow,.hero-stat b,.hero-stat span,.nav-links a,label,blockquote,cite';

  window.TENA_CMS = { site: SITE, url: SB_URL, key: SB_KEY };
  document.documentElement.classList.add('cms-loading');

  var resolveReady;
  window.cmsReady = new Promise(function (r) { resolveReady = r; });
  var done = false;
  function finish() {
    if (done) return; done = true;
    document.documentElement.classList.remove('cms-loading');
    resolveReady();
  }
  setTimeout(finish, 1500); // nunca deixa o site travado se o banco demorar

  var fields = {}; // key -> {el, kind, def}
  var defaults = null;

  function sectionName(el) {
    var s = el.closest('section, header, footer, nav, #mobileNav');
    if (!s) return 'Geral';
    if (s.tagName === 'HEADER' || s.tagName === 'NAV') return 'Menu';
    if (s.id === 'mobileNav') return 'Menu (celular)';
    if (s.tagName === 'FOOTER') return 'Rodapé';
    if (s.classList.contains('hero')) return 'Topo (Hero)';
    var h = s.querySelector('h2, h1');
    return h ? h.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : (s.id || 'Seção');
  }

  function index() {
    var roots = document.querySelectorAll('body > header, body > nav, #mobileNav, main, body > footer');
    var counter = {};
    var cands = [];
    roots.forEach(function (r) {
      r.querySelectorAll(TEXT_SEL + ',img').forEach(function (el) {
        if (el.closest('form') && el.tagName !== 'H3') return;
        if (el.closest('script,style,svg')) return;
        cands.push(el);
      });
    });
    var set = new Set(cands);
    cands.forEach(function (el) {
      var kind = el.tagName === 'IMG' ? 'img' : 'text';
      if (kind === 'text') {
        // só o elemento "folha": se contém outro candidato, pula
        var inner = el.querySelectorAll(TEXT_SEL + ',img');
        for (var i = 0; i < inner.length; i++) if (set.has(inner[i])) return;
        if (!el.textContent.trim()) return;
      }
      var tag = el.tagName.toLowerCase();
      counter[tag] = (counter[tag] || 0) + 1;
      var key = tag + '-' + counter[tag];
      el.setAttribute('data-cms', key);
      fields[key] = {
        el: el, kind: kind, section: sectionName(el),
        def: kind === 'img' ? el.getAttribute('src') : el.innerHTML.trim()
      };
    });
    var tel = document.querySelector('a[href^="tel:"]');
    var mail = document.querySelector('a[href^="mailto:"]');
    defaults = {
      phone: tel ? tel.textContent.trim() : '',
      email: mail ? mail.getAttribute('href').replace('mailto:', '') : ''
    };
  }

  var current = { phone: null, email: null };
  function replaceAllText(from, to) {
    if (!from || from === to) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var n; while ((n = w.nextNode())) if (n.nodeValue.indexOf(from) > -1) n.nodeValue = n.nodeValue.split(from).join(to);
  }

  function apply(data) {
    data = data || {};
    var text = data.text || {}, img = data.img || {};
    Object.keys(fields).forEach(function (k) {
      var f = fields[k];
      if (f.kind === 'img') {
        var src = img[k] || f.def;
        if (f.el.getAttribute('src') !== src) f.el.setAttribute('src', src);
      } else {
        var html = text[k] != null && text[k] !== '' ? text[k] : f.def;
        if (f.el.getAttribute('data-cms-html') !== html) {
          f.el.innerHTML = html;
          f.el.setAttribute('data-cms-html', html);
          f.el.style.opacity = ''; f.el.style.visibility = '';
        }
      }
    });
    var phone = data.phone || defaults.phone;
    var prevPhone = current.phone || defaults.phone;
    replaceAllText(prevPhone, phone);
    var digits = phone.replace(/\D/g, '');
    if (digits.length === 10) digits = '1' + digits;
    document.querySelectorAll('a[href^="tel:"]').forEach(function (a) { a.setAttribute('href', 'tel:+' + digits); });
    current.phone = phone;

    var email = data.email || defaults.email;
    replaceAllText(current.email || defaults.email, email);
    document.querySelectorAll('a[href^="mailto:"], form[action^="mailto:"]').forEach(function (a) {
      a.setAttribute(a.tagName === 'FORM' ? 'action' : 'href', 'mailto:' + email);
    });
    current.email = email;
  }

  function load() {
    return fetch(SB_URL + '/rest/v1/site_content?site_id=eq.' + SITE + '&select=data', {
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, cache: 'no-store'
    }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { return rows[0] ? rows[0].data : {}; })
      .catch(function () { return {}; });
  }

  function start() {
    index();
    if (PREVIEW) {
      var st = document.createElement('style');
      st.textContent = '[data-cms]{cursor:pointer}[data-cms]:hover{outline:2px dashed #e94e77;outline-offset:3px}.cms-flash{outline:3px solid #e94e77!important;outline-offset:4px}';
      document.head.appendChild(st);
      window.addEventListener('message', function (e) {
        if (e.source !== window.parent) return;
        var m = e.data || {};
        if (m.type === 'cms:apply') apply(m.data);
        if (m.type === 'cms:scroll' && fields[m.key]) {
          var el = fields[m.key].el;
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('cms-flash'); setTimeout(function () { el.classList.remove('cms-flash'); }, 1200);
        }
      });
      document.addEventListener('click', function (e) {
        var el = e.target.closest('[data-cms]');
        if (!el) return;
        e.preventDefault(); e.stopPropagation();
        window.parent.postMessage({ type: 'cms:focus', key: el.getAttribute('data-cms') }, '*');
      }, true);
      var schema = Object.keys(fields).map(function (k) {
        var f = fields[k]; return { key: k, kind: f.kind, section: f.section, def: f.def, tag: f.el.tagName.toLowerCase() };
      });
      window.parent.postMessage({ type: 'cms:schema', fields: schema, defaults: defaults }, '*');
      finish(); // no preview quem manda o conteúdo é o admin
      return;
    }
    load().then(function (data) { apply(data); finish(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
