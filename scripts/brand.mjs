// Only explicit, approved fields and web assets enter the generated project.
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { createHash } from 'node:crypto';

const tokens = ['nav', 'nav-hover', 'accent', 'accent-hover', 'accent-soft', 'accent-ink', 'on-accent', 'focus',
  'canvas', 'surface', 'field', 'border', 'control-border', 'text', 'muted', 'crm-300', 'crm-400', 'crm-500', 'crm-700'];

function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(byte => parseInt(byte, 16) / 255);
  return rgb.reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i] *
    (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
}

export function contrast(first, second) {
  const [dark, light] = [first, second].map(luminance).sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

// One theme's approved colours as CSS lines, and where its focus outline comes from. `starter` gives the starter's
// own surface, canvas and focus colours for the theme (app.css), which an approved palette may leave as they are.
function theme(name, colors, starter) {
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) throw Error(`Invalid ${name} palette`);
  const css = [];
  for (const [key, value] of Object.entries(colors)) {
    if (!tokens.includes(key) || typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
      throw Error(`Invalid ${name} colour ${key}. Use a supported token and #RRGGBB.`);
    css.push(`  --${key}: ${value};`);
  }
  if (colors.accent || colors['on-accent'] || colors['accent-hover']) {
    if (!colors.accent || !colors['on-accent'] || !colors['accent-hover'])
      throw Error(`Supply accent, accent-hover and on-accent together for ${name}`);
    for (const key of ['accent', 'accent-hover'])
      if (contrast(colors[key], colors['on-accent']) < 4.5) throw Error(`Insufficient ${name} text contrast on ${key}`);
    css.push('  --crm-primary: var(--accent);', '  --crm-primary-dark: var(--accent-hover);',
      `  --crm-primary-ring: ${colors.accent}40;`);
  }
  // The outline of the focused button or field needs 3:1 against the surface and the canvas: the approved focus
  // colour, else the accent when it reaches that, else the starter's own outline.
  const readable = colour => ['surface', 'canvas'].every(key => contrast(colour, colors[key] || starter(name)[key]) >= 3);
  if (colors.focus) {
    if (!readable(colors.focus)) throw Error(`Insufficient ${name} focus contrast: use 3:1 against surface and canvas`);
    return { css, focus: 'approved' };
  }
  if (colors.accent && readable(colors.accent)) return { css: [...css, `  --focus: ${colors.accent};`], focus: 'accent' };
  if ((colors.surface || colors.canvas) && !readable(starter(name).focus))
    throw Error(`Approve a ${name} focus colour: the starter's outline is under 3:1 on this surface or canvas`);
  return { css, focus: colors.accent ? 'weak accent' : 'starter' };
}

export function applyBrand(plan, manifest, slug) {
  const config = JSON.parse(readFileSync(manifest, 'utf8'));
  const { status, light = {}, dark = {}, logo, logoDark, icon, fontFamily, fontFile, guidance = [] } = config;
  const keys = ['projectSlug', 'status', 'light', 'dark', 'logo', 'logoDark', 'icon', 'fontFamily', 'fontFile', 'guidance'];
  for (const key of Object.keys(config)) if (!keys.includes(key)) throw Error(`Unknown brand field ${key}`);
  if (config.projectSlug !== slug) throw Error('Brand and project slugs must match');
  if (!['provided', 'partial', 'none', 'pending'].includes(status))
    throw Error('Ask about the charte graphique before kickoff. Record provided, partial, none or pending.');
  if (!Array.isArray(guidance) || guidance.some(line => typeof line !== 'string' || !line.trim() || /[\r\n<>]/.test(line) || line.includes('{{')))
    throw Error('Use plain, approved guidance lines');
  // The starter's surface, canvas and focus colours per theme, from its own app.css (#RGB or #RRGGBB).
  const starterCss = plan.find(entry => entry.target === 'assets/crm-next/app.css')?.buffer.toString('utf8') ?? '';
  const starter = name => {
    const block = starterCss.match(name === 'light' ? /html:root \{([^}]*)\}/ : /html\[data-theme="dark"\]:root \{([^}]*)\}/)?.[1] ?? '';
    const values = Object.fromEntries([...block.matchAll(/--(surface|canvas|focus):\s*#([0-9a-f]{6}|[0-9a-f]{3});/gi)]
      .map(([, key, hex]) => [key, '#' + (hex.length === 3 ? [...hex].map(digit => digit + digit).join('') : hex)]));
    if (!values.surface || !values.canvas || !values.focus) throw Error(`assets/crm-next/app.css gives no ${name} surface, canvas and focus`);
    return values;
  };
  const [lightTheme, darkTheme] = [theme('light', light, starter), theme('dark', dark, starter)];
  const [lightRules, darkRules] = [lightTheme.css, darkTheme.css];
  const hasStyle = lightRules.length || darkRules.length || logo || logoDark || icon || fontFamily || fontFile;
  if (['none', 'pending'].includes(status) && hasStyle) throw Error('Use partial for any approved visual assets');
  if (['provided', 'partial'].includes(status) && !hasStyle && !guidance.length) throw Error('Missing approved brand details');
  if (logoDark && !logo) throw Error('Specify a default logo before a dark variant');
  if (fontFile && !fontFamily) throw Error('A font file requires its family name');

  const outputs = new Map();
  function asset(name, kind) {
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_. -]+$/i.test(name)) throw Error('Use a local web asset filename');
    const path = join(dirname(manifest), name);
    if (!lstatSync(path).isFile()) throw Error('Use regular files in the approved folder');
    const buffer = readFileSync(path);
    const ext = extname(name).toLowerCase();
    if (kind === 'logo' && ext === '.svg') {
      const xml = buffer.toString('utf8');
      if (!/<svg[\s>]/i.test(xml) || /<!DOCTYPE|<script|<foreignObject|\son\w+\s*=|(?:href|src)\s*=\s*["'](?!#)/i.test(xml))
        throw Error('Use a static, self-contained SVG mark or a raster export');
      // Keep the SVG in an image context. Never serve the original XML as a document.
      return 'data:image/svg+xml;base64,' + buffer.toString('base64');
    }
    const png = ext === '.png' && buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    if (kind === 'icon') {
      // The tab icon: a square PNG, sharp at 16 px on a high-density screen.
      const side = png && buffer.length >= 24 ? buffer.readUInt32BE(16) : 0;
      if (side < 32 || buffer.readUInt32BE(20) !== side) throw Error('Use a square PNG of at least 32 px for the tab icon');
    }
    const valid = kind === 'font' ? ext === '.woff2' && buffer.toString('ascii', 0, 4) === 'wOF2' : png ||
      (['.jpg', '.jpeg'].includes(ext) && buffer[0] === 255 && buffer[1] === 216) ||
      (ext === '.webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
    if (!valid) throw Error('Use PNG, JPEG, WebP or static SVG logos and WOFF2 fonts');
    const relative = 'identity/' + kind + '-' + createHash('sha256').update(buffer).digest('hex').slice(0, 12) + ext;
    outputs.set(relative, buffer);
    return relative;
  }

  const css = [];
  if (fontFamily) {
    if (typeof fontFamily !== 'string' || !/^[\p{L}\p{N} ._-]{1,80}$/u.test(fontFamily)) throw Error('Invalid font family');
    if (fontFile) css.push(`@font-face { font-family: "${fontFamily}"; src: url("${asset(fontFile, 'font')}") format("woff2"); font-display: swap; }`);
    lightRules.push(`  --crm-font-family: "${fontFamily}", Inter, Arial, sans-serif;`, '  font-family: var(--crm-font-family);');
  }
  if (lightRules.length) css.push(`html:root {\n${lightRules.join('\n')}\n}`);
  if (darkRules.length) css.push(`html[data-theme="dark"]:root {\n${darkRules.join('\n')}\n}`);
  const mark = logo ? asset(logo, 'logo') : '';
  if (logo) css.push(`html:root .brand-symbol { background: center / contain no-repeat url("${mark}"); border-radius: 0; }`);
  if (logoDark) css.push(`html[data-theme="dark"]:root .brand-symbol { background-image: url("${asset(logoDark, 'logo')}"); }`);
  // The tab icon: the approved icon, else the logo when it is a file (an SVG logo is only ever inlined, never served).
  const tabIcon = icon ? asset(icon, 'icon') : mark.startsWith('identity/') ? mark : '';
  const append = (path, text) => {
    const file = plan.find(entry => entry.target === path);
    file.buffer = Buffer.concat([file.buffer, Buffer.from('\n' + text + '\n')]);
  };
  for (const [name, buffer] of outputs) plan.push({ target: 'assets/crm-next/' + name, buffer });
  if (css.length) append('assets/crm-next/app.css', '/* Approved client identity */\n' + css.join('\n'));
  const shell = (name, unset, value) => {
    const file = plan.find(entry => entry.target === 'includes/App/Shell.php');
    const line = value => `private const ${name} = ${value};`;
    if (!file || file.buffer.toString('utf8').split(line(unset)).length !== 2) throw Error(`includes/App/Shell.php has no ${name} to set`);
    file.buffer = Buffer.from(file.buffer.toString('utf8').replace(line(unset), line(value)), 'utf8');
  };
  // With an approved logo, the sign-in card shows the logo app.css now draws; otherwise the name's letter, in the
  // colours of app.css either way.
  if (logo) shell('HAS_LOGO', 'false', 'true');
  if (tabIcon) shell('TAB_ICON', "''", `'${tabIcon}'`);
  const rows = tokens.filter(key => light[key] || dark[key])
    .map(key => `| ${key} | ${light[key] ?? 'Default'} | ${dark[key] ?? 'Default or inherited'} |`);
  append('docs/VISUAL-IDENTITY.md', [
    '## Kickoff decisions', '', '- Guide status · ' + status,
    '- Navigation mark · ' + (logo ? (logoDark ? 'Light and dark variants' : 'One approved mark') : 'Neutral starter'),
    '- Tab icon · ' + (icon ? 'Its own square PNG' : tabIcon ? 'The navigation mark (no separate icon)' :
      logo ? 'None: an SVG mark is not served as a file; add a square PNG icon' : 'None (empty icon)'),
    '- Focus outline · ' + [['Light', lightTheme], ['Dark', darkTheme]].map(([label, { focus }]) => label + ': ' +
      { approved: 'approved colour', accent: 'the accent', 'weak accent': "the starter's (the accent is under 3:1)", starter: "the starter's" }[focus]).join(', '),
    '- Typography · ' + (fontFamily ? fontFamily + (fontFile ? ' (bundled)' : ' (system fallback)') : 'Starter defaults'),
    ...guidance.map(line => '- ' + line),
    ...(rows.length ? ['', '| Token | Light | Dark |', '|---|---|---|', ...rows] : [])
  ].join('\n'));
}
