// Supabase Auth (GoTrue) con fetch: registro, login, refresco y logout.
// Endpoints: /auth/v1/signup, /auth/v1/token?grant_type=..., /auth/v1/logout

import { ApiError } from './http.js';

// Traducción de los códigos de error más habituales de Supabase Auth.
const MESSAGES = {
  invalid_credentials: 'Email o contraseña incorrectos',
  user_already_exists: 'Ese email ya está registrado',
  email_exists: 'Ese email ya está registrado',
  weak_password: 'La contraseña es demasiado débil (mínimo 6 caracteres)',
  email_not_confirmed: 'Tienes que confirmar tu email antes de entrar',
  over_email_send_rate_limit: 'Demasiados registros seguidos: espera un momento',
  over_request_rate_limit: 'Demasiadas peticiones: espera un momento',
  validation_failed: 'Datos no válidos',
  refresh_token_not_found: 'La sesión ha caducado',
  refresh_token_already_used: 'La sesión ha caducado',
};

/** Devuelve el mismo error pero con el mensaje en castellano si lo conocemos. */
export function translateError(error) {
  if (error instanceof ApiError && MESSAGES[error.code]) {
    return new ApiError(MESSAGES[error.code], error.status, error.code);
  }
  return error;
}

async function withTranslation(promise) {
  try {
    return await promise;
  } catch (error) {
    throw translateError(error);
  }
}

export function createAuth(http) {
  return {
    /** Registro. El username va en los metadatos; el trigger SQL crea el perfil con él. */
    signUp(email, password, username) {
      return withTranslation(
        http.request('/auth/v1/signup', {
          method: 'POST',
          auth: false,
          body: { email, password, data: { username } },
        }),
      );
    },

    signIn(email, password) {
      return withTranslation(
        http.request('/auth/v1/token?grant_type=password', {
          method: 'POST',
          auth: false,
          body: { email, password },
        }),
      );
    },

    refresh(refreshToken) {
      return withTranslation(
        http.request('/auth/v1/token?grant_type=refresh_token', {
          method: 'POST',
          auth: false,
          body: { refresh_token: refreshToken },
        }),
      );
    },

    signOut(accessToken) {
      return withTranslation(http.request('/auth/v1/logout', { method: 'POST', token: accessToken }));
    },
  };
}
