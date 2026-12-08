<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Contacts\ContactChannels;

/** The contacts module's channels (#1117) on the core's defaults and the contacts.* hooks. */
final class ContactsTest extends CrmNextTestCase
{
    private const ID = 41;

    protected function setUp(): void
    {
        parent::setUp();
        $GLOBALS['_wp_stubs']['post_types'][self::ID] = 'crm_next_contact';
        foreach (['contact_country_code' => '+33', 'contact_phone' => '612345678', 'contact_formatted_phone' => '+33612345678', 'contact_email' => 'Old@Example.test'] as $key => $value) update_field($key, $value, self::ID);
    }

    private function channels(): array
    {
        return ContactChannels::validate(
            [['id' => 'home', 'label' => 'Maison', 'country_code' => '+33', 'number' => '612345678', 'whatsapp' => false],
                ['id' => 'office', 'label' => 'Bureau', 'country_code' => '+44', 'number' => '07 12 34 56 78', 'whatsapp' => true]],
            [['id' => 'work', 'label' => '', 'email' => ' New@Example.TEST ', 'primary' => true]]
        );
    }

    public function testTheRepeatersTakeTheApplicationsKeysAndPostType(): void
    {
        self::assertSame('crm_next_contact', ContactChannels::postType());
        self::assertSame(['field_crm_next_contact_phones', 'field_crm_next_contact_emails'], array_column(ContactChannels::schema(), 'key'));
        self::assertSame(['contact_phones', 'contact_emails'], array_column(ContactChannels::schema(), 'name'));
        Hooks::provide('contacts.post_type', 'acme_person');
        Hooks::provide('contacts.field_keys', 'acme_person');
        self::assertSame('acme_person', ContactChannels::postType());
        self::assertSame('field_acme_person_phones_whatsapp', ContactChannels::schema()[0]['sub_fields'][4]['key']);
    }

    public function testReadShowsTheSingleFieldsAsSelectedRowsWithoutWriting(): void
    {
        $before = $GLOBALS['_wp_post_meta'];
        $read = ContactChannels::read(self::ID);
        [$phone] = $read['contact_phones'];
        [$email] = $read['contact_emails'];
        self::assertStringStartsWith('legacy-phone-', $phone['id']);
        self::assertSame(['+33', '612345678', true], [$phone['country_code'], $phone['number'], $phone['whatsapp']]);
        self::assertSame(['Old@Example.test', true], [$email['email'], $email['primary']]);
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $read['channels_version']);
        self::assertSame($read, ContactChannels::read(self::ID));
        self::assertSame($before, $GLOBALS['_wp_post_meta']);
        self::assertFalse(ContactChannels::configured(self::ID, 'phones'));
    }

    public function testValidationAcceptsAnyCountryCodeUnlessTheApplicationListsThem(): void
    {
        $channels = $this->channels();
        self::assertSame(['612345678', '712345678'], array_column($channels['contact_phones'], 'number'));
        self::assertSame('new@example.test', $channels['contact_emails'][0]['email']);
        foreach ([['country_code' => '+0'], ['number' => '123'], ['whatsapp' => false]] as $change) {
            $phones = [array_replace(['id' => 'a', 'label' => '', 'country_code' => '+33', 'number' => '612345678', 'whatsapp' => true], $change)];
            try {
                ContactChannels::validate($phones, []);
                self::fail('Invalid phone accepted: ' . json_encode($change));
            } catch (\InvalidArgumentException $error) {
                self::assertNotSame('', $error->getMessage());
            }
        }
        Hooks::provide('contacts.phone_countries', static fn(): array => [['code' => '+33']]);
        $this->expectExceptionMessage('Saisissez un indicatif et un numéro de téléphone valides.');
        $this->channels();
    }

    public function testCommitMirrorsTheSelectedRowsAndResetsANewAddressVerification(): void
    {
        update_post_meta(self::ID, 'contact_email_verified', 1);
        $changed = [];
        Hooks::add('contacts.email_changed', static function (int $id) use (&$changed): void { $changed[] = $id; });
        $channels = $this->channels();
        ContactChannels::commit(['id' => self::ID, 'channels' => $channels, 'previous_email' => 'old@example.test']);
        self::assertSame(['+44', '712345678', '+44712345678', 'new@example.test'], array_map(static fn($key) => get_field('contact_' . $key, self::ID), ['country_code', 'phone', 'formatted_phone', 'email']));
        self::assertSame($channels['contact_phones'], get_field('contact_phones', self::ID));
        self::assertFalse((bool) get_post_meta(self::ID, 'contact_email_verified', true));
        self::assertSame([self::ID], $changed);
        self::assertTrue(ContactChannels::configured(self::ID, 'emails'));
        // The same primary address (in any case) keeps its verification.
        update_post_meta(self::ID, 'contact_email_verified', 1);
        ContactChannels::commit(['id' => self::ID, 'channels' => $channels, 'previous_email' => 'NEW@example.test']);
        self::assertTrue((bool) get_post_meta(self::ID, 'contact_email_verified', true));
        self::assertSame([self::ID], $changed);
    }

    public function testASaveStartsOnlyWithChannelsOnAnAdmittedRecord(): void
    {
        self::assertNull(ContactChannels::begin(self::ID, ['contact_first_name' => 'Ana']));
        $this->expectException(\DomainException::class);
        $this->expectExceptionCode(403);
        ContactChannels::begin(self::ID, ['contact_phones' => '[]', 'contact_emails' => '[]']);
    }
}
