// Páginas de login y registro.

import { escapeHtml, withBusy } from '../dom.js';

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

function showError(form, message) {
  const box = form.querySelector('.form-error');
  box.textContent = message;
  box.hidden = !message;
}

/** A dónde volver tras entrar: solo rutas internas (evita redirecciones a otras webs). */
function safeNext(query) {
  const next = query.get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export function mountLogin(root, { api, navigate, query }) {
  root.innerHTML = `
    <section class="card auth-card">
      <h1>Entrar</h1>
      <form novalidate>
        <label>Email <input name="email" type="email" autocomplete="email" required /></label>
        <label>Contraseña <input name="password" type="password" autocomplete="current-password" required /></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary" type="submit">Entrar</button>
      </form>
      <p class="muted">¿No tienes cuenta? <a href="/registro" data-link>Regístrate</a></p>
    </section>`;

  const form = root.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    if (!email || !password) return showError(form, 'Rellena el email y la contraseña');
    showError(form, '');
    try {
      await withBusy(form.querySelector('button'), () => api.session.login(email, password));
      navigate(safeNext(query), { replace: true });
    } catch (error) {
      showError(form, error.message);
    }
  });
}

/** Validación en el cliente (el servidor vuelve a validar el username con el CHECK de SQL). */
export function validateRegister({ username, email, password, password2 }) {
  if (!USERNAME_RE.test(username)) return 'El nombre debe tener 3-16 letras, números o _';
  if (!email.includes('@')) return 'El email no es válido';
  if (password.length < 6) return 'La contraseña debe tener al menos 6 caracteres';
  if (password !== password2) return 'Las contraseñas no coinciden';
  return null;
}

export function mountRegister(root, { api, navigate }) {
  root.innerHTML = `
    <section class="card auth-card">
      <h1>Crear cuenta</h1>
      <form novalidate>
        <label>Nombre de jugador <input name="username" maxlength="16" autocomplete="username" required /></label>
        <label>Email <input name="email" type="email" autocomplete="email" required /></label>
        <label>Contraseña <input name="password" type="password" autocomplete="new-password" required /></label>
        <label>Repite la contraseña <input name="password2" type="password" autocomplete="new-password" required /></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary" type="submit">Registrarme</button>
      </form>
      <p class="muted">¿Ya tienes cuenta? <a href="/login" data-link>Entra</a></p>
    </section>`;

  const form = root.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = {
      username: form.elements.username.value.trim(),
      email: form.elements.email.value.trim(),
      password: form.elements.password.value,
      password2: form.elements.password2.value,
    };
    const invalid = validateRegister(data);
    if (invalid) return showError(form, invalid);
    showError(form, '');

    try {
      await withBusy(form.querySelector('button'), async () => {
        if (!(await api.db.isUsernameAvailable(data.username))) {
          throw new Error(`El nombre "${data.username}" ya está cogido`);
        }
        const { needsConfirmation } = await api.session.register(data.email, data.password, data.username);
        if (needsConfirmation) {
          root.querySelector('.auth-card').innerHTML = `
            <h1>Revisa tu email</h1>
            <p>Te hemos enviado un enlace a <b>${escapeHtml(data.email)}</b> para confirmar la cuenta.</p>
            <a class="btn" href="/login" data-link>Ir a entrar</a>`;
        } else {
          navigate('/', { replace: true });
        }
      });
    } catch (error) {
      showError(form, error.message);
    }
  });
}
