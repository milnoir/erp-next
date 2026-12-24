<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Core\I18n\CrmNextLocale;
use CrmNext\Core\Renderer\CrmNext;

/** The CRM Next page: shell brand and the generated document, with the core's neutral defaults. */
final class RendererTest extends CrmNextTestCase
{
    private const BRAND = ['title' => 'CRM Next', 'name' => 'CRM Next', 'homeLabel' => 'Accueil du CRM', 'team' => 'CRM Next', 'teamInitial' => 'C', 'space' => '', 'environment' => '', 'stylesheet' => '', 'letterMark' => '', 'icon' => ''];

    protected function setUp(): void
    {
        parent::setUp();
        // A fixed version per file instead of its modification time.
        Hooks::provide('assets.version', static fn(string $file): string => 'v-' . basename($file));
    }

    public function testTheSignOutLinkIsAPlainUrlWhateverItsSource(): void
    {
        // #1510: the page opens the link from JSON, so « &amp; » would hide the nonce and WordPress would ask to confirm.
        $fallback = CrmNext::logoutUrl();
        self::assertStringNotContainsString('&amp;', $fallback);
        self::assertStringContainsString('action=logout', $fallback);
        Hooks::provide('navigation.logout_url', static fn(): string => 'https://example.test/wp-login.php?action=logout&amp;redirect_to=https%3A%2F%2Fexample.test%2Flogin&amp;_wpnonce=n1');
        self::assertSame('https://example.test/wp-login.php?action=logout&redirect_to=https%3A%2F%2Fexample.test%2Flogin&_wpnonce=n1', CrmNext::logoutUrl());
        Hooks::provide('navigation.logout_url', static fn(): string => 'https://example.test/out?a=1&b=2');
        self::assertSame('https://example.test/out?a=1&b=2', CrmNext::logoutUrl());
    }

    public function testTheApplicationRouteKeysAddToTheCoreOnes(): void
    {
        // #1454: an application lists only its own keys; repeating a core key changes nothing. #1299: contact_id is a core key.
        $core = ['tab', 'view', 'doc', 'id', 'user_id', 'role_id', 'task_id', 'type_id', 'contact_id', 'comment_id', 'preview', 'access_denied'];
        $this->signIn();
        $query = array_fill_keys(array_merge(['project_id'], array_reverse($core), ['unknown']), '1');
        self::assertSame($core, array_keys(CrmNext::config('home', $query)['route']['query']));
        Hooks::provide('renderer.query_keys', ['tab', 'project_id', 'comment_id', 'project_id']);
        self::assertSame(array_merge($core, ['project_id']), array_keys(CrmNext::config('home', $query)['route']['query']));
        self::assertSame(['comment_id' => '41'], CrmNext::config('home', ['comment_id' => '41', 'contact_id' => ['7'], 'project_id' => ['3']])['route']['query']);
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

    public function testTheSignInCardShowsTheBrandMarkOrElseTheLetter(): void
    {
        // #1565: the application's sheet draws .brand-symbol, as in the menu; without one the card keeps the letter.
        $views = dirname((new \ReflectionClass(CrmNext::class))->getFileName()) . '/Views/';
        Hooks::provide('signin.forgot_url', static fn(): string => 'https://example.test/forgot');
        Hooks::add('renderer.sign_in_pages', ['card-test' => static fn(): array => ['title' => 'Sign in', 'auth' => ['mode' => 'password'], 'form' => $views . 'crm-next-auth-login.php']]);
        $card = static function () use ($views): string {
            $page = 'card-test';
            ob_start(); include $views . 'crm-next-auth.php'; return (string) ob_get_clean();
        };
        Hooks::provide('renderer.brand', ['name' => 'Acme']);
        $letter = $card();
        Hooks::provide('renderer.brand', ['name' => 'Acme', 'stylesheet' => 'app.css']);
        $mark = $card();
        self::assertStringContainsString('<span class="next-auth-letter" aria-hidden="true">A</span>Acme</a>', $letter);
        self::assertStringNotContainsString('brand-symbol', $letter);
        self::assertStringContainsString('<span class="brand-symbol" aria-hidden="true"></span>Acme</a>', $mark);
        self::assertStringNotContainsString('<span class="next-auth-letter"', $mark);
        self::assertMatchesRegularExpression('~styles\.css\?v=v-styles\.css">\s*<link rel="stylesheet" href="[^"]*assets/crm-next/app\.css\?v=v-app\.css">\s*<style>~', $mark);
        self::assertStringContainsString('name="pwd"', $mark);
        // #1590: on a phone the security provider's button and fields are as tall as the card's own.
        self::assertMatchesRegularExpression('~@media\(max-width:600px\) \{ body\.next-auth \{[^}]*--touch-height:44px;~', $mark);
        self::assertSame(2, substr_count($mark, 'min-height:var(--touch-height,'));
        // #1583: a project with colours but no logo loads its sheet and keeps the letter.
        Hooks::provide('renderer.brand', ['name' => 'Acme', 'stylesheet' => 'app.css', 'letterMark' => true]);
        $colours = $card();
        self::assertStringContainsString('assets/crm-next/app.css?v=v-app.css">', $colours);
        self::assertStringContainsString('<span class="next-auth-letter" aria-hidden="true">A</span>Acme</a>', $colours);
        self::assertStringNotContainsString('brand-symbol', $colours);
        self::assertStringContainsString('<link rel="icon" href="data:,">', $mark);
        Hooks::provide('renderer.brand', ['name' => 'Acme', 'icon' => 'assets/acme.png']);
        self::assertStringContainsString('<link rel="icon" href="' . TestRegistration::URL . 'assets/crm-next/assets/acme.png?v=v-acme.png">', $card());
    }

    public function testTheTabIconIsTheBrandFileOrElseEmpty(): void
    {
        // #1571: shell.html's own line is empty; the application's bundle file replaces it.
        $html = '<html lang="fr"><head><!--TRIPLAN_NEXT_BOOTSTRAP--><link rel="icon" href="data:,"></head><body></body></html>';
        self::assertStringContainsString('<link rel="icon" href="data:,">', CrmNext::document($html, $this->config('fr')));
        Hooks::provide('renderer.brand', ['icon' => 'assets/acme.png']);
        $document = CrmNext::document($html, $this->config('fr'));
        self::assertStringContainsString('<link rel="icon" href="' . TestRegistration::URL . 'assets/crm-next/assets/acme.png?v=v-acme.png">', $document);
        self::assertStringNotContainsString('data:,', $document);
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
        self::assertStringStartsWith('<html lang="fr"><head><base href="' . $assets . '"><meta name="robots" content="noindex,nofollow"><script>window.CrmNextConfig=window.TriplanNextConfig={', $document);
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

    public function testTheAssetVersionHashesTheBundleFilesOnTheServer(): void
    {
        // #1271: computed from the files instead of committed. The value matches the hash that build-crm-next.py
        // wrote into bundle-manifest.json until then (text files with LF endings, the manifest left out).
        $bundle = $this->bundle(['vendor/lazy.js' => "let value=1;\n", 'app.css' => "a{}\r\n", 'font.woff2' => "\r\n"]);
        try {
            self::assertSame('0cbdd5dec84b9c344aca', $this->assetVersion($bundle));
            file_put_contents($bundle . '/bundle-manifest.json', '{"assetVersion":"0123456789abcdef0123"}');
            self::assertSame('0cbdd5dec84b9c344aca', $this->assetVersion($bundle . '/'), 'the manifest does not count');
            $this->rewrite($bundle . '/app.css', "a{}\n", 1);
            self::assertSame('0cbdd5dec84b9c344aca', $this->assetVersion($bundle), 'text files are hashed with LF endings');
            $this->rewrite($bundle . '/font.woff2', "\n", 2);
            $binary = $this->assetVersion($bundle);
            self::assertNotSame('0cbdd5dec84b9c344aca', $binary, 'binary files are hashed byte for byte');
            $this->rewrite($bundle . '/vendor/lazy.js', "let value=2;\n", 3);
            self::assertMatchesRegularExpression('/\A[a-f0-9]{20}\z/', $changed = $this->assetVersion($bundle));
            self::assertNotSame($binary, $changed, 'a nested lazy dependency counts');
            self::assertSame('', $this->assetVersion($bundle . '/missing'));
        } finally {
            $this->remove($bundle);
        }
    }

    public function testTheAssetVersionIsReadAgainOnlyAfterABundleFileChanges(): void
    {
        $bundle = $this->bundle(['app.js' => "let app=1;\n"]);
        try {
            $version = $this->assetVersion($bundle);
            // Unchanged files: the cached version, without reading them.
            $GLOBALS['_wp_transients']['crm_next_asset_version']['value']['version'] = 'cached';
            self::assertSame('cached', $this->assetVersion($bundle));
            // A deployment that rewrites a file with the same content gives the same version.
            $this->rewrite($bundle . '/app.js', "let app=1;\n", 1);
            self::assertSame($version, $this->assetVersion($bundle));
            // An added file counts.
            file_put_contents($bundle . '/extra.css', '.extra{}');
            self::assertNotSame($version, $this->assetVersion($bundle));
        } finally {
            $this->remove($bundle);
        }
    }

    private function assetVersion(string $bundle): string
    {
        return (new \ReflectionMethod(CrmNext::class, 'assetVersion'))->invoke(null, $bundle);
    }

    /** @param array<string,string> $files */
    private function bundle(array $files): string
    {
        $bundle = sys_get_temp_dir() . '/crm-next-version-' . bin2hex(random_bytes(6));
        foreach ($files as $path => $content) {
            if (!is_dir(dirname($bundle . '/' . $path))) mkdir(dirname($bundle . '/' . $path), 0777, true);
            file_put_contents($bundle . '/' . $path, $content);
        }
        return $bundle;
    }

    /** Writes a file as a deployment would: new content and a later modification time. */
    private function rewrite(string $file, string $content, int $later): void
    {
        file_put_contents($file, $content);
        touch($file, time() + $later);
        clearstatcache();
    }

    private function remove(string $directory): void
    {
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($directory, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST) as $item) {
            $item->isDir() ? rmdir($item->getPathname()) : unlink($item->getPathname());
        }
        rmdir($directory);
    }

    private function config(string $locale): array
    {
        return ['i18n' => ['locale' => $locale], 'assetBase' => TestRegistration::URL . 'assets/crm-next/', 'user' => ['name' => 'Ada <Admin>', 'initials' => 'AA'],
            'environment' => 'Test', 'route' => ['title' => 'Accueil']];
    }
}
