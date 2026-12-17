// La interfaz no entra en el coverage, pero la parte pura del router se testea igualmente.
import { describe, it, expect } from 'vitest';
import { compilePath, matchRoute, guardRedirect } from '../../src/ui/router.js';
import { escapeHtml, timeAgo } from '../../src/ui/dom.js';

const page = () => null;
const routes = [
  { path: '/', page },
  { path: '/juego/:id', page, private: true },
  { path: '/login', page, guestOnly: true },
];

describe('router', () => {
  it('compilePath extrae los parámetros', () => {
    expect(compilePath('/juego/:id').names).toEqual(['id']);
  });

  it('matchRoute encuentra rutas fijas y con parámetros', () => {
    expect(matchRoute(routes, '/').route.path).toBe('/');
    expect(matchRoute(routes, '/juego/abc-123').params).toEqual({ id: 'abc-123' });
    expect(matchRoute(routes, '/juego/abc/')).not.toBeNull();
    expect(matchRoute(routes, '/juego')).toBeNull();
    expect(matchRoute(routes, '/nada')).toBeNull();
  });

  it('guardRedirect protege rutas privadas y de invitados', () => {
    expect(guardRedirect(routes[1], false, '/juego/x')).toBe('/login?next=%2Fjuego%2Fx');
    expect(guardRedirect(routes[1], true, '/juego/x')).toBeNull();
    expect(guardRedirect(routes[2], true, '/login')).toBe('/');
    expect(guardRedirect(routes[0], false, '/')).toBeNull();
  });
});

describe('dom', () => {
  it('escapeHtml neutraliza HTML', () => {
    expect(escapeHtml('<img onerror="x">\'&')).toBe('&lt;img onerror=&quot;x&quot;&gt;&#39;&amp;');
  });

  it('timeAgo', () => {
    const now = Date.parse('2026-01-01T00:10:00Z');
    expect(timeAgo('2026-01-01T00:09:48Z', now)).toBe('hace 12 s');
    expect(timeAgo('2026-01-01T00:07:00Z', now)).toBe('hace 3 min');
  });
});
