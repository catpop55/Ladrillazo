// Router propio con la History API (URLs limpias: /juego/abc en vez de #/juego/abc).
// - Las rutas pueden tener parámetros: '/juego/:id'.
// - Rutas privadas → si no hay sesión, redirige a /login?next=<ruta>.
// - Rutas solo para invitados (login, registro) → si ya hay sesión, redirige a /.
// - Cada página es una función mount(root, ctx) que devuelve una función de limpieza
//   (parar temporizadores, quitar listeners...) que se ejecuta al salir de ella.
// En Vercel, vercel.json redirige todas las rutas a index.html para que esto funcione al recargar.

/** Convierte '/juego/:id' en una expresión regular y la lista de nombres de parámetros. */
export function compilePath(path) {
  const names = [];
  const pattern = path
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        names.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${pattern}/?$`), names };
}

/** Busca la primera ruta que encaja con `pathname`. Devuelve { route, params } o null. */
export function matchRoute(routes, pathname) {
  for (const route of routes) {
    const { regex, names } = compilePath(route.path);
    const match = regex.exec(pathname);
    if (match) {
      const params = Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(match[i + 1])]));
      return { route, params };
    }
  }
  return null;
}

/** Decide si hay que redirigir según la sesión. Devuelve la ruta destino o null. */
export function guardRedirect(route, loggedIn, fullPath) {
  if (route.private && !loggedIn) return `/login?next=${encodeURIComponent(fullPath)}`;
  if (route.guestOnly && loggedIn) return '/';
  return null;
}

export function createRouter({ routes, root, isLoggedIn, notFound, context = {} }) {
  let cleanup = null;
  const listeners = new Set(); // avisos de cambio de ruta (para el menú)

  function render() {
    const { pathname, search } = window.location;
    const found = matchRoute(routes, pathname);

    if (found) {
      const redirect = guardRedirect(found.route, isLoggedIn(), pathname + search);
      if (redirect) {
        navigate(redirect, { replace: true });
        return;
      }
    }

    if (typeof cleanup === 'function') cleanup();
    cleanup = null;
    root.innerHTML = '';
    window.scrollTo(0, 0);

    const query = new URLSearchParams(search);
    const ctx = { ...context, params: found?.params ?? {}, query, navigate };
    const page = found ? found.route.page : notFound;
    if (found?.route.title) document.title = `${found.route.title} · Ladrillazo`;
    cleanup = page(root, ctx);
    for (const fn of listeners) fn(pathname);
  }

  function navigate(path, { replace = false } = {}) {
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
    render();
  }

  // Los enlaces internos llevan data-link: se navega sin recargar la página.
  function onClick(event) {
    const link = event.target.closest('a[data-link]');
    if (!link || event.ctrlKey || event.metaKey || event.button !== 0) return;
    event.preventDefault();
    navigate(link.getAttribute('href'));
  }

  document.addEventListener('click', onClick);
  window.addEventListener('popstate', render);

  return {
    start: render,
    navigate,
    refresh: render,
    onRoute(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
