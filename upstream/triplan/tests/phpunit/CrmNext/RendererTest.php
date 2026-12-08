<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Renderer\CrmNext;

/** The CRM Next page: shell brand and the generated document, with the core's neutral defaults. */
final class RendererTest extends CrmNextTestCase
{
    private const BRAND = ['title' => 'CRM Next', 'name' => 'CRM Next', 'homeLabel' => 'Accueil du CRM', 'team' => 'CRM Next', 'teamInitial' => 'C', 'space' => '', 'environment' => ''];

    protected function setUp(): void
    {
        parent::setUp();
        // A fixed version per file instead of its modification time.
        Hooks::provide('assets.version', static fn(string $file): string => 'v-' . basename($file));
    }

    public function testTheBrandIsNeutralWhenTheApplicationGivesNone(): void
    {
        self::assertSame(self::BRAND, CrmNext::brand());
        self::assertTrue(CrmNext::available());
    }

    public function testTheApplicationBrandAndTheFilterReplaceOnlyKnownTexts(): void
    {
        Hooks::provide('renderer.brand', ['name' => 'Acme', 'team' => 'Acme team', 'unknown' => 'ignored']);
        $GLOBALS['_wp_stubs']['filters']['triplan_crm_next_brand'] = static fn(array $brand): array => ['environment' => 'Test', 'space' => ['not text'], 'extra' => 'ignored'] + $brand;
        self::assertSame(array_replace(self::BRAND, ['name' => 'Acme', 'team' => 'Acme team', 'environment' => 'Test']), CrmNext::brand());
    }

    public function testTheCoreHomeLabelFollowsTheUserLanguageUnlessTheApplicationNamedIt(): void
    {
        $this->offerEnglish();
        $this->signIn();
        CrmNextLocale::save('en');
        self::assertSame('CRM home', CrmNext::brand()['homeLabel']);
        Hooks::provide('renderer.brand', ['homeLabel' => 'Acme home']);
        self::assertSame('Acme home', CrmNext::brand()['homeLabel']);
    }

    public function testTheDocumentFillsEveryShellToken(): void
    {
        $html = '<html lang="fr"><head><!--TRIPLAN_NEXT_BOOTSTRAP--><title><!--TRIPLAN_NEXT_PAGE_TITLE--> · <!--TRIPLAN_NEXT_BRAND_TITLE--></title>'
            . '<link rel="stylesheet" href="app.css"><script src="i18n.js"></script><!--CRM_NEXT_I18N--><script src="/root.js"></script>'
            . '<script src="https://cdn.test/lib.js"></script><script src="../outside.js"></script></head><body>'
            . '<a aria-label="<!--TRIPLAN_NEXT_BRAND_HOME_LABEL-->"><!--TRIPLAN_NEXT_BRAND_NAME--></a><b><!--TRIPLAN_NEXT_BRAND_TEAM_INITIAL--> <!--TRIPLAN_NEXT_BRAND_TEAM--></b>'
            . '<i><!--TRIPLAN_NEXT_BRAND_SPACE--></i><span><!--TRIPLAN_NEXT_USER_NAME--> <!--TRIPLAN_NEXT_USER_INITIALS--> <!--TRIPLAN_NEXT_ENVIRONMENT--></span></body></html>';
        $document = CrmNext::document($html, $this->config('fr'));
        $assets = TestRegistration::URL . 'assets/crm-next/';
        self::assertStringStartsWith('<html lang="fr"><head><base href="' . $assets . '"><meta name="robots" content="noindex,nofollow"><script>window.TriplanNextConfig={', $document);
        self::assertStringContainsString('<title>Accueil · CRM Next</title>', $document);
        self::assertStringContainsString('<link rel="stylesheet" href="' . $assets . 'app.css?v=v-app.css"><script src="' . $assets . 'i18n.js?v=v-i18n.js"></script><script src="/root.js"></script>', $document);
        self::assertStringContainsString('<script src="https://cdn.test/lib.js"></script><script src="../outside.js"></script>', $document);
        self::assertStringContainsString('<a aria-label="Accueil du CRM">CRM Next</a><b>C CRM Next</b><i></i><span>Ada &lt;Admin&gt; AA Test</span>', $document);
        self::assertStringNotContainsString('<!--', $document);
        self::assertStringNotContainsString('<Admin>', $document);
    }

    public function testAnEnglishDocumentTranslatesTheShellAndLoadsTheDictionaries(): void
    {
        $html = '<html lang="fr"><head><!--TRIPLAN_NEXT_BOOTSTRAP--><script src="i18n.js"></script><!--CRM_NEXT_I18N--></head><body><a aria-label="Accueil du CRM">Se déconnecter</a></body></html>';
        $document = CrmNext::document($html, $this->config('en'));
        $assets = TestRegistration::URL . 'assets/crm-next/';
        self::assertStringStartsWith('<html lang="en">', $document);
        self::assertStringContainsString('<script defer src="' . $assets . 'i18n/en/core.js?v=v-core.js"></script>', $document);
        self::assertStringContainsString('<a aria-label="CRM home">Sign out</a>', $document);
    }

    public function testTheDocumentNeedsExactlyOneBootstrapToken(): void
    {
        foreach (['<html lang="fr"></html>', '<!--TRIPLAN_NEXT_BOOTSTRAP--><!--TRIPLAN_NEXT_BOOTSTRAP-->'] as $html) {
            try {
                CrmNext::document($html, $this->config('fr'));
                self::fail('Rendered a shell without exactly one bootstrap token.');
            } catch (\RuntimeException $error) {
                self::assertSame('CRM frontend bootstrap is missing or duplicated.', $error->getMessage());
            }
        }
    }

    private function config(string $locale): array
    {
        return ['i18n' => ['locale' => $locale], 'assetBase' => TestRegistration::URL . 'assets/crm-next/', 'user' => ['name' => 'Ada <Admin>', 'initials' => 'AA'],
            'environment' => 'Test', 'route' => ['title' => 'Accueil']];
    }
}
