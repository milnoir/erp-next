<?php
namespace CrmNext\Core\Renderer\Views;

use CrmNext\Core\Hooks;

// The sign-in form (CrmNext::loginPage(), CrmLoginFlow::state()). « Mot de passe oublié » opens the application's
// reset page (hook signin.forgot_url), else WordPress's.
$forgot = Hooks::get('signin.forgot_url');
$forgotUrl = $forgot ? $forgot() : wp_lostpassword_url();
$mode = $auth['mode'] ?? 'password';
$action = (string) ($auth['login_url'] ?? home_url('/CRM/login'));
$redirect = (string) ($auth['redirect_to'] ?? home_url('/CRM/dashboard'));
if (!empty($auth['alert']['message'])): ?>
<p class="next-auth-notice" role="<?php echo ($auth['alert']['type'] ?? '') === 'success' ? 'status' : 'alert'; ?>" tabindex="-1"><?php echo esc_html($auth['alert']['message']); ?></p>
<?php endif; if ($mode === '2fa'): ?>
<form class="next-auth-form" action="<?php echo esc_url($action); ?>" method="post" autocomplete="off">
<?php foreach ((array) ($auth['hidden'] ?? []) as $name => $value): ?>
<input type="hidden" name="<?php echo esc_attr((string) $name); ?>" value="<?php echo esc_attr((string) $value); ?>">
<?php endforeach; if (!empty($auth['provider_html'])): ?>
<div class="next-auth-provider"><?php echo $auth['provider_html']; // Trusted markup from the active WordPress security provider. ?></div>
<?php else: ?>
<label class="field" for="next-auth-code">Code de vérification<input type="text" id="next-auth-code" name="crm_2fa_code" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" aria-describedby="next-auth-code-help" autofocus required></label>
<p class="next-auth-help" id="next-auth-code-help">Le code de votre application ou un code de secours à 16 caractères.</p>
<?php if (!empty($auth['show_trust_device'])): ?><label class="next-auth-check"><input type="checkbox" name="wfls-remember-device" value="1">Faire confiance à cet appareil</label><?php endif; ?>
<button class="button primary next-auth-submit" type="submit">Vérifier</button>
<?php endif; ?></form>
<nav class="next-auth-links" aria-label="Autres méthodes de connexion">
<?php foreach ((array) ($auth['provider_links'] ?? []) as $link): ?><a href="<?php echo esc_url((string) ($link['url'] ?? '')); ?>"><?php echo esc_html((string) ($link['label'] ?? '')); ?></a><?php endforeach; ?>
<a href="<?php echo esc_url(home_url('/CRM/login')); ?>">Revenir à la connexion</a></nav>
<?php else: if (!empty($auth['google_client_id'])): ?>
<div class="next-auth-google" data-next-google data-client-id="<?php echo esc_attr($auth['google_client_id']); ?>" aria-label="Se connecter avec Google"></div>
<form data-next-google-form action="<?php echo esc_url($action); ?>" method="post" hidden>
<input type="hidden" name="crm_login_action" value="google"><input type="hidden" name="crm_google_nonce" value="<?php echo esc_attr((string) ($auth['google_nonce'] ?? '')); ?>"><input type="hidden" name="credential" value=""><input type="hidden" name="rememberme" value="1"><input type="hidden" name="redirect_to" value="<?php echo esc_attr($redirect); ?>">
</form>
<?php endif; ?>
<form class="next-auth-form" action="<?php echo esc_url($action); ?>" method="post">
<input type="hidden" name="crm_login_action" value="login"><input type="hidden" name="redirect_to" value="<?php echo esc_attr($redirect); ?>">
<label class="field" for="next-login">Email ou identifiant<input id="next-login" name="log" type="text" autocomplete="username" autofocus required></label>
<div class="field"><label for="next-password">Mot de passe</label><div class="next-auth-password"><input id="next-password" name="pwd" type="password" autocomplete="current-password" required><button type="button" data-next-password="next-password" aria-controls="next-password" aria-label="Afficher le mot de passe" aria-pressed="false"><i class="fa-solid fa-eye" aria-hidden="true"></i></button></div></div>
<div class="next-auth-row"><label class="next-auth-check"><input type="checkbox" name="rememberme" value="forever">Se souvenir de moi</label><a href="<?php echo esc_url($forgotUrl); ?>">Mot de passe oublié ?</a></div>
<button class="button primary next-auth-submit" type="submit">Se connecter</button>
</form>
<?php endif;
