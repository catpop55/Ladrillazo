// Barra de navegación: cambia según haya sesión o no y marca la ruta activa.

import { escapeHtml } from './dom.js';

export function renderNav(container, { session, currentPath }) {
  const user = session?.user;
  const link = (href, label) =>
    `<a href="${href}" data-link class="${currentPath === href ? 'active' : ''}">${label}</a>`;

  container.innerHTML = `
    <a href="/" data-link class="logo">LADRILLAZO</a>
    <nav class="links">
      ${user ? link('/', 'Inicio') : ''}
      ${link('/local', 'Local')}
      ${link('/reglas', 'Reglas')}
    </nav>
    <div class="user">
      ${
        user
          ? `<span class="username">${escapeHtml(user.username ?? user.email)}</span>
             <button class="btn btn-small" data-action="logout">Salir</button>`
          : `${link('/login', 'Entrar')} <a href="/registro" data-link class="btn btn-small btn-primary">Registro</a>`
      }
    </div>`;
}
