<?php
namespace TriplanCRM\CrmNextApp;

use CrmNext\Core\Access\CrmAccess;
use CrmNext\Core\Hooks;
use CrmNext\Modules\Dashboards\CrmNextDashboards;
use TriplanCRM\Analytics\LeadAnalyticsStore as Leads;
use TriplanCRM\Analytics\AdSpendStore;
use TriplanCRM\Analytics\CampaignProducts;
use TriplanCRM\Analytics\FirstContactDelay;

/**
 * Triplan's dashboards on the CRM Next dashboards module: the four production dashboards, their blocks and
 * indicators, the destination and year controls. Analytics remain owned by the production services
 * (LeadAnalyticsStore, AdSpendStore, FirstContactDelay). See docs/CRM-NEXT-DASHBOARDS.md.
 */
final class Dashboards
{
    public static function register(): void
    {
        Hooks::add('dashboards.pages', [
            'overview' => ['page' => 'dashboard', 'label' => 'Vue d’ensemble'],
            'lead' => ['page' => 'dashboard-lead', 'label' => 'Leads'],
            'sales' => ['page' => 'dashboard-sales', 'label' => 'Ventes'],
            'marketing' => ['page' => 'dashboard-marketing', 'label' => 'Marketing'],
        ]);
        Hooks::provide('dashboards.definitions', [self::class, 'definitions']);
        Hooks::provide('dashboards.block', [self::class, 'block']);
        Hooks::add('dashboards.filters', [
            'destinations' => [self::class, 'destinationFilter'],
            'year' => static fn($value) => self::period('year', $value),
            'month' => static fn($value) => self::period('month', $value),
            'quarter' => static fn($value) => self::period('quarter', $value),
        ]);
        Hooks::add('dashboards.context', ['destinations' => [self::class, 'destinations'], 'years' => [self::class, 'years']]);
    }

    private static function today(): string { return current_time('Y-m-d'); }

    /** IDs match production, so saved filter identity survives the presentation change. */
    public static function definitions(string $page): array
    {
        $trend = ['range','destinations','granularity','type'];
        $population = ['range','audience'];
        $upcoming = ['range','destinations']; // #1100: optional departure period (empty = default list) and destinations
        $sets = [
            'overview'=>[
                ['ov_acquisition','Performance','performance',12,10,['range']],
                ['ov_evaluation_rate','Taux d’évaluation','metrics',3,6,['range']],
                ['ov_leads_trend','Leads reçus vs départ','chart',9,9,$trend],
                ['ov_upcoming_fill','Remplissage des éditions à venir','upcoming',12,10,$upcoming],
            ],
            'lead'=>[
                ['leads_received','Leads reçus / au départ','metrics',4,6,['range']],
                ['leads_returning_rate','Taux d’anciens clients','metrics',4,6,$population],
                ['leads_loyalty_rate','Taux de fidélité','metrics',4,6,['year']],
                ['leads_trend','Leads reçus vs départ','chart',8,9,$trend],
                ['leads_age','Âge des leads','chart',4,9,array_merge($population,['sex'])],
                ['leads_accumulated','Leads reçus (accumulés)','chart',12,9,['range','destinations','granularity','metric','type']],
                ['leads_sex','Genre des leads','chart',4,9,$population],
                ['leads_firsthike','Première randonnée','chart',4,9,$population],
                ['leads_payment','Moyen de paiement','chart',4,9,$population],
                ['leads_explicit_source','Source explicite','chart',6,9,$population],
                ['leads_utm_source','Source probable','chart',6,9,$population],
            ],
            'sales'=>[
                ['sales_nps_week','Performance commerciale','performance',12,9,['range']],
                ['sales_product_statuses','Pipeline commercial','pipeline',5,10,[]],
                ['sales_upcoming_fill','Remplissage des éditions à venir','upcoming',7,10,$upcoming],
                ['sales_cancelation_reasons','Raisons d’annulation','chart',12,9,['range','date_basis']],
            ],
            'marketing'=>[
                ['mkt_overview','Performance','performance',12,10,['range']],
                // #1238: each campaign's cost per lead, arrival and requested destinations (renderer in ad-costs-campaigns.js).
                ['mkt_campaigns','Campagnes','campaigns',12,10,['range']],
                // #1588: bookings by time since the first contact (renderer in first-contact-block.js).
                ['mkt_first_contact','Délai entre le premier contact et la réservation','first_contact',12,10,['range']],
                ['leads_trend','Leads reçus vs départ','chart',8,9,$trend],
                ['mkt_comparison','Comparaison N-1','chart',4,9,['period','axis','month','quarter','metric','type']],
                ['mkt_upcoming_fill','Remplissage des éditions à venir','upcoming',12,10,$upcoming],
                ['mkt_utm_source','Source probable','chart',6,9,['range']],
                ['mkt_explicit_source','Source explicite','chart',6,9,['range']],
            ],
        ];
        if (!isset($sets[$page])) throw new \InvalidArgumentException('Tableau de bord inconnu.');
        $today = self::today(); $year = (int) substr($today, 0, 4);
        $options = [
            'audience'=>['all'=>'Tous les leads','clients'=>'Clients'],
            'sex'=>[''=>'Tous','m'=>'Hommes','f'=>'Femmes'],
            'granularity'=>['auto'=>'Auto','hour'=>'Heures','day'=>'Jours','week'=>'Semaines','month'=>'Mois','quarter'=>'Trimestres','year'=>'Années'],
            'type'=>['line'=>'Courbe','bar'=>'Histogramme'],
            'metric'=>['accumulated'=>'Accumulé','average'=>'Moyenne'],
            'date_basis'=>['received'=>'Reçus','departure'=>'Au départ'],
            'period'=>['year'=>'Année','month'=>'Mois','quarter'=>'Trimestre'],
            'axis'=>['month'=>'Mois','quarter'=>'Trimestres'],
            'month'=>[1=>'Janvier',2=>'Février',3=>'Mars',4=>'Avril',5=>'Mai',6=>'Juin',7=>'Juillet',8=>'Août',9=>'Septembre',10=>'Octobre',11=>'Novembre',12=>'Décembre'],
            'quarter'=>[1=>'T1',2=>'T2',3=>'T3',4=>'T4'],
        ];
        $result = [];
        foreach ($sets[$page] as [$id,$title,$kind,$cols,$rows,$controls]) {
            $defaults = []; $choices = [];
            foreach ($controls as $control) {
                if ($control === 'range') { $defaults['start'] = substr($today,0,7).'-01'; $defaults['end'] = $today; }
                elseif ($control === 'destinations') $defaults[$control] = [];
                elseif ($control === 'year') $defaults[$control] = $year;
                elseif ($control === 'month') { $defaults[$control] = (int) substr($today,5,2); $choices[$control] = $options[$control]; }
                elseif ($control === 'quarter') { $defaults[$control] = (int) ceil((int) substr($today,5,2)/3); $choices[$control] = $options[$control]; }
                else { $choices[$control] = $options[$control]; $defaults[$control] = array_key_first($options[$control]); }
            }
            if ($kind === 'upcoming') { $defaults['start'] = ''; $defaults['end'] = ''; $choices['range'] = ['min'=>$today]; }
            if ($kind === 'first_contact') $defaults['start'] = date('Y-m-d', strtotime($today.' -29 days')); // The last 30 days, as the classic block.
            if ($id === 'leads_accumulated') { $choices['granularity'] = ['hour'=>'Heures','day'=>'Jours']; $defaults['granularity'] = 'day'; }
            if ($id === 'mkt_comparison') {
                $choices['metric'] = ['received'=>'Leads reçus','departure'=>'Leads au départ','cpl'=>'Coût par lead','fill_rate'=>'Taux de remplissage','fill_lead_score'=>'Score de remplissage','cost_per_filled_place'=>'Coût / place remplie'];
                $defaults['metric'] = 'received';
            }
            $definition = compact('id','title','kind','cols','rows','controls','defaults') + ['options'=>$choices];
            // « Détails » of the classic Performance block: the costs page (#651), shown to those who may open it.
            if (in_array($id, ['ov_acquisition','mkt_overview','mkt_campaigns'], true)) $definition['link'] = ['page'=>'dashboard-marketing-costs','label'=>'Détails','title'=>'Détails des coûts publicitaires'];
            // The shape of its tiles while it loads (#1780): Acquisition, Ventes (double), Budget and the visitors' source; three equal ones in Ventes.
            if ($kind === 'performance') $definition['skeleton'] = $page === 'sales' ? ['tiles'=>[1,1,1]] : ['tiles'=>[1,2,1],'note'=>true];
            $result[] = $definition;
        }
        return $result;
    }

    /** Destination filter: positive destination IDs, sorted without duplicates. */
    public static function destinationFilter($value): array
    {
        if (!is_array($value) || count($value)>500) throw new \InvalidArgumentException('Destinations invalides.');
        foreach ($value as $destination) if (!is_int($destination) || $destination<1) throw new \InvalidArgumentException('Destination invalide.');
        $value = array_values(array_unique($value)); sort($value);
        return $value;
    }

    /** Year (2024 through this year), month or quarter filter. */
    private static function period(string $key, $value): int
    {
        $limits = ['year'=>[2024,(int) substr(self::today(),0,4)],'month'=>[1,12],'quarter'=>[1,4]][$key];
        if (!is_int($value) || $value<$limits[0] || $value>$limits[1]) throw new \InvalidArgumentException('Période invalide.');
        return $value;
    }

    /** The destination filter needs identity only, not each destination's payment/price resolution. */
    public static function destinations(string $page): array
    {
        $destinations = [];
        foreach (get_posts(['post_type'=>'destination','post_status'=>'publish','numberposts'=>-1,'orderby'=>'title','order'=>'ASC']) as $post) {
            $id = (int) $post->ID;
            if ($id>0) $destinations[] = ['value'=>$id,'label'=>CrmNextDashboards::label((new \Models\Destination($id))->getShortTitle())];
        }
        return $destinations;
    }

    /** Loyalty years, from this year back to 2024. */
    public static function years(string $page): array
    {
        return range((int) substr(self::today(),0,4),2024);
    }

    private static function metric(string $key, string $label, $value, string $format='number', ?string $currency=null, string $detail=''): array
    {
        return CrmNextDashboards::metric($key,$label,$value,$format,$currency,$detail);
    }

    /** A count inside a detail, written like the figures. */
    private static function count($number): string { return number_format((int) $number,0,',',"\u{00A0}"); }

    private static function label($text): string { return CrmNextDashboards::label($text); }

    /** A block's indicators; the module adds kind and the empty metrics, groups and notices. */
    public static function block(string $page, string $id, array $f, array $definition): array
    {
        $result = [];
        $start = $f['start']??null; $end = $f['end']??null; $audience = $f['audience']??'all';
        if (in_array($definition['kind'],['performance','campaigns','first_contact'],true) || $page==='sales' || $id==='ov_evaluation_rate') {
            // Match ordinary analytics actions: legacy commercial/admin access or an
            // explicit configured grant, without relying on an unrelated request action.
            if (!array_intersect((array) wp_get_current_user()->roles,['administrator','commercial']) && !CrmAccess::explicitlyAllows(CrmNextDashboards::permission($page))) throw new \DomainException('Accès aux indicateurs commerciaux refusé.',403);
        }
        if ($definition['kind']==='performance') {
            $p = Leads::getPerformanceTotals($start,$end);
            // #1780: `lead` starts a column with the big figure, `share` draws the rate as a bar. Leads reçus is the base of both conversions.
            $lead = ['lead'=>true]; $share = ['share'=>true];
            $received = self::metric('received','Leads reçus',$p['received']);
            $paid = [self::metric('paid_received','Leads payés',$p['paid_received'])+$lead,$received,self::metric('paid_conversion','Taux de conversion',$p['paid_conversion'],'percent',null,'Leads reçus → leads payés')+$share];
            $departures = [self::metric('departures','Leads au départ',$p['departures'])+$lead,self::metric('paid_departures','Clients au départ',$p['paid_departures']),self::metric('fill_rate','Taux de remplissage',$p['fill_rate'],'percent',null,$p['fill_rate']===null ? '' : self::count($p['fill_clients']).' clients / '.self::count($p['fill_places']).' places')+$share];
            if ($page==='sales') {
                $csat = Leads::getSalesNps($start,$end,'departure');
                $result['groups'] = [
                    ['key'=>'sales','title'=>'Ventes','metrics'=>$paid],
                    ['key'=>'departures','title'=>'Départs','metrics'=>$departures],
                    ['key'=>'satisfaction','title'=>'Satisfaction','metrics'=>[self::metric('csat','CSAT',$csat['csat'],'percent',null,$csat['csat']===null ? '' : self::count($csat['promoters']).' / '.self::count($csat['total']).' réponses')+$lead+$share,self::metric('csat_answers','Réponses',$csat['total']),self::metric('csat_satisfied','Notes 9 et 10',$csat['promoters'])]],
                ];
            } else {
                $costs = AdSpendStore::getCpl($start,$end); $o = $costs['overall']; $currency = $costs['currency']??null;
                $result['groups'] = [
                    ['key'=>'acquisition','title'=>'Acquisition','metrics'=>[$received+$lead,self::metric('visitors','Visiteurs',$o['visitors']),self::metric('conversion','Taux de conversion',$o['visitors']>0 ? $o['leads']/$o['visitors']*100 : null,'percent',null,'Visiteurs → leads reçus')+$share]],
                    ['key'=>'sales','title'=>'Ventes','metrics'=>array_merge($paid,$departures)],
                    ['key'=>'budget','title'=>'Budget','metrics'=>[self::metric('spend','Dépense totale',$o['spend'],'money',$currency)+$lead,self::metric('cpv','Coût par visiteur',$o['cpv'],'money',$currency),self::metric('cpl','Coût par lead reçu',$o['cpl'],'money',$currency),self::metric('cost_per_client','Coût par lead reçu et payé',$o['cost_per_client'],'money',$currency)]],
                ];
                if (!empty($o['traffic']['message'])) $result['notices'][] = self::label($o['traffic']['message']);
                if (count($o['spend_by_currency']??[])>1) $result['notices'][] = 'Cette période contient plusieurs devises. Les coûts unitaires ne sont pas calculés ensemble.';
            }
        } elseif ($definition['kind']==='campaigns') {
            // The cost per lead's campaign rows as « Coûts & publicités » shows them; nothing is recomputed.
            $costs = AdSpendStore::getCpl($start,$end);
            $result['rows'] = array_values($costs['campaigns']??[]); $result['currency'] = $costs['currency']??'MAD'; $result['meta_updated'] = $costs['meta_updated']??'';
            // #1601: who may choose a campaign's products, and the period the renderer reads again after a choice.
            $result['can_associate'] = CampaignProducts::allowed(); $result['range'] = ['start'=>$start,'end'=>$end];
        } elseif ($definition['kind']==='first_contact') {
            // The classic block's figures; nothing is recomputed. One series on each side of the 7-day line, so each has its colour.
            $result = FirstContactDelay::get($start,$end); $bars = $result['bars'];
            $side = static fn(bool $later): array => array_map(static fn(array $bar): ?int => $bar['later']===$later ? $bar['count'] : null,$bars);
            $result['chart'] = ['labels'=>array_column($bars,'label'),'datasets'=>[['label'=>'Dans les 7 jours','data'=>$side(false),'color'=>1],['label'=>'Plus tard','data'=>$side(true),'color'=>2]],
                'type'=>'bar','horizontal'=>false,'format'=>'number','currency'=>null,'stacked'=>true,'everyBar'=>true,'legend'=>false,
                'marker'=>['after'=>count($bars)-count(array_filter(array_column($bars,'later'))),'label'=>'7 jours']];
        } elseif ($definition['kind']==='upcoming') {
            // #1100: `rows` is the short list, `more` the « Voir plus » rows; titles are plain text from the store.
            $raw = Leads::getUpcomingEditionFillRates(10, ['start'=>$start ?: null,'end'=>$end ?: null,'destinations'=>$f['destinations']]);
            $strip = static function (array $rows): array { foreach ($rows as &$row) unset($row['url']); return $rows; };
            $result['rows'] = $strip($raw['items']); $result['more'] = $strip($raw['more']); $result['total'] = $raw['total'];
            $result['range'] = ['start'=>$raw['start'],'end'=>$raw['end']];
        } elseif ($definition['kind']==='pipeline') {
            $raw = Leads::getSalesStatusByProductType(); $result['rows'] = $raw['items']; $result['statuses'] = $raw['statuses'];
        } elseif ($id==='ov_evaluation_rate') {
            $raw = Leads::getSalesEvaluationRate($start,$end);
            $result['metrics'] = [self::metric('evaluation_rate','Taux d’évaluation',$raw['rate'],'percent',null,self::count($raw['evaluations']).' évaluations / '.self::count($raw['travelers']).' voyageurs')+['share'=>true]];
        } elseif ($id==='leads_received') {
            $raw = Leads::getRangeTotals($start,$end,'group_trip');
            $result['metrics'] = [self::metric('received','Leads reçus',$raw['received']),self::metric('departures','Leads au départ',$raw['trip'])];
        } elseif (in_array($id,['leads_returning_rate','leads_loyalty_rate'],true)) {
            $raw = $id==='leads_returning_rate' ? Leads::getReturningClientRate($start,$end,'group_trip',$audience) : Leads::getLoyaltyRate($f['year'],'group_trip');
            $result['metrics'] = [self::metric('rate',$definition['title'],$raw['rate'],'percent',null,self::count($raw['numerator']).' / '.self::count($raw['denominator']).(empty($raw['unanswered']) ? '' : ' · '.self::count($raw['unanswered']).($raw['unanswered']>1 ? ' réponses manquantes' : ' réponse manquante')))+['share'=>true]];
        } else {
            $type = $f['type']??'bar'; $datasets = []; $horizontal = false; $format = 'number'; $currency = null;
            if (in_array($id,['leads_trend','ov_leads_trend','leads_accumulated'],true)) {
                $raw = $id==='leads_accumulated' ? Leads::getAccumulatedReceived($start,$end,$f['granularity'],$f['destinations'],$f['metric'],'group_trip') : Leads::getTimeSeries($start,$end,$f['granularity'],$f['destinations'],'group_trip');
                $labels = $raw['display']; $datasets[] = ['label'=>'Leads reçus','data'=>$raw['received']];
                if ($id!=='leads_accumulated') $datasets[] = ['label'=>'Leads au départ','data'=>$raw['departure']];
            } elseif ($id==='mkt_comparison') {
                $raw = Leads::getReceivedComparison($f['period'],$f['axis'],'group_trip',$f['metric'],$f['month'],$f['quarter']);
                $labels = $raw['labels']; $datasets = [['label'=>$raw['current_label'],'data'=>$raw['current']],['label'=>$raw['previous_label'],'data'=>$raw['previous']]];
                $format = in_array($f['metric'],['cpl','cost_per_filled_place'],true) ? 'money' : ($f['metric']==='fill_rate' ? 'percent' : 'number'); $currency = $raw['currency'];
                if ($raw['mixed_currencies']) $result['notices'][] = 'Les périodes en devises différentes ne sont pas additionnées.';
            } else {
                if ($id==='leads_age') $raw = Leads::getAgeDistribution($start,$end,$f['sex'],'group_trip',$audience);
                elseif ($id==='leads_sex') { $raw = Leads::getSexDistribution($start,$end,'group_trip',$audience); $type = 'doughnut'; }
                elseif ($id==='leads_firsthike') { $raw = Leads::getFirstHikeDistribution($start,$end,'group_trip',$audience); $type = 'doughnut'; }
                elseif ($id==='leads_payment') { $raw = Leads::getPaymentMethodDistribution($start,$end,'group_trip',$audience); $type = 'doughnut'; }
                elseif ($id==='sales_cancelation_reasons') { $raw = Leads::getSalesCancelationReasonDistribution($start,$end,12,$f['date_basis']); $horizontal = true; }
                else {
                    // #902: « direct » becomes the arrival channel, « Client existant » or the declared source.
                    $explicit = str_contains($id,'explicit');
                    $raw = Leads::getSourceDistribution($start,$end,$explicit?'explicit':'probable','group_trip',10,$audience); $horizontal = true;
                    if (!$explicit) $result['notices'][] = 'Données automatiques uniquement : lien de campagne, canal d’arrivée, client existant (réservation antérieure), Direct (arrivée sans lien) ou Non identifié (arrivée non enregistrée).';
                }
                $labels = $raw['labels']; $datasets[] = ['label'=>$definition['title'],'data'=>$raw['counts']];
            }
            $result['chart'] = ['labels'=>array_map([self::class,'label'],$labels),'datasets'=>$datasets,'type'=>$type,'horizontal'=>$horizontal,'format'=>$format,'currency'=>$currency];
        }
        return $result;
    }
}
