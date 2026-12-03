# Deployment

The front end is static: HTML, CSS, JavaScript, fonts and icons. There is no build step. What you
deploy is the repository root without the development folders.

## What to ship

Ship: `index.html`, `app.config.js`, `src/`, `modules/`, `assets/`.
Do not ship: `scripts/`, `deploy/`, `docs/`, `.git*`, `.editorconfig`, `package.json`.

Before the first production deploy:

- [ ] Real providers in every module; `modules/demo-data.js` removed from `index.html` and disk.
- [ ] No `latency` option left in providers.
- [ ] `environment: ''` (or your environment name) and a real `user` printed by the backend.
- [ ] `storageNamespace` unique to this application.
- [ ] Brand, logo, tokens and default `locale` / `currency` set.
- [ ] API protected by the backend session; CSRF token sent on writes; permissions enforced on the server.
- [ ] HTTPS, and the security headers below.
- [ ] Asset versioning (below) so browsers pick up new releases.
- [ ] `npm run check` passes; manual pass at 375, 768, 1024 and 1440 px in light and dark.

## Option A: any static host

Copy the shipped files to the web root (or a sub-folder). Routing uses the URL hash (`#/orders/42`),
so no rewrite rules are needed and deep links work anywhere.

Netlify, Vercel, Cloudflare Pages, GitHub Pages, S3 + CloudFront, Azure Static Web Apps: publish
the repository root, leave the build command empty. To exclude development folders, either delete
them in the deploy step or publish from a copy:

```powershell
New-Item -ItemType Directory -Force dist | Out-Null
Copy-Item index.html, app.config.js -Destination dist
Copy-Item src, modules, assets -Destination dist -Recurse
```

## Option B: nginx

[`deploy/nginx.conf`](../deploy/nginx.conf) serves the app with gzip, long-lived caching for fonts
and icons, no caching for `index.html` and `app.config.js`, and security headers. Put the files in
`/usr/share/nginx/html` (or change `root`) and proxy `/api/` to your backend if they share a domain.

## Option C: Docker

```powershell
docker build -f deploy/Dockerfile -t my-erp .
docker run --rm -p 8080:80 my-erp
```

The image is `nginx:alpine` with the configuration above and only the shipped files.

## Option D: Apache or shared hosting

Upload the shipped files and [`deploy/.htaccess`](../deploy/.htaccess) to the target folder. It sets
MIME types, caching, compression and security headers.

## Option E: inside an existing backend

Serve the folder from your application and render `index.html` as a template, so the page is
behind your login and receives the real user:

- **Express**: `app.use('/app', requireLogin, express.static('crm-next-template'))` and replace the
  `app.config.js` script tag by an inline `window.CrmConfig = {...}` produced per request.
- **Laravel / Symfony**: copy the files to `public/app/`, turn `index.html` into a Blade/Twig view and
  print `CrmConfig` with `json_encode`.
- **Django**: put the files in a static app, render `index.html` with `{{ crm_config|json_script }}`.
- **WordPress plugin**: register an admin page or a rewrite endpoint that outputs `index.html`, with
  asset URLs built from `plugins_url()`, the user from `wp_get_current_user()` and a `wp_rest` nonce.
  (This is how the Triplan CRM ships its v2 interface.)
- **ASP.NET / Spring**: serve as static resources and render the configuration in a Razor/Thymeleaf
  view.

Keep the `defer` order of scripts in `index.html` when you template it: config, theme snippet,
styles, `src/core`, `src/components`, `src/data`, `src/app.js`, then modules.

If the app lives in a sub-folder, all paths are relative and work as-is.

## Asset versioning

Browsers cache scripts and styles. On each release, either:

- add a version query to every local `src`/`href` in `index.html` (`src/app.js?v=1.4.0`), or
- let your backend template print a version (`?v=<?= $release ?>`), or
- serve `src/`, `modules/`, `assets/` with `Cache-Control: no-cache` (revalidate) as the nginx file
  does for `index.html` and `app.config.js`.

## Security headers

Recommended (already in the nginx and Apache files):

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

`'unsafe-inline'` covers the small theme snippet and inline configuration. To remove it, move the
snippet to a file and use a CSP nonce or hash for the configuration script. Add your API origin to
`connect-src` if it differs from the page origin.

## Updating from the template

Keep your changes in `app.config.js`, `modules/`, `assets/logo.svg` and the token values. Then a new
template release mostly touches `src/` and can be merged with:

```powershell
git remote add template <template-repository-url>
git fetch template
git merge template/main
```
