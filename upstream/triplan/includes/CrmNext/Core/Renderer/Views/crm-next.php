<?php
namespace CrmNext\Core\Renderer\Views;

use CrmNext\Core\App;
use CrmNext\Core\Renderer\CrmNext;

// CrmNext::render(): the workspace page. This document has its own asset manifest. Never include the classic CRM shell.
$document = file_get_contents(App::path('assets/crm-next/index.html'));
if ($document === false) throw new \RuntimeException('CRM frontend document is unavailable.');
echo CrmNext::document($document, $config); // Trusted versioned application document; bootstrap values are escaped in CrmNext.
