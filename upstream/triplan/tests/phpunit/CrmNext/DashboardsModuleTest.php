<?php
namespace CrmNext\Tests;

use CrmNext\Core\Hooks;
use CrmNext\Modules\Dashboards\CrmNextDashboards as Dashboards;
use InvalidArgumentException;

/**
 * The CRM Next dashboards module without Triplan's dashboards (#1095): an application registers one page, its
 * blocks, one control of its own, one context list and its indicators through the dashboards.* hooks.
 */
final class DashboardsModuleTest extends CrmNextTestCase
{
    private $savedWpdb;

    protected function setUp(): void
    {
        parent::setUp();
        $_POST = [];
        update_option('home', 'https://crm-next.test');
        $this->signIn(1, ['administrator']);
        Hooks::provide('access.page_permission', static fn(string $page) => $page === 'dashboard-stock' ? 'reports.dashboard-stock' : '');
        Hooks::add('dashboards.pages', ['stock' => ['page' => 'dashboard-stock', 'label' => 'Stock']]);
        Hooks::provide('dashboards.definitions', static fn(string $page) => [
            ['id' => 'stock_level', 'title' => 'Niveau', 'kind' => 'chart', 'cols' => 8, 'rows' => 9, 'controls' => ['range', 'warehouses', 'type'],
                'defaults' => ['start' => '2026-12-01', 'end' => '2026-12-08', 'warehouses' => [], 'type' => 'line'], 'options' => ['type' => ['line' => 'Courbe', 'bar' => 'Histogramme']]],
            ['id' => 'stock_total', 'title' => 'Total', 'kind' => 'metrics', 'cols' => 4, 'rows' => 6, 'controls' => ['zone'], 'defaults' => ['zone' => 'north'], 'options' => []],
        ]);
        Hooks::add('dashboards.filters', ['warehouses' => static function ($value) {
            if (!is_array($value)) throw new InvalidArgumentException('Entrepôts invalides.');
            return array_values(array_unique(array_map('intval', $value)));
        }]);
        Hooks::add('dashboards.context', ['warehouses' => static fn(string $page) => [['value' => 1, 'label' => 'Nord']]]);
        $this->savedWpdb = $GLOBALS['wpdb'];
        $GLOBALS['wpdb'] = new class {
            public string $prefix = 'wp_'; public int $released = 0;
            public function prepare($sql, $value) { return str_replace('%s', "'" . $value . "'", $sql); }
            public function get_var($sql) { if (!str_contains($sql, 'GET_LOCK')) $this->released++; return 1; }
        };
    }

    protected function tearDown(): void
    {
        $GLOBALS['wpdb'] = $this->savedWpdb;
        $_POST = [];
        parent::tearDown();
    }

    public function testContextConfigurationAndPreferencesComeFromTheApplicationRegistration(): void
    {
        self::assertSame(['dashboards' => ['pages' => [['key' => 'stock', 'page' => 'dashboard-stock', 'label' => 'Stock']], 'context' => ['warehouses']]], Dashboards::config([]));
        self::assertSame('reports.dashboard-stock', Dashboards::permission('stock'));
        $context = Dashboards::context('stock');
        self::assertSame(['page', 'today', 'timezone', 'userId', 'definitions', 'defaults', 'preferences', 'version', 'warehouses'], array_keys($context));
        self::assertSame([['value' => 1, 'label' => 'Nord']], $context['warehouses']);
        self::assertSame([['id' => 'stock_level', 'cols' => 8, 'rows' => 9], ['id' => 'stock_total', 'cols' => 4, 'rows' => 6]], $context['defaults']['layout']);
        self::assertSame([12], array_values(array_unique(array_column($context['defaults']['mobileLayout'], 'cols'))));
        self::assertSame($context['defaults'], $context['preferences']);
        $layout = array_reverse($context['defaults']['layout']);
        $saved = Dashboards::savePreferences('stock', ['layout' => $layout, 'filters' => ['stock_level' => ['warehouses' => [2, 2, 1], 'type' => 'bar']]], $context['version'], 1);
        self::assertSame($layout, $saved['preferences']['layout']);
        self::assertSame(['start' => '2026-12-01', 'end' => '2026-12-08', 'warehouses' => [2, 1], 'type' => 'bar'], $saved['preferences']['filters']['stock_level']);
        self::assertSame(1, $GLOBALS['wpdb']->released);
        foreach (['lead', 'overview'] as $page) {
            try { Dashboards::context($page); self::fail('Unregistered dashboard opened.'); } catch (InvalidArgumentException $error) { self::assertSame('Tableau de bord inconnu.', $error->getMessage()); }
        }
    }

    public function testFiltersCheckThePeriodChoicesAndTheApplicationsOwnControls(): void
    {
        $filters = Dashboards::filters('stock', 'stock_level', ['start' => '2026-12-31', 'end' => '2026-12-02', 'warehouses' => ['3'], 'type' => 'bar']);
        self::assertSame(['start' => '2026-12-02', 'end' => '2026-12-31', 'warehouses' => [3], 'type' => 'bar'], $filters);
        foreach ([['start' => '2026-02-30'], ['type' => 'pie'], ['warehouses' => '1'], ['other' => 1]] as $input) {
            try { Dashboards::filters('stock', 'stock_level', $input); self::fail('Invalid filter accepted.'); } catch (InvalidArgumentException $error) { self::assertNotSame('', $error->getMessage()); }
        }
        // A control with neither a check nor options accepts nothing but its default.
        $this->expectException(InvalidArgumentException::class); Dashboards::filters('stock', 'stock_total', ['zone' => 'north']);
    }

    public function testBlockPayloadCompletesTheEmptyEnvelopeWithTheApplicationsIndicators(): void
    {
        self::assertSame(['kind' => 'chart', 'metrics' => [], 'groups' => [], 'notices' => []], Dashboards::block('stock', 'stock_level', []));
        $seen = null;
        Hooks::provide('dashboards.block', static function (string $page, string $id, array $filters, array $definition) use (&$seen) {
            $seen = [$page, $id, $filters['type'], $definition['title']];
            return ['chart' => ['labels' => [Dashboards::label('<b>Nord &amp; Sud</b>')], 'datasets' => [['label' => 'Unités', 'data' => [4]]], 'type' => $filters['type']], 'notices' => ['Partiel']];
        });
        $payload = Dashboards::block('stock', 'stock_level', ['type' => 'bar']);
        self::assertSame(['stock', 'stock_level', 'bar', 'Niveau'], $seen);
        self::assertSame(['kind', 'metrics', 'groups', 'notices', 'chart'], array_keys($payload));
        self::assertSame(['Nord & Sud'], $payload['chart']['labels']); self::assertSame(['Partiel'], $payload['notices']);
        self::assertSame(['key' => 'units', 'label' => 'Unités', 'value' => 4, 'format' => 'number', 'currency' => null, 'detail' => ''], Dashboards::metric('units', 'Unités', 4));
        $this->expectException(InvalidArgumentException::class); Dashboards::block('stock', 'stock_unknown', []);
    }

    public function testWithoutPagesTheModuleOpensNothingAndAddsNoConfiguration(): void
    {
        $lists = new \ReflectionProperty(Hooks::class, 'lists');
        $lists->setValue(null, array_diff_key($lists->getValue(), ['dashboards.pages' => 1]));
        self::assertSame([], Dashboards::config([]));
        $_POST = ['operation' => 'context', 'page' => 'stock']; Dashboards::request();
        self::assertFalse($GLOBALS['_wp_response']['success']); self::assertSame(422, $GLOBALS['_wp_response']['status']);
    }
}
