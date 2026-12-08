<?php
namespace CrmNext\Modules\Users\Views;

use CrmNext\Modules\Users\CrmPassword;

// The password page on the sign-in card (CrmPassword::page()).
$mode = $auth['mode'];
if (!empty($auth['error'])): ?><p class="next-auth-notice" role="alert" tabindex="-1"><?php echo esc_html($auth['error']); ?></p><?php endif;
if (!empty($auth['notice'])): ?><p class="next-auth-notice" role="status"><?php echo esc_html($auth['notice']); ?></p><?php endif;
if (in_array($mode, ['change','reset','request'], true)): ?>
<form class="next-auth-form" method="post" action="<?php echo esc_url(CrmPassword::url($mode === 'change' ? [] : [$mode === 'reset' ? 'reset' : 'forgot'=>'1'])); ?>">
<input type="hidden" name="password_nonce" value="<?php echo esc_attr($auth['nonce']); ?>">
<?php if ($mode === 'request'): ?>
<label class="field" for="next-account">Email du compte équipe<input id="next-account" name="login" type="email" autocomplete="username" maxlength="254" required></label>
<?php else:
    $fields = $mode === 'change' ? ['current_password'=>['Mot de passe actuel','current-password']] : [];
    $fields += ['password'=>['Nouveau mot de passe','new-password'], 'confirmation'=>['Confirmer le mot de passe','new-password']];
    foreach ($fields as $name => [$label, $autocomplete]): ?>
<div class="field"><label for="next-<?php echo esc_attr($name); ?>"><?php echo esc_html($label); ?></label><div class="next-auth-password"><input id="next-<?php echo esc_attr($name); ?>" name="<?php echo esc_attr($name); ?>" type="password" autocomplete="<?php echo esc_attr($autocomplete); ?>" maxlength="4096" <?php echo $name !== 'current_password' ? 'minlength="12" aria-describedby="next-password-help"' : ''; ?> data-workspace-private required><button type="button" data-next-password="next-<?php echo esc_attr($name); ?>" data-next-password-label="<?php echo esc_attr($label); ?>" aria-controls="next-<?php echo esc_attr($name); ?>" aria-label="Afficher : <?php echo esc_attr($label); ?>" aria-pressed="false"><i class="fa-solid fa-eye" aria-hidden="true"></i></button></div></div>
<?php endforeach; ?>
<p class="next-auth-help" id="next-password-help">12 caractères minimum. Vos appareils devront se reconnecter après l’enregistrement.</p>
<?php endif; ?><button class="button primary next-auth-submit" type="submit"><?php echo $mode === 'request' ? 'Envoyer le lien' : 'Enregistrer le mot de passe'; ?></button></form>
<?php elseif ($mode === 'invalid'): ?><a class="button primary next-auth-submit" href="<?php echo esc_url(CrmPassword::url(['forgot'=>'1'])); ?>">Recevoir un nouveau lien</a>
<?php else: ?><p class="next-auth-notice" role="status">Votre mot de passe est enregistré.</p><a class="button primary next-auth-submit" href="<?php echo esc_url(home_url('/CRM/login')); ?>">Se connecter</a><?php endif; ?>
<?php if ($mode !== 'success'): ?><nav class="next-auth-links" aria-label="Navigation du compte"><a href="<?php echo esc_url(home_url($mode === 'change' ? '/CRM/profile' : '/CRM/login')); ?>"><?php echo $mode === 'change' ? 'Retour à mon profil' : 'Retour à la connexion'; ?></a><?php if ($mode === 'change'): ?><a href="<?php echo esc_url(CrmPassword::url(['forgot'=>'1'])); ?>">Mot de passe actuel oublié</a><?php endif; ?></nav><?php endif;
