<?php
namespace CrmNext\Modules\Menus;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Access\{CrmAccess, CrmRoles};

/**
 * Assigned menu URLs grant CRM module access; action capabilities remain authoritative. The application provides
 * its pages, creation types, former menus and additions through the hooks menus.* and navigation.* (docs/crm-next-core.md).
 */
final class CrmMenus
{
    public const ADMIN_MENU = 'legacy-administrator';
    public const OPTION = 'triplan_crm_menus';
    public const SURFACES = ['header'=>'En-tête', 'desktop'=>'Ordinateur', 'mobile'=>'Mobile'];
    public const MAX_DEPTH = 8;
    public const MAX_ITEMS = 250;

    public static function boot(): void
    {
        foreach (['list','save','delete','conflicts','resolve'] as $action) add_action('wp_ajax_crm_menus_' . $action, static fn() => self::request($action));
    }

    public static function icons(): array
    {
        static $icons;
        if ($icons === null) {
            $icons=(array) json_decode(file_get_contents(dirname(__DIR__, 4) . '/assets/data/menu-icons.json'), true);
            // Extra search words of some icons (hook menus.icon_labels: callable(): [name without « fa-solid » => words]).
            $labels=Hooks::get('menus.icon_labels');
            foreach ($labels ? $labels() : [] as $key=>$label) if (isset($icons['fa-solid '.$key])) $icons['fa-solid '.$key].=' '.$label;
        }
        return $icons;
    }

    /** Pages a menu item can open (hook menus.pages: callable(): [{title, url}]), without the menu builder. */
    public static function pages(): array
    {
        $pages = Hooks::get('menus.pages');
        $rows = $pages ? $pages() : [];
        return array_values(array_filter($rows, static fn($row) => $row['url'] !== '/CRM/menu-builder'));
    }

    /** Menu actions an item can run, in display order (same set that validate() accepts). */
    public static function actions(): array
    {
        $rows = [['value'=>'create','label'=>CrmNextLocale::t('Ouvrir le menu de création'),'icon'=>'fa-solid fa-plus']];
        foreach (self::catalogue() as $type=>$definition) $rows[] = ['value'=>'create:'.$type,'label'=>CrmNextLocale::t('Créer : {label}',['label'=>$definition['label']]),'icon'=>'fa-solid '.$definition['icon']];
        $rows[] = ['value'=>'toggle-nav','label'=>CrmNextLocale::t('Ouvrir / réduire le menu'),'icon'=>'fa-solid fa-bars'];
        $rows[] = ['value'=>'logout','label'=>CrmNextLocale::t('Se déconnecter'),'icon'=>'fa-solid fa-right-from-bracket'];
        return $rows;
    }

    /** The application's creation types (hook menus.creation: a class with static catalogue(), types() and canCreate(type)). */
    private static function catalogue(): array
    {
        $creation = Hooks::get('menus.creation');
        return $creation ? $creation::catalogue() : [];
    }

    /** A menu target as a local CRM path (hook navigation.normalize: callable(url, scope): string), or ''. */
    public static function path(string $url): string
    {
        $normalize = Hooks::get('navigation.normalize');
        return $normalize ? (string) $normalize($url, 'team') : '';
    }

    /** The sign-out link of the logout action (hook navigation.logout_url: callable(): string; otherwise WordPress's). */
    private static function logoutUrl(): string
    {
        $url = Hooks::get('navigation.logout_url');
        return $url ? (string) $url() : wp_logout_url();
    }

    /** Pages that check their own access (hook menus.open_pages): shown to everyone, and allowed as menu targets. */
    private static function openPages(): array
    {
        return array_merge(['home', 'profile', 'calendar'], Hooks::all('menus.open_pages'));
    }

    /** The application's read-through upgrades of saved menus (hook menus.migrations: version key => callable(&menu)). */
    private static function migrations(): array
    {
        return array_merge(...Hooks::all('menus.migrations'));
    }

    public static function item(string $id, string $title, string $icon, string $type, string $target = '', array $children = [], bool $show = true): array
    {
        return ['id'=>$id, 'title'=>$title, 'show_title'=>$show, 'icon'=>$icon, 'type'=>$type, 'target'=>$target, 'children'=>$children];
    }

    /** Whether a menu tree shows the page (items filtered by current() carry their page). */
    public static function showsPage(array $items, string $page): bool
    {
        foreach ($items as $item) if (($item['page'] ?? '')===$page || self::showsPage($item['children'] ?? [], $page)) return true;
        return false;
    }

    public static function protectedSettings(): array
    {
        return self::item('settings', 'Configuration', 'fa-solid fa-sliders', 'submenu', '', [self::item('menu-builder', 'Menus', 'fa-solid fa-bars-staggered', 'url', '/CRM/menu-builder')]);
    }

    private static function defaults(string $role): array
    {
        $convert = static function (array $items, string $prefix) use (&$convert): array {
            return array_map(static function ($item) use ($convert, $prefix) {
                $children = $item['children'] ?? [];
                $id=$prefix.'-'.$item['id'];
                return self::item($id, $item['label'], $item['icon'], $children ? 'submenu' : 'url', $children ? '' : '/CRM' . self::path($item['href']), $convert($children,$id));
            }, $items);
        };
        $desktop = [];
        foreach (CrmAccess::menuTree() as $key=>$group) {
            $children = $convert($group['items'],$key);
            if ($key === 'configuration') foreach ($children as &$child) if ($child['target'] === '/CRM/menu-builder') $child['id'] = 'menu-builder';
            unset($child);
            $desktop[] = self::item($key === 'configuration' ? 'settings' : $key, $group['label'], $group['icon'], 'submenu', '', $children, false);
        }
        // A role's former mobile shortcuts (hook menus.legacy_mobile: callable(role): {items, create}).
        $legacy = Hooks::get('menus.legacy_mobile');
        $old = $legacy ? $legacy($role) : ['items'=>[], 'create'=>[]];
        $mobileConvert = static function ($items, $path = 'm') use (&$mobileConvert) {
            $result=[];
            foreach ($items as $index=>$item) $result[] = self::item($path . '-' . $index, $item['title'], 'fa-solid ' . $item['icon'], $item['type'], $item['url'] ?? '', $mobileConvert($item['children'] ?? [], $path . '-' . $index), $path !== 'm');
            return $result;
        };
        $create = [];
        foreach ($old['create'] as $type) if (isset(self::catalogue()[$type])) $create[] = self::item('create-'.$type, self::catalogue()[$type]['label'], 'fa-solid '.self::catalogue()[$type]['icon'], 'action', 'create:'.$type);
        $mobile = $mobileConvert($old['items']);
        array_splice($mobile,min(1,count($mobile)),0,[self::item('navigation', 'Menu', 'fa-solid fa-bars', 'action', 'toggle-nav', [], false)]);
        if ($create) array_splice($mobile, min(2, count($mobile)), 0, [self::item('create', 'Créer', 'fa-solid fa-plus', 'submenu', '', $create, false)]);
        return self::legacySurfaces($role, ['header'=>[self::item('create','Créer','fa-solid fa-plus','action','create'), self::item('navigation','Menu','fa-solid fa-bars','action','toggle-nav',[],false)], 'desktop'=>$desktop, 'mobile'=>$mobile]);
    }

    /** Old default trees contained every page and relied on a second permission filter. */
    private static function legacySurfaces(string $role, array $surfaces): array
    {
        $access = CrmAccess::legacyRole($role);
        $walk = static function (array $items) use (&$walk, $access): array {
            $out = [];
            foreach ($items as $item) {
                if ($item['type'] === 'submenu') {
                    $item['children'] = $walk($item['children']);
                    if (!$item['children']) continue;
                } elseif ($item['type'] === 'url' && $item['id'] !== 'menu-builder') {
                    $path = self::path($item['target']);
                    $page = trim((string) parse_url($path, PHP_URL_PATH), '/');
                    parse_str((string) parse_url($path, PHP_URL_QUERY), $query);
                    if (!in_array($page, ['home','profile','calendar'], true) && !array_intersect(CrmAccess::menuPagePermissions($page, $query), $access['permissions'])) continue;
                }
                $out[] = $item;
            }
            return $out;
        };
        foreach ($surfaces as $surface => $items) $surfaces[$surface] = $walk($items);
        return $surfaces;
    }

    /** Read-through migration: preserve each role's old mobile tree, without public request writes. */
    public static function data(): array
    {
        $saved = get_option(self::OPTION, null);
        if (is_array($saved) && isset($saved['menus'], $saved['roles'])) {
            if (empty($saved['menu_access_version'])) {
                foreach ($saved['menus'] as &$menu) {
                    if (str_starts_with($menu['id'], 'legacy-') && empty($menu['updated_at'])) $menu['surfaces'] = self::legacySurfaces(substr($menu['id'], 7), $menu['surfaces']);
                }
                unset($menu);
                $saved['menu_access_version'] = 1;
            }
            foreach (self::migrations() as $version => $migrate) if (empty($saved[$version])) {
                foreach ($saved['menus'] as &$menu) $migrate($menu);
                unset($menu);
                $saved[$version] = 1;
            }
            return self::protectAdmin($saved);
        }
        $data = ['revision'=>0, 'menus'=>[], 'roles'=>[], 'preferences'=>[]];
        foreach (CrmRoles::manageable() as $role=>$name) {
            $id='legacy-'.$role;
            $data['menus'][$id] = ['id'=>$id, 'name'=>$name, 'created_at'=>null, 'created_by'=>0, 'creator'=>'Configuration existante', 'updated_at'=>null, 'surfaces'=>self::defaults($role)];
            $data['roles'][$role]=$id;
        }
        $data['menu_access_version'] = 1;
        foreach (self::migrations() as $version => $migrate) $data[$version] = 1;
        return self::protectAdmin($data);
    }

    /** Remove reserved controls from copies while preserving other configured page grants. */
    public static function editableSurfaces(array $surfaces): array
    {
        $walk = static function (array $items) use (&$walk): array {
            $out = [];
            foreach ($items as $item) {
                $path = self::path((string) ($item['target'] ?? ''));
                if ($item['id'] === 'menu-builder' || trim((string) parse_url($path, PHP_URL_PATH), '/') === 'menu-builder') continue;
                $item['children'] = $walk($item['children'] ?? []);
                if ($item['id'] === 'settings') { $out = array_merge($out, $item['children']); continue; }
                if ($item['type'] === 'submenu' && !$item['children']) continue;
                $out[] = $item;
            }
            return $out;
        };
        foreach ($surfaces as $surface => $items) $surfaces[$surface] = $walk($items);
        return $surfaces;
    }

    private static function protectAdmin(array $data): array
    {
        if (!isset($data['menus'][self::ADMIN_MENU])) {
            $data['menus'][self::ADMIN_MENU] = ['id'=>self::ADMIN_MENU, 'name'=>'Administrateur', 'created_at'=>null, 'created_by'=>0, 'creator'=>'Système', 'updated_at'=>null, 'surfaces'=>self::defaults('administrator')];
        }
        $data['roles']['administrator'] = self::ADMIN_MENU;
        foreach ($data['menus'] as $id => &$menu) {
            $menu['delete_protected'] = $id === self::ADMIN_MENU;
            unset($menu['locked']); // Retire the former full-editor lock, including saved options.
            if (!$menu['delete_protected']) $menu['surfaces'] = self::editableSurfaces($menu['surfaces']);
        }
        unset($menu);
        foreach ($data['roles'] as $role => &$id) if ($role !== 'administrator' && $id === self::ADMIN_MENU) $id = '';
        unset($id);
        return $data;
    }

    private static function persist(array $data): void
    {
        $data['revision']++;
        update_option(self::OPTION, $data, false);
        if (get_option(self::OPTION) !== $data) throw new \RuntimeException('Impossible d’enregistrer les menus.');
    }

    private static function checkRevision(array $data, int $revision): void
    {
        if ($data['revision'] !== $revision) throw new \RuntimeException('Les menus ont été modifiés ailleurs. Actualisez avant de réessayer.');
    }

    public static function assignment(string $role, ?array $data = null): string
    {
        $data ??= self::data();
        return $data['roles'][$role] ?? '';
    }

    public static function roleAccess(string $role): ?array
    {
        // Legacy installations retain their current access until a menu is saved/assigned.
        if (!is_array(get_option(self::OPTION, null))) return null;
        $data = self::data(); $id = self::assignment($role, $data);
        if ($id === '' || !isset($data['menus'][$id])) return ['allowed'=>false, 'permissions'=>[], 'protected'=>false];
        $permissions = [];
        $walk = static function (array $items) use (&$walk, &$permissions): void {
            foreach ($items as $item) {
                if ($item['type'] === 'submenu') { $walk($item['children']); continue; }
                if ($item['type'] !== 'url') continue;
                $path = self::path($item['target']);
                if ($path === '') continue;
                $page = trim((string) parse_url($path, PHP_URL_PATH), '/');
                parse_str((string) parse_url($path, PHP_URL_QUERY), $query);
                foreach (CrmAccess::menuPagePermissions($page, $query) as $permission) {
                    while ($permission !== '') {
                        $permissions[$permission] = true;
                        $permission = str_contains($permission, '.') ? substr($permission, 0, strrpos($permission, '.')) : '';
                    }
                }
            }
        };
        foreach ($data['menus'][$id]['surfaces'] as $items) $walk($items);
        return ['allowed'=>true, 'permissions'=>array_keys($permissions), 'protected'=>false];
    }

    public static function validateAssignment(string $menuId, int $revision, string $role = ''): void
    {
        $data=self::data(); self::checkRevision($data,$revision);
        if ($menuId !== '' && !isset($data['menus'][$menuId])) throw new \InvalidArgumentException('Sélectionnez un menu existant.');
        self::checkAssignment($role, $menuId);
    }

    private static function checkAssignment(string $role, string $menuId): void
    {
        if (($role === 'administrator') !== ($menuId === self::ADMIN_MENU)) throw new \InvalidArgumentException('Le menu Administrateur est réservé et fixé au rôle Administrateur.');
    }

    public static function assign(string $role, string $menuId): void
    {
        $data=self::data();
        if ($menuId !== '' && !isset($data['menus'][$menuId])) throw new \InvalidArgumentException('Menu introuvable.');
        self::checkAssignment($role, $menuId);
        $data['roles'][$role]=$menuId;
        self::persist($data);
    }

    public static function forgetRole(string $role): void
    {
        $data=get_option(self::OPTION,null);
        if (!is_array($data) || !isset($data['roles'][$role])) return;
        unset($data['roles'][$role]); self::persist($data);
    }

    public static function validate(array $surfaces): array
    {
        $count=0; $ids=[];
        $walk = static function ($items, int $depth, string $surface) use (&$walk, &$count, &$ids): array {
            if ($depth > self::MAX_DEPTH || !is_array($items) || !array_is_list($items)) throw new \InvalidArgumentException('Arborescence invalide (8 niveaux maximum).');
            $out=[]; $titles=[];
            foreach ($items as $item) {
                if (++$count > self::MAX_ITEMS || !is_array($item)) throw new \InvalidArgumentException('250 éléments maximum par menu.');
                foreach (['id','title','icon','type','target'] as $field) if (!is_string($item[$field] ?? null)) throw new \InvalidArgumentException('Élément de menu invalide.');
                $id=$item['id']; $title=trim(sanitize_text_field($item['title'])); $key=self::titleKey($title);
                if (!preg_match('/^[a-zA-Z0-9_-]{1,80}$/D', $id) || isset($ids[$surface][$id]) || $title === '' || mb_strlen($title)>80 || isset($titles[$key])) throw new \InvalidArgumentException('Chaque élément doit avoir un titre unique à ce niveau (80 caractères maximum).');
                $ids[$surface][$id]=true; $titles[$key]=true;
                if (!isset(self::icons()[$item['icon']]) || !is_bool($item['show_title'] ?? null)) throw new \InvalidArgumentException('Icône ou visibilité du titre invalide.');
                $type=$item['type']; $target=$item['target']; $children=[];
                if ($type === 'submenu') {
                    $children=$walk($item['children'] ?? [], $depth+1,$surface); $target='';
                    if (!$children) throw new \InvalidArgumentException('Ajoutez un élément dans chaque sous-menu.');
                } elseif ($type === 'url') {
                    $path=self::path($target);
                    $page=trim((string)parse_url($path,PHP_URL_PATH),'/'); parse_str((string)parse_url($path,PHP_URL_QUERY),$query);
                    if ($path === '' || (!in_array($page,self::openPages(),true) && CrmAccess::pagePermission($page,$query) === '')) throw new \InvalidArgumentException('Sélectionnez une page interne du CRM.');
                    $target='/CRM'.$path;
                } elseif ($type === 'action') {
                    if (!in_array($target, array_merge(['logout','toggle-nav','create'],array_map(static fn($key)=>'create:'.$key,array_keys(self::catalogue()))),true)) throw new \InvalidArgumentException('Action inconnue.');
                } else throw new \InvalidArgumentException('Type d’élément inconnu.');
                $out[]=self::item($id,$title,$item['icon'],$type,$target,$children,$item['show_title']);
            }
            return $out;
        };
        $result=[];
        foreach (self::SURFACES as $surface=>$label) $result[$surface]=$walk($surfaces[$surface] ?? null,1,$surface);
        return $result;
    }

    public static function save(array $input, int $revision): string
    {
        $data=self::data(); self::checkRevision($data,$revision);
        if (!is_string($input['name'] ?? null) || !is_string($input['id'] ?? '') || !is_array($input['surfaces'] ?? null)) throw new \InvalidArgumentException('Menu invalide.');
        $name=trim(sanitize_text_field($input['name']));
        // The system menu's translated name sent back unchanged keeps its French default (#1047).
        if (($input['id']??'')===self::ADMIN_MENU) $name=CrmNextLocale::stored($name,'Administrateur');
        if ($name === '' || mb_strlen($name)>80) throw new \InvalidArgumentException('Saisissez un nom de menu (80 caractères maximum).');
        $id=(string)($input['id'] ?? '');
        if ($id !== '' && !isset($data['menus'][$id])) throw new \InvalidArgumentException('Menu introuvable.');
        $surfaces=self::validate($input['surfaces'] ?? []);
        if ($id === self::ADMIN_MENU) {
            $settings = array_values(array_filter($surfaces['desktop'], static fn($item) => $item['id'] === 'settings'));
            $builder = array_values(array_filter($settings[0]['children'] ?? [], static fn($item) => $item['id'] === 'menu-builder'));
            if (count($settings) !== 1 || $settings[0]['type'] !== 'submenu' || count($builder) !== 1 || $builder[0]['type'] !== 'url' || $builder[0]['target'] !== '/CRM/menu-builder') throw new \InvalidArgumentException('Conservez Configuration et son entrée Menus pour accéder à la gestion des menus.');
        } elseif (self::editableSurfaces($surfaces) !== $surfaces) throw new \InvalidArgumentException('Configuration et Menus sont réservés au menu Administrateur.');
        foreach ($data['menus'] as $other) if ($other['id']!==$id && self::titleKey($other['name'])===self::titleKey($name)) throw new \InvalidArgumentException('Un menu porte déjà ce nom.');
        $now=gmdate('c'); $user=wp_get_current_user();
        if ($id === '') $id='menu-'.bin2hex(random_bytes(8));
        $old=$data['menus'][$id] ?? ['created_at'=>$now,'created_by'=>(int)$user->ID,'creator'=>$user->display_name ?: $user->user_login];
        $data['menus'][$id]=array_merge($old,['id'=>$id,'name'=>$name,'updated_at'=>$now,'surfaces'=>$surfaces]);
        self::persist($data); return $id;
    }

    public static function delete(string $id, int $revision): void
    {
        $data=self::data(); self::checkRevision($data,$revision);
        if ($id === self::ADMIN_MENU) throw new \InvalidArgumentException('Le menu Administrateur ne peut pas être supprimé.');
        if (!isset($data['menus'][$id])) throw new \InvalidArgumentException('Menu introuvable.');
        foreach (CrmRoles::manageable() as $role=>$label) if (self::assignment($role,$data)===$id) throw new \InvalidArgumentException('Réaffectez les rôles qui utilisent ce menu avant de le supprimer.');
        unset($data['menus'][$id]);
        $data['preferences']=array_filter($data['preferences'],static fn($menu)=>$menu!==$id);
        self::persist($data);
    }

    private static function titleKey(string $title): string { return mb_strtolower(trim(preg_replace('/\s+/u',' ',$title))); }
    private static function signature(array $item): string { return implode('|',[$item['icon'],$item['type'],$item['target'],(int)$item['show_title']]); }

    /** Merge sibling titles recursively. Preferences apply only when their menu participates. */
    public static function combine(array $menus, array $preferences = []): array
    {
        $conflicts=[];
        $walk = static function (array $sources, string $path, array $labels) use (&$walk,&$conflicts,$preferences): array {
            $groups=[];
            foreach ($sources as $menuId=>$items) foreach ($items as $item) $groups[self::titleKey($item['title'])][$menuId]=$item;
            $out=[];
            foreach ($groups as $title=>$variants) {
                $key=$path.'/'.rawurlencode($title); $preferred=$preferences[$key] ?? '';
                $winner=isset($variants[$preferred]) ? $preferred : array_key_first($variants); $item=$variants[$winner];
                if (count(array_unique(array_map([self::class,'signature'],$variants)))>1) {
                    $options=[];
                    foreach ($variants as $menuId=>$variant) $options[]=['menu_id'=>$menuId,'menu_name'=>$labels[$menuId],'icon'=>$variant['icon'],'type'=>$variant['type'],'target'=>$variant['target'],'show_title'=>$variant['show_title']];
                    $conflicts[$key]=['key'=>$key,'title'=>$item['title'],'path'=>rawurldecode($key),'options'=>$options,'selected'=>$winner,'resolved'=>isset($variants[$preferred])];
                }
                if ($item['type']==='submenu') {
                    $children=[]; foreach ($variants as $menuId=>$variant) if ($variant['type']==='submenu') $children[$menuId]=$variant['children'];
                    $item['children']=$walk($children,$key,$labels);
                }
                $out[]=$item;
            }
            return $out;
        };
        $result=[]; $labels=array_column($menus,'name','id');
        foreach (self::SURFACES as $surface=>$label) {
            $sources=[]; foreach ($menus as $menu) $sources[$menu['id']]=$menu['surfaces'][$surface];
            $result[$surface]=$walk($sources,$surface,$labels);
        }
        return ['surfaces'=>$result,'conflicts'=>array_values($conflicts)];
    }

    public static function conflicts(?string $role = null, ?string $menuId = null): array
    {
        $data=self::data();
        if ($role !== null && $menuId !== null) {
            if ($menuId !== '' && !isset($data['menus'][$menuId])) throw new \InvalidArgumentException('Menu introuvable.');
            $data['roles'][$role]=$menuId;
        }
        $ids=[]; foreach (CrmRoles::manageable() as $key=>$name) if (CrmAccess::role($key)['allowed'] || $key===$role) $ids[]=self::assignment($key,$data);
        if ($menuId !== null) $ids[]=$menuId;
        $menus=array_intersect_key($data['menus'],array_flip($ids));
        $conflicts=self::combine(array_values($menus),$data['preferences'])['conflicts'];
        if ($menuId !== null) $conflicts=array_values(array_filter($conflicts,static fn($row)=>in_array($menuId,array_column($row['options'],'menu_id'),true)));
        return $conflicts;
    }

    /** A menu as shown to the user: the system menu's name and the system creators in the user's language (#1047). */
    private static function shown(array $menu): array
    {
        if ($menu['id']===self::ADMIN_MENU) $menu['name']=CrmNextLocale::shown((string)$menu['name'],'Administrateur');
        if (in_array($menu['creator']??null,['Système','Configuration existante'],true)) $menu['creator']=CrmNextLocale::t($menu['creator']);
        return $menu;
    }

    public static function payload(): array
    {
        $data=self::data(); $roles=CrmRoles::shown(); $rows=[];
        foreach ($data['menus'] as $id=>$menu) {
            $menu=self::shown($menu);
            $menu['roles']=[];
            $menu['duplicate_surfaces']=self::editableSurfaces($menu['surfaces']);
            foreach ($roles as $role=>$label) if (self::assignment($role,$data)===$id) $menu['roles'][]=['id'=>$role,'name'=>$label];
            $rows[]=$menu;
        }
        return ['menus'=>$rows,'revision'=>$data['revision'],'preferences'=>$data['preferences'],'can_manage'=>CrmRoles::canManage()];
    }

    public static function current(): array
    {
        $empty=array_fill_keys(array_keys(self::SURFACES),[]); $user=wp_get_current_user();
        if (!CrmAccess::admitted($user)) return $empty;
        $data=self::data(); $menus=[];
        $open=self::openPages(); $creation=Hooks::get('menus.creation');
        foreach (CrmRoles::manageable() as $role=>$label) if (in_array($role,(array)$user->roles,true) && CrmAccess::role($role)['allowed']) {
            $id=self::assignment($role,$data); if (isset($data['menus'][$id])) $menus[$id]=$data['menus'][$id];
        }
        // Filter BEFORE merging so an inaccessible preferred URL cannot hide an accessible variant.
        $filter = static function (array $items) use (&$filter, $open, $creation): array {
            $out=[];
            foreach ($items as $item) {
                if ($item['type']==='submenu') { $item['children']=$filter($item['children']); if (!$item['children']) continue; }
                elseif ($item['type']==='url') {
                    $path=self::path($item['target']); if ($path==='') continue;
                    $page=trim((string)parse_url($path,PHP_URL_PATH),'/'); parse_str((string)parse_url($path,PHP_URL_QUERY),$query);
                    if (!in_array($page,$open,true) && !CrmAccess::allows(CrmAccess::pagePermission($page,$query))) continue;
                    $item['href']=home_url('/CRM'.$path); $item['page']=$page; $item['query']=$query;
                } elseif ($item['target']==='create' && !($creation && $creation::types())) continue;
                elseif (str_starts_with($item['target'],'create:') && !($creation && $creation::canCreate(substr($item['target'],7)))) continue;
                elseif ($item['target']==='logout') $item['href']=self::logoutUrl();
                $out[]=$item;
            }
            return $out;
        };
        foreach ($menus as &$menu) foreach (self::SURFACES as $surface=>$label) $menu['surfaces'][$surface]=$filter($menu['surfaces'][$surface]);
        unset($menu);
        $result=self::combine(array_values($menus),$data['preferences'])['surfaces'];
        // The application's additions to saved menus (hook menus.extend: callable(surfaces, filter, user): surfaces).
        foreach (Hooks::all('menus.extend') as $extend) $result=$extend($result,$filter,$user);
        // A conflicting title can never replace the administrator's recovery route.
        if (CrmRoles::canManage()) {
            $settings=self::protectedSettings(); $found=false;
            foreach ($result['desktop'] as &$item) if ($item['id']==='settings') {
                $found=true; $item['type']='submenu'; $item['target']='';
                $exists=false; foreach ($item['children'] as $child) if (($child['target']??'')==='/CRM/menu-builder') $exists=true;
                if (!$exists) $item['children']=array_merge($item['children'],$filter($settings['children']));
            }
            unset($item);
            if (!$found) $result['desktop']=array_merge($result['desktop'],$filter([$settings]));
        }
        return $result;
    }

    public static function request(string $action): void
    {
        check_ajax_referer('triplan_nonce','nonce');
        if (!CrmRoles::canManage() && ($action !== 'list' || !CrmAccess::allows('configuration.menu-builder'))) { wp_send_json_error(['message'=>'Accès refusé.'],403); return; }
        // Reading the library does not need the write/role-assignment database lock.
        if ($action === 'list') {
            // The live editor of the new CRM loads its pickers with the library.
            $catalogue = ($_POST['catalogue'] ?? '') === '1' ? ['catalogue'=>['icons'=>self::icons(),'pages'=>self::pages(),'actions'=>self::actions()]] : [];
            wp_send_json_success(self::payload() + $catalogue);
            return;
        }
        try {
            $result=CrmRoles::locked(static function () use ($action) {
                $revision=(int)($_POST['revision'] ?? -1);
                if ($action==='save') {
                    $value=json_decode((string)wp_unslash($_POST['menu'] ?? ''),true,32);
                    if (!is_array($value)) throw new \InvalidArgumentException('Menu invalide.');
                    $id=self::save($value,$revision); return self::payload()+['saved_id'=>$id];
                }
                if ($action==='delete') self::delete(sanitize_key($_POST['id'] ?? ''),$revision);
                if ($action==='conflicts') return ['conflicts'=>self::conflicts(sanitize_key($_POST['role_id'] ?? ''),sanitize_key($_POST['menu_id'] ?? ''))];
                if ($action==='resolve') {
                    $data=self::data(); self::checkRevision($data,$revision);
                    $key=(string)wp_unslash($_POST['key'] ?? ''); $menu=sanitize_key($_POST['menu_id'] ?? '');
                    $rows=array_column(self::combine(array_values($data['menus']),$data['preferences'])['conflicts'],null,'key');
                    if (!isset($rows[$key]) || !in_array($menu,array_column($rows[$key]['options'],'menu_id'),true)) throw new \InvalidArgumentException('Conflit introuvable. Actualisez la liste.');
                    $data['preferences'][$key]=$menu; self::persist($data);
                }
                return self::payload();
            });
            wp_send_json_success($result+['message'=>'Modifications enregistrées.']);
        } catch (\InvalidArgumentException $error) { wp_send_json_error(['message'=>$error->getMessage()],400); }
        catch (\RuntimeException $error) { wp_send_json_error(['message'=>$error->getMessage()],409); }
    }
}
