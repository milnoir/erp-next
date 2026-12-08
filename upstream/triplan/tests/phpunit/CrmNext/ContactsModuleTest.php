<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\Presence\PresenceStore;
use CrmNext\Modules\Contacts\{ContactChannels, CrmNextContacts};

/** The contacts module's own contacts (#1117): the request crm_next_contacts on the core's defaults. */
final class ContactsModuleTest extends CrmNextTestCase
{
    private const TOKEN = 'lease-token-1234567890';
    private $savedWpdb;

    protected function setUp(): void
    {
        parent::setUp();
        $this->savedWpdb = $GLOBALS['wpdb'];
        // Named locks are free; the user holds every contact's lease at revision 4.
        $GLOBALS['wpdb'] = new class {
            public $prefix = 'wp_';
            public $last_error = '';
            public function prepare($query, ...$args) { return vsprintf(str_replace(['%s', '%d'], ["'%s'", '%d'], $query), $args); }
            public function get_var($query) { return 1; }
            public function get_results($query, $output = null)
            {
                preg_match('/IN \(([\d,]+)\)/', $query, $match);
                return array_map(static fn($id) => ['object_id' => (int) $id, 'owner_id' => 7, 'token_hash' => hash('sha256', 'lease-token-1234567890'), 'expires_at' => time() + 60, 'revision' => 4], explode(',', $match[1] ?? ''));
            }
        };
        Hooks::provide('access.page_permission', static fn(string $page): string => $page === 'contacts' ? 'relations.contacts' : '');
        Hooks::provide('access.record_permission', static fn(int $id): string => 'relations.contacts');
        Hooks::provide('records.types', static fn(): array => ['crm_next_contact' => 'Contact']);
        Hooks::add('presence.can_edit', [CrmNextContacts::class, 'canEdit']);
        $GLOBALS['_wp_stubs']['after_insert_post'] = static function (int $id, array $data): void {
            $GLOBALS['_wp_stubs']['post_types'][$id] = $data['post_type'];
            $GLOBALS['_wp_stubs']['post_author'][$id] = $data['post_author'];
        };
        // A creation finds the contact its request key made (meta_key/meta_value) among the user's.
        $GLOBALS['_wp_stubs']['get_posts_callback'] = static function (array $args): array {
            $ids = [];
            foreach ($GLOBALS['_wp_stubs']['post_types'] ?? [] as $id => $type) {
                if ($type !== $args['post_type'] || ($GLOBALS['_wp_post_meta'][$id][$args['meta_key']] ?? null) !== $args['meta_value']) continue;
                if ((int) ($GLOBALS['_wp_stubs']['post_author'][$id] ?? 0) === (int) $args['author']) $ids[] = $id;
            }
            return $ids;
        };
        $this->signIn(7, ['administrator']);
    }

    protected function tearDown(): void
    {
        PresenceStore::unlockAll();
        $GLOBALS['wpdb'] = $this->savedWpdb;
        $_GET = $_POST = [];
        unset($_SERVER['REQUEST_METHOD']);
        parent::tearDown();
    }

    private function create(string $key = 'request-key-1'): array
    {
        return CrmNextContacts::create(['first_name' => ' Amina ', 'last_name' => 'Test', 'email' => 'Amina@Example.test', 'country_code' => '+33', 'phone' => '06 12 34 56 78'], $key);
    }

    private function claims(int $id): array
    {
        return ['_crm_presence' => json_encode([$id => ['token' => self::TOKEN, 'revision' => 4]])];
    }

    public function testACreationWritesEveryFieldOncePerRequestKey(): void
    {
        $created = $this->create();
        $id = $created['id'];
        self::assertSame($id, $this->create()['id']);
        $contact = $created['contact'];
        self::assertSame(['Amina', 'Test', 'new', 'Nouveau', 'amina@example.test', '612345678', '+33', false],
            [$contact['first_name'], $contact['last_name'], $contact['status'], $contact['status_label'], $contact['email'], $contact['phone'], $contact['country_code'], $contact['trashed']]);
        self::assertCount(1, $contact['contact_phones']);
        self::assertSame(ContactChannels::version($id), $contact['channels_version']);
        foreach (CrmNextContacts::FIELDS as $key) self::assertArrayHasKey($key, $GLOBALS['_wp_post_meta'][$id]);
        self::assertSame('Amina Test', get_post_meta($id, CrmNextContacts::NAME, true));
        self::assertSame('Amina Test amina@example.test +33612345678', get_post_meta($id, CrmNextContacts::SEARCH, true));
        self::assertSame('Amina Test', $GLOBALS['_wp_stubs']['titles'][$id]);
        foreach ([['first_name' => ''], ['phone' => '0612345678', 'country_code' => ''], ['email' => 'pas-une-adresse']] as $change) {
            try {
                CrmNextContacts::create($change + ['first_name' => 'Amina'], 'request-key-2');
                self::fail('Accepted: ' . json_encode($change));
            } catch (\InvalidArgumentException $error) {
                self::assertNotSame('', $error->getMessage());
            }
        }
        $this->expectExceptionMessage('Clé de requête invalide.');
        CrmNextContacts::create(['first_name' => 'Amina'], 'court');
    }

    public function testFieldsAreCheckedAndStatusesComeFromTheApplication(): void
    {
        self::assertSame(['new', 'active', 'inactive'], array_column(CrmNextContacts::statuses(), 'value'));
        self::assertSame(['first_name' => 'Ana', 'gender' => 'F', 'birthday' => '1990-02-28', 'notes' => "Ligne 1\nLigne 2"],
            CrmNextContacts::fields(['first_name' => ' Ana ', 'gender' => 'F', 'birthday' => '1990-02-28', 'notes' => "Ligne 1\nLigne 2"]));
        foreach ([['first_name' => ''], ['gender' => 'X'], ['birthday' => '1990-02-30'], ['birthday' => '2999-01-01'], ['status' => 'perdu'], ['city' => str_repeat('a', 81)], ['notes' => 3]] as $patch) {
            try {
                CrmNextContacts::fields($patch);
                self::fail('Accepted: ' . json_encode($patch));
            } catch (\InvalidArgumentException $error) {
                self::assertNotSame('', $error->getMessage());
            }
        }
        Hooks::provide('contacts.statuses', static fn(): array => [['client', 'Client', '#17613d'], ['Mauvais', 'Ignoré'], ['client', 'Doublon'], ['froid', 'Froid', 'bleu']]);
        self::assertSame([['value' => 'client', 'label' => 'Client', 'color' => '#17613d'], ['value' => 'froid', 'label' => 'Froid', 'color' => '#586a78']], CrmNextContacts::statuses());
    }

    public function testASaveWritesItsFieldsAndChannelsUnderTheLease(): void
    {
        $id = $this->create()['id'];
        $patch = ['first_name' => 'Amira', 'city' => 'Lyon', 'status' => 'active', 'channels_version' => ContactChannels::version($id),
            'contact_phones' => [['id' => 'phone-1', 'label' => 'Bureau', 'country_code' => '+33', 'number' => '612345678', 'whatsapp' => true]],
            'contact_emails' => [['id' => 'email-1', 'label' => '', 'email' => 'amira@example.test', 'primary' => true]]];
        $contact = CrmNextContacts::save($id, $patch, $this->claims($id))['contact'];
        self::assertSame(['Amira', 'Lyon', 'active', 'Actif', 'amira@example.test', 'Bureau'],
            [$contact['first_name'], $contact['city'], $contact['status'], $contact['status_label'], $contact['email'], $contact['contact_phones'][0]['label']]);
        self::assertSame('Amira Test amira@example.test +33612345678 Lyon', get_post_meta($id, CrmNextContacts::SEARCH, true));
        // Channels read at an older version are refused; nothing else is written.
        try {
            CrmNextContacts::save($id, ['first_name' => 'Autre'] + $patch, $this->claims($id));
            self::fail('A stale channels version was accepted.');
        } catch (\DomainException $error) {
            self::assertSame(409, $error->getCode());
        }
        self::assertSame('Amira', get_post_meta($id, 'contact_first_name', true));
        // A field that is not written restores the ones written before it.
        $GLOBALS['_wp_stubs']['update_post_meta_failures'][$id . ':contact_city'] = 1;
        try {
            CrmNextContacts::save($id, ['first_name' => 'Nora', 'city' => 'Paris'], []);
            self::fail('An unconfirmed write was reported saved.');
        } catch (\RuntimeException $error) {
            self::assertSame('Enregistrement non confirmé.', $error->getMessage());
        }
        self::assertSame(['Amira', 'Lyon', 'Amira Test'], [get_post_meta($id, 'contact_first_name', true), get_post_meta($id, 'contact_city', true), get_post_meta($id, CrmNextContacts::NAME, true)]);
    }

    public function testATrashedContactIsReadOnlyUntilRestored(): void
    {
        $id = $this->create()['id'];
        self::assertTrue(CrmNextContacts::trash($id)['contact']['trashed']);
        self::assertSame('trash', get_post_status($id));
        try {
            CrmNextContacts::save($id, ['first_name' => 'Nora'], []);
            self::fail('A trashed contact was saved.');
        } catch (\DomainException $error) {
            self::assertSame(409, $error->getCode());
        }
        self::assertFalse(CrmNextContacts::restore($id)['contact']['trashed']);
        self::assertSame('publish', get_post_status($id));
        $GLOBALS['_wp_stubs']['post_types'][$id] = 'page';
        $this->expectExceptionCode(404);
        CrmNextContacts::read($id);
    }

    public function testTheListSearchesFiltersAndOrdersOnePage(): void
    {
        $id = $this->create()['id'];
        $GLOBALS['_wp_stubs']['wp_query_posts'] = [$id];
        $GLOBALS['_wp_stubs']['wp_query_found_posts'] = 3;
        $page = CrmNextContacts::listing(['search' => ' ami ', 'status' => 'new', 'trash' => '1', 'start' => '20', 'length' => '500', 'order' => 'city', 'dir' => 'asc',
            'filters' => json_encode(['city' => 'Lyon, Paris', 'id' => ['values' => ['12', 'x']], 'status' => ['values' => ['new']], 'full_name' => ['value' => 'Ami'], 'other' => 'z', 'email' => ''])]);
        self::assertSame(3, $page['total']);
        self::assertSame(3, $page['filtered']);
        self::assertSame([$id, 'Amina Test', 'new', 'Nouveau', '+33612345678', 'amina@example.test'], [$page['rows'][0]['id'], $page['rows'][0]['full_name'], $page['rows'][0]['status'],
            $page['rows'][0]['status_label'], $page['rows'][0]['phone'], $page['rows'][0]['email']]);
        [$total, $query] = array_slice($GLOBALS['_wp_stubs']['last_wp_query_args'], -2);
        self::assertSame(['crm_next_contact', 'trash', 1], [$total['post_type'], $total['post_status'], $total['posts_per_page']]);
        self::assertSame(['trash', 100, 20, 'contact_city', ['meta_value' => 'ASC', 'ID' => 'DESC'], [12]],
            [$query['post_status'], $query['posts_per_page'], $query['offset'], $query['meta_key'], $query['orderby'], $query['post__in']]);
        self::assertSame(['relation' => 'AND',
            ['key' => CrmNextContacts::SEARCH, 'value' => 'ami', 'compare' => 'LIKE'],
            ['key' => 'contact_status', 'value' => 'new'],
            ['relation' => 'OR', ['key' => 'contact_city', 'value' => 'Lyon', 'compare' => 'LIKE'], ['key' => 'contact_city', 'value' => 'Paris', 'compare' => 'LIKE']],
            ['key' => 'contact_status', 'value' => ['new'], 'compare' => 'IN'],
            ['relation' => 'OR', ['key' => CrmNextContacts::NAME, 'value' => 'Ami', 'compare' => 'LIKE']]], $query['meta_query']);
        self::assertSame(['all' => 3, 'trash' => 3, 'new' => 3, 'active' => 3, 'inactive' => 3], CrmNextContacts::counts()['counts']);
    }

    public function testTheRequestNeedsThePagePermissionAndAPostForWrites(): void
    {
        $_SERVER['REQUEST_METHOD'] = 'GET';
        $_GET = ['operation' => 'save', 'id' => '5', 'patch' => '{}'];
        CrmNextContacts::request();
        self::assertSame([405, 'Écriture refusée.', false], [$GLOBALS['_wp_response']['status'], $GLOBALS['_wp_response']['data']['message'], $GLOBALS['_wp_response']['data']['uncertain']]);
        $_GET = ['operation' => 'config'];
        CrmNextContacts::request();
        self::assertTrue($GLOBALS['_wp_response']['success']);
        self::assertSame(['new', 'active', 'inactive'], array_column($GLOBALS['_wp_response']['data']['statuses'], 'value'));
        $_SERVER['REQUEST_METHOD'] = 'POST';
        $_POST = ['operation' => 'create', 'payload' => '{"first_name":""}', 'request_key' => 'request-key-3'];
        CrmNextContacts::request();
        self::assertSame([422, 'Le prénom est obligatoire.'], [$GLOBALS['_wp_response']['status'], $GLOBALS['_wp_response']['data']['message']]);
        $this->signIn(8, ['subscriber']);
        $_GET = ['operation' => 'list'];
        $_SERVER['REQUEST_METHOD'] = 'GET';
        CrmNextContacts::request();
        self::assertSame(403, $GLOBALS['_wp_response']['status']);
        // The lease follows the same permission; other post types are the application's to decide.
        self::assertFalse(CrmNextContacts::canEdit('crm_next_contact', 1));
        self::assertNull(CrmNextContacts::canEdit('page', 1));
    }

    public function testThePhoneCountriesReachTheShellUnlessTheApplicationGivesThem(): void
    {
        self::assertSame(['phoneCountries' => []], CrmNextContacts::shellConfig([]));
        Hooks::provide('contacts.phone_countries', static fn(): array => [['code' => '+33', 'country' => 'France'], ['code' => '33'], ['code' => '+212', 'label' => 'Maroc']]);
        self::assertSame(['phoneCountries' => [['code' => '+33', 'country' => 'France', 'label' => 'France (+33)'], ['code' => '+212', 'country' => '', 'label' => 'Maroc']]], CrmNextContacts::shellConfig([]));
        self::assertSame([], CrmNextContacts::shellConfig(['phoneCountries' => [['code' => '+1']]]));
    }
}
