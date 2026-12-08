<?php
namespace CrmNext\Modules\PersonalPages\Views;

// The email or phone change confirmation on the sign-in card (CrmProfile::verifyPage()).
if ($auth['message'] !== ''): ?><p class="next-auth-notice" role="<?php echo $auth['failed'] ? 'alert' : 'status'; ?>"><?php echo esc_html($auth['message']); ?></p><a class="button primary next-auth-submit" href="<?php echo esc_url(home_url('/CRM/profile')); ?>">Revenir à mon profil</a>
<?php else: ?><form class="next-auth-form" method="post" action="<?php echo esc_url(home_url('/CRM/profile-verify')); ?>"><?php wp_nonce_field('crm_profile_confirm'); ?><input type="hidden" name="proof" value="<?php echo esc_attr($auth['proof']); ?>"><p class="next-auth-help">Confirmez la modification demandée depuis votre profil. Ce lien personnel ne peut être utilisé qu’une fois.</p><button class="button primary next-auth-submit" type="submit">Confirmer mes coordonnées</button><a href="<?php echo esc_url(home_url('/CRM/profile')); ?>">Annuler</a></form><?php endif;
