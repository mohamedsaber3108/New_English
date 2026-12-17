// Express 4 does not catch a rejected promise from an async handler: the request then hangs until the server's own
// timeout. wrapAsync(router) makes every handler given to get/post/put/patch/delete/all pass a failure to next(err), so
// the shared error handler answers at once. Handlers with four arguments (error handlers) are left alone, and so are
// arrays of handlers' non-function members. Nothing else about the router changes.
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all'];

export function wrapHandler(fn) {
  if (typeof fn !== 'function' || fn.length === 4 || fn.__wrapped) return fn;
  const wrapped = function (req, res, next) {
    try {
      const r = fn.call(this, req, res, next);
      if (r && typeof r.then === 'function') r.then(undefined, next);
    } catch (e) { next(e); }
  };
  wrapped.__wrapped = true;
  return wrapped;
}
const wrapArg = a => Array.isArray(a) ? a.map(wrapArg) : wrapHandler(a);

export function wrapAsync(router) {
  for (const m of METHODS) {
    const original = router[m];
    if (typeof original !== 'function') continue;
    router[m] = function (...args) {
      if (m === 'get' && args.length === 1) return original.apply(this, args); // app.get('setting')
      return original.apply(this, args.map(wrapArg));
    };
  }
  return router;
}
