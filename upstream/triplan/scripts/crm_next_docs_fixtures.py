"""« Docs » (#668) for the loopback CRM Next preview: triplan_next_docs (read; doc) as CrmNextDocs answers it.

The guides are the real ones: their slugs, titles, icons and summaries come from DocsRegistry.php and their bodies from
the classic partials in admin/views/partials/docs/, so the preview shows the markup the server renders. Only the PHP
is replaced: the site addresses by https://staging.triplan.ma, links into the CRM by their /CRM/ path, and the scheduled
jobs table (ScheduledJobRegistry on the server) by synthetic jobs. The preview user is an administrator: every guide
opens. An unknown slug gives the list, as the classic page.
"""
import html
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
REGISTRY = ROOT / 'includes/Support/Docs/DocsRegistry.php'
PARTIALS = ROOT / 'admin/views/partials'
SITE = 'https://staging.triplan.ma'
VARIABLES = {'$sitemap_url': SITE + '/sitemap.xml', '$home': SITE + '/', '$llms_url': SITE + '/llms.txt', '$robots_url': SITE + '/robots.txt'}
# Synthetic stand-ins for ScheduledJobRegistry's jobs: action, label, planner, hook, cadence, parameters, logic.
JOBS = [
    ('lead_confirmed_to_current', 'Leads confirmes vers voyage en cours', 'Cron serveur', '-', 'Selon le cron serveur externe.', 'Aucun',
     'Bascule les leads confirmes dont la date de depart est atteinte vers le statut voyage en cours.'),
    ('triplan_whatsapp_reminders', 'Rappels WhatsApp avant depart', 'Action Scheduler', 'triplan_send_departure_reminders', 'Toutes les heures', 'edition_id, days_before',
     'Envoie les rappels de depart aux voyageurs des editions concernees et journalise chaque envoi.'),
    ('triplan_sitemap_regenerate', 'Regeneration du sitemap', 'WP-Cron', 'triplan_seo_sitemap_regenerate', 'Hebdomadaire', 'Aucun',
     'Regenere sitemap.xml et llms.txt a partir des pages publiees.'),
]


def _php_string(value):
    return value.replace("\\'", "'").replace('\\\\', '\\')


def guides():
    """DocsRegistry::all(), in its order: slug → {title, icon, summary, partial}."""
    source = REGISTRY.read_text(encoding='utf-8')
    entries = {}
    for slug, body in re.findall(r"'([a-z0-9-]+)' => \[(.*?)\n\s*\],", source, re.S):
        fields = dict((key, _php_string(value)) for key, value in re.findall(r"'(title|icon|summary|partial)' => '((?:[^'\\]|\\.)*)'", body))
        if len(fields) == 4:
            entries[slug] = fields
    return entries


def _jobs():
    cell = lambda value: html.escape(value, quote=True)
    return ''.join('\n        <tr>\n          <td><code>' + cell(key) + '</code><br>' + cell(label) + '</td>\n          <td>' + cell(planner) + '</td>\n          <td><code>' + cell(hook)
                   + '</code></td>\n          <td>' + cell(cadence) + '</td>\n          <td>' + cell(params) + '</td>\n          <td>' + cell(logic) + '</td>\n        </tr>'
                   for key, label, planner, hook, cadence, params, logic in JOBS)


def render(partial):
    """The partial's HTML as the server prints it, with the PHP replaced; any PHP left is an error."""
    text = (PARTIALS / partial).read_text(encoding='utf-8')
    text = re.sub(r'\A<\?php.*?\?>\s*', '', text, flags=re.S)
    text = re.sub(r'<\?php foreach \(\$inventory .*?<\?php endforeach; \?>', lambda _: _jobs(), text, flags=re.S)
    text = re.sub(r"<\?php echo esc_url\(home_url\('(/[^']*)'\)\); \?>", lambda match: match.group(1), text)
    text = re.sub(r'<\?php echo esc_(?:url|html)\((\$[a-z_]+)\); \?>', lambda match: html.escape(VARIABLES[match.group(1)], quote=True), text)
    if '<?php' in text:
        raise ValueError(partial + ': PHP the preview cannot render')
    return text


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_docs':
        return False
    if (params.get('operation') or 'read') != 'read':
        raise state['PreviewError']('Action inconnue.', 422)
    entries = guides()
    slug = params.get('doc') or ''
    if slug in entries:
        entry = entries[slug]
        handler.send_json({'guide': {'slug': slug, 'title': entry['title'], 'icon': entry['icon'], 'html': render(entry['partial'])}})
    else:
        handler.send_json({'guides': [{'slug': key, 'title': entry['title'], 'icon': entry['icon'], 'summary': entry['summary']} for key, entry in entries.items()]})
    return True
