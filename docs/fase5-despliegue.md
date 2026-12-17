# Fase 5 – CI/CD y despliegue (guía paso a paso)

## Cómo funciona el CI/CD

```mermaid
flowchart LR
    A[git push] --> B{husky pre-push<br/>npm run test:ci}
    B -- falla --> X[Push cancelado]
    B -- ok --> C[GitHub]
    C --> D[GitHub Actions<br/>tests + cobertura + build]
    C --> E[Vercel<br/>test:ci && build]
    E -- falla --> Y[No se despliega<br/>sigue la versión anterior]
    E -- ok --> F[Producción]
```

Hay **tres barreras**, y las tres ejecutan los tests con el umbral de cobertura del 100%:

| Dónde | Archivo | Qué hace |
|---|---|---|
| Tu ordenador | `.husky/pre-push` | Antes de cada `git push`. Si fallan los tests, **el push no se hace** |
| GitHub | `.github/workflows/ci.yml` | En cada push y PR: tests, cobertura y build. Guarda el informe de cobertura como *artifact* |
| Vercel | `vercel.json` → `buildCommand` | `npm run test:ci && npm run build`. Si los tests fallan, **el build falla y no se despliega** |

> El hook se ha probado: con los tests bien termina con `exit 0`; con un test roto, con `exit 1` y el push se cancela.

---

## 1. Subir el código a GitHub
El repositorio git local ya está creado (rama `main`), pero **todavía no hay ningún commit**.

1. En <https://github.com/new> crea un repositorio, por ejemplo `ladrillazo`:
   - Visibilidad: **Public**, para que el profesor pueda verlo.
   - **No** marques "Add README", ".gitignore" ni "license": ya los tienes y darían conflicto.
2. En la carpeta del proyecto:
   ```bash
   git add .
   git status            # comprueba que NO aparece .env
   git commit -m "Ladrillazo: lógica, Supabase, web, tiempo real y CI/CD"
   git remote add origin https://github.com/TU_USUARIO/ladrillazo.git
   git push -u origin main
   ```
3. Al hacer `git push` verás `▶ Ejecutando tests y cobertura antes del push...`. Es husky.
4. En GitHub, pestaña **Actions**: el workflow **CI** debe salir en verde ✅.

### (Opcional) Proteger la rama `main`
**Settings → Branches → Add branch ruleset**: rama `main`, marca *Require status checks to pass* y elige el check **test**. Así no se puede integrar nada en `main` si el CI falla.

## 2. Desplegar en Vercel
1. Entra en <https://vercel.com> con tu cuenta de GitHub.
2. **Add New… → Project → Import** el repositorio `ladrillazo`.
3. Vercel detecta **Vite**. El *Build Command* lo toma de `vercel.json` (`npm run test:ci && npm run build`), así que no hace falta tocarlo.
4. **Environment Variables**: añade estas dos, para *Production* y *Preview*:
   | Nombre | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | la misma de tu `.env` |
   | `VITE_SUPABASE_ANON_KEY` | la misma de tu `.env` (la **pública**) |
5. **Deploy**. En el log del build tienen que aparecer los tests (`238 passed`) y la cobertura antes del `vite build`.
6. Te dará una URL del tipo `https://ladrillazo-xxxx.vercel.app`.

A partir de aquí, **cada push a `main` se despliega solo** si pasan los tests. Los pushes a otras ramas crean *previews*.

## 3. Avisar a Supabase de la nueva URL
**Authentication → URL Configuration**:
- **Site URL:** `https://ladrillazo-xxxx.vercel.app`
- **Redirect URLs:** añade la de Vercel y `http://localhost:5173`, para seguir pudiendo trabajar en local.

## 4. Comprobar que funciona en producción
- [ ] La portada carga y el menú funciona.
- [ ] **Recargar** en `/reglas` o `/juego/...` no da 404 (lo resuelve el `rewrites` de `vercel.json`).
- [ ] Registro y login funcionan.
- [ ] Dos navegadores (uno normal y otro de incógnito) pueden crear una partida, unirse y jugar.
- [ ] Si sale "Falta configurar Supabase", las variables de entorno de Vercel están mal escritas o no se añadieron antes del deploy. Corrígelas y haz **Redeploy**.

## 5. Capturas para la entrega
```bash
npm run coverage
```
- **Captura 1 (tests):** la parte de la terminal con `Test Files 21 passed` y `Tests 238 passed`.
- **Captura 2 (coverage):** la tabla con el 100%, o abre `coverage/index.html` en el navegador para una captura más visual.
- También puedes descargar el informe desde GitHub: **Actions → el último run → Artifacts → coverage**.

## Problemas típicos
| Síntoma | Causa probable |
|---|---|
| `git push` se queda parado ejecutando tests | Normal: tarda unos segundos. Si algo falla, lee el error |
| Vercel: *"Coverage for branches (99%) does not meet threshold"* | Algún cambio sin test. Ejecuta `npm run coverage` en local |
| Vercel: build OK pero página en blanco | Mira la consola del navegador; normalmente faltan las variables de entorno |
| El login funciona en local pero no en Vercel | Falta la URL de Vercel en Supabase (paso 3) |
| Saltarse el hook en una emergencia | `git push --no-verify` (pero el CI y Vercel seguirán ejecutando los tests) |
