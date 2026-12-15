<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale as Locale;

/** Interface language (#1047) with the core's neutral defaults: French only, euros, no public holidays. */
final class LocaleTest extends CrmNextTestCase
{
    private const INTL = ['fr' => 'fr-FR', 'en' => 'en-GB'];
    private const MONEY = ['fr' => '{amount} {currency}', 'en' => '{currency} {amount}'];

    public function testNeutralSettingsOfferFrenchOnlyInEurosWithoutHolidays(): void
    {
        $this->signIn();
        self::assertSame(['default' => 'fr', 'locales' => ['fr'], 'intl' => self::INTL, 'currency' => 'EUR', 'money' => self::MONEY, 'holidays' => []], Locale::settings());
        self::assertSame(['locale' => 'fr', 'locales' => ['fr'], 'intl' => self::INTL, 'currency' => 'EUR', 'money' => self::MONEY, 'holidays' => []], Locale::config());
        self::assertSame('', Locale::scripts('fr'));
    }

    public function testAStoredLocaleTheApplicationDoesNotOfferIsIgnoredAndRefused(): void
    {
        $this->signIn();
        update_user_meta(7, Locale::META, 'en');
        self::assertSame('fr', Locale::current());
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('Langue indisponible.');
        Locale::save('en');
    }

    public function testSavingALocaleNeedsASignedInUser(): void
    {
        $this->expectException(\DomainException::class);
        $this->expectExceptionCode(403);
        Locale::save('fr');
    }

    public function testAnApplicationOfferingEnglishUsesEachUsersChoice(): void
    {
        $this->offerEnglish();
        $this->signIn();
        self::assertSame('fr', Locale::current());
        self::assertSame('en', Locale::save('en'));
        self::assertSame('en', get_user_meta(7, Locale::META, true));
        self::assertSame('en', Locale::current());
        self::assertSame('fr', Locale::current(8));
        self::assertStringContainsString('<script defer src="i18n/en/core.js"></script>', Locale::scripts('en'));
        self::assertSame('', Locale::scripts('de'));
    }

    public function testApplicationDefaultsComeFirstAndEveryValueIsChecked(): void
    {
        Hooks::provide('i18n.defaults', ['currency' => 'CHF', 'holidays' => ['atlantis'], 'unknown' => true]);
        self::assertSame(['default' => 'fr', 'locales' => ['fr'], 'intl' => self::INTL, 'currency' => 'CHF', 'money' => self::MONEY, 'holidays' => []], Locale::settings());
        $GLOBALS['_wp_stubs']['filters']['crm_next_i18n'] = static fn() => ['default' => 'de', 'locales' => ['de', 'en', 'en', 7, '../en'], 'currency' => 'euro', 'intl' => ['en' => 'en-US', 'xx' => 3], 'money' => 'bad'];
        $settings = Locale::settings();
        self::assertSame(['fr', 'en'], $settings['locales']);
        self::assertSame('fr', $settings['default']);
        self::assertSame('CHF', $settings['currency']);
        self::assertSame(['fr' => 'fr-FR', 'en' => 'en-US'], $settings['intl']);
        self::assertSame(self::MONEY, $settings['money']);
        $GLOBALS['_wp_stubs']['filters']['crm_next_i18n'] = static fn(array $settings) => ['currency' => 'usd'] + $settings;
        self::assertSame('USD', Locale::settings()['currency']);
    }

    public function testTranslationUsesTheSharedDictionariesWithFrenchAsTheFallback(): void
    {
        // Core entries only: the dictionaries of the modules an application leaves out are absent.
        self::assertSame('Choisir : Note', Locale::t('Choisir : {label}', ['label' => 'Note'], '', 'fr'));
        self::assertSame('Choose: Note', Locale::t('Choisir : {label}', ['label' => 'Note'], '', 'en'));
        self::assertSame('Su', Locale::t('Di', [], 'jour', 'en'));
        self::assertSame('Texte sans traduction 1096', Locale::t('Texte sans traduction 1096', [], '', 'en'));
        self::assertSame('1 {missing}', Locale::t('{count} {missing}', ['count' => 1], '', 'fr'));
        self::assertSame('Sign out', Locale::dictionary('en')['Se déconnecter']);
        self::assertSame([], Locale::dictionary('de'));
    }

    public function testParseReadsOnlyTheDictionaryFormatOfItsLocale(): void
    {
        $source = "/* English */\nCrmNextI18n.add('en', {\"Oui\": \"Yes\", \"Vide\": \"\", \"Nombre\": 3});\n";
        self::assertSame(['Oui' => 'Yes'], Locale::parse($source, 'en'));
        self::assertSame([], Locale::parse($source, 'de'));
        self::assertSame([], Locale::parse("CrmNextI18n.add('en', {\"Oui\": \"Yes\",});", 'en'));
        self::assertSame([], Locale::parse("CrmNextI18n.add('en', {\"Oui\": \"Yes\"}); alert(1);", 'en'));
    }

    public function testBuiltInLabelsFollowTheLanguageUntilSomeoneRenamesThem(): void
    {
        $this->offerEnglish();
        $this->signIn();
        Locale::save('en');
        self::assertSame('My profile', Locale::shown('Mon profil', 'Mon profil'));
        self::assertSame('Ma page', Locale::shown('Ma page', 'Mon profil'));
        self::assertSame('Mon profil', Locale::stored('My profile', 'Mon profil'));
        self::assertSame('Other page', Locale::stored('Other page', 'Mon profil'));
        self::assertSame(['out' => 'Sign out', 'none' => 'Texte sans traduction 1096'], Locale::labels(['out' => 'Se déconnecter', 'none' => 'Texte sans traduction 1096']));
    }

    public function testTheShellIsTranslatedOnlyOutsideFrench(): void
    {
        $html = '<nav aria-label="Accueil du CRM"><button title="Se déconnecter"> Se déconnecter </button><span>Texte sans traduction 1096</span></nav>';
        self::assertSame($html, Locale::shell($html, 'fr'));
        self::assertSame('<nav aria-label="CRM home"><button title="Sign out"> Sign out </button><span>Texte sans traduction 1096</span></nav>', Locale::shell($html, 'en'));
    }
}
