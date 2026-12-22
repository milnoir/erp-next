<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Hooks;

/** Triplan's record kinds in the role action catalogue and the requests that need them (CrmNextActionAccess). */
final class RecordActions
{
    public static function register(): void
    {
        Hooks::add('actions.groups', [
            'lead'=>['Leads',['email'=>'Envoyer un email','whatsapp'=>'Envoyer un WhatsApp','sheet'=>'Récupérer la ligne Google Sheets','revisions'=>'Consulter les révisions','trash'=>'Mettre à la corbeille','restore'=>'Restaurer']],
            'contact'=>['Contacts',['revisions'=>'Consulter les révisions','trash'=>'Mettre à la corbeille','restore'=>'Restaurer']],
            'edition'=>['Éditions',['trash'=>'Mettre à la corbeille','restore'=>'Restaurer']],
            'destination'=>['Destinations',['trash'=>'Mettre à la corbeille','restore'=>'Restaurer']],
            'activity'=>['Activités',['trash'=>'Mettre à la corbeille']],
            'provider'=>['Prestataires',['trash'=>'Mettre à la corbeille']],
            'evaluation'=>['Évaluations',['revisions'=>'Consulter les révisions','edit'=>'Modifier une évaluation']],
        ]);
        Hooks::provide('actions.request_key', [self::class, 'keyForRequest']);
        Hooks::provide('actions.request_keys', [self::class, 'requestKeys']);
    }

    public static function keyForRequest(array $input): ?string
    {
        $action=is_scalar($input['action']??null)?(string)$input['action']:'';
        $operation=is_scalar($input['operation']??null)?(string)$input['operation']:'';
        $map=['delete_prestataire'=>'provider.trash','resend_lead_email'=>'lead.email','resend_lead_whatsapp'=>'lead.whatsapp','recover_google_sheet_row'=>'lead.sheet','recover_google_sheet_rows'=>'lead.sheet','delete_contact'=>'contact.trash','restore_contact'=>'contact.restore','delete_edition'=>'edition.trash','save_evaluation'=>'evaluation.edit','crm_archive_user'=>'user.archive','crm_user_password'=>'user.password','crm_save_user_access'=>'user.edit','crm_update_user_role'=>'user.edit','crm_save_role'=>'role.edit','crm_menus_resolve'=>'role.edit','crm_delete_role'=>'role.delete'];
        if(isset($map[$action]))return $map[$action];
        // « RH › Employés » (#1368): every operation and document download needs the « RH » files action.
        if(in_array($action,['triplan_next_employees','triplan_hr_document'],true))return 'hr.files';
        // « RH › Caisses » (#1373): every operation needs the « RH » cash action.
        if($action==='triplan_next_cash')return 'hr.cash';
        // « RH › Paie des voyages » (#1371): reading the pay and saving the rates need the « RH » trip pay action.
        if($action==='triplan_next_trip_pay')return 'hr.trip-pay';
        // « RH › Relevés de paie » (#1372): reading, adjusting, approving and paying need the « RH » approval action.
        if($action==='triplan_next_pay_statements'||$action==='triplan_next_payroll')return 'hr.approve-pay';
        if($action==='delete_lead')return $operation==='restore'||($operation===''&&get_post_status(absint(is_scalar($input['lead_id']??null)?$input['lead_id']:0))==='trash')?'lead.restore':'lead.trash';
        if($action==='queue_lead_trash_job'&&in_array($operation,['trash','restore'],true))return 'lead.'.$operation;
        if($action==='crm_trash_catalogue'&&is_string($input['kind']??null)&&in_array(sanitize_key($input['kind']),['destination','activity'],true))return sanitize_key($input['kind']).'.trash';
        if($action==='triplan_next_edition'&&in_array($operation,['trash','restore'],true))return 'edition.'.$operation;
        if($action==='triplan_next_destination'&&$operation==='restore')return 'destination.restore';
        if($action==='triplan_next_evaluations'&&$operation==='save')return 'evaluation.edit';
        if($action==='retry_crm_user_task'){
            $task=\TriplanCRM\Services\Tasks\TaskStore::get(get_current_user_id(),absint(is_scalar($input['task_id']??null)?$input['task_id']:0));
            if(!$task)return null; // Canonical ownership/missing-task response.
            $data=$task['data'];
            // An older version only reads its accepted retry receipt. Keep that
            // acknowledgement and the worker's completion path available.
            if((int)($data['attempts']??0)!==(int)(is_scalar($input['version']??null)?$input['version']:-1))return null;
            $source=$data['source']??'';$intent=$data['operation']??'';
            if(in_array($source,['crm','crm_sheets','sheet_delete_retry'],true)&&in_array($intent,['trash','restore'],true))return 'lead.'.$intent;
            if(in_array($source,['email','whatsapp'],true))return 'lead.'.$source;
            if(in_array($source,['recovery','sheet_restore','sheet_creation'],true))return 'lead.sheet';
        }
        if($action==='triplan_editions_bulk'){
            if($operation==='preview'&&($input['bulk_action']??'')==='delete')return 'edition.trash';
            // The canonical service validates the signature, owner, expiry and
            // record version. Read the signed action here, never a parallel UI hint.
            $payload=$input['payload']??null;
            if($operation==='execute'&&is_string($payload)&&strlen($payload)<=150000){
                $job=json_decode(wp_unslash($payload),true);
                if(is_array($job)&&($job['action']??'')==='delete')return 'edition.trash';
            }
        }
        if($action==='triplan_object_history'){
            $operation=sanitize_key($operation);
            if(in_array($operation,['record_version','detail','preview','restore'],true)){
                $version=\TriplanCRM\History\HistoryStore::get(absint(is_scalar($input['version_id']??null)?$input['version_id']:0));
                $type=$version['object_type'];
            }else{
                $id=absint(is_scalar($input['object_id']??null)?$input['object_id']:0);
                $type=$id?get_post_type($id):(is_string($input['object_type']??null)?sanitize_key($input['object_type']):'');
            }
            return in_array($type,['lead','contact','evaluation'],true)?$type.'.revisions':null;
        }
        return null;
    }

    public static function requestKeys(array $keys, array $input): array
    {
        // The historical toggle decides under a record lock. Its state can change
        // between this guard and that lock; explicit trash/restore stays granular.
        if(($input['action']??'')==='delete_lead'&&($input['operation']??'')==='')$keys=['lead.trash','lead.restore'];
        // An unfiltered history listing includes every tracked kind. A kind filter
        // remains independently governed by its own configured action.
        if(($input['action']??'')==='triplan_object_history'&&in_array(sanitize_key(is_scalar($input['operation']??null)?(string)$input['operation']:'list'),['list','record_list'],true)&&empty($input['object_id'])&&empty($input['object_type']))$keys=['lead.revisions','contact.revisions','evaluation.revisions'];
        return $keys;
    }
}
