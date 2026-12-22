<?php
namespace CrmNext\Core\Renderer\Views;

use CrmNext\Core\Renderer\CrmNext;

// CrmNext::render(): a page of the sign-in card. Its entry computes the state (and may redirect) before any output.
$entry = (CrmNext::signInPages()[$page])();
$auth = $entry['auth'];
$title = (string) $entry['title'];
$providerScripts = $entry['scripts'] ?? [];
$providerStyles = $entry['styles'] ?? [];
$brand = CrmNext::brand();
?>
<!doctype html>
<html lang="fr" class="next-auth-page"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title><?php echo esc_html($title); ?> — <?php echo esc_html($brand['team']); ?></title>
<?php echo CrmNext::iconLink(), "\n"; ?>
<link rel="stylesheet" href="<?php echo esc_url(CrmNext::asset('assets/fonts.css')); ?>">
<link rel="stylesheet" href="<?php echo esc_url(CrmNext::asset('assets/fontawesome.min.css')); ?>">
<link rel="stylesheet" href="<?php echo esc_url(CrmNext::asset('assets/solid.min.css')); ?>">
<link rel="stylesheet" href="<?php echo esc_url(CrmNext::asset('styles.css')); ?>">
<?php if ($brand['stylesheet'] !== ''): ?>
<link rel="stylesheet" href="<?php echo esc_url(CrmNext::asset($brand['stylesheet'])); ?>">
<?php endif; ?>
<?php if ($providerStyles && function_exists('wp_print_styles')) wp_print_styles($providerStyles); ?>
<style>
html.next-auth-page { height:auto; min-height:100%; overflow:auto; }
body.next-auth { display:grid; place-items:center; min-height:100dvh; height:auto; overflow:visible; padding:24px; }
.next-auth-card { width:min(440px,100%); min-width:0; padding:28px; background:var(--surface); border-radius:var(--radius); }
.next-auth-brand { display:inline-flex; align-items:center; gap:9px; color:var(--text); font-size:22px; font-weight:900; text-decoration:none; margin-bottom:28px; }
.next-auth-letter { display:grid; place-items:center; width:32px; height:34px; border-radius:9px; background:var(--text); color:var(--accent-soft); }
.next-auth-card h1 { margin:0 0 20px; font-size:22px; line-height:1.25; }
.next-auth-form { display:grid; gap:16px; }
.next-auth-form .field { display:grid; gap:7px; font-size:13px; }
.next-auth-form .field input { width:100%; min-width:0; height:42px; padding:10px 12px; border:1px solid var(--border); border-radius:var(--control-radius); background:var(--field); }
.next-auth-password { position:relative; }
.next-auth-password input { padding-right:44px!important; }
.next-auth-password button { position:absolute; top:0; right:0; width:42px; height:42px; border-radius:var(--control-radius); }
.next-auth-row { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; font-size:12px; }
.next-auth-check { display:flex; align-items:center; gap:8px; cursor:pointer; }
.next-auth-check input { width:16px; height:16px; }
.next-auth-card a:not(.next-auth-brand) { color:var(--accent-ink); text-underline-offset:3px; }
.next-auth-submit { width:100%; min-height:42px; justify-content:center; }
.next-auth-notice { padding:12px; margin:0 0 18px; border-radius:var(--control-radius); color:var(--accent-ink); background:var(--accent-soft); font-size:13px; line-height:1.5; overflow-wrap:anywhere; }
.next-auth-notice[role=alert] { color:#9b342e; background:#fce9e8; }
.next-auth-help { margin:0; color:var(--muted); font-size:12px; line-height:1.5; }
.next-auth-links { display:flex; flex-wrap:wrap; gap:12px; margin-top:18px; font-size:13px; }
.next-auth-google { margin-bottom:20px; min-height:44px; }
.next-auth-provider { display:grid; gap:12px; overflow-wrap:anywhere; }
.next-auth-provider input:not([type=hidden]):not([type=checkbox]) { max-width:100%; min-height:var(--touch-height,42px); }
.next-auth-provider :is(button,input[type=submit]) { min-height:var(--touch-height,auto); padding:10px 14px; border-radius:var(--control-radius); background:var(--accent); color:var(--on-accent,var(--text)); cursor:pointer; }
@media(max-width:600px) { body.next-auth { padding:16px; --touch-height:44px; } .next-auth-card { padding:22px; } .next-auth-form .field input { height:44px; font-size:16px; } .next-auth-submit,.next-auth-check,.next-auth-password button,.next-auth-links a { min-height:44px; } .next-auth-links a { display:flex; align-items:center; } }
</style></head>
<body class="next-auth"><main class="next-auth-card" aria-labelledby="next-auth-title">
<a class="next-auth-brand" href="<?php echo esc_url(home_url('/CRM/login')); ?>"><?php if ($brand['stylesheet'] !== '' && $brand['letterMark'] === ''): ?><span class="brand-symbol" aria-hidden="true"></span><?php else: ?><span class="next-auth-letter" aria-hidden="true"><?php echo esc_html(mb_substr($brand['name'], 0, 1)); ?></span><?php endif; ?><?php echo esc_html($brand['name']); ?></a>
<h1 id="next-auth-title"><?php echo esc_html($title); ?></h1>
<?php include $entry['form']; ?>
</main>
<?php if ($providerScripts && function_exists('wp_print_scripts')) wp_print_scripts($providerScripts); ?>
<script>
document.querySelectorAll('[data-next-password]').forEach(button => button.addEventListener('click', () => {
  const input = document.getElementById(button.dataset.nextPassword), show = input.type === 'password';
  input.type = show ? 'text' : 'password'; button.setAttribute('aria-pressed', String(show));
  button.setAttribute('aria-label', (show ? 'Masquer : ' : 'Afficher : ') + (button.dataset.nextPasswordLabel || 'Mot de passe'));
  button.querySelector('i').className = show ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
}));
document.querySelector('[role=alert]')?.focus();
window.triplanNextGoogle = () => {
  const mount = document.querySelector('[data-next-google]'), form = document.querySelector('[data-next-google-form]');
  if (!mount || !form || !window.google?.accounts?.id) return;
  google.accounts.id.initialize({client_id:mount.dataset.clientId,auto_select:false,cancel_on_tap_outside:true,callback:response => {
    if (!response?.credential) return; form.elements.credential.value = response.credential; form.submit();
  }});
  google.accounts.id.renderButton(mount,{type:'standard',theme:'outline',size:'large',shape:'rectangular',text:'signin_with',logo_alignment:'left',width:Math.max(240,Math.min(384,Math.floor(mount.getBoundingClientRect().width)))});
};
</script>
<?php if ($page === 'login' && ($auth['mode'] ?? '') !== '2fa' && !empty($auth['google_client_id'])): ?>
<script src="https://accounts.google.com/gsi/client" async defer onload="window.triplanNextGoogle && window.triplanNextGoogle()"></script>
<?php endif; ?>
</body></html>
