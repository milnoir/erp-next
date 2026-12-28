<?php

namespace CrmNext\Core\History;

use CrmNext\Core\Hooks;
use CrmNext\Core\Schema\AcfSchemaRegistry;

/** Restores descriptive data. Service-owned state requires its domain correction workflow. */
final class RestorePolicy
{
    /**
     * Why a field cannot be restored ('' when it can). A masked value never is. For the rest the application's
     * policy decides (hook history.restore_policy: callable(type, path, value): string); the default restores
     * titles, contents and plain-text schema fields only.
     */
    public static function reason(string $type, string $path, $value = null): string
    {
        if (strpos(ObjectSnapshot::json($value), 'Valeur confidentielle masquée') !== false) {
            return 'Valeur confidentielle exclue de la restauration.';
        }
        $policy = Hooks::get('history.restore_policy');
        if ($policy) return (string) $policy($type, $path, $value);
        if (in_array($path, ['post:post_title', 'post:post_content', 'post:post_excerpt'], true)) return '';
        if (strpos($path, 'meta:') !== 0) return 'Statut, relation ou identité : utilisez l’éditeur métier.';
        $key = substr($path, 5);
        if (!ObjectSnapshot::includeMeta($key)) return 'Champ confidentiel.';
        if ($key === '_thumbnail_id') return '';
        if ($key[0] === '_') return 'Référence technique gérée avec son champ.';
        // Explicit schema types only: unknown internal fields never become writable by default.
        $field = AcfSchemaRegistry::topLevelFieldsForTarget('post_type:' . $type)[$key] ?? null;
        if (!$field || !in_array($field['type'] ?? '', ['text', 'textarea', 'wysiwyg', 'url', 'email'], true)) {
            return 'Champ structuré ou métier : utilisez l’éditeur de la fiche.';
        }
        if (preg_match('/(?:price|prix|cost|amount|montant|paid|status|statut|stock|capacity|capacite|places|count|score|reward|points|consent|optin|email_sent|code|owner|date|time|heure)/i', $key)) {
            return 'Champ métier protégé : utilisez l’éditeur de la fiche.';
        }
        return '';
    }

    public static function preview(array $current, array $target): array
    {
        if ($current['type'] !== $target['type'] || $current['id'] !== $target['id']) {
            throw new \InvalidArgumentException('Les versions doivent appartenir à la même fiche.');
        }
        $changes = ObjectSnapshot::diff($current, $target);
        foreach ($changes as $path => &$change) {
            $change['reason'] = self::reason($current['type'], $path, $change['after']);
            $change['restorable'] = $change['reason'] === '';
        }
        unset($change);
        return $changes;
    }
}
