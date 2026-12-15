"""Synthetic reputation of the sending sub-domains (#972) for the loopback CRM Next preview. No DNS or Amazon SES call.

Shapes follow EmailReputation::view(): one entry per sending domain with its totals, rates, tones, days and DNS state.
The marketing domain has a warm-up's first days (rates « à surveiller »), the automatic messages' domain a steady flow,
and the DNS shows DMARC in monitoring (p=none) with the marketing bounce domain published and the other one missing.
"""
from datetime import date, timedelta

THRESHOLDS = {'bounce': [2.0, 5.0], 'complaint': [0.1, 0.3]}
PERIODS = [7, 30, 90]


def rate(part, base):
    return round(part * 100 / base, 3) if base else None


def tone(value, metric):
    if value is None:
        return 'none'
    watch, bad = THRESHOLDS[metric]
    return 'bad' if value >= bad else 'watch' if value >= watch else 'good'


def entry(domain, stream, days, daily, mail_from):
    rows = []
    for offset in range(days):
        delivered, hard, soft, complaints = daily(offset)
        if delivered + hard + soft:
            rows.append({'day': (date.today() - timedelta(days=offset)).isoformat(), 'sent': delivered + hard + soft, 'delivered': delivered,
                         'hard': hard, 'soft': soft, 'complaints': complaints, 'rejects': 0})
    totals = {key: sum(row[key] for row in rows) for key in ('sent', 'delivered', 'hard', 'soft', 'complaints', 'rejects')}
    rates = {'delivery': rate(totals['delivered'], totals['sent']), 'bounce': rate(totals['hard'], totals['sent']), 'complaint': rate(totals['complaints'], totals['delivered'])}
    tones = {'bounce': tone(rates['bounce'], 'bounce'), 'complaint': tone(rates['complaint'], 'complaint')}
    order = ['none', 'good', 'watch', 'bad']
    status = max(tones.values(), key=order.index) if totals['sent'] else 'none'
    return {'domain': domain, 'configured': True, 'streams': [stream], 'totals': totals, 'rates': rates, 'tones': tones, 'status': status,
            'low_volume': 0 < totals['sent'] < 100, 'days': rows,
            'auth': {'dmarc': {'state': 'none', 'host': '_dmarc.triplan.ma', 'record': 'v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com', 'policy': 'none', 'reports': True},
                     'mail_from': mail_from}}


def view(days):
    days = days if days in PERIODS else 30
    # Automatic messages: a steady flow; marketing: the first days of the warm-up (#973), 50 then 100 then 200 a day.
    steady = lambda offset: (180 - offset % 7 * 9, 1 if offset % 5 == 0 else 0, 1 if offset % 3 == 0 else 0, 0)
    warmup = lambda offset: {0: (189, 8, 3, 1), 1: (196, 3, 1, 0), 2: (98, 2, 0, 0), 3: (97, 2, 1, 0), 4: (49, 1, 0, 0), 5: (50, 0, 0, 0)}.get(offset, (0, 0, 0, 0))
    domains = [
        entry('notifications.triplan.ma', 'transactional', days, steady, {'state': 'missing', 'host': 'bounce.notifications.triplan.ma', 'mx': False, 'spf': False}),
        entry('news.triplan.ma', 'marketing', days, warmup, {'state': 'ok', 'host': 'bounce.news.triplan.ma', 'mx': True, 'spf': True}),
    ]
    return {'days': days, 'periods': PERIODS, 'since': (date.today() - timedelta(days=days - 1)).isoformat(), 'thresholds': THRESHOLDS, 'low_volume': 100,
            'provider': 'ses', 'ses_ready': True, 'events_connected': True, 'settings_url': '/CRM/marketing-settings', 'domains': domains,
            'dmarc_reports': dmarc_reports(days)}


def dmarc_reports(days):
    """DMARC reports of the period (DmarcReports::summary()): the two SES sub-domains and the team mailboxes pass, Brevo
    fails where a forward broke DKIM, and someone spoofs triplan.ma. Volumes for 30 days, scaled to the period."""
    scale = days / 30
    rows = [
        # from, dkim, spf, messages, failed, ips, reporters
        ('triplan.ma', '', 'mail-spoof.example', 6, 6, 2, 1),
        ('triplan.ma', 'triplan.ma', 'sendinblue.com', 42, 3, 4, 3),
        ('news.triplan.ma', 'news.triplan.ma', 'bounce.news.triplan.ma', 1240, 0, 6, 4),
        ('notifications.triplan.ma', 'notifications.triplan.ma', 'bounce.notifications.triplan.ma', 980, 0, 5, 4),
        ('triplan.ma', 'triplan.ma', 'triplan.ma', 310, 0, 3, 3),
    ]
    sources = []
    for source, dkim, spf, messages, failed, ips, reporters in rows:
        messages, failed = max(1, round(messages * scale)), round(failed * scale)
        passed = messages - failed
        sources.append({'from': source, 'dkim': dkim, 'spf': spf, 'messages': messages, 'passed': passed, 'failed': failed, 'ips': ips,
                        'reporters': reporters, 'status': 'good' if failed == 0 else 'bad' if passed == 0 else 'watch'})
    messages = sum(source['messages'] for source in sources)
    passed = sum(source['passed'] for source in sources)
    return {'reports': 4 * days, 'reporters': 4, 'messages': messages, 'passed': passed,
            'rate': rate(passed, messages), 'last': (date.today() - timedelta(days=1)).isoformat(), 'sources': sources, 'more': 0}


def handle(handler, params, state):
    if params.get('action') != 'triplan_marketing_email_reputation':
        return False
    if params.get('operation') != 'read':
        raise state['PreviewError']('Action inconnue.', 422)
    try:
        days = int(params.get('days') or 30)
    except ValueError:
        days = 30
    handler.send_json(view(days))
    return True
