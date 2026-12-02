// Demo: Express Router'ning brauzerdagi kichik o'rnini bosuvchisi.
// server/api.js dagi barcha yo'llar o'zgarishsiz ishlashi uchun: r.use / r.get / r.post / r.put / r.delete,
// req.params / req.query / req.body / req.get(), res.status().json() / res.type().set().send(), next(err).

function compile(path) {
  const keys = [];
  const src = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\?:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
  return { re: new RegExp(`^${src}/?$`), keys };
}

/** Handler'ni chaqirish: 'next' (keyingisiga o'tish) yoki 'done' qaytaradi, xatoda reject */
function invoke(fn, args, res) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const next = (e) => {
      if (settled) return;
      settled = true;
      if (e) reject(e); else resolve('next');
    };
    try {
      const out = fn(...args, next);
      Promise.resolve(out).then(
        () => { if (!settled) { settled = true; resolve(res.done ? 'done' : 'done'); } },
        (e) => { if (!settled) { settled = true; reject(e); } },
      );
    } catch (e) {
      if (!settled) { settled = true; reject(e); }
    }
  });
}

function Router() {
  const stack = [];
  const r = {
    use(...fns) { for (const fn of fns) stack.push({ fn }); return r; },
    async handle(req, res) {
      let err = null;
      for (const layer of stack) {
        if (res.done) return;
        if (layer.route) {
          if (err || layer.method !== req.method) continue;
          const m = layer.re.exec(req.path);
          if (!m) continue;
          req.params = Object.fromEntries(layer.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
          for (const fn of layer.fns) {
            try {
              if ((await invoke(fn, [req, res], res)) !== 'next') break;
            } catch (e) { err = e; break; }
          }
        } else {
          const isErrorHandler = layer.fn.length === 4;
          if (Boolean(err) !== isErrorHandler) continue;
          try {
            await invoke(layer.fn, isErrorHandler ? [err, req, res] : [req, res], res);
            if (isErrorHandler) err = null;
          } catch (e) { err = e; }
        }
      }
      if (!res.done) res.status(err ? 500 : 404).json({ error: err ? 'Something went wrong' : 'Not found' });
    },
  };
  for (const method of ['get', 'post', 'put', 'delete']) {
    r[method] = (path, ...fns) => { stack.push({ route: true, method: method.toUpperCase(), fns, ...compile(path) }); return r; };
  }
  return r;
}

export function createRes() {
  return {
    statusCode: 200,
    contentType: 'application/json',
    body: null,
    done: false,
    status(c) { this.statusCode = c; return this; },
    type(t) { this.contentType = t; return this; },
    set() { return this; },
    json(o) { this.contentType = 'application/json'; this.body = JSON.stringify(o); this.done = true; return this; },
    send(b) { this.body = b; this.done = true; return this; },
  };
}

export default { Router };
