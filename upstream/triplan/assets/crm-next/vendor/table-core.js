document.addEventListener('DOMContentLoaded', function () {
const body = document.querySelector('body');
if (window.innerWidth < 768) {
    body.classList.add('g-sidenav-show');
    body.classList.remove('g-sidenav-hidden');
}else {
    body.classList.add('g-sidenav-hidden');
    body.classList.remove('g-sidenav-show');
}
});

function getAdminLeadDateInfo(value) {
  const normalized = normalizeLeadDateToken(value);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = match ? new Date(normalized + "T00:00:00Z") : null;
  const valid = Boolean(parsed && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === normalized);
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  return { valid, past: valid && normalized < today };
}

function confirmLeadDateSave(onConfirm) {
  window.TriplanConfirm.ask({
    title: CrmNextI18n.t('Enregistrer malgré cette date non valide ?'),
    note: CrmNextI18n.t('La date de départ est passée ou indisponible. Si aucune date valide n’est sélectionnée, l’édition actuelle sera conservée.'),
    confirmLabel: CrmNextI18n.t('Enregistrer quand même'), cancelLabel: CrmNextI18n.t('Annuler')
  }).then(approved => { if (approved) onConfirm(); });
}

function sanitizeAdminDomId(value = "") {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "col"
  );
}

function getAdminDatatableColumnId(column, fallbackIndex = 0) {
  return String(
    column?.columnId ||
      column?.id ||
      column?.columnKey ||
      column?.name ||
      column?.data ||
      `col_${fallbackIndex}`
  );
}

function getAdminDatatableColumnKey(column, fallbackIndex = 0) {
  return getAdminDatatableColumnId(column, fallbackIndex);
}

function getAdminDatatableColumnTitle(column) {
  return String(column?.title || column?.label || "");
}

/* Structural columns (e.g. "Multi-hidden", which carries the related-lead group id)
   are data carriers, never user-facing. They are excluded from the show/hide dropdown
   AND forced hidden in the table — being merely absent from the dropdown left them
   rendered with no way to turn them off. */
function isAdminDatatableColumnAlwaysHidden(column) {
  const explicitFlag = column?.alwaysHidden ?? column?.dataset?.alwaysHidden;
  return (
    explicitFlag === true ||
    explicitFlag === "true" ||
    getAdminDatatableColumnTitle(column).toLowerCase().includes("hidden")
  );
}

function getAdminDatatableColumnBooleanFlag(column, key, defaultValue = true) {
  if (column && Object.prototype.hasOwnProperty.call(column, key)) {
    const value = column[key];
    if (typeof value === "string") {
      return value !== "false";
    }
    return value !== false;
  }

  const datasetValue = column?.dataset?.[key];
  if (typeof datasetValue === "string" && datasetValue !== "") {
    return datasetValue !== "false";
  }

  return defaultValue;
}

function isAdminDatatableColumnToggleable(column) {
  return getAdminDatatableColumnBooleanFlag(column, "toggleable", true);
}

function isAdminDatatableColumnResizable(column) {
  return getAdminDatatableColumnBooleanFlag(column, "resizable", true);
}

function isAdminDatatableColumnReorderable(column) {
  return getAdminDatatableColumnBooleanFlag(column, "reorderable", true);
}

const ADMIN_DATATABLE_PAGE_SIZES = Object.freeze([20, 50, 100, 200]);
const ADMIN_DATATABLE_DEFAULT_PAGE_SIZE = 20;

function getAdminDatatablePageSizeOptions() {
  return [...ADMIN_DATATABLE_PAGE_SIZES];
}

function normalizeAdminPageSize(value, fallback = ADMIN_DATATABLE_DEFAULT_PAGE_SIZE) {
  const normalizedFallback = ADMIN_DATATABLE_PAGE_SIZES.includes(Number(fallback))
    ? Number(fallback)
    : ADMIN_DATATABLE_DEFAULT_PAGE_SIZE;
  const parsedValue = Number.parseInt(value, 10);

  return ADMIN_DATATABLE_PAGE_SIZES.includes(parsedValue)
    ? parsedValue
    : normalizedFallback;
}

function bindAdminPanelAccordionToggle() {
  if (document._crmPanelAccordionBound) {
    return;
  }

  document._crmPanelAccordionBound = true;
  document.addEventListener("click", (event) => {
    const summary = event.target.closest(".crm-panel-accordion__summary");
    if (!summary) {
      return;
    }

    if (
      event.target.closest(
        "a, button, input, select, textarea, label, [data-panel-table-controls]"
      )
    ) {
      return;
    }

    const accordion = summary.closest("details.crm-panel-accordion");
    if (!accordion) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    accordion.open = !accordion.open;
  });
}

bindAdminPanelAccordionToggle();

function bindAdminPanelTableControlsGuard() {
  if (document._crmPanelTableControlsGuardBound) {
    return;
  }

  document._crmPanelTableControlsGuardBound = true;
  document.addEventListener(
    "click",
    (event) => {
      if (!event.target.closest("details > summary [data-panel-table-controls]")) {
        return;
      }

      if (event.target.closest(".dropdown-menu")) {
        return;
      }

      // Native buttons do not toggle their parent summary. Their default action
      // must run for panel column popovers (including keyboard activation).
      if (event.target.closest('button[popovertarget]')) return;

      event.preventDefault();
    },
    true
  );
}

bindAdminPanelTableControlsGuard();

const adminDatatableFilterOptionsCache = new Map();

function getCrmPipelineRegistry() {
  return window.triplanPipelineData?.pipelines || {};
}

function getCrmLeadItemTypeMap() {
  return window.triplanPipelineData?.leadItemTypeMap || {};
}

function sanitizeCrmPipelineLookupKey(value = "") {
  return String(value || "")
    .trim()
    .replace(/[^a-z0-9_]+/gi, "")
    .toLowerCase();
}

function resolveCrmPipelineKey(pipelineKeyOrItemType = "groupTrip") {
  const pipelines = getCrmPipelineRegistry();
  const rawKey = String(pipelineKeyOrItemType || "").trim();

  if (rawKey && pipelines[rawKey]) {
    return rawKey;
  }

  const itemTypeMap = getCrmLeadItemTypeMap();
  if (rawKey && itemTypeMap[rawKey]) {
    return itemTypeMap[rawKey];
  }

  const normalizedKey = sanitizeCrmPipelineLookupKey(rawKey);
  const aliases = {
    grouptrip: "groupTrip",
    group_trip: "groupTrip",
    activities: "activity",
    activity: "activity",
    products: "product",
    product: "product",
    youvip: "youVIP",
    teambuilding: "teamBuilding",
    team_building: "teamBuilding",
    contacts: "contacts",
  };

  return aliases[normalizedKey] || "groupTrip";
}

function getCrmPipelineConfig(pipelineKeyOrItemType = "groupTrip") {
  const pipelines = getCrmPipelineRegistry();
  return pipelines[resolveCrmPipelineKey(pipelineKeyOrItemType)] || null;
}

function resolveCrmPipelineStatus(pipelineKeyOrItemType, status) {
  const pipeline = getCrmPipelineConfig(pipelineKeyOrItemType);
  const rawStatus = String(status || "").trim();
  if (!pipeline || !rawStatus) {
    return rawStatus;
  }

  const normalizedStatus = sanitizeCrmPipelineLookupKey(rawStatus);
  const match = (pipeline.statuses || []).find((row) => {
    const slug = sanitizeCrmPipelineLookupKey(row?.slug || "");
    if (slug === normalizedStatus) {
      return true;
    }

    return (row?.aliases || []).some(
      (alias) => sanitizeCrmPipelineLookupKey(alias) === normalizedStatus
    );
  });

  return match?.slug || rawStatus;
}

function getCrmPipelineStatusLabel(pipelineKeyOrItemType, status, fallback = "") {
  const pipeline = getCrmPipelineConfig(pipelineKeyOrItemType);
  const resolvedStatus = resolveCrmPipelineStatus(pipelineKeyOrItemType, status);

  if (pipeline?.statusLabels?.[resolvedStatus]) {
    return pipeline.statusLabels[resolvedStatus];
  }

  if (pipeline?.statusLabels?.[status]) {
    return pipeline.statusLabels[status];
  }

  const fallbackText = String(fallback || "").trim();
  if (fallbackText) {
    return fallbackText;
  }

  return String(status || "")
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getCrmPipelineQuickStatuses(pipelineKeyOrItemType) {
  const pipeline = getCrmPipelineConfig(pipelineKeyOrItemType);
  return Array.isArray(pipeline?.quickStatuses) ? pipeline.quickStatuses : [];
}

function getCrmPipelineFilterOptions(
  pipelineKeyOrItemType,
  { includeTrash = false, includeQuickFilters = false } = {}
) {
  const pipeline = getCrmPipelineConfig(pipelineKeyOrItemType);
  const options = Array.isArray(pipeline?.statuses)
    ? pipeline.statuses
        .filter((row) => row?.enabled && row?.showInFilters)
        .map((row) => ({
          value: row.slug,
          label: row.label,
        }))
    : [];

  if (includeQuickFilters) options.push(...(pipeline?.quickFilters || []));
  if (includeTrash) {
    options.push({ value: "trash", label: CrmNextI18n.t("Corbeille") });
  }

  return options;
}

function renderCrmStatus(status, pipelineKeyOrItemType = "groupTrip", fallback = "") {
  const resolvedStatus = resolveCrmPipelineStatus(pipelineKeyOrItemType, status);
  const span = document.createElement("span");
  span.classList.add("status-cell");

  if (resolvedStatus) {
    span.classList.add(resolvedStatus);
  }

  span.textContent =
    getCrmPipelineStatusLabel(pipelineKeyOrItemType, resolvedStatus || status, fallback) ||
    "-";

  return span;
}

function renderAdminSexCell(value, type = "display") {
  const normalizedSex = String(value ?? "").trim().toUpperCase();
  const sexMeta =
    normalizedSex === "M"
      ? { label: CrmNextI18n.t("Homme"), modifier: "male", icon: "fa-mars" }
      : normalizedSex === "F"
      ? { label: CrmNextI18n.t("Femme"), modifier: "female", icon: "fa-venus" }
      : null;

  if (type && type !== "display") {
    return sexMeta?.label || "";
  }

  if (!sexMeta) {
    return '<span class="crm-sex-indicator crm-sex-indicator--unknown" title="' + CrmNextI18n.t('Non renseigné') + '"><span aria-hidden="true">—</span><span class="visually-hidden">' + CrmNextI18n.t('Non renseigné') + '</span></span>';
  }

  return `<span class="crm-sex-indicator crm-sex-indicator--${sexMeta.modifier}" title="${sexMeta.label}"><i class="fa-solid ${sexMeta.icon}" aria-hidden="true"></i><span class="visually-hidden">${sexMeta.label}</span></span>`;
}

window.resolveCrmPipelineKey = resolveCrmPipelineKey;
window.getCrmPipelineConfig = getCrmPipelineConfig;
window.resolveCrmPipelineStatus = resolveCrmPipelineStatus;
window.getCrmPipelineStatusLabel = getCrmPipelineStatusLabel;
window.getCrmPipelineQuickStatuses = getCrmPipelineQuickStatuses;
window.getCrmPipelineFilterOptions = getCrmPipelineFilterOptions;
window.renderCrmStatus = renderCrmStatus;
window.renderAdminSexCell = renderAdminSexCell;

const GROUP_TRIP_STATUS_FILTER_OPTIONS = [
  { value: "new", label: CrmNextI18n.t("Non traités") },
  { value: "pending", label: CrmNextI18n.t("En cours") },
  { value: "no_answer", label: CrmNextI18n.t("Pas de réponse") },
  { value: "confirmed", label: CrmNextI18n.t("Confirmés") },
  { value: "canceled", label: CrmNextI18n.t("Annulés") },
  { value: "current_trip", label: CrmNextI18n.t("Voyage en cours") },
  { value: "past_trip", label: CrmNextI18n.t("Voyage terminé") },
  { value: "trash", label: CrmNextI18n.t("Corbeille") },
];

// Labels and order are configurable; values remain the existing payment codes.
function getCrmPaymentStatusOptions(type, values = {}) {
  const itemType = {groupTrip: "group_trip", youVIP: "youvip", teamBuilding: "team_building"}[type] || type;
  const states = window.triplanPaymentStatusConfig?.[itemType] || [
    {slug: "paid", label: CrmNextI18n.t("Payé"), order: 0},
    {slug: "unpaid", label: CrmNextI18n.t("En attente"), order: 1},
    {slug: "refunded", label: CrmNextI18n.t("Remboursé"), order: 2},
    {slug: "pending_validation", label: CrmNextI18n.t("Paiement à valider"), order: 3},
  ];
  const completeStates = [...states];
  if (!completeStates.some(state => state.slug === 'pending_validation')) {
    completeStates.push({slug: 'pending_validation', label: CrmNextI18n.t('Paiement à valider'), order: Math.max(0, ...states.map(state => Number(state.order) || 0)) + 1});
  }
  return completeStates.sort((a, b) => a.order - b.order).map(state => ({value: values[state.slug] || state.slug, label: state.label}));
}
function getCrmPaymentStatusLabel(type, status) {
  return getCrmPaymentStatusOptions(type).find(option => option.value === status)?.label || status;
}
function renderCrmPaymentBadge(type, status, bookingPayment, leadId) {
  const safeStatus = ["paid", "unpaid", "refunded", "pending_validation"].includes(status) ? status : "unpaid";
  const label = document.createElement("span"); label.textContent = getCrmPaymentStatusLabel(type, safeStatus);
  const countdown = safeStatus === "unpaid" ? window.TriplanBookingPaymentUI?.countdownMarkup(bookingPayment) || "" : "";
  const live = ['group_trip', 'groupTrip'].includes(type) && safeStatus === 'unpaid' && Number.isSafeInteger(Number(leadId)) && Number(leadId) > 0
    ? ` data-crm-booking-lead="${Number(leadId)}" data-crm-booking-now="${Number(bookingPayment?.server_now) || 0}"` : '';
  const review = safeStatus === 'pending_validation';
  const marker = review ? '<i class="fa-solid fa-hourglass-half" aria-hidden="true"></i>' : '<span class="crm-paid-badge__dot" aria-hidden="true"></span>';
  return `<span class="crm-paid-badge crm-paid-badge--${safeStatus}"${live}${review ? ' title="' + CrmNextI18n.t('Justificatif reçu · validation commerciale en attente') + '"' : ''}>${marker}${label.innerHTML}${countdown}</span>`;
}
window.getCrmPaymentStatusOptions = getCrmPaymentStatusOptions;
window.getCrmPaymentStatusLabel = getCrmPaymentStatusLabel;
window.renderCrmPaymentBadge = renderCrmPaymentBadge;

const GROUP_TRIP_PAID_FILTER_OPTIONS = getCrmPaymentStatusOptions("group_trip", {paid: "payed", unpaid: "unpayed"});

const PRODUCT_STATUS_FILTER_OPTIONS = [
  { value: "new",          label: CrmNextI18n.t("Non traité") },
  { value: "pending",      label: CrmNextI18n.t("En cours") },
  { value: "confirmed",    label: CrmNextI18n.t("Confirmé") },
  { value: "delivered",    label: CrmNextI18n.t("Livré") },
  { value: "canceled",     label: CrmNextI18n.t("Annulé") },
  { value: "current_trip", label: CrmNextI18n.t("Voyage en cours") },
  { value: "past_trip",    label: CrmNextI18n.t("Voyage terminé") },
  { value: "trash",        label: CrmNextI18n.t("Corbeille") },
];

function splitAdminDatatableFilterValues(value = "") {
  return Array.from(
    new Set(
      String(value || "")
        .split(/[\n,]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function getAdminDatatableColumnFilterConfig(column) {
  return column?.filterConfig || null;
}

function getAdminDatatableColumnFilterValues(filterValue) {
  if (!filterValue) {
    return [];
  }

  if (["date-range", "time-range"].includes(filterValue?.type)) {
    return [filterValue.start, filterValue.end]
      .map((value) => String(value || "").trim())
      .filter(Boolean);
  }

  if (typeof filterValue === "string") {
    return splitAdminDatatableFilterValues(filterValue);
  }

  if (Array.isArray(filterValue.values)) {
    return filterValue.values.map((value) => String(value || "").trim()).filter(Boolean);
  }

  if (typeof filterValue.value === "string" && filterValue.value.trim()) {
    return [filterValue.value.trim()];
  }

  return [];
}

function isAdminDatatableColumnFilterActive(filterValue) {
  return getAdminDatatableColumnFilterValues(filterValue).length > 0;
}

function serializeAdminDatatableColumnFilter(filterValue) {
  if (!isAdminDatatableColumnFilterActive(filterValue)) {
    return "";
  }

  return typeof filterValue === "string" ? filterValue : JSON.stringify(filterValue);
}

function normalizeAdminDatatableFilterText(value = "") {
  const text = String(value || "");
  const normalized =
    typeof text.normalize === "function" ? text.normalize("NFD") : text;

  return normalized.replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function formatAdminDatatableFilterDateLabel(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return String(value || "");
  }

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function getAdminDatatableDateRangeBounds(filterValue = {}) {
  const start = String(filterValue?.start || "").trim();
  const end = String(filterValue?.end || "").trim();

  if (start || end) {
    return { start, end };
  }

  const values = getAdminDatatableColumnFilterValues(filterValue);
  return {
    start: values[0] || "",
    end: values[1] || "",
  };
}

function getAdminDatatableColumnFilterOptionLabel(columnMeta, value) {
  const rawValue = String(value || "").trim();
  if (!rawValue) {
    return "";
  }

  const filterConfig = getAdminDatatableColumnFilterConfig(columnMeta);
  const options = Array.isArray(filterConfig?.options) ? filterConfig.options : [];
  const match = options.find(
    (option) => String(option?.value || "").trim() === rawValue
  );

  return String(match?.label || "").trim();
}

function getAdminDatatableColumnFilterSummaryText(filterValue, columnMeta) {
  if (!isAdminDatatableColumnFilterActive(filterValue)) {
    return "";
  }

  if (typeof filterValue === "string") {
    return filterValue;
  }

  const values = getAdminDatatableColumnFilterValues(filterValue);
  const type = String(
    filterValue?.type || getAdminDatatableColumnFilterConfig(columnMeta)?.type || ""
  );

  if (type === 'number') {
    const operators = { eq: '=', ne: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' };
    return `${operators[filterValue.operator] || '='} ${values[0]}`;
  }

  if (type === "time-range") {
    const { start, end } = getAdminDatatableDateRangeBounds(filterValue);
    if (start && end) return `${start} – ${end}${end < start ? " " + CrmNextI18n.t("(passage à minuit)") : ""}`;
    return start ? CrmNextI18n.t('À partir de {time}', {time: start}) : CrmNextI18n.t('Jusqu’à {time}', {time: end});
  }

  if (type === "date-range") {
    const { start, end } = getAdminDatatableDateRangeBounds(filterValue);

    if (start && end) {
      if (start === end) {
        return formatAdminDatatableFilterDateLabel(start);
      }

      return CrmNextI18n.t('Du {start} au {end}', {start: formatAdminDatatableFilterDateLabel(start), end: formatAdminDatatableFilterDateLabel(end)});
    }

    if (start) {
      return CrmNextI18n.t('Depuis {date}', {date: formatAdminDatatableFilterDateLabel(start)});
    }

    if (end) {
      return CrmNextI18n.t("Jusqu'au {date}", {date: formatAdminDatatableFilterDateLabel(end)});
    }
  }

  if (type === "date-multi") {
    return values.map(formatAdminDatatableFilterDateLabel).join(", ");
  }

  if (type === "single-choice") {
    return (
      filterValue.label ||
      getAdminDatatableColumnFilterOptionLabel(columnMeta, values[0]) ||
      values[0] ||
      ""
    );
  }

  // Prefer re-deriving labels from the column's static options: it avoids
  // showing stale/mojibake labels that were persisted in user prefs.
  if (type === "multi-select" && values.length) {
    const hasStaticOptions = Array.isArray(
      getAdminDatatableColumnFilterConfig(columnMeta)?.options
    );
    if (hasStaticOptions) {
      return values
        .map((value) => getAdminDatatableColumnFilterOptionLabel(columnMeta, value) || value)
        .join(", ");
    }
  }

  if (Array.isArray(filterValue.labels) && filterValue.labels.length) {
    return filterValue.labels.join(", ");
  }

  if (type === "multi-select" && values.length) {
    return values
      .map((value) => getAdminDatatableColumnFilterOptionLabel(columnMeta, value) || value)
      .join(", ");
  }

  return values.join(", ");
}

async function fetchAdminDatatableDestinationOptions() {
  if (adminDatatableFilterOptionsCache.has("destinations")) {
    return adminDatatableFilterOptionsCache.get("destinations");
  }

  const promise = (() => {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_short_titles");
    data.append("nonce", triplanAdminData.nonce);
    data.append("only_available", "false");
    data.append("date", "");

    return fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    })
      .then((response) => response.json())
      .then((result) => {
        if (!result?.success) {
          throw new Error(
            result?.data?.message || result?.message || "Unable to load destinations"
          );
        }

        return (result.data?.short_titles || [])
          .map((title) => String(title || "").trim())
          .filter(Boolean)
          .map((title) => ({ value: title, label: title }));
      })
      .catch((error) => {
        console.error("Destination filter options error:", error);
        return [];
      });
  })();

  adminDatatableFilterOptionsCache.set("destinations", promise);
  return promise;
}

async function fetchAdminDatatableAccompagnateurOptions() {
  if (adminDatatableFilterOptionsCache.has("evaluation_accompagnateurs")) {
    return adminDatatableFilterOptionsCache.get("evaluation_accompagnateurs");
  }

  const promise = (() => {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_accompagnateurs");
    data.append("nonce", triplanAdminData.nonce);

    return fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    })
      .then((response) => response.json())
      .then((result) => {
        if (!result?.success) {
          throw new Error(
            result?.data?.message || result?.message || "Unable to load accompagnateurs"
          );
        }

        // Evaluation rows store accompagnateurs by display name, so the option
        // value matches on the name (not the user id).
        return (Array.isArray(result.data) ? result.data : [])
          .map((row) => String(row?.name || "").trim())
          .filter(Boolean)
          .map((name) => ({ value: name, label: name }));
      })
      .catch((error) => {
        console.error("Accompagnateur filter options error:", error);
        return [];
      });
  })();

  adminDatatableFilterOptionsCache.set("evaluation_accompagnateurs", promise);
  return promise;
}

async function fetchAdminDatatableActivityOptions() {
  if (adminDatatableFilterOptionsCache.has("activities")) {
    return adminDatatableFilterOptionsCache.get("activities");
  }

  const promise = (() => {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_activity_short_titles");
    data.append("nonce", triplanAdminData.nonce);

    return fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    })
      .then((response) => response.json())
      .then((result) => {
        if (!result?.success) {
          throw new Error(
            result?.data?.message || result?.message || "Unable to load activities"
          );
        }

        return (result.data?.short_titles || [])
          .map((title) => String(title || "").trim())
          .filter(Boolean)
          .map((title) => ({ value: title, label: title }));
      })
      .catch((error) => {
        console.error("Activity filter options error:", error);
        return [];
      });
  })();

  adminDatatableFilterOptionsCache.set("activities", promise);
  return promise;
}

async function resolveAdminDatatableFilterOptions(columnMeta) {
  const config = getAdminDatatableColumnFilterConfig(columnMeta);
  if (!config) {
    return [];
  }

  if (typeof config.options === "function") return config.options();
  if (Array.isArray(config.options)) {
    return config.options;
  }

  if (config.optionsSource === "destinations") {
    return fetchAdminDatatableDestinationOptions();
  }

  if (config.optionsSource === "activities") {
    return fetchAdminDatatableActivityOptions();
  }

  if (config.optionsSource === "contact_cities") {
    return fetchAdminDatatableContactCityOptions(config.optionsParams);
  }

  if (config.optionsSource === "lead_utm_sources") {
    return fetchAdminDatatableLeadUtmSourceOptions();
  }

  if (config.optionsSource === "lead_departures") {
    return fetchAdminDatatableLeadDepartureOptions();
  }

  if (config.optionsSource === "evaluation_accompagnateurs") {
    return fetchAdminDatatableAccompagnateurOptions();
  }

  // Resolved lazily (when the filter menu opens) so the finance config is
  // guaranteed loaded and enabled-method state is current.
  if (config.optionsSource === "lead_payment_methods") {
    return Promise.resolve(
      (typeof window.getLeadPaymentMethodFilterOptions === "function" &&
        window.getLeadPaymentMethodFilterOptions()) ||
        []
    );
  }

  if (config.optionsSource === "lead_real_payment_methods") {
    return Promise.resolve(window.getLeadRealPaymentMethodFilterOptions?.() || []);
  }

  return [];
}

let _adminDatatableLeadUtmSourceOptionsCache = null;

async function fetchAdminDatatableLeadUtmSourceOptions() {
  if (Array.isArray(_adminDatatableLeadUtmSourceOptionsCache)) {
    return _adminDatatableLeadUtmSourceOptionsCache;
  }

  try {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_lead_utm_source_options");
    data.append("nonce", window.triplanAdminData.nonce);

    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    });
    const result = await response.json();
    const options = result?.success && Array.isArray(result.data?.utm_sources)
      ? result.data.utm_sources.map((source) => ({ value: source, label: source }))
      : [];
    _adminDatatableLeadUtmSourceOptionsCache = options;
    return options;
  } catch (error) {
    console.error("Lead UTM source options error:", error);
    return [];
  }
}

let _adminDatatableLeadDepartureOptionsCache = null;

async function fetchAdminDatatableLeadDepartureOptions() {
  if (Array.isArray(_adminDatatableLeadDepartureOptionsCache)) {
    return _adminDatatableLeadDepartureOptionsCache;
  }

  try {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_lead_departure_options");
    data.append("nonce", window.triplanAdminData.nonce);

    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    });
    const result = await response.json();
    const options = result?.success && Array.isArray(result.data?.departures)
      ? result.data.departures.map((departure) => ({
          value: departure,
          label: departure,
        }))
      : [];
    _adminDatatableLeadDepartureOptionsCache = options;
    return options;
  } catch (error) {
    console.error("Lead departure options error:", error);
    return [];
  }
}

let _adminDatatableContactCityOptionsCache = {};

async function fetchAdminDatatableContactCityOptions(params = {}) {
  const segment = String(params?.contact_type || "").trim() || "particulier";
  if (Array.isArray(_adminDatatableContactCityOptionsCache[segment])) {
    return _adminDatatableContactCityOptionsCache[segment];
  }

  try {
    const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
    const data = new FormData();
    data.append("action", "get_contact_city_options");
    data.append("nonce", window.triplanAdminData.nonce);
    data.append("contact_type", segment);

    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams(data),
    });
    const result = await response.json();
    const options = result?.success && Array.isArray(result.data?.cities)
      ? result.data.cities.map((city) => ({ value: city, label: city }))
      : [];
    _adminDatatableContactCityOptionsCache[segment] = options;
    return options;
  } catch (error) {
    console.error("Contact city options error:", error);
    return [];
  }
}

const TRIPLAN_DATATABLE_DEBUG_MAX_EVENTS = 400;

function getAdminDatatableDebugStore() {
  if (
    !window.__triplanDatatableDebug ||
    typeof window.__triplanDatatableDebug !== "object"
  ) {
    window.__triplanDatatableDebug = {
      enabled: true,
      events: [],
      lastResetAt: new Date().toISOString(),
    };
  }

  if (!Array.isArray(window.__triplanDatatableDebug.events)) {
    window.__triplanDatatableDebug.events = [];
  }

  return window.__triplanDatatableDebug;
}

function logAdminDatatableDebug(eventName, payload = {}, level = "debug") {
  const store = getAdminDatatableDebugStore();
  const entry = {
    at: new Date().toISOString(),
    event: String(eventName || "unknown"),
    ...payload,
  };

  store.events.push(entry);
  if (store.events.length > TRIPLAN_DATATABLE_DEBUG_MAX_EVENTS) {
    store.events.shift();
  }

  if (store.enabled === false) {
    return entry;
  }

  const consoleMethod =
    typeof console[level] === "function" ? level : "debug";
  console[consoleMethod](`[TriplanDT] ${entry.event}`, entry);
  return entry;
}

function getAdminDatatableDebugKey(datatableOrConfig = null) {
  if (!datatableOrConfig) {
    return "";
  }

  if (datatableOrConfig._triplanDebugKey) {
    return String(datatableOrConfig._triplanDebugKey);
  }

  if (datatableOrConfig.tableId) {
    return String(datatableOrConfig.tableId);
  }

  if (datatableOrConfig.hostSelector) {
    return String(datatableOrConfig.hostSelector);
  }

  return "";
}

function isAdminDatatableUtilityHeader(header) {
  return Boolean(header?.hasAttribute?.("data-select-col"));
}

function isAdminDatatableUtilityCell(cell) {
  return Boolean(cell?.hasAttribute?.("data-select-col"));
}

function getAdminDatatableDataHeaders(tableElement) {
  return Array.from(tableElement?.querySelectorAll?.("thead th") || []).filter(
    (header) => !isAdminDatatableUtilityHeader(header)
  );
}

function getAdminDatatableDataCells(row) {
  return Array.from(row?.children || []).filter(
    (cell) => !isAdminDatatableUtilityCell(cell)
  );
}

function ensureAdminDatatableUtilityColumnIsolation(datatable, tableElement) {
  if (!tableElement) {
    return;
  }

  const headerRow = tableElement.querySelector("thead tr");
  const utilityHeader =
    Array.from(headerRow?.children || []).find((cell) =>
      isAdminDatatableUtilityCell(cell)
    ) || null;

  let movedHeader = false;
  let restoredHeaderVisibility = false;
  if (headerRow && utilityHeader && headerRow.firstElementChild !== utilityHeader) {
    headerRow.prepend(utilityHeader);
    movedHeader = true;
  }
  if (utilityHeader) {
    const computedDisplay = window.getComputedStyle(utilityHeader).display;
    if (computedDisplay === "none" || utilityHeader.hidden) {
      restoredHeaderVisibility = true;
    }
    utilityHeader.hidden = false;
    utilityHeader.style.removeProperty("display");
    utilityHeader.style.removeProperty("visibility");
  }

  // Keep a deterministic utility-rail width so hidden columns cannot make the
  // browser redistribute it. Touch layouts get the larger checkbox target.
  const utilityWidth = window.matchMedia?.(
    "(max-width: 768px)"
  )?.matches
    ? 48
    : 36;
  let utilityRowCount = 0;
  let movedRows = 0;
  let restoredRowVisibilityCount = 0;

  tableElement.querySelectorAll("tbody tr").forEach((row) => {
    const utilityCell = Array.from(row.children).find((cell) =>
      isAdminDatatableUtilityCell(cell)
    );
    if (!utilityCell) {
      return;
    }

    utilityRowCount += 1;
    if (row.firstElementChild !== utilityCell) {
      row.prepend(utilityCell);
      movedRows += 1;
    }

    const computedDisplay = window.getComputedStyle(utilityCell).display;
    if (computedDisplay === "none" || utilityCell.hidden) {
      restoredRowVisibilityCount += 1;
    }
    utilityCell.hidden = false;
    utilityCell.style.removeProperty("display");
    utilityCell.style.removeProperty("visibility");
  });

  tableElement.classList.toggle(
    "admin-datatable-has-utility-rail",
    Boolean(utilityHeader)
  );
  tableElement.style.setProperty(
    "--crm-dt-select-col-width",
    `${utilityWidth}px`
  );

  logAdminDatatableDebug("utility-column-isolated", {
    key: getAdminDatatableDebugKey(datatable),
    utilityHeaderPresent: Boolean(utilityHeader),
    movedHeader,
    restoredHeaderVisibility,
    utilityRowCount,
    movedRows,
    restoredRowVisibilityCount,
    utilityWidth,
  });
}

function getAdminDatatableScrollCell(tableElement) {
  return (
    tableElement?.closest?.(".dt-layout-cell") ||
    tableElement?.parentElement ||
    null
  );
}

const adminDatatableScrollLocks = new WeakMap();

function acquireAdminDatatableScrollLock(tableElement) {
  const scrollCell = getAdminDatatableScrollCell(tableElement);
  if (!(scrollCell instanceof HTMLElement)) {
    return () => {};
  }

  const activeLock = adminDatatableScrollLocks.get(scrollCell);
  if (activeLock) {
    activeLock.count += 1;
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      activeLock.count -= 1;
      if (activeLock.count > 0) {
        return;
      }
      scrollCell.classList.remove("admin-datatable-interaction-locked");
      scrollCell.removeEventListener("wheel", activeLock.preventNativeScroll);
      scrollCell.removeEventListener("touchmove", activeLock.preventNativeScroll);
      adminDatatableScrollLocks.delete(scrollCell);
    };
  }

  let released = false;
  const preventNativeScroll = (event) => {
    if (event.cancelable) {
      event.preventDefault();
    }
  };
  const lockState = { count: 1, preventNativeScroll };

  adminDatatableScrollLocks.set(scrollCell, lockState);
  scrollCell.classList.add("admin-datatable-interaction-locked");
  scrollCell.addEventListener("wheel", preventNativeScroll, { passive: false });
  scrollCell.addEventListener("touchmove", preventNativeScroll, { passive: false });

  return () => {
    if (released) {
      return;
    }
    released = true;
    lockState.count -= 1;
    if (lockState.count > 0) {
      return;
    }
    scrollCell.classList.remove("admin-datatable-interaction-locked");
    scrollCell.removeEventListener("wheel", preventNativeScroll);
    scrollCell.removeEventListener("touchmove", preventNativeScroll);
    adminDatatableScrollLocks.delete(scrollCell);
  };
}

function registerAdminDatatableActiveInteraction(datatable, cancelInteraction) {
  if (!datatable || typeof cancelInteraction !== "function") {
    return;
  }

  cancelAdminDatatableActiveInteraction(datatable);
  datatable._triplanActiveColumnInteraction = cancelInteraction;
}

function clearAdminDatatableActiveInteraction(datatable, cancelInteraction) {
  if (datatable?._triplanActiveColumnInteraction === cancelInteraction) {
    delete datatable._triplanActiveColumnInteraction;
  }
}

function cancelAdminDatatableActiveInteraction(datatable, options = {}) {
  const cancelInteraction = datatable?._triplanActiveColumnInteraction;
  if (typeof cancelInteraction !== "function") {
    return;
  }

  delete datatable._triplanActiveColumnInteraction;
  cancelInteraction(options);
}

window.cancelAdminDatatableActiveInteraction = cancelAdminDatatableActiveInteraction;

function getAdminDatatableScrollMetrics(tableElement) {
  const scrollCell = getAdminDatatableScrollCell(tableElement);
  return {
    containerClientWidth: scrollCell?.clientWidth || 0,
    containerScrollWidth: scrollCell?.scrollWidth || 0,
    tableClientWidth: tableElement?.clientWidth || 0,
    tableScrollWidth: tableElement?.scrollWidth || 0,
  };
}

function syncAdminDatatableScrollableWidth(datatable, tableElement) {
  if (!tableElement) {
    return;
  }

  const scrollCell = getAdminDatatableScrollCell(tableElement);
  if (scrollCell) {
    scrollCell.classList.add("admin-datatable-scroll-shell");
  }

  const fillContainer = tableElement.dataset.crmFillContainer === 'true';
  tableElement.style.setProperty("width", fillContainer ? "100%" : "max-content", "important");
  tableElement.style.setProperty("min-width", "100%", "important");
  tableElement.style.setProperty("max-width", fillContainer ? "100%" : "none", "important");
  ensureAdminDatatableUtilityColumnIsolation(datatable, tableElement);

  logAdminDatatableDebug("sync-scroll-width", {
    key: getAdminDatatableDebugKey(datatable),
    ...getAdminDatatableScrollMetrics(tableElement),
  });
}

window.logAdminDatatableDebug = logAdminDatatableDebug;
window.clearTriplanDatatableDebug = function clearTriplanDatatableDebug() {
  window.__triplanDatatableDebug = {
    enabled: true,
    events: [],
    lastResetAt: new Date().toISOString(),
  };
};

function renderColumnDropdown(items, container) {
  const dropDownUl = container.querySelector("ul");
  if (!dropDownUl) {
    logAdminDatatableDebug("column-dropdown-missing-list", {
      itemCount: Array.isArray(items) ? items.length : 0,
    }, "warn");
    return;
  }

  dropDownUl.innerHTML = "";
  if (!container.dataset.columnDropdownUid) {
    container.dataset.columnDropdownUid =
      "crm-col-dd-" + Math.random().toString(36).slice(2, 10);
  }
  const dropdownUid = container.dataset.columnDropdownUid;

  const indexedItems = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const title = typeof item === "object" ? getAdminDatatableColumnTitle(item) : String(item);
      return !(
        title.toLowerCase().includes("hidden") ||
        (typeof item === "object" && !isAdminDatatableColumnToggleable(item))
      );
    });
  const orderedItems = indexedItems;

  orderedItems.forEach((entry) => {
    const { item, index } = entry;
    const title = typeof item === "object" ? getAdminDatatableColumnTitle(item) : String(item);
    const colName = typeof item === "object" ? item.name || item.data || "" : "";
    const columnId =
      typeof item === "object" ? getAdminDatatableColumnId(item, index) : `col_${index}`;
    const columnKey =
      typeof item === "object" ? getAdminDatatableColumnKey(item, index) : `col_${index}`;

    const li = document.createElement("li");
    const div = document.createElement("div");
    div.className = "form-check";

    const input = document.createElement("input");
    input.className = "form-check-input";
    input.type = "checkbox";
    input.value = title;
    input.id = `${dropdownUid}-col-${sanitizeAdminDomId(columnId)}`;
    input.dataset.columnId = columnId;
    input.dataset.columnKey = columnKey;
    if (colName) {
      input.dataset.colName = colName;
    }
    if (typeof item === "object" && typeof item.checked === "boolean") {
      input.checked = item.checked;
    }
    input.addEventListener("click", (event) => {
      event.stopPropagation();
    });
    div.appendChild(input);

    const label = document.createElement("label");
    label.className = "form-check-label";
    label.htmlFor = input.id;
    label.textContent = title;
    label.style.cursor = "pointer";
    label.addEventListener("click", (event) => {
      event.stopPropagation();
    });
    div.appendChild(label);

    div.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    li.appendChild(div);
    dropDownUl.appendChild(li);
  });

  logAdminDatatableDebug("column-dropdown-rendered", {
    itemCount: Array.isArray(items) ? items.length : 0,
  });
}

// User preferences. currentUserPrefs may be emitted either as a JS object
// literal (new clean encoding) or a JSON string (legacy) — handle both so
// French/special characters survive the round-trip without mojibake.
let userPrefs;
if (currentUserPrefs && typeof currentUserPrefs === "object") {
  userPrefs = currentUserPrefs;
} else {
  try {
    userPrefs = JSON.parse(currentUserPrefs);
  } catch (_error) {
    userPrefs = {};
  }
}
if (!userPrefs || typeof userPrefs !== "object") {
  userPrefs = {};
}
let userPrefsInits = {
    editionsCols: "all",
    editionsWorkspaceCols: "all",
    editionCols: "all",
    leadsCols: "all",
    leadsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    editionsWorkspacePageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    activityLeadsCols: "all",
    activityLeadsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    productLeadsCols: "all",
    productLeadsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    youvipLeadsCols: "all",
    youvipLeadsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    teambuildingLeadsCols: "all",
    teambuildingLeadsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    contactsCols: "all",
    contactsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    evaluationsCols: "all",
    evaluationsPageSize: ADMIN_DATATABLE_DEFAULT_PAGE_SIZE,
    filters: {},
    editionFilters: {},
    activityFilters: {},
    productFilters: {},
    youvipFilters: {},
    teambuildingFilters: {},
    contactsFilters: {},
    leadsColsColFilters: {},
    activityLeadsColsColFilters: {},
    productLeadsColsColFilters: {},
    youvipLeadsColsColFilters: {},
    teambuildingLeadsColsColFilters: {},
    workspaceLayouts: {},
    destinationEditorSections: { order: [], closed: [] },
    dashboardCanvasLayouts: {},
    datatableViewMode: "normal",
    editionViewMode: "table",
    emailEditorMode: "code",
  }
Object.keys(userPrefsInits).forEach(key => {
    if (!(key in userPrefs)) {
        userPrefs[key] = userPrefsInits[key];
    }
});
Object.keys(userPrefsInits)
  .filter((key) => key.endsWith("PageSize"))
  .forEach((key) => {
    userPrefs[key] = normalizeAdminPageSize(userPrefs[key]);
  });

const PANEL_TABLE_PREFS_STORAGE_KEY = `crmPanelTablePrefs:${currentUser}`;

function isPanelTableUserPrefKey(key = "") {
  return /^panelTableCols(?:__[a-z0-9_-]+)+(?:Order|Widths|Sort|ColFilters|Pins)?$/i.test(
    String(key || "").trim()
  );
}

function readAdminLocalPanelTablePrefs() {
  try {
    const raw = window.localStorage?.getItem(PANEL_TABLE_PREFS_STORAGE_KEY) || "";
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_error) {
    return {};
  }
}

function mergeAdminLocalPanelTablePrefsIntoUserPrefs() {
  const cachedPrefs = readAdminLocalPanelTablePrefs();
  Object.entries(cachedPrefs).forEach(([key, value]) => {
    if (!isPanelTableUserPrefKey(key)) {
      return;
    }

    userPrefs[key] = cloneAdminUserPrefValue(value);
  });
}

function persistAdminLocalPanelTablePrefs() {
  try {
    const panelPrefs = Object.fromEntries(
      Object.entries(userPrefs).filter(([key]) => isPanelTableUserPrefKey(key))
    );

    if (!Object.keys(panelPrefs).length) {
      window.localStorage?.removeItem(PANEL_TABLE_PREFS_STORAGE_KEY);
      return;
    }

    window.localStorage?.setItem(
      PANEL_TABLE_PREFS_STORAGE_KEY,
      JSON.stringify(panelPrefs)
    );
  } catch (_error) {
    // Ignore localStorage failures and fall back to server-side prefs only.
  }
}

mergeAdminLocalPanelTablePrefsIntoUserPrefs();
let adminUserPrefsSyncTimeout = null;
let adminUserPrefsWrite = null;
let adminUserPrefsDirty = false;

function applyGlobalDatatableViewMode() {
  // One shared density; the former per-user switch is retired.
  document.body.classList.add("crm-dt-compact");
}
applyGlobalDatatableViewMode();

function updateUserPrefs() {
  persistAdminLocalPanelTablePrefs();
  adminUserPrefsDirty = true;
  if (adminUserPrefsWrite) return adminUserPrefsWrite;
  adminUserPrefsWrite = (async () => {
    // Serialize snapshots: a slower older save must not overwrite newer filters.
    while (adminUserPrefsDirty) {
      adminUserPrefsDirty = false;
      const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
      const data = new URLSearchParams({
        action: "set_user_prefs", nonce: triplanAdminData.nonce,
        user_id: currentUser, prefs: JSON.stringify(userPrefs),
      });
      try {
        const response = await fetch(url, {method: "POST", keepalive: true, body: data});
        const result = await response.json();
        if (!result.success) console.error("Preference save failed:", result.data?.message || result.message);
      } catch (error) { console.error("Preference save failed:", error); }
    }
  })().finally(() => {
    adminUserPrefsWrite = null;
    if (adminUserPrefsDirty) updateUserPrefs();
  });
  return adminUserPrefsWrite;
}

function scheduleAdminUserPrefsSync() {
  if (adminUserPrefsSyncTimeout) {
    return;
  }

  adminUserPrefsSyncTimeout = window.setTimeout(() => {
    adminUserPrefsSyncTimeout = null;
    updateUserPrefs();
  }, 0);
}

function setAdminDatatableState({
  container = document,
  tableSelector = "#datatable",
  loadingSelector = ".loading",
  isLoading,
  readyDisplay = "initial",
  loadingDisplay = "block",
}) {
  const loader = container.querySelector(loadingSelector);
  const table = container.querySelector(tableSelector);
  const directShellLoader =
    table?.parentElement?.querySelector(":scope > .loading") || null;
  const resolvedLoader = directShellLoader || loader;

  if (window.TriplanLeadComponents?.setLoading(table, isLoading)) {
    if (resolvedLoader) resolvedLoader.style.display = 'none';
    table.style.display = readyDisplay;
    return;
  }

  if (window.TriplanMobileLeads?.setLoading(table, isLoading)) {
    if (resolvedLoader) resolvedLoader.style.display = "none";
    table.style.display = readyDisplay;
    return;
  }

  if (resolvedLoader) {
    resolvedLoader.style.display = isLoading ? loadingDisplay : "none";
  }

  if (table) {
    table.style.display = isLoading ? "none" : readyDisplay;
  }
}

function getAdminDatatableOptions(overrides = {}) {
  const {
    language = {},
    layout = {
      topStart: "info",
      topEnd: {
        search: {
          placeholder: CrmNextI18n.t("Taper pour chercher..."),
        },
      },
      bottomStart: null,
      bottomEnd: null,
    },
    select = {},
    ...rest
  } = overrides;

  const options = {
    language: {
      decimal: "",
      infoPostFix: "",
      thousands: ",",
      search: "",
      zeroRecords: CrmNextI18n.t("Aucun résultat correspondant à la recherche"),
      emptyTable: CrmNextI18n.t("Aucune donnée"),
      ...language,
    },
    paging: false,
    scrollCollapse: true,
    scrollX: true,
    scrollY: 500,
    select: {
      // Opening a record must not activate DataTables' separate row selection.
      style: "api",
      selector: "tr",
      ...select,
    },
    order: [],
    ...rest,
  };

  if (layout !== undefined) {
    options.layout = layout;
  }

  return options;
}

const ADMIN_DATATABLE_COLUMN_CLASS_RULES = [
  {
    headerText: "nom complet",
    className: "admin-datatable-full-name",
  },
];
const adminDatatableRegistry = new Set();

function unregisterAdminDatatable(datatable) {
  if (!datatable) {
    return false;
  }

  window.TriplanDatatableChrome?.destroy(datatable);
  closeAdminDatatableColumnMenus(datatable);
  cancelAdminDatatableActiveInteraction(datatable, { teardown: true });
  cancelAdminDatatableScheduledWork(datatable);
  adminDatatableRegistry.delete(datatable);

  const tableElement = datatable._triplanTableElement || null;
  if (tableElement?._panelTableDatatable === datatable) {
    delete tableElement._panelTableDatatable;
  }
  if (tableElement?._triplanDatatable === datatable) {
    delete tableElement._triplanDatatable;
  }
  return true;
}

window.unregisterAdminDatatable = unregisterAdminDatatable;

function normalizeAdminDatatableHeader(text = "") {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function applyAdminDatatableColumnClasses(
  tableElement,
  rules = ADMIN_DATATABLE_COLUMN_CLASS_RULES
) {
  if (!tableElement) {
    return;
  }

  const headers = getAdminDatatableDataHeaders(tableElement);
  if (!headers.length) {
    return;
  }

  const matches = headers.flatMap((header, index) => {
    const normalizedHeader = normalizeAdminDatatableHeader(header.textContent);

    return rules
      .filter((rule) => normalizedHeader === rule.headerText)
      .map((rule) => ({ index, className: rule.className }));
  });

  if (!matches.length) {
    return;
  }

  matches.forEach(({ index, className }) => {
    headers[index]?.classList.add(className);

    tableElement.querySelectorAll("tbody tr").forEach((row) => {
      getAdminDatatableDataCells(row)[index]?.classList.add(className);
    });
  });
}

function createAdminDatatable(selector, overrides = {}) {
  const options = getAdminDatatableOptions(overrides);
  // All table controls are supplied by the shared chrome, including legacy tables.
  options.layout = { topStart: null, topEnd: null, bottomStart: null, bottomEnd: null };
  const datatable = new DataTable(selector, options);
  const tableElement = document.querySelector(selector);
  const applyClasses = () => applyAdminDatatableColumnClasses(tableElement);

  applyClasses();

  if (typeof datatable.on === "function") {
    datatable.on("draw", applyClasses);
  }
  window.setTimeout(() => window.TriplanDatatableChrome?.mount(datatable), 0);

  return datatable;
}

function cloneAdminUserPrefValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch (_error) {
    if (Array.isArray(value)) {
      return [...value];
    }

    return { ...value };
  }
}

function getAdminDatatablePrefsScopeKey(datatableOrConfig = null) {
  const rawScope =
    getAdminDatatableDebugKey(datatableOrConfig) ||
    String(datatableOrConfig?.key || "").trim() ||
    String(datatableOrConfig?.tableId || "").trim() ||
    String(datatableOrConfig?.hostSelector || "").trim() ||
    "";

  return rawScope ? sanitizeAdminDomId(rawScope) : "";
}

function resolveAdminDatatablePrefsKey(prefsKey, datatableOrConfig = null) {
  const rawKey = String(prefsKey || "").trim() || null;
  if (!rawKey) {
    return null;
  }

  const scopeKey = getAdminDatatablePrefsScopeKey(datatableOrConfig);
  if (!scopeKey) {
    return rawKey;
  }

  const scopeSuffix = `__${scopeKey}`;
  const scopedKey = rawKey.endsWith(scopeSuffix) ? rawKey : `${rawKey}${scopeSuffix}`;

  if (
    typeof userPrefs === "object" &&
    userPrefs &&
    scopedKey !== rawKey &&
    !(scopedKey in userPrefs) &&
    rawKey in userPrefs
  ) {
    userPrefs[scopedKey] = cloneAdminUserPrefValue(userPrefs[rawKey]);
  }

  return scopedKey;
}

function getAdminDatatableLegacyPrefsBaseKey(prefsKey) {
  const normalizedKey = String(prefsKey || "").trim() || "";
  const scopeIndex = normalizedKey.lastIndexOf("__");
  return scopeIndex === -1 ? normalizedKey : normalizedKey.slice(0, scopeIndex);
}

function getAdminDatatableDerivedPrefsKey(columnPrefsKey, suffix = "") {
  const normalizedKey = String(columnPrefsKey || "").trim() || null;
  if (!normalizedKey) {
    return null;
  }

  const derivedKey = `${normalizedKey}${suffix}`;
  const legacyBaseKey = getAdminDatatableLegacyPrefsBaseKey(normalizedKey);
  const legacyKey =
    legacyBaseKey && legacyBaseKey !== normalizedKey ? `${legacyBaseKey}${suffix}` : null;

  if (
    typeof userPrefs === "object" &&
    userPrefs &&
    legacyKey &&
    !(derivedKey in userPrefs) &&
    legacyKey in userPrefs
  ) {
    userPrefs[derivedKey] = cloneAdminUserPrefValue(userPrefs[legacyKey]);
  }

  return derivedKey;
}

function migratePanelTablePrefsFromScopedVariants(columnPrefsKey) {
  const normalizedKey = String(columnPrefsKey || "").trim() || null;
  if (!normalizedKey || !isPanelTableUserPrefKey(normalizedKey)) {
    return false;
  }

  const scopedPrefix = `${normalizedKey}__`;
  const suffixes = ["", "Order", "Widths", "Sort", "ColFilters", "Pins"];
  let migrated = false;

  suffixes.forEach((suffix) => {
    const targetKey = suffix ? `${normalizedKey}${suffix}` : normalizedKey;
    if (targetKey in userPrefs) {
      return;
    }

    const scopedCandidates = Object.keys(userPrefs).filter((candidateKey) => {
      if (!candidateKey.startsWith(scopedPrefix)) {
        return false;
      }

      if (!suffix) {
        return !/(Order|Widths|Sort|ColFilters|Pins)$/.test(candidateKey);
      }

      return candidateKey.endsWith(suffix);
    });

    if (!scopedCandidates.length) {
      return;
    }

    userPrefs[targetKey] = cloneAdminUserPrefValue(
      userPrefs[scopedCandidates[0]]
    );
    scopedCandidates.forEach((candidateKey) => {
      delete userPrefs[candidateKey];
    });
    migrated = true;
  });

  if (migrated) {
    persistAdminLocalPanelTablePrefs();
    scheduleAdminUserPrefsSync();
  }

  return migrated;
}

function getAdminColumnOrderPrefsKey(columnPrefsKey) {
  return getAdminDatatableDerivedPrefsKey(columnPrefsKey, "Order");
}

function getAdminColumnWidthPrefsKey(columnPrefsKey) {
  return getAdminDatatableDerivedPrefsKey(columnPrefsKey, "Widths");
}

function getAdminColumnFiltersPrefsKey(columnPrefsKey) {
  return getAdminDatatableDerivedPrefsKey(columnPrefsKey, "ColFilters");
}

function getAdminColumnPinPrefsKey(columnPrefsKey) {
  return getAdminDatatableDerivedPrefsKey(columnPrefsKey, "Pins");
}

function getAdminDatatableLegacyEquivalentPrefsKey(prefsKey) {
  const normalizedKey = String(prefsKey || "").trim() || "";
  if (!normalizedKey.includes("__")) {
    return null;
  }

  const match = normalizedKey.match(/^(.*)__[a-z0-9_-]+(Order|Widths|Sort|ColFilters|Pins)?$/i);
  if (!match) {
    return null;
  }

  return `${match[1]}${match[2] || ""}`;
}

function isAdminDatatableCorruptColumnFilterValue(filterValue) {
  return (
    typeof filterValue === "string"
    && filterValue.trim().toLowerCase() === "array"
  );
}

function cloneAdminDatatableColumnFiltersState(filters) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(filters)
      .filter(
        ([, value]) =>
          !isAdminDatatableCorruptColumnFilterValue(value)
          && isAdminDatatableColumnFilterActive(value)
      )
      .map(([key, value]) => [key, cloneAdminUserPrefValue(value)])
  );
}

function restoreAdminDatatableColumnFiltersPrefs(prefsKey) {
  if (!prefsKey) {
    return {};
  }

  const hasStoredFilters = Object.prototype.hasOwnProperty.call(userPrefs, prefsKey);
  const storedFilters = hasStoredFilters ? userPrefs[prefsKey] : null;
  const restoredFilters = cloneAdminDatatableColumnFiltersState(storedFilters);

  if (
    hasStoredFilters
    && JSON.stringify(storedFilters) !== JSON.stringify(restoredFilters)
  ) {
    if (Object.keys(restoredFilters).length) {
      userPrefs[prefsKey] = restoredFilters;
    } else {
      delete userPrefs[prefsKey];
    }
    scheduleAdminUserPrefsSync();
  }

  return restoredFilters;
}

function persistAdminDatatableColumnFiltersPrefs(datatable) {
  const prefsKey = datatable?._triplanColumnFiltersPrefsKey;
  if (!prefsKey) {
    return;
  }

  const nextFilters = cloneAdminDatatableColumnFiltersState(datatable?._triplanColFilters);
  const legacyKey = getAdminDatatableLegacyEquivalentPrefsKey(prefsKey);

  if (Object.keys(nextFilters).length) {
    userPrefs[prefsKey] = nextFilters;
  } else {
    delete userPrefs[prefsKey];
  }

  if (legacyKey && legacyKey !== prefsKey) {
    delete userPrefs[legacyKey];
  }

  updateUserPrefs();
}

function getNormalizedAdminColumnOrder(order, count) {
  const fallback = Array.from({ length: count }, (_, index) => index);
  if (!Array.isArray(order) || order.length !== count) {
    return fallback;
  }

  const normalized = order.map((value) => Number(value));
  const isValid =
    normalized.every((value) => Number.isInteger(value) && value >= 0 && value < count) &&
    new Set(normalized).size === count;

  return isValid ? normalized : fallback;
}

function normalizeAdminDatatableColumnPins(
  pins,
  columnsMeta = [],
  eligibleColumnIds = null
) {
  const columns = Array.isArray(columnsMeta) ? columnsMeta : [];
  const eligibleIds = Array.isArray(eligibleColumnIds)
    ? new Set(eligibleColumnIds.map((value) => String(value || "")).filter(Boolean))
    : null;
  const resolveColumnId = (value) => {
    const candidate = String(value || "").trim();
    if (!candidate) {
      return null;
    }

    const column = columns.find(
      (entry, index) =>
        getAdminDatatableColumnId(entry, index) === candidate ||
        getAdminDatatableColumnKey(entry, index) === candidate ||
        String(Number.isInteger(Number(entry?.originalIndex)) ? Number(entry.originalIndex) : index) ===
          candidate
    );
    if (!column || column.fixedRight === true || column.pinnable === false || isAdminDatatableColumnAlwaysHidden(column)) {
      return null;
    }

    const columnPosition = columns.indexOf(column);
    const columnId = getAdminDatatableColumnId(
      column,
      Number.isInteger(Number(column.originalIndex))
        ? Number(column.originalIndex)
        : columnPosition
    );
    return !eligibleIds || eligibleIds.has(columnId) ? columnId : null;
  };

  const source = pins && typeof pins === "object" && !Array.isArray(pins) ? pins : {};
  const resolveEdge = value => [...new Set((Array.isArray(value) ? value : [value])
    .map(resolveColumnId).filter(Boolean))];
  const left = resolveEdge(source.left);
  return { left, right: resolveEdge(source.right).filter(id => !left.includes(id)) };
}

function getAdminDatatableColumnPinsAfterToggle(pins, columnId, edge) {
  const normalize = value => [...new Set((Array.isArray(value) ? value : [value])
    .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
  const current = { left: normalize(pins?.left), right: normalize(pins?.right) };
  if (!['left', 'right'].includes(edge) || !columnId) return current;
  const opposite = edge === 'left' ? 'right' : 'left';
  const active = current[edge].includes(columnId);
  current[edge] = active ? current[edge].filter(id => id !== columnId) : [...current[edge], columnId];
  current[opposite] = current[opposite].filter(id => id !== columnId);
  return current;
}

function getAdminDatatableColumnOrderWithPins(order, columnsMeta = [], pins = {}) {
  const columns = Array.isArray(columnsMeta) ? columnsMeta : [];
  const normalizedOrder = getNormalizedAdminColumnOrder(order, columns.length);
  const normalizedPins = normalizeAdminDatatableColumnPins(pins, columns);
  const findOriginalIndex = (columnId) => {
    if (!columnId) {
      return null;
    }
    const columnPosition = columns.findIndex(
      (entry, index) => getAdminDatatableColumnId(entry, index) === columnId
    );
    if (columnPosition === -1) {
      return null;
    }
    const originalIndex = Number(columns[columnPosition]?.originalIndex);
    return Number.isInteger(originalIndex) ? originalIndex : columnPosition;
  };
  const leftIndices = normalizedPins.left.map(findOriginalIndex).filter(index => index !== null);
  const rightIndices = normalizedPins.right.map(findOriginalIndex).filter(index => index !== null);
  const fixedRightIndices = columns.filter(column => column.fixedRight === true)
    .map(column => findOriginalIndex(getAdminDatatableColumnId(column, columns.indexOf(column))));
  const middleOrder = normalizedOrder.filter(
    (originalIndex) => !leftIndices.includes(originalIndex) && !rightIndices.includes(originalIndex) && !fixedRightIndices.includes(originalIndex)
  );

  return [
    ...normalizedOrder.filter(index => leftIndices.includes(index)),
    ...middleOrder,
    ...normalizedOrder.filter(index => rightIndices.includes(index)),
    ...fixedRightIndices,
  ];
}

function getLockedAdminColumnOrder(order, lockedIndices, count) {
  const normalized = getNormalizedAdminColumnOrder(order, count);
  const lockedSet = new Set(
    (Array.isArray(lockedIndices) ? lockedIndices : [])
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value >= 0 && value < count)
  );

  if (!lockedSet.size) {
    return normalized;
  }

  const nextOrder = Array(count).fill(null);
  lockedSet.forEach((value) => {
    nextOrder[value] = value;
  });

  const orderedUnlocked = normalized.filter((value) => !lockedSet.has(value));
  const missingUnlocked = Array.from({ length: count }, (_, index) => index).filter(
    (value) => !lockedSet.has(value) && !orderedUnlocked.includes(value)
  );
  const unlockedOrder = [...orderedUnlocked, ...missingUnlocked];

  let unlockedCursor = 0;
  nextOrder.forEach((value, index) => {
    if (value !== null) {
      return;
    }

    nextOrder[index] = unlockedOrder[unlockedCursor] ?? index;
    unlockedCursor += 1;
  });

  return nextOrder;
}

function getAdminDatatableLockedColumnIndexes(tableElement, totalColumns = 0) {
  if (!tableElement) {
    return [];
  }

  annotateAdminDatatableCells(tableElement);
  return Array.from(
    new Set(
      getAdminDatatableDataHeaders(tableElement)
        // Pinning temporarily removes the drag handle, but it must not turn
        // the column into an original-index lock while switching/unpinning.
        .filter(
          (header) =>
            !getAdminDatatableColumnBooleanFlag(header, "reorderable", true)
        )
        .map((header) => Number(header.dataset.columnIndex))
        .filter(
          (value) =>
            Number.isInteger(value) &&
            value >= 0 &&
            (!totalColumns || value < totalColumns)
        )
    )
  );
}

function syncAdminDatatableFillColumn(tableElement) {
  if (!tableElement) {
    return;
  }

  annotateAdminDatatableCells(tableElement);
  annotateAdminDatatableColGroup(tableElement);

  tableElement
    .querySelectorAll("[data-fill-column]")
    .forEach((cell) => cell.removeAttribute("data-fill-column"));

  const visibleHeaders = getAdminDatatableDataHeaders(tableElement).filter(
    (header) =>
      isAdminDatatableCellVisible(header) &&
      !["left", "right"].includes(String(header.dataset.columnPin || ""))
  );
  const lastVisibleHeader = visibleHeaders[visibleHeaders.length - 1] || null;
  if (!lastVisibleHeader) {
    return;
  }

  const lastColumnIndex = String(lastVisibleHeader.dataset.columnIndex || "");
  if (!lastColumnIndex) {
    return;
  }

  lastVisibleHeader.dataset.fillColumn = "true";
  tableElement
    .querySelectorAll(`tbody td[data-column-index="${lastColumnIndex}"]`)
    .forEach((cell) => {
      cell.dataset.fillColumn = "true";
    });
  tableElement
    .querySelectorAll(`colgroup col[data-column-index="${lastColumnIndex}"]`)
    .forEach((col) => {
      col.dataset.fillColumn = "true";
    });
}

function syncPanelTableDetailRowColspans(tableElement) {
  if (!tableElement) {
    return;
  }

  const visibleColumnCount = Math.max(
    1,
    getAdminDatatableDataHeaders(tableElement).filter((header) =>
      isAdminDatatableCellVisible(header)
    ).length
  );

  tableElement
    .querySelectorAll("tbody tr[data-panel-row-detail] > td[colspan], tbody tr[data-panel-row-detail] > th[colspan]")
    .forEach((cell) => {
      cell.colSpan = visibleColumnCount;
    });
}

function syncAdminDatatableTableLayoutState(tableElement) {
  syncAdminDatatableFillColumn(tableElement);
  syncPanelTableDetailRowColspans(tableElement);
}

function getAdminDatatableColumnsMeta(datatable) {
  return Array.isArray(datatable?._triplanColumnsMeta) ? datatable._triplanColumnsMeta : [];
}

function getAdminDatatableColumnMeta(
  datatable,
  columnId = "",
  columnKey = "",
  originalIndex = -1
) {
  return (
    getAdminDatatableColumnsMeta(datatable).find(
      (column) =>
        column.columnId === columnId ||
        column.columnKey === columnKey ||
        (Number.isInteger(originalIndex) && column.originalIndex === originalIndex)
    ) || null
  );
}

function getAdminDatatableCurrentOrder(datatable) {
  const columnsMeta = getAdminDatatableColumnsMeta(datatable);

  const headers = getAdminDatatableDataHeaders(datatable?._triplanTableElement);
  if (headers.length === columnsMeta.length) {
    const domOrder = headers.map((header, index) => {
      const headerIndex = Number(header.dataset.columnIndex);
      return Number.isInteger(headerIndex) ? headerIndex : index;
    });
    return getNormalizedAdminColumnOrder(domOrder, columnsMeta.length);
  }

  // The shared tables use a DOM-based reorder. Native ColReorder is disabled,
  // so its extension API can only report an untouched initial order here.
  return getNormalizedAdminColumnOrder(
    userPrefs?.[datatable?._triplanColumnOrderPrefsKey],
    columnsMeta.length
  );
}

function getAdminDatatableOrderedColumns(datatable) {
  const columnsMeta = getAdminDatatableColumnsMeta(datatable);
  const order = getAdminDatatableCurrentOrder(datatable);
  return order
    .map((originalIndex) => columnsMeta.find((column) => column.originalIndex === originalIndex))
    .filter(Boolean);
}

function getAdminDatatableSelectableColumns(datatable) {
  return getAdminDatatableOrderedColumns(datatable).filter(
    (column) =>
      !isAdminDatatableColumnAlwaysHidden(column) &&
      isAdminDatatableColumnToggleable(column)
  );
}

function getAdminDatatableDesiredVisiblePrefs(datatable) {
  const columnsMeta = getAdminDatatableColumnsMeta(datatable);
  const prefsKey = datatable?._triplanColumnPrefsKey;

  if (!prefsKey) {
    return "all";
  }

  const normalizedPrefs = normalizeAdminVisibleColumnPrefs(userPrefs[prefsKey], columnsMeta);
  userPrefs[prefsKey] = normalizedPrefs;
  return normalizedPrefs;
}

function getAdminDatatableDesiredVisibilitySnapshot(datatable) {
  const columnsMeta = getAdminDatatableColumnsMeta(datatable);
  const visiblePrefs = getAdminDatatableDesiredVisiblePrefs(datatable);

  return columnsMeta.map((column) => ({
    columnId: column.columnId,
    columnKey: column.columnKey,
    originalIndex: column.originalIndex,
    hiddenByDefault: Boolean(column.hiddenByDefault),
    toggleable: isAdminDatatableColumnToggleable(column),
    shouldBeVisible:
      !column.hiddenByDefault &&
      !isAdminDatatableColumnAlwaysHidden(column) &&
      (!isAdminDatatableColumnToggleable(column) ||
        visiblePrefs === "all" ||
        visiblePrefs.includes(column.columnId)),
  }));
}

function getAdminDatatableColumnPinPrefsKey(datatable) {
  if (!datatable) {
    return null;
  }

  if (!datatable._triplanColumnPinPrefsKey) {
    datatable._triplanColumnPinPrefsKey = getAdminColumnPinPrefsKey(
      datatable._triplanColumnPrefsKey
    );
  }

  return datatable._triplanColumnPinPrefsKey || null;
}

function getAdminDatatableEligiblePinColumnIds(datatable) {
  return getAdminDatatableDesiredVisibilitySnapshot(datatable)
    .filter((column) => column.shouldBeVisible)
    .map((column) => column.columnId)
    .filter(Boolean);
}

function getAdminDatatableColumnPins(datatable) {
  const prefsKey = getAdminDatatableColumnPinPrefsKey(datatable);
  if (!prefsKey) {
    return { left: [], right: [] };
  }

  const normalizedPins = normalizeAdminDatatableColumnPins(
    userPrefs[prefsKey],
    getAdminDatatableColumnsMeta(datatable),
    getAdminDatatableEligiblePinColumnIds(datatable)
  );
  userPrefs[prefsKey] = normalizedPins;
  return normalizedPins;
}

function getAdminDatatableColumnPinSide(datatable, columnMeta) {
  if (columnMeta?.fixedRight === true) return "right";
  const columnId = columnMeta
    ? getAdminDatatableColumnId(columnMeta, columnMeta.originalIndex || 0)
    : "";
  const pins = getAdminDatatableColumnPins(datatable);
  if (columnId && pins.left.includes(columnId)) {
    return "left";
  }
  if (columnId && pins.right.includes(columnId)) {
    return "right";
  }
  return null;
}

function clearAdminDatatableColumnPinsForColumn(
  datatable,
  columnMeta,
  { persist = false, refresh = false } = {}
) {
  const prefsKey = getAdminDatatableColumnPinPrefsKey(datatable);
  if (!prefsKey || !columnMeta) {
    return false;
  }

  const columnId = getAdminDatatableColumnId(
    columnMeta,
    columnMeta.originalIndex || 0
  );
  const currentPins = getAdminDatatableColumnPins(datatable);
  const nextPins = {
    left: currentPins.left.filter(id => id !== columnId),
    right: currentPins.right.filter(id => id !== columnId),
  };
  const changed =
    JSON.stringify(nextPins) !== JSON.stringify(currentPins);
  if (!changed) {
    return false;
  }

  userPrefs[prefsKey] = nextPins;
  if (persist) {
    updateUserPrefs();
  }
  if (refresh) {
    refreshAdminDatatableInteractions(datatable);
    queueAdminDatatableAdjust(datatable);
  }
  return true;
}

function syncAdminDatatableColumnPinMenuState(datatable, root = document) {
  if (!datatable || !root?.querySelectorAll) {
    return;
  }

  const pins = getAdminDatatableColumnPins(datatable);
  root.querySelectorAll(".col-menu-pin-item").forEach((button) => {
    if (button._triplanDatatable !== datatable) {
      return;
    }

    const edge = button.dataset.columnPinEdge;
    const columnId = button.dataset.columnId;
    const active = Boolean(edge && columnId && pins[edge]?.includes(columnId));
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    button.innerHTML =
      '<i class="fas fa-thumbtack col-menu-item__icon" aria-hidden="true"></i>' +
      `<span>${active ? (edge === "right" ? CrmNextI18n.t("Ne plus fixer à droite") : CrmNextI18n.t("Ne plus fixer à gauche")) : (edge === "right" ? CrmNextI18n.t("À droite") : CrmNextI18n.t("À gauche"))}</span>`;
  });
}

function applyAdminDatatableColumnPins(datatable, tableElement) {
  if (!datatable || !tableElement) {
    return;
  }

  annotateAdminDatatableCells(tableElement);
  tableElement.classList.add("admin-column-interactions-table");
  tableElement
    .querySelectorAll("[data-column-pin]")
    .forEach((cell) => {
      cell.removeAttribute("data-column-pin");
      cell.removeAttribute("data-column-pin-boundary");
      cell.style.removeProperty("--crm-dt-pinned-right-offset");
      cell.style.removeProperty("--crm-dt-pinned-left-offset");
    });
  tableElement
    .querySelectorAll(".admin-datatable-pinned-column")
    .forEach((cell) => cell.classList.remove("admin-datatable-pinned-column"));

  const utilityHeader = tableElement.querySelector("thead th[data-select-col]");
  const computedUtilityWidth = Number.parseFloat(
    window.getComputedStyle?.(tableElement)?.getPropertyValue("--crm-dt-select-col-width") || ""
  );
  const utilityOffset = utilityHeader
    ? Math.max(
        0,
        Math.round(
          utilityHeader.getBoundingClientRect?.().width ||
            utilityHeader.offsetWidth ||
            computedUtilityWidth ||
            36
        )
      )
    : 0;
  tableElement.style.setProperty(
    "--crm-dt-pinned-left-offset",
    `${utilityOffset}px`
  );

  const pins = getAdminDatatableColumnPins(datatable);
  const fixedRight = getAdminDatatableColumnsMeta(datatable)
    .filter(column => column.fixedRight === true)
    .map(column => column.columnId);
  let rightOffset = 0, leftOffset = utilityOffset;
  const visibleIds = getAdminDatatableDataHeaders(tableElement)
    .filter(isAdminDatatableCellVisible).map(header => header.dataset.columnId);
  const pinnedColumns = [
    ...visibleIds.filter(id => fixedRight.includes(id) || pins.right.includes(id)).reverse()
      .map(columnId => ({ edge: "right", columnId })),
    ...visibleIds.filter(id => pins.left.includes(id)).map(columnId => ({ edge: "left", columnId })),
  ];
  const scrollWidth = getAdminDatatableScrollCell(tableElement)?.clientWidth || 0;
  const widthOf = id => {
    const header = getAdminDatatableDataHeaders(tableElement).find(cell => cell.dataset.columnId === id);
    // A previously unpinned fill column can stretch across the viewport. Use its
    // configured width when deciding whether saved pins fit after a resize.
    return Number.parseFloat(header?.style.minWidth) || header?.getBoundingClientRect().width || 0;
  };
  const totalPinnedWidth = pinnedColumns.reduce((sum, pin) => sum + widthOf(pin.columnId), utilityOffset);
  const overflow = scrollWidth > 0 && totalPinnedWidth > scrollWidth - 48;
  const activePins = pinnedColumns.filter(pin => !overflow || fixedRight.includes(pin.columnId));
  // Right pins are visited from the outer edge inward; left pins in DOM order.
  // Only the innermost column of each section gets the frozen-pane divider.
  const boundaries = {};
  const cellsByColumn = new Map();
  activePins.forEach(({ edge, columnId }) => { boundaries[edge] = columnId; });
  activePins.forEach(({ edge, columnId }) => {
    if (!columnId) {
      return;
    }

    const cells = [];
    tableElement.querySelectorAll("thead th, tbody td").forEach((cell) => {
      if (
        cell.closest("tr[data-panel-row-detail]") ||
        Number(cell.colSpan || 1) > 1 ||
        cell.hasAttribute("data-select-col") ||
        cell.dataset.columnId !== columnId ||
        !isAdminDatatableCellVisible(cell)
      ) {
        return;
      }

      cell.dataset.columnPin = edge;
      if (boundaries[edge] === columnId) cell.dataset.columnPinBoundary = edge;
      cell.classList.add("admin-datatable-pinned-column");
      cells.push(cell);
    });
    cellsByColumn.set(columnId, cells);
  });
  // Remove the old fill marker before measuring cumulative pinned widths.
  syncAdminDatatableFillColumn(tableElement);
  activePins.forEach(({ edge, columnId }) => {
    cellsByColumn.get(columnId)?.forEach(cell => {
      cell.style.setProperty(`--crm-dt-pinned-${edge}-offset`, `${edge === 'left' ? leftOffset : rightOffset}px`);
    });
    const header = getAdminDatatableDataHeaders(tableElement).find(cell => cell.dataset.columnId === columnId);
    const width = header?.getBoundingClientRect().width || header?.offsetWidth || 0;
    if (edge === 'left') leftOffset += width;
    else rightOffset += width;
  });

  tableElement.classList.toggle(
    "admin-datatable-has-pinned-left",
    activePins.some(pin => pin.edge === "left")
  );
  tableElement.classList.toggle(
    "admin-datatable-has-pinned-right",
    activePins.some(pin => pin.edge === "right")
  );
  syncAdminDatatableColumnPinMenuState(datatable);
}

function setAdminDatatableColumnPin(datatable, columnMeta, edge) {
  const prefsKey = getAdminDatatableColumnPinPrefsKey(datatable);
  if (!prefsKey || !columnMeta || columnMeta.fixedRight === true || columnMeta.pinnable === false || !["left", "right"].includes(edge)) {
    return false;
  }

  const columnId = getAdminDatatableColumnId(
    columnMeta,
    columnMeta.originalIndex || 0
  );
  const currentPins = getAdminDatatableColumnPins(datatable);
  const nextPins = normalizeAdminDatatableColumnPins(
    getAdminDatatableColumnPinsAfterToggle(currentPins, columnId, edge),
    getAdminDatatableColumnsMeta(datatable),
    getAdminDatatableEligiblePinColumnIds(datatable)
  );
  if (
    JSON.stringify(nextPins) === JSON.stringify(currentPins)
  ) {
    return false;
  }

  userPrefs[prefsKey] = nextPins;
  const currentOrder = getAdminDatatableCurrentOrder(datatable);
  const nextOrder = getAdminDatatableColumnOrderWithPins(
    currentOrder,
    getAdminDatatableColumnsMeta(datatable),
    nextPins
  );
  if (datatable._triplanColumnOrderPrefsKey) {
    userPrefs[datatable._triplanColumnOrderPrefsKey] = nextOrder;
    applyAdminDatatableColumnOrder(
      datatable._triplanTableElement,
      datatable._triplanColumnOrderPrefsKey,
      getAdminDatatableColumnsMeta(datatable).length
    );
  }

  applyAdminDatatableColumnPins(datatable, datatable._triplanTableElement);
  updateUserPrefs();
  refreshAdminDatatableInteractions(datatable);
  queueAdminDatatableAdjust(datatable);

  logAdminDatatableDebug("column-pin-toggled", {
    key: getAdminDatatableDebugKey(datatable),
    columnId,
    requestedEdge: edge,
    pins: nextPins,
  });
  return true;
}

function enforceAdminDatatableColumnVisibility(datatable, { logEvent = false } = {}) {
  if (!datatable) {
    return [];
  }

  const visibilitySnapshot = getAdminDatatableDesiredVisibilitySnapshot(datatable).map((entry) => {
    const columnMeta = getAdminDatatableColumnMeta(
      datatable,
      entry.columnId,
      entry.columnKey,
      entry.originalIndex
    );
    const apiVisible = columnMeta ? isAdminDatatableColumnVisible(datatable, columnMeta) : true;
    return {
      ...entry,
      apiVisible,
      plainTableMatchesDesired: datatable._triplanPlainTable
        ? doesPlainTableColumnMatchVisibility(
            datatable._triplanTableElement,
            entry.originalIndex,
            entry.shouldBeVisible
          )
        : true,
    };
  });

  const driftedColumns = visibilitySnapshot.filter(
    (entry) =>
      entry.shouldBeVisible !== entry.apiVisible ||
      entry.plainTableMatchesDesired === false
  );

  if (driftedColumns.length) {
    datatable._triplanEnforcingVisibility = true;
    try {
      driftedColumns.forEach((entry) => {
        const columnMeta = getAdminDatatableColumnMeta(
          datatable,
          entry.columnId,
          entry.columnKey,
          entry.originalIndex
        );
        if (!columnMeta) {
          return;
        }
        setAdminDatatableColumnVisible(datatable, columnMeta, entry.shouldBeVisible);
      });
    } finally {
      datatable._triplanEnforcingVisibility = false;
    }
  }

  if (logEvent || driftedColumns.length) {
    logAdminDatatableDebug("column-visibility-enforced", {
      key: getAdminDatatableDebugKey(datatable),
      driftedColumnCount: driftedColumns.length,
      visibilitySnapshot,
    });
  }

  return driftedColumns;
}

function normalizeAdminVisibleColumnPrefs(prefsValue, columnsMeta) {
  if (prefsValue === "all") {
    return "all";
  }

  if (!Array.isArray(prefsValue)) {
    return "all";
  }

  const resolvedKeys = prefsValue
    .map((value) => {
      if (typeof value === "string") {
        return (
          columnsMeta.find(
            (column) => column.columnId === value || column.columnKey === value
          )?.columnId || null
        );
      }

      const numericValue = Number(value);
      if (Number.isInteger(numericValue)) {
        return (
          columnsMeta.find((column) => column.originalIndex === numericValue)?.columnId || null
        );
      }

      return null;
    })
    .filter(Boolean);

  // If no keys resolved (stale prefs from a schema change), show all columns
  if (resolvedKeys.length === 0) {
    return "all";
  }

  return Array.from(new Set(resolvedKeys));
}

function getPlainTableHeaderByOriginalIndex(tableElement, originalIndex) {
  return (
    getAdminDatatableDataHeaders(tableElement).find(
      (header) => Number(header.dataset.columnIndex) === Number(originalIndex)
    ) || null
  );
}

function getPlainTableColumnElements(tableElement, originalIndex) {
  if (!tableElement) {
    return [];
  }

  annotateAdminDatatableCells(tableElement);
  annotateAdminDatatableColGroup(tableElement);

  const normalizedIndex = Number(originalIndex);
  const header = getPlainTableHeaderByOriginalIndex(tableElement, normalizedIndex);
  const bodyCells = Array.from(
    tableElement.querySelectorAll(
      `tbody td[data-column-index="${normalizedIndex}"], tbody th[data-column-index="${normalizedIndex}"]`
    )
  );
  const col = Array.from(tableElement.querySelectorAll("colgroup col")).find(
    (candidate) =>
      Number(candidate.dataset.columnIndex || -1) === normalizedIndex
  );

  return [header, ...bodyCells, col].filter(
    (cell) => cell instanceof HTMLElement
  );
}

function isPlainTableColumnElementVisible(cell) {
  if (!(cell instanceof HTMLElement)) {
    return true;
  }

  return !cell.hidden && cell.style.display !== "none";
}

function doesPlainTableColumnMatchVisibility(tableElement, originalIndex, visible) {
  const elements = getPlainTableColumnElements(tableElement, originalIndex);
  if (!elements.length) {
    return true;
  }

  return elements.every((cell) => isPlainTableColumnElementVisible(cell) === visible);
}

function setPlainTableColumnVisible(tableElement, originalIndex, visible) {
  if (!tableElement) {
    return;
  }

  getPlainTableColumnElements(tableElement, originalIndex).forEach((cell) => {
    if (!(cell instanceof HTMLElement)) {
      return;
    }

    cell.hidden = !visible;
    cell.style.display = visible ? "" : "none";
  });

  syncAdminDatatableTableLayoutState(tableElement);
}

function isPlainTableColumnVisible(tableElement, originalIndex) {
  const header = getPlainTableHeaderByOriginalIndex(tableElement, originalIndex);
  if (!(header instanceof HTMLElement)) {
    return true;
  }

  return isPlainTableColumnElementVisible(header);
}

function isAdminDatatableColumnVisible(datatable, columnMeta) {
  if (!datatable || !columnMeta) {
    return false;
  }

  if (datatable._triplanPlainTable) {
    return isPlainTableColumnVisible(
      datatable._triplanTableElement,
      columnMeta.originalIndex
    );
  }

  try {
    if (columnMeta.name) {
      return Boolean(datatable.column(`${columnMeta.name}:name`).visible());
    }
    return Boolean(datatable.column(columnMeta.originalIndex).visible());
  } catch (_error) {
    return true;
  }
}

function setAdminDatatableColumnVisible(datatable, columnMeta, visible) {
  if (!datatable || !columnMeta) {
    return;
  }

  if (datatable._triplanPlainTable) {
    setPlainTableColumnVisible(
      datatable._triplanTableElement,
      columnMeta.originalIndex,
      visible
    );
    return;
  }

  if (columnMeta.name) {
    datatable.column(`${columnMeta.name}:name`).visible(visible, false);
    return;
  }

  datatable.column(columnMeta.originalIndex).visible(visible, false);
}

function withAdminDatatableVisibilityRefreshSuppressed(datatable, callback) {
  if (typeof callback !== "function") {
    return undefined;
  }

  if (!datatable) {
    return callback();
  }

  datatable._triplanSuppressVisibilityRefreshCount =
    Number(datatable._triplanSuppressVisibilityRefreshCount || 0) + 1;

  try {
    return callback();
  } finally {
    datatable._triplanSuppressVisibilityRefreshCount = Math.max(
      0,
      Number(datatable._triplanSuppressVisibilityRefreshCount || 0) - 1
    );
  }
}

function shouldSkipAdminDatatableVisibilityRefresh(datatable) {
  return Boolean(datatable?._triplanEnforcingVisibility) ||
    Number(datatable?._triplanSuppressVisibilityRefreshCount || 0) > 0;
}

function getAdminDatatableSelectedVisibleColumnIds(datatable, container = document) {
  const selectableColumnIds = getAdminDatatableSelectableColumns(datatable)
    .map((column) => column.columnId)
    .filter(Boolean);

  if (!selectableColumnIds.length) {
    return [];
  }

  const inputs = Array.from(container.querySelectorAll(".column-dropdown input[data-column-id]"));
  if (inputs.length) {
    const checkedIds = new Set(
      inputs
        .filter((input) => input.checked)
        .map((input) => input.dataset.columnId)
        .filter(Boolean)
    );

    return selectableColumnIds.filter((columnId) => checkedIds.has(columnId));
  }

  const visiblePrefs = getAdminDatatableDesiredVisiblePrefs(datatable);
  return selectableColumnIds.filter(
    (columnId) => visiblePrefs === "all" || visiblePrefs.includes(columnId)
  );
}

function persistAdminDatatableVisibleColumns(
  datatable,
  prefsKey,
  container = document,
  visibleKeysOverride = null
) {
  if (!prefsKey) {
    return;
  }

  const selectableColumnIds = getAdminDatatableSelectableColumns(datatable)
    .map((column) => column.columnId)
    .filter(Boolean);

  if (!selectableColumnIds.length) {
    return;
  }

  const visibleKeysSource = Array.isArray(visibleKeysOverride)
    ? visibleKeysOverride
    : getAdminDatatableSelectedVisibleColumnIds(datatable, container);
  const visibleKeysSet = new Set(visibleKeysSource.filter(Boolean));
  const visibleKeys = selectableColumnIds.filter((columnId) => visibleKeysSet.has(columnId));

  const hasDefaultHiddenColumns = getAdminDatatableColumnsMeta(datatable).some(
    (column) => column.hiddenByDefault
  );

  userPrefs[prefsKey] =
    visibleKeys.length === selectableColumnIds.length && !hasDefaultHiddenColumns
      ? "all"
      : visibleKeys;
  updateUserPrefs();
}

function persistAdminDatatableColumnVisibility(
  datatable,
  columnMeta,
  visible,
  container = document
) {
  if (!datatable || !columnMeta || !datatable._triplanColumnPrefsKey) {
    return;
  }

  if (!isAdminDatatableColumnToggleable(columnMeta)) {
    return;
  }

  if (!visible) {
    clearAdminDatatableColumnPinsForColumn(datatable, columnMeta);
  }

  const nextVisibleColumnIds = new Set(
    getAdminDatatableSelectedVisibleColumnIds(datatable, container)
  );

  if (visible) {
    nextVisibleColumnIds.add(columnMeta.columnId);
  } else {
    nextVisibleColumnIds.delete(columnMeta.columnId);
  }

  persistAdminDatatableVisibleColumns(
    datatable,
    datatable._triplanColumnPrefsKey,
    container,
    Array.from(nextVisibleColumnIds)
  );
}

function getAdminDatatableFilterSummaryDisplay(datatable) {
  return datatable?._triplanContainer?.querySelector?.(".filter-display") || null;
}

function updateAdminDatatableColumnFilterSummary(datatable) {
  // The toolbar, column menus and badges all reflect the same applied state.
  datatable?._triplanTableElement?.querySelectorAll("thead th[data-column-key]")
    .forEach((header) => header.classList.toggle("col-filter-active",
      isAdminDatatableColumnFilterActive(datatable._triplanColFilters?.[header.dataset.columnKey])));
  window.TriplanDatatableChrome?.sync(datatable);
  const display = getAdminDatatableFilterSummaryDisplay(datatable);
  if (!display) {
    return;
  }

  const separator = ` • ${CrmNextI18n.t("Colonnes")}: `;
  const currentText = (display.textContent || "").trim() || CrmNextI18n.t("Tous");
  const baseSummary = currentText.includes(separator)
    ? currentText.split(separator)[0].trim()
    : currentText;

  const activeFilters = Object.entries(datatable?._triplanColFilters || {}).filter(
    ([, value]) => isAdminDatatableColumnFilterActive(value)
  );

  if (!activeFilters.length) {
    display.textContent = baseSummary || CrmNextI18n.t("Tous");
    return;
  }

  const filtersLabel = activeFilters
    .map(([columnKey, value]) => {
      const columnMeta = getAdminDatatableColumnsMeta(datatable).find(
        (column) => column.columnKey === columnKey || column.name === columnKey
      );
      return `${getAdminDatatableColumnTitle(columnMeta) || columnKey}: ${getAdminDatatableColumnFilterSummaryText(
        value,
        columnMeta
      )}`;
    })
    .join(" | ");

  display.textContent = `${baseSummary || CrmNextI18n.t("Tous")}${separator}${filtersLabel}`;
}

function renderAdminDatatableColumnDropdown(datatable, container = document) {
  if (window.TriplanMobileLeads?.isMobileTable(datatable)) {
    window.TriplanDatatableChrome?.mount(datatable);
    return;
  }
  if (!datatable) {
    return;
  }

  const dropdown = container.querySelector(".column-dropdown");
  if (!dropdown) {
    logAdminDatatableDebug("column-dropdown-container-missing", {
      key: getAdminDatatableDebugKey(datatable),
    }, "warn");
    return;
  }

  const orderedColumns = getAdminDatatableSelectableColumns(datatable);

  renderColumnDropdown(
    orderedColumns.map((column) => ({
      ...column,
      checked: isAdminDatatableColumnVisible(datatable, column),
    })),
    dropdown
  );

  dropdown.querySelectorAll("input[data-column-id]").forEach((input) => {
    input.addEventListener("change", () => {
      const columnMeta = getAdminDatatableColumnMeta(
        datatable,
        input.dataset.columnId,
        input.dataset.columnKey,
        Number.NaN
      );
      if (!columnMeta) {
        logAdminDatatableDebug("column-visibility-meta-missing", {
          key: getAdminDatatableDebugKey(datatable),
          columnId: input.dataset.columnId || "",
          columnKey: input.dataset.columnKey || "",
        }, "warn");
        return;
      }

      persistAdminDatatableColumnVisibility(datatable, columnMeta, input.checked, container);
      withAdminDatatableVisibilityRefreshSuppressed(datatable, () => {
        setAdminDatatableColumnVisible(datatable, columnMeta, input.checked);
      });
      queueAdminDatatableAdjust(datatable);
      scheduleAdminDatatableInteractionRefresh(datatable);

      logAdminDatatableDebug("column-visibility-toggled", {
        key: getAdminDatatableDebugKey(datatable),
        columnId: columnMeta.columnId,
        columnKey: columnMeta.columnKey,
        visible: input.checked,
      });
    });
  });

  decorateAdminDatatableColumnSettings(datatable, dropdown, orderedColumns);
  window.TriplanDatatableChrome?.mount(datatable, dropdown);

  logAdminDatatableDebug("column-dropdown-synced", {
    key: getAdminDatatableDebugKey(datatable),
    columnCount: orderedColumns.length,
  });
}

function decorateAdminDatatableColumnSettings(datatable, dropdown, columns) {
  const list = dropdown.querySelector('ul');
  const sections = { left: CrmNextI18n.t('Fixées à gauche'), middle: CrmNextI18n.t('Colonnes centrales'), right: CrmNextI18n.t('Fixées à droite') };
  const sectionOf = column => getAdminDatatableColumnPinSide(datatable, column) || 'middle';
  const restoreFocus = (id, selector, scrollTop) => {
    const input = Array.from(list.querySelectorAll('input[data-column-id]')).find(node => node.dataset.columnId === id);
    (input?.closest('li').querySelector(selector) || input)?.focus({ preventScroll: true });
    list.scrollTop = scrollTop;
  };
  let previousSection;
  list.querySelectorAll('input[data-column-id]').forEach(input => {
    const column = columns.find(candidate => candidate.columnId === input.dataset.columnId);
    if (!column) return;
    const section = sectionOf(column), row = input.closest('li');
    row.classList.add('crm-column-settings-row');
    row.dataset.columnSection = section;
    row.dataset.columnIndex = column.originalIndex;
    if (section !== previousSection) {
      const heading = document.createElement('li');
      heading.className = 'crm-column-dropdown__group crm-column-settings-section';
      heading.textContent = sections[section];
      row.before(heading); previousSection = section;
    }
    if (isAdminDatatableColumnReorderable(column)) {
      const handle = document.createElement('button');
      handle.type = 'button'; handle.className = 'crm-table-icon crm-column-settings-drag';
      handle.title = CrmNextI18n.t('Glisser dans cette section · flèches haut/bas au clavier');
      handle.setAttribute('aria-label', CrmNextI18n.t('Réorganiser {column} dans {section}', {column: getAdminDatatableColumnTitle(column), section: sections[section].toLowerCase()}));
      handle.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
      handle.innerHTML = '<i class="fa-solid fa-grip-vertical" aria-hidden="true"></i>';
      handle.disabled = datatable._triplanBulkCommunicationRunning === true;
      row.prepend(handle);
      const commit = (target, side) => {
        const scrollTop = list.scrollTop;
        if (moveAdminDatatableColumn(datatable, column.originalIndex, Number(target.dataset.columnIndex), side)) {
          restoreFocus(column.columnId, '.crm-column-settings-drag', scrollTop);
          showAdminInlineNotice(datatable._triplanContainer, CrmNextI18n.t('Colonne {column} déplacée', {column: getAdminDatatableColumnTitle(column)}));
        }
      };
      handle.addEventListener('keydown', event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const rows = Array.from(list.querySelectorAll('.crm-column-settings-row')).filter(item => !item.hidden && item.dataset.columnSection === section && item.querySelector('.crm-column-settings-drag'));
        const step = event.key === 'ArrowUp' ? -1 : 1, target = rows[rows.indexOf(row) + step];
        if (target) commit(target, step < 0 ? 'before' : 'after');
      });
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0 || event.isPrimary === false || datatable._triplanBulkCommunicationRunning) return;
        event.preventDefault(); event.stopPropagation(); handle.focus({ preventScroll: true });
        cancelAdminDatatableActiveInteraction(datatable);
        const pointerId = event.pointerId, startY = event.clientY, events = new AbortController();
        let target = null, side = 'before', dragging = false, frame, pointerY = startY, pointerX = event.clientX;
        const clearTarget = () => list.querySelectorAll('.is-drop-before, .is-drop-after').forEach(item => item.classList.remove('is-drop-before', 'is-drop-after'));
        const cancel = () => finish(false);
        const finish = save => {
          events.abort(); cancelAnimationFrame(frame); clearTarget(); row.classList.remove('is-dragging');
          handle.removeAttribute('aria-grabbed'); clearAdminDatatableActiveInteraction(datatable, cancel);
          try { if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId); } catch (_) { /* Optional capture. */ }
          if (save && dragging && target) commit(target, side);
        };
        const track = () => {
          if (!row.isConnected) { cancel(); return; }
          const bounds = list.getBoundingClientRect();
          if (pointerY < bounds.top + 32) list.scrollTop -= 6;
          else if (pointerY > bounds.bottom - 32) list.scrollTop += 6;
          clearTarget();
          const candidate = document.elementFromPoint(pointerX, pointerY)?.closest('.crm-column-settings-row');
          target = candidate && list.contains(candidate) && candidate !== row && candidate.dataset.columnSection === section && candidate.querySelector('.crm-column-settings-drag') ? candidate : null;
          if (target) {
            const rect = target.getBoundingClientRect(); side = pointerY < rect.top + rect.height / 2 ? 'before' : 'after';
            target.classList.add(`is-drop-${side}`);
          }
          frame = requestAnimationFrame(track);
        };
        registerAdminDatatableActiveInteraction(datatable, cancel);
        document.addEventListener('pointermove', move => {
          if (move.pointerId !== pointerId) return;
          pointerX = move.clientX; pointerY = move.clientY;
          if (!dragging && Math.abs(pointerY - startY) >= ADMIN_DATATABLE_REORDER_DRAG_THRESHOLD) {
            dragging = true; row.classList.add('is-dragging'); handle.setAttribute('aria-grabbed', 'true'); track();
          }
          if (dragging && move.cancelable) move.preventDefault();
        }, { signal: events.signal, passive: false });
        document.addEventListener('pointerup', up => { if (up.pointerId === pointerId) finish(true); }, { signal: events.signal });
        document.addEventListener('pointercancel', cancel, { signal: events.signal });
        document.addEventListener('keydown', key => { if (key.key === 'Escape') { key.preventDefault(); key.stopPropagation(); cancel(); } }, { signal: events.signal, capture: true });
        window.addEventListener('blur', cancel, { signal: events.signal });
        window.addEventListener('pagehide', cancel, { signal: events.signal });
        handle.addEventListener('lostpointercapture', cancel, { signal: events.signal });
        try { handle.setPointerCapture(pointerId); } catch (_) { /* Document listeners also support capture-less browsers. */ }
      });
    }
    if (column.fixedRight !== true && column.pinnable !== false && getAdminDatatableColumnPinPrefsKey(datatable)) {
      datatable._triplanColumnPinMemory ||= {};
      if (section !== 'middle') datatable._triplanColumnPinMemory[column.columnId] = section;
      const pinEdge = datatable._triplanColumnPinMemory[column.columnId] || 'left';
      const pin = document.createElement('button');
      pin.type = 'button'; pin.className = 'crm-table-icon crm-column-settings-pin';
      pin.setAttribute('aria-pressed', String(section !== 'middle'));
      pin.title = section === 'middle' ? (pinEdge === 'left' ? CrmNextI18n.t('Fixer à gauche') : CrmNextI18n.t('Fixer à droite')) : (pinEdge === 'left' ? CrmNextI18n.t('Ne plus fixer à gauche') : CrmNextI18n.t('Ne plus fixer à droite'));
      pin.setAttribute('aria-label', CrmNextI18n.t('{action} : {column}', {action: pin.title, column: getAdminDatatableColumnTitle(column)}));
      pin.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';
      pin.disabled = datatable._triplanBulkCommunicationRunning === true;
      pin.addEventListener('click', event => {
        event.stopPropagation(); if (datatable._triplanBulkCommunicationRunning) return;
        const scrollTop = list.scrollTop;
        if (setAdminDatatableColumnPin(datatable, column, pinEdge)) {
          restoreFocus(column.columnId, '.crm-column-settings-pin', scrollTop);
        }
      });
      row.append(pin);
    }
  });
}

function annotateAdminDatatableCells(tableElement) {
  if (!tableElement) {
    return;
  }

  // Exclude the injected select-col <th> from annotation — it has no column index in columnsMeta
  const headers = Array.from(tableElement.querySelectorAll("thead th")).filter(
    (th) => !th.hasAttribute("data-select-col")
  );
  headers.forEach((header, index) => {
    if (!header.dataset.columnIndex) {
      header.dataset.columnIndex = String(index);
    }
    if (!header.dataset.columnId) {
      header.dataset.columnId = header.dataset.columnKey || `col_${header.dataset.columnIndex}`;
    }
    if (!header.dataset.columnKey) {
      header.dataset.columnKey = `col_${header.dataset.columnIndex}`;
    }
  });

  // Sort headers by ORIGINAL index so new tbody cells (rendered by DataTables
  // in original data-column order) keep the correct stable indices even after
  // a DOM-based column reorder has physically moved <th> elements.
  const metaByOriginalOrder = [...headers]
    .sort((a, b) => Number(a.dataset.columnIndex) - Number(b.dataset.columnIndex))
    .map((header) => ({
      columnId: header.dataset.columnId,
      columnIndex: header.dataset.columnIndex,
      columnKey: header.dataset.columnKey,
    }));
  const visibleMetaByOriginalOrder = [...headers]
    .filter((header) => isAdminDatatableCellVisible(header))
    .sort((a, b) => Number(a.dataset.columnIndex) - Number(b.dataset.columnIndex))
    .map((header) => ({
      columnId: header.dataset.columnId,
      columnIndex: header.dataset.columnIndex,
      columnKey: header.dataset.columnKey,
    }));

  const bodyRows = Array.from(tableElement.querySelectorAll("tbody tr"));
  let visibleOnlyMappingRowCount = 0;
  let partialMappingRowCount = 0;

  bodyRows.forEach((row) => {
    // Exclude injected select-col <td> from annotation
    const cells = Array.from(row.children).filter((cell) => !cell.hasAttribute("data-select-col"));
    const visibleCells = cells.filter((cell) => isAdminDatatableCellVisible(cell));

    const useVisibleOnlyMapping =
      visibleCells.length > 0 &&
      visibleCells.length === visibleMetaByOriginalOrder.length &&
      cells.length !== metaByOriginalOrder.length;
    const targetCells = useVisibleOnlyMapping ? visibleCells : cells;
    const targetMeta = useVisibleOnlyMapping ? visibleMetaByOriginalOrder : metaByOriginalOrder;

    if (useVisibleOnlyMapping) {
      visibleOnlyMappingRowCount += 1;
    }
    if (targetCells.length !== targetMeta.length) {
      partialMappingRowCount += 1;
    }

    targetCells.forEach((cell, index) => {
      // Skip cells that already carry a columnIndex annotation. These cells have
      // been correctly placed by applyAdminDatatableColumnOrder and must keep
      // their original-index assignments so subsequent order/width calls build
      // the right cellsByIndex map. On a DataTables draw the <td> elements are
      // fresh (no annotations), so they fall through to be annotated by position.
      if (cell.dataset.columnIndex) {
        return;
      }

      const meta = targetMeta[index];
      if (!meta) {
        return;
      }

      cell.dataset.columnIndex = meta.columnIndex;
      cell.dataset.columnId = meta.columnId;
      cell.dataset.columnKey = meta.columnKey;
    });
  });

  if (visibleOnlyMappingRowCount || partialMappingRowCount) {
    logAdminDatatableDebug("annotate-row-cells-summary", {
      rowCount: bodyRows.length,
      visibleOnlyMappingRowCount,
      partialMappingRowCount,
      headerMetaCount: metaByOriginalOrder.length,
      visibleHeaderMetaCount: visibleMetaByOriginalOrder.length,
    });
  }
}

function annotateAdminDatatableColGroup(tableElement) {
  if (!tableElement) {
    return;
  }

  Array.from(tableElement.querySelectorAll("colgroup col")).forEach((col, index) => {
    if (!col.dataset.columnIndex) {
      col.dataset.columnIndex = String(index);
    }
  });
}

function syncAdminDatatableColGroupOrder(tableElement, order) {
  if (!tableElement || !Array.isArray(order) || !order.length) {
    return;
  }

  annotateAdminDatatableColGroup(tableElement);

  tableElement.querySelectorAll("colgroup").forEach((colGroup) => {
    const colsByIndex = new Map(
      Array.from(colGroup.children).map((col) => [Number(col.dataset.columnIndex), col])
    );

    order.forEach((columnIndex) => {
      const col = colsByIndex.get(columnIndex);
      if (col) {
        colGroup.appendChild(col);
      }
    });
  });
}

function isAdminDatatableCellVisible(cell) {
  return Boolean(cell) && window.getComputedStyle(cell).display !== "none";
}

function getAdminDatatableVisibleColumnSequence(row) {
  return Array.from(row?.children || [])
    .filter((cell) => !cell.hasAttribute("data-select-col"))
    .filter((cell) => isAdminDatatableCellVisible(cell))
    .map((cell) => cell.dataset.columnIndex || "");
}

function getAdminDatatableCellDebugSnapshot(cell, domIndex) {
  if (!cell) {
    return null;
  }

  return {
    domIndex,
    tagName: cell.tagName,
    columnIndex: cell.dataset.columnIndex || "",
    columnId: cell.dataset.columnId || "",
    columnKey: cell.dataset.columnKey || "",
    utility: isAdminDatatableUtilityCell(cell),
    visible: isAdminDatatableCellVisible(cell),
    text: String(cell.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
  };
}

function getAdminDatatableRowDebugSnapshot(row) {
  return Array.from(row?.children || []).map((cell, domIndex) =>
    getAdminDatatableCellDebugSnapshot(cell, domIndex)
  );
}

function validateAdminDatatableAlignment(datatable, tableElement) {
  if (!tableElement) {
    return true;
  }

  const headerRow = tableElement.querySelector("thead tr");
  if (!headerRow) {
    return true;
  }

  if (tableElement.offsetParent === null) {
    logAdminDatatableDebug("datatable-alignment-skipped", {
      key: getAdminDatatableDebugKey(datatable),
      reason: "table-hidden",
    });
    return true;
  }

  const bodyHasUtilityColumn = Boolean(tableElement.querySelector("tbody [data-select-col]"));
  const headerHasUtilityColumn = Boolean(headerRow.querySelector("[data-select-col]"));
  if (bodyHasUtilityColumn && !headerHasUtilityColumn) {
    logAdminDatatableDebug("datatable-alignment-skipped", {
      key: getAdminDatatableDebugKey(datatable),
      reason: "utility-header-missing",
      visibilitySnapshot: getAdminDatatableDesiredVisibilitySnapshot(datatable),
    }, "warn");
    return true;
  }

  const headerSequence = getAdminDatatableVisibleColumnSequence(headerRow);
  const bodyRows = Array.from(tableElement.querySelectorAll("tbody tr")).slice(0, 3);

  if (!bodyRows.length) {
    logAdminDatatableDebug("datatable-alignment-no-rows", {
      key: getAdminDatatableDebugKey(datatable),
      headerSequence,
    });
    return true;
  }

  const mismatches = bodyRows
    .map((row, rowIndex) => ({
      rowIndex,
      sequence: getAdminDatatableVisibleColumnSequence(row),
      cells: getAdminDatatableRowDebugSnapshot(row),
    }))
    .filter(({ sequence }) => sequence.join("|") !== headerSequence.join("|"));

  if (mismatches.length) {
    logAdminDatatableDebug(
      "datatable-alignment-mismatch",
      {
        key: getAdminDatatableDebugKey(datatable),
        headerSequence,
        headerCells: getAdminDatatableRowDebugSnapshot(headerRow),
        visibilitySnapshot: getAdminDatatableDesiredVisibilitySnapshot(datatable),
        mismatches,
      },
      "warn"
    );
    return false;
  }

  logAdminDatatableDebug("datatable-alignment-ok", {
    key: getAdminDatatableDebugKey(datatable),
    headerSequence,
    sampledRows: bodyRows.length,
  });
  return true;
}

function applyAdminDatatableColumnOrder(tableElement, orderPrefsKey, totalColumns) {
  if (!tableElement || !orderPrefsKey) {
    return;
  }

  annotateAdminDatatableCells(tableElement);
  const headers = getAdminDatatableDataHeaders(tableElement);
  // Use totalColumns (all columns including hidden) when available, so
  // getNormalizedAdminColumnOrder doesn't fall back to sequential order when
  // some columns are hidden and headers.length < total column count.
  const colCount =
    Number.isInteger(totalColumns) && totalColumns > 0 ? totalColumns : headers.length;
  const lockedOrder = getLockedAdminColumnOrder(
    userPrefs[orderPrefsKey],
    getAdminDatatableLockedColumnIndexes(tableElement, colCount),
    colCount
  );
  const datatable =
    tableElement._triplanDatatable || tableElement._panelTableDatatable || null;
  const order = datatable
    ? getAdminDatatableColumnOrderWithPins(
        lockedOrder,
        getAdminDatatableColumnsMeta(datatable),
        getAdminDatatableColumnPins(datatable)
      )
    : lockedOrder;
  userPrefs[orderPrefsKey] = order;

  tableElement.querySelectorAll("thead tr, tbody tr").forEach((row) => {
    const utilityCell = Array.from(row.children).find((cell) =>
      isAdminDatatableUtilityCell(cell)
    );
    const cellsByIndex = new Map(
      getAdminDatatableDataCells(row).map((cell) => [
        Number(cell.dataset.columnIndex),
        cell,
      ])
    );

    order.forEach((columnIndex) => {
      const cell = cellsByIndex.get(columnIndex);
      if (cell) {
        row.appendChild(cell);
      }
    });

    if (utilityCell && row.firstElementChild !== utilityCell) {
      row.prepend(utilityCell);
    }
  });

  syncAdminDatatableColGroupOrder(tableElement, order);
  ensureAdminDatatableUtilityColumnIsolation(null, tableElement);
  syncAdminDatatableTableLayoutState(tableElement);

  logAdminDatatableDebug("column-order-applied", {
    key: tableElement.id || "",
    orderPrefsKey,
    order,
  });
}

/* Column width preferences (fixed 2026-07-29).

   Widths used to be stored under data-column-index, which annotateAdminDatatableCells
   assigns from the header's CURRENT position. Hiding or reordering a column shifts
   every later index, so a saved width was re-applied to whatever column landed in
   that slot — which is why width and show/hide prefs appeared not to persist.
   data-column-key is stable across both, so widths are keyed by it now, with a
   positional fallback so existing stored preferences keep working. */
function getAdminDatatableColumnPrefId(header) {
  if (!header || !header.dataset) {
    return "";
  }
  return String(header.dataset.columnKey || header.dataset.columnIndex || "");
}

function readAdminDatatableStoredWidth(widths, header) {
  if (!widths || !header) {
    return 0;
  }
  const byKey = widths[getAdminDatatableColumnPrefId(header)];
  if (byKey !== undefined && byKey !== null && byKey !== "") {
    return Number(byKey) || 0;
  }
  const legacy = widths[header.dataset.columnIndex];
  if (legacy !== undefined && legacy !== null && legacy !== "") {
    return Number(legacy) || 0;
  }
  return 0;
}

/* New resizable columns open at a predictable 170px. This is a default, not a
   minimum: users can deliberately make a column narrower afterwards. */
const ADMIN_DATATABLE_DEFAULT_COLUMN_WIDTH = 170;
const ADMIN_DATATABLE_MIN_COLUMN_WIDTH = 50;
const ADMIN_DATATABLE_MAX_COLUMN_WIDTH = 1200;

function getAdminDatatableDefaultColumnWidth(header) {
  return header ? ADMIN_DATATABLE_DEFAULT_COLUMN_WIDTH : 0;
}

function getAdminDatatableHeaderActionsWidth(header) {
  const actions = header?.querySelector?.(".admin-col-actions") || null;
  if (!actions) {
    header?.style?.removeProperty?.("--crm-dt-header-actions-width");
    return 0;
  }

  const controls = Array.from(actions.children).filter(
    (control) => window.getComputedStyle(control).display !== "none"
  );
  const actionsStyle = window.getComputedStyle(actions);
  const gap = Number.parseFloat(actionsStyle.columnGap || actionsStyle.gap || "0") || 0;
  const controlsWidth = controls.reduce((total, control) => {
    const controlStyle = window.getComputedStyle(control);
    return (
      total +
      (control.getBoundingClientRect?.().width ||
        control.offsetWidth ||
        Number.parseFloat(controlStyle.width || "0") ||
        0)
    );
  }, 0);
  const measuredWidth = Math.max(
    actions.scrollWidth || 0,
    controlsWidth + Math.max(0, controls.length - 1) * gap
  );
  const normalizedWidth = Math.ceil(measuredWidth);
  header.style.setProperty("--crm-dt-header-actions-width", `${normalizedWidth}px`);
  return normalizedWidth;
}

function getAdminDatatableLeadingControlWidth(header) {
  const control = header?.querySelector?.(".col-reorder-btn") || null;
  if (!control || window.getComputedStyle(control).display === "none") {
    return 0;
  }

  const controlStyle = window.getComputedStyle(control);
  const parentStyle = window.getComputedStyle(control.parentElement || header);
  const width =
    control.getBoundingClientRect?.().width ||
    control.offsetWidth ||
    Number.parseFloat(controlStyle.width || "0") ||
    0;
  const marginInline =
    (Number.parseFloat(controlStyle.marginInlineStart || controlStyle.marginLeft || "0") || 0) +
    (Number.parseFloat(controlStyle.marginInlineEnd || controlStyle.marginRight || "0") || 0);
  const gap = Number.parseFloat(parentStyle.columnGap || parentStyle.gap || "0") || 0;

  return Math.ceil(width + marginInline + gap);
}

function getAdminDatatableColumnInteractionMinWidth(header) {
  const actionsWidth = getAdminDatatableHeaderActionsWidth(header);
  const leadingControlWidth = getAdminDatatableLeadingControlWidth(header);
  const tableElement = header?.closest?.("table") || null;
  const resizeLaneWidth = Number.parseFloat(
    window.getComputedStyle(tableElement || header).getPropertyValue(
      "--crm-dt-resize-lane-width"
    ) || "14"
  ) || 14;
  const titleAllowance = window.matchMedia?.("(max-width: 768px)")?.matches
    ? 56
    : 18;
  const controlsWidth = actionsWidth + leadingControlWidth;
  return Math.max(
    ADMIN_DATATABLE_MIN_COLUMN_WIDTH,
    controlsWidth > 0 ? controlsWidth + resizeLaneWidth + 8 + titleAllowance : 0
  );
}

function clampAdminDatatableColumnWidth(width, header) {
  return Math.min(
    ADMIN_DATATABLE_MAX_COLUMN_WIDTH,
    Math.max(getAdminDatatableColumnInteractionMinWidth(header), Number(width) || 0)
  );
}

function syncAdminDatatableResizeHandleAria(handle, width, minWidth) {
  if (!handle) {
    return;
  }
  const normalizedWidth = Math.round(Number(width) || 0);
  handle.setAttribute("aria-valuemin", String(Math.round(minWidth)));
  handle.setAttribute("aria-valuemax", String(ADMIN_DATATABLE_MAX_COLUMN_WIDTH));
  handle.setAttribute("aria-valuenow", String(normalizedWidth));
  handle.setAttribute("aria-valuetext", `${normalizedWidth} pixels`);
}

function getAdminDatatablePinnedWidthPair(
  leftDesired,
  rightDesired,
  leftMinimum,
  rightMinimum,
  availableWidth
) {
  const available = Math.max(
    ADMIN_DATATABLE_MIN_COLUMN_WIDTH * 2,
    Math.floor(Number(availableWidth) || 0)
  );
  const desiredLeft = Math.max(
    ADMIN_DATATABLE_MIN_COLUMN_WIDTH,
    Number(leftDesired) || ADMIN_DATATABLE_MIN_COLUMN_WIDTH
  );
  const desiredRight = Math.max(
    ADMIN_DATATABLE_MIN_COLUMN_WIDTH,
    Number(rightDesired) || ADMIN_DATATABLE_MIN_COLUMN_WIDTH
  );
  if (desiredLeft + desiredRight <= available) {
    return [Math.floor(desiredLeft), Math.floor(desiredRight)];
  }

  const minimumLeft = Math.min(
    desiredLeft,
    Math.max(ADMIN_DATATABLE_MIN_COLUMN_WIDTH, Number(leftMinimum) || 0)
  );
  const minimumRight = Math.min(
    desiredRight,
    Math.max(ADMIN_DATATABLE_MIN_COLUMN_WIDTH, Number(rightMinimum) || 0)
  );
  const minimumTotal = minimumLeft + minimumRight;
  let leftWidth;

  if (minimumTotal >= available) {
    const leftShare = minimumLeft / Math.max(1, minimumTotal);
    leftWidth = Math.floor(available * leftShare);
  } else {
    const remainingWidth = available - minimumTotal;
    const leftExtra = Math.max(0, desiredLeft - minimumLeft);
    const rightExtra = Math.max(0, desiredRight - minimumRight);
    const extraTotal = leftExtra + rightExtra;
    const leftShare = extraTotal > 0 ? leftExtra / extraTotal : 0.5;
    leftWidth = Math.floor(minimumLeft + remainingWidth * leftShare);
  }

  leftWidth = Math.max(
    ADMIN_DATATABLE_MIN_COLUMN_WIDTH,
    Math.min(available - ADMIN_DATATABLE_MIN_COLUMN_WIDTH, leftWidth)
  );
  return [leftWidth, available - leftWidth];
}

function getAdminDatatablePinnedColumnWidthOverrides(tableElement, widths = {}) {
  const overrides = new Map();
  const datatable =
    tableElement?._triplanDatatable || tableElement?._panelTableDatatable || null;
  if (!datatable || !tableElement) {
    return overrides;
  }

  const pins = getAdminDatatableColumnPins(datatable);
  // Multi-pin layouts keep readable widths; applyColumnPins handles viewport overflow.
  if (pins.left.length > 1 || pins.right.length > 1) return overrides;
  const leftId = pins.left[0], rightId = pins.right[0];
  const fixedRightIds = getAdminDatatableColumnsMeta(datatable)
    .filter(column => column.fixedRight === true).map(column => column.columnId);
  if ((!leftId || !rightId) && !fixedRightIds.length) return overrides;

  const headers = getAdminDatatableDataHeaders(tableElement);
  const findPinnedHeader = (columnId) =>
    headers.find(
      (header) =>
        String(
          header.dataset.columnId ||
            header.dataset.columnKey ||
            header.dataset.colName ||
            ""
        ) === columnId
    ) || null;
  const leftHeader = findPinnedHeader(leftId);
  const rightHeader = findPinnedHeader(rightId);
  if (!leftHeader && !rightHeader) {
    return overrides;
  }

  const scrollCell = getAdminDatatableScrollCell(tableElement);
  const scrollportWidth = Math.round(
    scrollCell?.clientWidth || scrollCell?.getBoundingClientRect?.().width || 0
  );
  if (!(scrollportWidth > 0)) {
    return overrides;
  }

  const utilityWidth = Number.parseFloat(
    window.getComputedStyle(tableElement).getPropertyValue("--crm-dt-select-col-width") ||
      "0"
  ) || 0;
  const hasUtilityRail = tableElement.classList.contains(
    "admin-datatable-has-utility-rail"
  );
  const availablePinnedWidth =
    Math.max(0, scrollportWidth - (hasUtilityRail ? utilityWidth : 0) - 8 -
      fixedRightIds.reduce((sum, id) => sum + (findPinnedHeader(id)?.getBoundingClientRect().width || 0), 0));

  const getDesiredWidth = (header) => {
    const storedWidth = readAdminDatatableStoredWidth(widths, header);
    return clampAdminDatatableColumnWidth(
      storedWidth ||
        (isAdminDatatableColumnResizable(header)
          ? getAdminDatatableDefaultColumnWidth(header)
          : header.getBoundingClientRect?.().width) ||
        getAdminDatatableDefaultColumnWidth(header),
      header
    );
  };
  if (!leftHeader || !rightHeader) {
    const header = leftHeader || rightHeader;
    const desired = getDesiredWidth(header);
    if (desired > availablePinnedWidth) overrides.set(leftHeader ? leftId : rightId, availablePinnedWidth);
    return overrides;
  }
  const leftDesired = getDesiredWidth(leftHeader);
  const rightDesired = getDesiredWidth(rightHeader);
  if (leftDesired + rightDesired <= availablePinnedWidth) {
    return overrides;
  }

  const leftMinimum = Math.min(
    leftDesired,
    getAdminDatatableColumnInteractionMinWidth(leftHeader)
  );
  const rightMinimum = Math.min(
    rightDesired,
    getAdminDatatableColumnInteractionMinWidth(rightHeader)
  );
  const [leftWidth, rightWidth] = getAdminDatatablePinnedWidthPair(
    leftDesired,
    rightDesired,
    leftMinimum,
    rightMinimum,
    availablePinnedWidth
  );

  // Fixed actions must remain reachable even when both user pins fill a phone.
  const scale = fixedRightIds.length ? Math.min(1, availablePinnedWidth / (leftWidth + rightWidth)) : 1;
  overrides.set(leftId, Math.floor(leftWidth * scale));
  overrides.set(rightId, Math.floor(rightWidth * scale));
  return overrides;
}

function applyAdminDatatableColumnWidths(tableElement, widthPrefsKey) {
  if (!tableElement || !widthPrefsKey) {
    return;
  }

  annotateAdminDatatableCells(tableElement);
  annotateAdminDatatableColGroup(tableElement);
  const widths = userPrefs[widthPrefsKey] || {};

  const headers = getAdminDatatableDataHeaders(tableElement);
  const colGroup = Array.from(tableElement.querySelectorAll("colgroup col"));
  const pinnedWidthOverrides = getAdminDatatablePinnedColumnWidthOverrides(
    tableElement,
    widths
  );

  headers.forEach((header) => {
    const isResizable = isAdminDatatableColumnResizable(header);
    const interactionMinWidth = getAdminDatatableColumnInteractionMinWidth(header);
    const columnId = String(
      header.dataset.columnId ||
        header.dataset.columnKey ||
        header.dataset.colName ||
        ""
    );
    const pinnedWidthOverride = pinnedWidthOverrides.get(columnId) || 0;
    let width = readAdminDatatableStoredWidth(widths, header);
    if (!(width > 0) && (isResizable || pinnedWidthOverride > 0)) {
      width = isResizable
        ? getAdminDatatableDefaultColumnWidth(header)
        : header.getBoundingClientRect?.().width ||
          getAdminDatatableDefaultColumnWidth(header);
    }
    if (isResizable && width > 0) {
      width = clampAdminDatatableColumnWidth(width, header);
    }
    if (pinnedWidthOverride > 0 && width > 0) {
      width = Math.min(width, pinnedWidthOverride);
    }
    const bodyCells = Array.from(
      tableElement.querySelectorAll(`tbody td[data-column-index="${header.dataset.columnIndex}"]`)
    );
    const col =
      colGroup.find(
        (candidate) =>
          String(candidate.dataset.columnIndex || "") ===
          String(header.dataset.columnIndex || "")
      ) || null;

    if ((isResizable || pinnedWidthOverride > 0) && width > 0) {
      header.style.width = `${width}px`;
      header.style.minWidth = `${width}px`;
      header.style.maxWidth = `${width}px`;
      syncAdminDatatableResizeHandleAria(
        header.querySelector(".admin-col-resizer"),
        width,
        Math.min(interactionMinWidth, width)
      );
      bodyCells.forEach((cell) => {
        cell.style.width = `${width}px`;
        cell.style.minWidth = `${width}px`;
        cell.style.maxWidth = `${width}px`;
      });
      if (col) {
        col.style.width = `${width}px`;
        col.style.minWidth = `${width}px`;
      }
      return;
    }

    header.style.removeProperty("width");
    header.style.removeProperty("min-width");
    header.style.removeProperty("max-width");
    bodyCells.forEach((cell) => {
      cell.style.removeProperty("width");
      cell.style.removeProperty("min-width");
      cell.style.removeProperty("max-width");
    });
    if (col) {
      col.style.removeProperty("width");
      col.style.removeProperty("min-width");
    }
  });

  ensureAdminDatatableUtilityColumnIsolation(null, tableElement);
  syncAdminDatatableTableLayoutState(tableElement);

  logAdminDatatableDebug("column-widths-applied", {
    key: tableElement.id || "",
    widthPrefsKey,
    widthCount: Object.keys(userPrefs[widthPrefsKey] || {}).length,
    ...getAdminDatatableScrollMetrics(tableElement),
  });
}

function getAdminDatatableColumnOrderAfterDrop(
  currentOrder,
  fromOriginalIndex,
  toOriginalIndex,
  dropSide = "before"
) {
  const nextOrder = Array.isArray(currentOrder) ? [...currentOrder] : [];
  const fromPosition = nextOrder.indexOf(fromOriginalIndex);

  if (fromPosition === -1 || fromOriginalIndex === toOriginalIndex) {
    return nextOrder;
  }

  const [movedIndex] = nextOrder.splice(fromPosition, 1);
  const targetPosition = nextOrder.indexOf(toOriginalIndex);
  if (targetPosition === -1) {
    return Array.isArray(currentOrder) ? [...currentOrder] : [];
  }

  const insertionPosition = Math.max(
    0,
    Math.min(
      nextOrder.length,
      targetPosition + (dropSide === "after" ? 1 : 0)
    )
  );
  nextOrder.splice(insertionPosition, 0, movedIndex);
  return nextOrder;
}

function moveAdminDatatableColumn(
  datatable,
  fromOriginalIndex,
  toOriginalIndex,
  dropSide = "before"
) {
  if (!datatable || fromOriginalIndex === toOriginalIndex) {
    logAdminDatatableDebug("column-reorder-skip", {
      key: getAdminDatatableDebugKey(datatable),
      fromOriginalIndex,
      toOriginalIndex,
      dropSide,
    });
    return false;
  }

  const columnsMeta = getAdminDatatableColumnsMeta(datatable);
  const sourceMeta = getAdminDatatableColumnMeta(
    datatable,
    "",
    "",
    Number(fromOriginalIndex)
  );
  const targetMeta = getAdminDatatableColumnMeta(
    datatable,
    "",
    "",
    Number(toOriginalIndex)
  );
  const sourcePinSide = getAdminDatatableColumnPinSide(datatable, sourceMeta);
  const targetPinSide = getAdminDatatableColumnPinSide(datatable, targetMeta);
  if (
    (sourceMeta && !isAdminDatatableColumnReorderable(sourceMeta)) ||
    (targetMeta && !isAdminDatatableColumnReorderable(targetMeta)) ||
    sourcePinSide !== targetPinSide ||
    datatable._triplanBulkCommunicationRunning === true
  ) {
    logAdminDatatableDebug(
      "column-reorder-locked",
      {
        key: getAdminDatatableDebugKey(datatable),
        fromOriginalIndex,
        toOriginalIndex,
        sourcePinSide,
        targetPinSide,
      },
      "warn"
    );
    return false;
  }

  const currentOrder = getAdminDatatableCurrentOrder(datatable);
  const fromPosition = currentOrder.indexOf(fromOriginalIndex);
  const toPosition = currentOrder.indexOf(toOriginalIndex);

  if (fromPosition === -1 || toPosition === -1 || fromPosition === toPosition) {
    logAdminDatatableDebug("column-reorder-invalid-target", {
      key: getAdminDatatableDebugKey(datatable),
      fromOriginalIndex,
      toOriginalIndex,
      currentOrder,
    }, "warn");
    return false;
  }

  const requestedOrder = getAdminDatatableColumnOrderAfterDrop(
    currentOrder,
    fromOriginalIndex,
    toOriginalIndex,
    dropSide
  );
  const nextOrder = getAdminDatatableColumnOrderWithPins(
    getLockedAdminColumnOrder(
      requestedOrder,
      getAdminDatatableLockedColumnIndexes(
        datatable._triplanTableElement,
        columnsMeta.length
      ),
      columnsMeta.length
    ),
    columnsMeta,
    getAdminDatatableColumnPins(datatable)
  );

  if (nextOrder.every((columnIndex, index) => columnIndex === currentOrder[index])) {
    logAdminDatatableDebug("column-reorder-noop", {
      key: getAdminDatatableDebugKey(datatable),
      fromOriginalIndex,
      toOriginalIndex,
      dropSide,
      currentOrder,
    });
    return false;
  }

  userPrefs[datatable._triplanColumnOrderPrefsKey] = nextOrder;

  applyAdminDatatableColumnOrder(
    datatable._triplanTableElement,
    datatable._triplanColumnOrderPrefsKey,
    columnsMeta.length
  );
  applyAdminDatatableColumnWidths(
    datatable._triplanTableElement,
    datatable._triplanColumnWidthPrefsKey
  );
  applyAdminDatatableColumnPins(datatable, datatable._triplanTableElement);
  renderAdminDatatableColumnDropdown(datatable, datatable._triplanContainer);
  updateUserPrefs();
  queueAdminDatatableAdjust(datatable);
  validateAdminDatatableAlignment(datatable, datatable._triplanTableElement);

  logAdminDatatableDebug("column-reordered", {
    key: getAdminDatatableDebugKey(datatable),
    fromOriginalIndex,
    toOriginalIndex,
    dropSide,
    nextOrder,
  });
  return true;
}

function getAdminDatatableHeaderInner(header) {
  return header?.querySelector?.(".dt-column-header") || header || null;
}

function placeAdminDatatableReorderHandle(header, handle) {
  const headerInner = getAdminDatatableHeaderInner(header);
  if (!headerInner || !handle) {
    return false;
  }

  if (handle.parentElement !== headerInner || headerInner.firstChild !== handle) {
    headerInner.insertBefore(handle, headerInner.firstChild);
  }
  return true;
}

function getOrCreateAdminHeaderActions(header) {
  const headerInner = getAdminDatatableHeaderInner(header);
  let actions = headerInner.querySelector(".admin-col-actions");
  if (!actions) {
    actions = document.createElement("span");
    actions.className = "admin-col-actions";
    headerInner.appendChild(actions);
  }
  return actions;
}

function enableAdminDatatableColumnResize(datatable, tableElement, widthPrefsKey) {
  if (!datatable || !tableElement || !widthPrefsKey) {
    return;
  }

  annotateAdminDatatableCells(tableElement);
  ensureAdminDatatableUtilityColumnIsolation(datatable, tableElement);

  tableElement.querySelectorAll("thead th").forEach((header) => {
    if (header.hasAttribute("data-select-col")) {
      return;
    }

    if (!isAdminDatatableColumnResizable(header)) {
      header.querySelector(".admin-col-resizer")?.remove();
      return;
    }

    if (header.querySelector(".admin-col-resizer")) {
      return;
    }

    const handle = document.createElement("span");
    handle.className = "admin-col-resizer";
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    syncAdminDatatableResizeHandleAria(
      handle,
      header.getBoundingClientRect().width || ADMIN_DATATABLE_DEFAULT_COLUMN_WIDTH,
      getAdminDatatableColumnInteractionMinWidth(header)
    );
    handle.setAttribute(
      "aria-label",
      CrmNextI18n.t('Redimensionner la colonne {column}', {column: getAdminDatatableReorderColumnLabel(header)})
    );
    handle.title = CrmNextI18n.t("Redimensionner la colonne");
    handle.addEventListener("click", (event) => event.stopPropagation());
    handle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const columnPrefId = getAdminDatatableColumnPrefId(header);
      if (!columnPrefId) {
        return;
      }
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      const separatorDirection =
        header.dataset.columnPin === "right" ? -direction : direction;
      const step = event.shiftKey ? 20 : 5;
      const currentWidth =
        readAdminDatatableStoredWidth(userPrefs[widthPrefsKey] || {}, header) ||
        header.getBoundingClientRect().width ||
        ADMIN_DATATABLE_DEFAULT_COLUMN_WIDTH;
      const nextWidth = clampAdminDatatableColumnWidth(
        currentWidth + separatorDirection * step,
        header
      );
      userPrefs[widthPrefsKey] = {
        ...(userPrefs[widthPrefsKey] || {}),
        [columnPrefId]: nextWidth,
      };
      syncAdminDatatableResizeHandleAria(
        handle,
        nextWidth,
        getAdminDatatableColumnInteractionMinWidth(header)
      );
      applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);
      queueAdminDatatableAdjust(datatable);
      scheduleAdminUserPrefsSync();
    });
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.isPrimary === false) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const columnIndex = header.dataset.columnIndex;
      const columnPrefId = getAdminDatatableColumnPrefId(header);
      if (!columnPrefId) {
        return;
      }

      cancelAdminDatatableActiveInteraction(datatable);

      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startWidth = header.getBoundingClientRect().width;
      const resizeFromLeft = header.dataset.columnPin === "right";
      const initialWidthPrefs = { ...(userPrefs[widthPrefsKey] || {}) };
      let ended = false;
      let releaseScrollLock = () => {};

      // Lock every visible column's current width before drag begins so that
      // table-layout:auto cannot redistribute space to neighbouring columns
      // while only the target column should be changing.
      const lockedWidths = { ...(userPrefs[widthPrefsKey] || {}) };
      getAdminDatatableDataHeaders(tableElement).forEach((h) => {
        const prefId = getAdminDatatableColumnPrefId(h);
        if (prefId !== "" && !lockedWidths[prefId]) {
          lockedWidths[prefId] = Math.round(h.getBoundingClientRect().width);
        }
      });
      userPrefs[widthPrefsKey] = lockedWidths;
      applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);

      logAdminDatatableDebug("column-resize-start", {
        key: getAdminDatatableDebugKey(datatable),
        columnIndex,
        startWidth,
        lockedColumnCount: Object.keys(lockedWidths).length,
      });

      function finishResize({ commit = false, refresh = true } = {}) {
        if (ended) {
          return;
        }
        ended = true;

        document.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerup", onPointerUp);
        document.removeEventListener("pointercancel", onPointerCancel);
        document.removeEventListener("keydown", onResizeKeyDown);
        handle.removeEventListener("lostpointercapture", onLostPointerCapture);
        window.removeEventListener("blur", onWindowBlur);
        window.removeEventListener("pagehide", onPageHide);
        document.body.classList.remove("admin-col-resizing");
        handle.classList.remove("is-resizing");
        clearAdminDatatableActiveInteraction(datatable, cancelInteraction);
        releaseScrollLock();

        try {
          if (handle.hasPointerCapture(pointerId)) {
            handle.releasePointerCapture(pointerId);
          }
        } catch (_error) {
          // Pointer capture may already have been released by the browser.
        }

        if (!commit) {
          userPrefs[widthPrefsKey] = initialWidthPrefs;
          if (refresh && tableElement.isConnected) {
            applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);
          }
        } else {
          updateUserPrefs();
        }

        if (refresh && tableElement.isConnected) {
          renderAdminDatatableColumnDropdown(datatable, datatable._triplanContainer);
          refreshAdminDatatableInteractions(datatable);
          queueAdminDatatableAdjust(datatable);
          validateAdminDatatableAlignment(datatable, tableElement);
        }

        logAdminDatatableDebug(commit ? "column-resize-complete" : "column-resize-cancelled", {
          key: getAdminDatatableDebugKey(datatable),
          columnIndex,
          finalWidth: Number(userPrefs[widthPrefsKey]?.[columnPrefId] || 0),
          ...getAdminDatatableScrollMetrics(tableElement),
        });
      }

      const cancelInteraction = (options = {}) =>
        finishResize({ commit: false, refresh: options.teardown !== true });

      function onPointerMove(moveEvent) {
        if (moveEvent.pointerId !== pointerId) {
          return;
        }
        if (moveEvent.cancelable) {
          moveEvent.preventDefault();
        }
        const pointerDelta = resizeFromLeft
          ? startX - moveEvent.clientX
          : moveEvent.clientX - startX;
        const nextWidth = clampAdminDatatableColumnWidth(
          startWidth + pointerDelta,
          header
        );
        userPrefs[widthPrefsKey] = {
          ...(userPrefs[widthPrefsKey] || {}),
          [columnPrefId]: nextWidth,
        };
        syncAdminDatatableResizeHandleAria(
          handle,
          nextWidth,
          getAdminDatatableColumnInteractionMinWidth(header)
        );
        applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);
        queueAdminDatatableAdjust(datatable);
      }

      function onPointerUp(upEvent) {
        if (upEvent.pointerId === pointerId) {
          finishResize({ commit: true });
        }
      }

      function onPointerCancel(cancelEvent) {
        if (cancelEvent.pointerId === pointerId) {
          finishResize();
        }
      }

      function onLostPointerCapture(captureEvent) {
        if (captureEvent.pointerId === pointerId) {
          finishResize();
        }
      }

      function onResizeKeyDown(keyEvent) {
        if (keyEvent.key === "Escape") {
          keyEvent.preventDefault();
          finishResize();
        }
      }

      function onWindowBlur() {
        finishResize();
      }

      releaseScrollLock = acquireAdminDatatableScrollLock(tableElement);
      registerAdminDatatableActiveInteraction(datatable, cancelInteraction);
      document.body.classList.add("admin-col-resizing");
      handle.classList.add("is-resizing");

      try {
        handle.setPointerCapture(pointerId);
      } catch (_error) {
        // Pointer capture is an enhancement; document listeners remain the fallback.
      }

      document.addEventListener("pointermove", onPointerMove, { passive: false });
      document.addEventListener("pointerup", onPointerUp);
      document.addEventListener("pointercancel", onPointerCancel);
      document.addEventListener("keydown", onResizeKeyDown);
      handle.addEventListener("lostpointercapture", onLostPointerCapture);
      window.addEventListener("blur", onWindowBlur);
      window.addEventListener("pagehide", onPageHide);

      function onPageHide() {
        finishResize({ commit: false, refresh: false });
      }
    });

    header.appendChild(handle);
  });
}

const ADMIN_DATATABLE_REORDER_DRAG_THRESHOLD = 4;
const ADMIN_DATATABLE_REORDER_EDGE_SIZE = 56;

function getAdminDatatableReorderColumnLabel(header) {
  const cachedLabel = String(header?.dataset?.interactionLabel || "").trim();
  if (cachedLabel) {
    return cachedLabel;
  }

  const titleLabel = String(
    header?.querySelector?.(".dt-column-title")?.textContent || ""
  ).trim();
  let visibleLabel = titleLabel;
  if (!visibleLabel && typeof header?.cloneNode === "function") {
    const labelClone = header.cloneNode(true);
    labelClone
      .querySelectorAll?.(
        ".admin-col-actions, .admin-col-resizer, .col-reorder-btn, .col-menu-dropdown, .dt-column-order"
      )
      ?.forEach?.((control) => control.remove());
    visibleLabel = String(labelClone.textContent || "").trim();
  }

  const normalizedLabel = String(
    visibleLabel || header?.dataset?.columnKey || header?.textContent || CrmNextI18n.t("Colonne")
  )
    .replace(/\s+/g, " ")
    .trim();
  if (header?.dataset && normalizedLabel) {
    header.dataset.interactionLabel = normalizedLabel;
  }
  return normalizedLabel;
}

function sanitizeAdminDatatableDragClone(element) {
  if (!(element instanceof HTMLElement)) {
    return element;
  }

  element.removeAttribute("id");
  element.removeAttribute("data-fill-column");
  element.style.removeProperty("width");
  element.style.removeProperty("min-width");
  element.style.removeProperty("max-width");
  element.querySelectorAll("[id]").forEach((child) => child.removeAttribute("id"));
  element
    .querySelectorAll("button, input, select, textarea, a, [tabindex]")
    .forEach((child) => {
      child.setAttribute("tabindex", "-1");
      child.setAttribute("aria-hidden", "true");
    });
  return element;
}

function createAdminDatatableColumnDragGhost(tableElement, header) {
  const sourceIndex = Number(header?.dataset?.columnIndex);
  if (!tableElement || !Number.isInteger(sourceIndex)) {
    return null;
  }

  const ghost = document.createElement("div");
  ghost.className = "admin-col-drag-ghost";
  ghost.setAttribute("aria-hidden", "true");

  const ghostTable = document.createElement("table");
  ghostTable.className = "admin-col-drag-ghost__table";
  const ghostHead = document.createElement("thead");
  const ghostHeadRow = document.createElement("tr");
  const headerClone = sanitizeAdminDatatableDragClone(header.cloneNode(true));
  headerClone
    .querySelectorAll(
      ".admin-col-actions, .admin-col-resizer, .col-reorder-btn, .dt-column-order"
    )
    .forEach((control) => control.remove());
  ghostHeadRow.appendChild(headerClone);
  ghostHead.appendChild(ghostHeadRow);
  ghostTable.appendChild(ghostHead);

  const ghostBody = document.createElement("tbody");
  Array.from(
    tableElement.querySelectorAll(
      `tbody td[data-column-index="${sourceIndex}"], tbody th[data-column-index="${sourceIndex}"]`
    )
  )
    .filter((cell) => isAdminDatatableCellVisible(cell))
    .slice(0, 5)
    .forEach((cell) => {
      const row = document.createElement("tr");
      row.appendChild(sanitizeAdminDatatableDragClone(cell.cloneNode(true)));
      ghostBody.appendChild(row);
    });
  ghostTable.appendChild(ghostBody);
  ghost.appendChild(ghostTable);

  const headerWidth = header.getBoundingClientRect().width;
  ghost.style.width = `${Math.max(120, Math.min(320, Math.round(headerWidth || 170)))}px`;
  document.body.appendChild(ghost);
  window.requestAnimationFrame(() => ghost.classList.add("is-visible"));
  return ghost;
}

function positionAdminDatatableColumnDragGhost(ghost, clientX, clientY) {
  if (!(ghost instanceof HTMLElement)) {
    return;
  }

  const ghostRect = ghost.getBoundingClientRect();
  const gap = 16;
  const viewportWidth = Math.max(document.documentElement.clientWidth, window.innerWidth || 0);
  const viewportHeight = Math.max(document.documentElement.clientHeight, window.innerHeight || 0);
  let left = clientX + gap;
  let top = clientY + gap;

  if (left + ghostRect.width > viewportWidth - 8) {
    left = clientX - ghostRect.width - gap;
  }
  if (top + ghostRect.height > viewportHeight - 8) {
    top = clientY - ghostRect.height - gap;
  }

  ghost.style.transform = `translate3d(${Math.max(8, Math.round(left))}px, ${Math.max(
    8,
    Math.round(top)
  )}px, 0)`;
}

function createAdminDatatableInsertionMarker() {
  const marker = document.createElement("div");
  marker.className = "admin-col-insertion-marker";
  marker.setAttribute("aria-hidden", "true");
  marker.hidden = true;
  document.body.appendChild(marker);
  return marker;
}

function getAdminDatatableReorderDropSide(header, clientX) {
  const rect = header?.getBoundingClientRect?.();
  if (!rect) {
    return "before";
  }
  return clientX >= rect.left + rect.width / 2 ? "after" : "before";
}

function positionAdminDatatableInsertionMarker(
  marker,
  tableElement,
  targetHeader,
  dropSide
) {
  if (!(marker instanceof HTMLElement) || !tableElement || !targetHeader) {
    return;
  }

  const host = tableElement.closest(".admin-datatable-host");
  const targetRect = targetHeader.getBoundingClientRect();
  const tableRect = tableElement.getBoundingClientRect();
  const hostRect = host?.getBoundingClientRect?.() || tableRect;
  const viewportHeight = Math.max(document.documentElement.clientHeight, window.innerHeight || 0);
  const top = Math.max(tableRect.top, hostRect.top, 0);
  const bottom = Math.min(tableRect.bottom, hostRect.bottom, viewportHeight);
  const left = dropSide === "after" ? targetRect.right : targetRect.left;

  marker.dataset.dropSide = dropSide;
  marker.style.height = `${Math.max(targetRect.height, bottom - top)}px`;
  marker.style.transform = `translate3d(${Math.round(left - 2)}px, ${Math.round(top)}px, 0)`;
  marker.hidden = false;
}

function scrollAdminDatatableDuringReorder(tableElement, clientX) {
  const scrollCell = getAdminDatatableScrollCell(tableElement);
  if (!scrollCell || scrollCell.scrollWidth <= scrollCell.clientWidth) {
    return;
  }

  const rect = scrollCell.getBoundingClientRect();
  const edgeSize = Math.min(ADMIN_DATATABLE_REORDER_EDGE_SIZE, rect.width / 4);
  let delta = 0;

  if (clientX < rect.left + edgeSize) {
    delta = -Math.ceil(((rect.left + edgeSize - clientX) / edgeSize) * 22);
  } else if (clientX > rect.right - edgeSize) {
    delta = Math.ceil(((clientX - (rect.right - edgeSize)) / edgeSize) * 22);
  }

  if (delta !== 0) {
    scrollCell.scrollLeft += delta;
  }
}

function addColDragHandles(tableElement) {
  if (!tableElement) {
    return;
  }

  ensureAdminDatatableUtilityColumnIsolation(null, tableElement);
  tableElement.querySelectorAll("thead th").forEach((header) => {
    if (header.hasAttribute("data-select-col")) {
      return;
    }

    const existingHandle = header.querySelector(".col-reorder-btn");
    if (!isAdminDatatableColumnReorderable(header)) {
      existingHandle?.remove();
      return;
    }

    if (existingHandle) {
      placeAdminDatatableReorderHandle(header, existingHandle);
      return;
    }

    const columnLabel = getAdminDatatableReorderColumnLabel(header);
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "col-reorder-btn";
    handle.title = CrmNextI18n.t("Déplacer la colonne (glisser ou utiliser les flèches)");
    handle.setAttribute(
      "aria-label",
      CrmNextI18n.t('Réorganiser la colonne {column}. Utilisez les flèches gauche et droite.', {column: columnLabel})
    );
    handle.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight");
    handle.setAttribute("aria-grabbed", "false");
    handle.innerHTML = '<i class="fas fa-grip-vertical" aria-hidden="true"></i>';
    placeAdminDatatableReorderHandle(header, handle);
  });
}

function getAdminDatatableReorderDropTarget(tableElement, clientX, clientY) {
  if (typeof document.elementsFromPoint === "function") {
    const directTarget =
      document
        .elementsFromPoint(clientX, clientY)
        .filter((element) => !element?.closest?.(".admin-col-resizer"))
        .find((element) => element?.closest?.("th")?.closest("table") === tableElement)
        ?.closest?.("th") || null;
    if (directTarget) {
      return directTarget;
    }
  }

  const tableRect = tableElement?.getBoundingClientRect?.();
  if (!tableRect || clientY < tableRect.top || clientY > tableRect.bottom) {
    return null;
  }

  return (
    getAdminDatatableDataHeaders(tableElement).find((header) => {
      const rect = header.getBoundingClientRect();
      return rect.width > 0 && clientX >= rect.left && clientX <= rect.right;
    }) || null
  );
}

function enableAdminDatatableColReorder(datatable, tableElement, orderPrefsKey) {
  if (!datatable || !tableElement || !orderPrefsKey) {
    return;
  }

  applyAdminDatatableColumnOrder(
    tableElement,
    orderPrefsKey,
    getAdminDatatableColumnsMeta(datatable).length
  );

  tableElement.querySelectorAll("thead th").forEach((header) => {
    const handle = header.querySelector(".col-reorder-btn");
    if (!handle || handle.dataset.bound === "true") {
      return;
    }
    handle.dataset.bound = "true";

    handle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });

    handle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const sourceIndex = Number(header.dataset.columnIndex);
      const currentOrder = getAdminDatatableCurrentOrder(datatable);
      const sourcePosition = currentOrder.indexOf(sourceIndex);
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      const targetIndex = currentOrder[sourcePosition + direction];
      const targetMeta = getAdminDatatableColumnMeta(datatable, "", "", targetIndex);

      if (
        sourcePosition === -1 ||
        !Number.isInteger(targetIndex) ||
        !targetMeta ||
        !isAdminDatatableColumnReorderable(targetMeta)
      ) {
        return;
      }

      if (
        moveAdminDatatableColumn(
          datatable,
          sourceIndex,
          targetIndex,
          direction < 0 ? "before" : "after"
        )
      ) {
        scheduleAdminDatatableInteractionRefresh(datatable);
        showAdminInlineNotice(
          datatable._triplanContainer,
          CrmNextI18n.t('Colonne {column} déplacée', {column: getAdminDatatableReorderColumnLabel(header)})
        );
        handle.focus({ preventScroll: true });
      }
    });

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.isPrimary === false) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      handle.focus({ preventScroll: true });

      const sourceIndex = Number(header.dataset.columnIndex);
      if (!Number.isInteger(sourceIndex)) {
        logAdminDatatableDebug(
          "column-reorder-source-missing",
          { key: getAdminDatatableDebugKey(datatable) },
          "warn"
        );
        return;
      }

      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let dragging = false;
      let ended = false;
      let dropTarget = null;
      let dropSide = "before";
      let ghost = null;
      let insertionMarker = null;
      let releaseScrollLock = () => {};
      const cancelInteraction = () => finishDrag(false);

      cancelAdminDatatableActiveInteraction(datatable);

      try {
        handle.setPointerCapture(pointerId);
      } catch (_error) {
        // Pointer capture is an enhancement; document listeners remain the fallback.
      }

      const clearDropTarget = () => {
        tableElement
          .querySelectorAll(
            "thead th.admin-col-drop-target, thead th.admin-col-drop-before, thead th.admin-col-drop-after"
          )
          .forEach((cell) =>
            cell.classList.remove(
              "admin-col-drop-target",
              "admin-col-drop-before",
              "admin-col-drop-after"
            )
          );
        if (insertionMarker) {
          insertionMarker.hidden = true;
        }
      };

      const finishDrag = (commit = false) => {
        if (ended) {
          return;
        }
        ended = true;

        const targetIndex = Number(dropTarget?.dataset?.columnIndex);
        const committedSide = dropSide;
        document.removeEventListener("pointermove", onPointerMove);
        document.removeEventListener("pointerup", onPointerUp);
        document.removeEventListener("pointercancel", onPointerCancel);
        document.removeEventListener("keydown", onDragKeyDown);
        handle.removeEventListener("lostpointercapture", onLostPointerCapture);
        window.removeEventListener("blur", onWindowBlur);
        window.removeEventListener("pagehide", onWindowBlur);
        header.classList.remove("admin-col-dragging");
        document.body.classList.remove("admin-col-reordering");
        handle.setAttribute("aria-grabbed", "false");
        clearAdminDatatableActiveInteraction(datatable, cancelInteraction);
        releaseScrollLock();
        clearDropTarget();
        ghost?.remove();
        insertionMarker?.remove();

        try {
          if (handle.hasPointerCapture(pointerId)) {
            handle.releasePointerCapture(pointerId);
          }
        } catch (_error) {
          // Pointer capture may already have been released by the browser.
        }

        if (
          commit &&
          Number.isInteger(targetIndex) &&
          targetIndex !== sourceIndex &&
          moveAdminDatatableColumn(
            datatable,
            sourceIndex,
            targetIndex,
            committedSide
          )
        ) {
          scheduleAdminDatatableInteractionRefresh(datatable);
          return;
        }

        if (dragging) {
          logAdminDatatableDebug("column-reorder-cancelled", {
            key: getAdminDatatableDebugKey(datatable),
            sourceIndex,
            targetIndex,
            dropSide: committedSide,
          });
        }
      };

      registerAdminDatatableActiveInteraction(datatable, cancelInteraction);

      function onPointerMove(moveEvent) {
        if (moveEvent.pointerId !== pointerId) {
          return;
        }

        if (!dragging) {
          const distance = Math.hypot(
            moveEvent.clientX - startX,
            moveEvent.clientY - startY
          );
          if (distance < ADMIN_DATATABLE_REORDER_DRAG_THRESHOLD) {
            return;
          }

          dragging = true;
          releaseScrollLock = acquireAdminDatatableScrollLock(tableElement);
          ghost = createAdminDatatableColumnDragGhost(tableElement, header);
          insertionMarker = createAdminDatatableInsertionMarker();
          header.classList.add("admin-col-dragging");
          document.body.classList.add("admin-col-reordering");
          handle.setAttribute("aria-grabbed", "true");
          logAdminDatatableDebug("column-reorder-start", {
            key: getAdminDatatableDebugKey(datatable),
            sourceIndex,
          });
        }

        if (moveEvent.cancelable) {
          moveEvent.preventDefault();
        }
        positionAdminDatatableColumnDragGhost(
          ghost,
          moveEvent.clientX,
          moveEvent.clientY
        );
        scrollAdminDatatableDuringReorder(tableElement, moveEvent.clientX);

        const hoveredHeader = getAdminDatatableReorderDropTarget(
          tableElement,
          moveEvent.clientX,
          moveEvent.clientY
        );

        clearDropTarget();
        if (
          !hoveredHeader ||
          hoveredHeader === header ||
          isAdminDatatableUtilityHeader(hoveredHeader) ||
          !isAdminDatatableColumnReorderable(hoveredHeader) ||
          getAdminDatatableColumnPinSide(datatable, getAdminDatatableColumnMeta(datatable, '', '', sourceIndex)) !==
            getAdminDatatableColumnPinSide(datatable, getAdminDatatableColumnMeta(datatable, '', '', Number(hoveredHeader.dataset.columnIndex)))
        ) {
          dropTarget = null;
          return;
        }

        dropTarget = hoveredHeader;
        dropSide = getAdminDatatableReorderDropSide(dropTarget, moveEvent.clientX);
        dropTarget.classList.add(
          "admin-col-drop-target",
          dropSide === "after" ? "admin-col-drop-after" : "admin-col-drop-before"
        );
        positionAdminDatatableInsertionMarker(
          insertionMarker,
          tableElement,
          dropTarget,
          dropSide
        );
      }

      function onPointerUp(upEvent) {
        if (upEvent.pointerId === pointerId) {
          finishDrag(dragging && Boolean(dropTarget));
        }
      }

      function onPointerCancel(cancelEvent) {
        if (cancelEvent.pointerId === pointerId) {
          finishDrag(false);
        }
      }

      function onLostPointerCapture(captureEvent) {
        if (captureEvent.pointerId === pointerId) {
          finishDrag(false);
        }
      }

      function onDragKeyDown(keyEvent) {
        if (keyEvent.key === "Escape") {
          keyEvent.preventDefault();
          finishDrag(false);
        }
      }

      function onWindowBlur() {
        finishDrag(false);
      }

      document.addEventListener("pointermove", onPointerMove, { passive: false });
      document.addEventListener("pointerup", onPointerUp);
      document.addEventListener("pointercancel", onPointerCancel);
      document.addEventListener("keydown", onDragKeyDown);
      handle.addEventListener("lostpointercapture", onLostPointerCapture);
      window.addEventListener("blur", onWindowBlur);
      window.addEventListener("pagehide", onWindowBlur);
    });
  });
}

function syncAdminDatatableSortUI(datatable, tableElement) {
  const sortState = datatable?._triplanSortState || { col: "", dir: "none" };

  tableElement.querySelectorAll("thead th").forEach((header) => {
    if (isAdminDatatableUtilityHeader(header)) {
      return;
    }

    const headerKey = header.dataset.columnKey || header.dataset.colName || "";
    const isActive =
      sortState.dir !== "none" &&
      sortState.col &&
      sortState.col === headerKey;

    header.classList.toggle("col-sort-asc", isActive && sortState.dir === "asc");
    header.classList.toggle("col-sort-desc", isActive && sortState.dir === "desc");

    if (isActive) {
      header.setAttribute("aria-sort", sortState.dir === "desc" ? "descending" : "ascending");
    } else {
      header.removeAttribute("aria-sort");
    }

    let indicator = header.querySelector('.crm-column-sort-indicator');
    if (isActive) {
      if (!indicator) {
        indicator = document.createElement('i');
        indicator.setAttribute('aria-hidden', 'true');
      }
      indicator.className = `crm-column-sort-indicator fa-solid fa-arrow-${sortState.dir === 'asc' ? 'up' : 'down'}`;
      // Keep the cue outside the ellipsized title, including narrow sticky cells.
      (header.querySelector('.dt-column-header') || header).append(indicator);
    } else indicator?.remove();

    const isOrderable = header.dataset.orderable === "true";
    const isDisabled = !isOrderable || Boolean(datatable?._triplanBulkCommunicationRunning);
    const columnLabel = getAdminDatatableReorderColumnLabel(header);
    header.querySelectorAll(".col-menu-sort-item").forEach((sortButton) => {
      const direction = sortButton.dataset.sortDirection;
      const actionText = direction === "asc" ? CrmNextI18n.t("Trier par ordre croissant") : CrmNextI18n.t("Trier par ordre décroissant");
      const selected = isActive && sortState.dir === direction;
      sortButton.disabled = isDisabled;
      sortButton.classList.toggle("disabled", !isOrderable);
      sortButton.classList.toggle("active", selected);
      sortButton.setAttribute("aria-pressed", String(Boolean(selected)));
      sortButton.title = isOrderable ? actionText : CrmNextI18n.t("Tri non disponible");
      sortButton.setAttribute(
        "aria-label",
        isOrderable
          ? `${actionText} \u2014 ${columnLabel}`
          : CrmNextI18n.t('Tri non disponible — {column}', {column: columnLabel})
      );
    });

    const menuButton = header.querySelector(".col-menu-btn");
    if (menuButton) {
      const activeDirection = isActive ? sortState.dir : "none";
      const menuLabel =
        activeDirection === "asc"
          ? CrmNextI18n.t("Options de la colonne {column}, tri croissant", {column: columnLabel})
          : activeDirection === "desc"
            ? CrmNextI18n.t("Options de la colonne {column}, tri décroissant", {column: columnLabel})
            : CrmNextI18n.t("Options de la colonne {column}", {column: columnLabel});
      menuButton.dataset.sortDir = activeDirection;
      menuButton.classList.toggle("has-active-sort", isActive);
      menuButton.setAttribute("aria-label", menuLabel);
    }
  });
}

function toggleAdminDatatableColumnSort(
  datatable,
  tableElement,
  header,
  sortPrefsKey,
  { dropdown = null, direction = null } = {}
) {
  const isOrderable = header?.dataset?.orderable === "true";
  if (
    !datatable ||
    !tableElement ||
    !header ||
    !sortPrefsKey ||
    !isOrderable ||
    datatable._triplanBulkCommunicationRunning
  ) {
    return false;
  }

  if (datatable._triplanSelectedIds?.size) {
    clearAdminDatatableBulkSelection(datatable);
  }

  const columnKey = header.dataset.columnKey || header.dataset.colName || "";
  const currentDir =
    datatable._triplanSortState?.col === columnKey
      ? datatable._triplanSortState?.dir || "none"
      : "none";
  const nextDir = direction === "asc" || direction === "desc"
    ? direction
    : currentDir === "none" ? "asc" : currentDir === "asc" ? "desc" : "none";

  if (nextDir === "none") {
    datatable._triplanSortState = { col: "", dir: "none" };
    userPrefs[sortPrefsKey] = {};
  } else {
    datatable._triplanSortState = { col: columnKey, dir: nextDir };
    userPrefs[sortPrefsKey] = { col: columnKey, dir: nextDir };
  }

  if (dropdown) {
    closeAdminColMenuDropdown(dropdown);
  }

  syncAdminDatatableSortUI(datatable, tableElement);
  updateUserPrefs();

  if (datatable._triplanLocalDataSort) {
    datatable._triplanLocalReload(true);
  } else if (datatable._triplanServerSort) {
    if (datatable.ajax && typeof datatable.ajax.reload === "function") {
      datatable.ajax.reload(null, true);
    }
  } else {
    applyDOMSort(datatable, tableElement);
    validateAdminDatatableAlignment(datatable, tableElement);
  }

  logAdminDatatableDebug("column-sort-toggled", {
    key: getAdminDatatableDebugKey(datatable),
    columnKey,
    nextDir,
  });
  return true;
}


// Explicit formats only: never let Date.parse interpret a French day as a month.
function parseAdminDatatableSortDate(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value !== 'string') return null;
  const text = value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const clock = text.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/);
  if (clock && Number(clock[1]) < 24) return (Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] || 0)) * 1000;
  let match, year, month, day, time = '';
  if ((match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[t\s](.+))?$/))) {
    [, year, month, day, time = ''] = match;
  } else if ((match = text.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:\s+(.+))?$/))) {
    [, day, month, year, time = ''] = match;
  } else if ((match = text.match(/^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})(?:\s+(.+))?$/))) {
    const months = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
    [, day, , year, time = ''] = match;
    const english = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const index = months.findIndex((name, i) => [name, english[i]].some(month => month === match[2] || (match[2].length >= 3 && month.startsWith(match[2]))));
    if (index < 0) return null;
    month = index + 1;
  } else return null;
  year = Number(year); month = Number(month); day = Number(day);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  if (!time) return calendar.getTime();
  time = time.replace(/^a\s+/, '').replace('h', ':');
  if (!/^\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:z|[+-]\d{2}:?\d{2})?$/.test(time)) return null;
  const timestamp = Date.parse(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${time.toUpperCase()}${/(?:z|[+-]\d{2}:?\d{2})$/.test(time) ? '' : 'Z'}`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function compareAdminDatatableSortValues(left, right, direction = 'asc', column = {}) {
  const isDate = /date|time/.test(String(column.sortType || column.type || column.filterConfig?.type || ''))
    || /(?:^|_)(?:date|created_at|updated_at|start|end|last_login)(?:$|_)/.test(String(column.name || column.data || column.columnKey || ''));
  const leftDate = parseAdminDatatableSortDate(left), rightDate = parseAdminDatatableSortDate(right);
  const dateValues = isDate || (leftDate !== null && rightDate !== null);
  const empty = value => value == null || ['', '—', '-'].includes(String(value).trim());
  const leftEmpty = empty(left) || (dateValues && leftDate === null && typeof left !== 'number');
  const rightEmpty = empty(right) || (dateValues && rightDate === null && typeof right !== 'number');
  if (leftEmpty || rightEmpty) return leftEmpty === rightEmpty ? 0 : leftEmpty ? 1 : -1;
  const a = dateValues ? leftDate ?? left : left;
  const b = dateValues ? rightDate ?? right : right;
  const numeric = value => typeof value === 'number' ? value : /^-?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?(?:\s*(?:MAD|DH|%))?$/i.test(String(value).trim())
    ? Number(String(value).replace(/\s|\u00a0|\u202f|MAD|DH|%/gi, '').replace(',', '.')) : NaN;
  const an = numeric(a), bn = numeric(b);
  const result = Number.isFinite(an) && Number.isFinite(bn) ? an - bn
    : String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' });
  return direction === 'desc' ? -result : result;
}

function compareAdminDatatableRowsByColumn(leftRow, rightRow, columnIndex, direction) {
  const table = leftRow?.closest('table');
  const header = table?.querySelectorAll('thead th')[columnIndex];
  const dt = table?._triplanDatatable || table?._panelTableDatatable;
  const column = dt?._triplanColumnsMeta?.find(meta =>
    (meta.columnKey || meta.name || meta.data) === (header?.dataset.columnKey || header?.dataset.colName)) ||
    { columnKey: header?.dataset.columnKey || header?.dataset.colName };
  const value = row => {
    const data = dt?.row?.(row)?.data?.();
    if (data && column.data) {
      const raw = typeof column.data === 'function' ? column.data(data) : data[column.data];
      return typeof column.render === 'function' ? column.render(raw, 'sort', data) : raw;
    }
    const cell = row?.cells?.[columnIndex];
    return cell?.dataset.order ?? cell?.dataset.sort ?? cell?.querySelector('time[datetime]')?.dateTime ?? cell?.textContent?.trim() ?? '';
  };
  return compareAdminDatatableSortValues(value(leftRow), value(rightRow), direction, column);
}

window.compareAdminDatatableSortValues = compareAdminDatatableSortValues;
window.compareAdminDatatableRowsByColumn = compareAdminDatatableRowsByColumn;

function getPanelTableRowBlocks(tableElement) {
  const tbody = tableElement?.querySelector?.("tbody");
  if (!(tbody instanceof HTMLElement)) {
    return [];
  }

  const rows = Array.from(tbody.querySelectorAll("tr"));
  const blocks = [];
  let currentGroupedBlock = null;

  rows.forEach((row, index) => {
    const groupKey = String(row.dataset.panelRowGroup || "").trim();
    if (!groupKey) {
      currentGroupedBlock = null;
      blocks.push({
        key: `row-${index}`,
        rows: [row],
        anchorRow: row,
        grouped: false,
      });
      return;
    }

    if (!currentGroupedBlock || currentGroupedBlock.key !== groupKey) {
      currentGroupedBlock = {
        key: groupKey,
        rows: [],
        anchorRow: null,
        grouped: true,
      };
      blocks.push(currentGroupedBlock);
    }

    currentGroupedBlock.rows.push(row);
    if (!currentGroupedBlock.anchorRow || row.dataset.panelRowDetail !== "1") {
      currentGroupedBlock.anchorRow = row;
    }
  });

  return blocks.map((block) => ({
    ...block,
    anchorRow: block.anchorRow || block.rows[0] || null,
  }));
}

function applyGroupedPanelTableSort(datatable, tableElement, columnIndex, direction) {
  const tbody = tableElement?.querySelector?.("tbody");
  if (!(tbody instanceof HTMLElement)) {
    return false;
  }

  const blocks = getPanelTableRowBlocks(tableElement);
  if (!blocks.some((block) => block.grouped && block.rows.length > 1)) {
    return false;
  }

  blocks.sort((leftBlock, rightBlock) =>
    compareAdminDatatableRowsByColumn(
      leftBlock.anchorRow,
      rightBlock.anchorRow,
      columnIndex,
      direction
    )
  );

  blocks.forEach((block) => {
    block.rows.forEach((row) => tbody.appendChild(row));
  });

  if (typeof window.syncPanelTablePagination === "function") {
    window.syncPanelTablePagination(tableElement);
  }

  logAdminDatatableDebug("grouped-panel-sort-applied", {
    key: getAdminDatatableDebugKey(datatable),
    sortDir: direction,
    groupCount: blocks.length,
  });

  return true;
}

function getPanelTablePaginationState(tableElement) {
  if (!tableElement) {
    return null;
  }

  if (!tableElement._panelTablePaginationState) {
    tableElement._panelTablePaginationState = {
      currentPage: 1,
      pageSize: 20,
    };
  }

  return tableElement._panelTablePaginationState;
}

function getPanelTablePaginationRange(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) {
    pages.push("ellipsis-start");
  }

  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }

  if (end < totalPages - 1) {
    pages.push("ellipsis-end");
  }

  pages.push(totalPages);
  return pages;
}

function ensurePanelTablePaginationContainer(tableElement, opts = {}) {
  const datatable = tableElement?._panelTableDatatable || null;
  const explicitContainer = opts.paginationContainer || datatable?._triplanPaginationContainer;
  if (explicitContainer instanceof HTMLElement) {
    return explicitContainer;
  }

  const wrap = tableElement?.closest?.(".crm-related-panel__table-wrap") ||
    tableElement?.closest?.(".admin-datatable-scroll-shell") || tableElement;
  if (!(wrap instanceof HTMLElement)) return null;

  let container = wrap.nextElementSibling;
  if (!(container instanceof HTMLElement) || !container.classList.contains("crm-panel-table-pagination")) {
    container = document.createElement("div");
    container.className = "crm-panel-table-pagination";
    container.hidden = true;
    wrap.insertAdjacentElement("afterend", container);
  }

  if (datatable) {
    datatable._triplanPaginationContainer = container;
  }

  return container;
}

function syncPanelTablePagination(tableElement, opts = {}) {
  if (!(tableElement instanceof HTMLElement)) {
    return null;
  }

  const datatable = tableElement._panelTableDatatable || null;
  if (!datatable?._triplanPlainTable) {
    return null;
  }

  const state = getPanelTablePaginationState(tableElement);
  if (!state) {
    return null;
  }

  const paginate =
    opts.paginate === false
      ? false
      : datatable?._triplanPaginate === false
      ? false
      : true;
  const pageSize = Math.max(
    1,
    Number(opts.pageSize || datatable?._triplanPageSize || state.pageSize || 20) || 20
  );
  const container = ensurePanelTablePaginationContainer(tableElement, opts);

  state.pageSize = pageSize;
  if (datatable) {
    datatable._triplanPageSize = pageSize;
    datatable._triplanPaginate = paginate;
  }

  const allBlocks = getPanelTableRowBlocks(tableElement).filter(block =>
    !block.anchorRow?.querySelector('td[colspan]') || block.grouped
  );
  const query = String(datatable._triplanSearch || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const blocks = allBlocks.filter(block => {
    const text = block.rows.map(row => Array.from(row.cells).filter(cell => cell.style.display !== 'none').map(cell => cell.textContent).join(' ')).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const matches = !query || text.includes(query);
    block.rows.forEach(row => { row.style.display = matches ? '' : 'none'; row.dataset.panelSearchHidden = matches ? '0' : '1'; });
    return matches;
  });
  const totalItems = blocks.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const requestedPage = Number(opts.page || state.currentPage || 1) || 1;
  const currentPage = Math.min(totalPages, Math.max(1, requestedPage));
  const startIndex = paginate ? (currentPage - 1) * pageSize : 0;
  const endIndex = paginate ? startIndex + pageSize : totalItems;

  state.currentPage = currentPage;

  blocks.forEach((block, blockIndex) => {
    const visible = !paginate || (blockIndex >= startIndex && blockIndex < endIndex);
    block.rows.forEach((row) => {
      row.dataset.panelPageHidden = visible ? "0" : "1";
      row.style.display = visible ? "" : "none";
    });
  });

  if (!(container instanceof HTMLElement)) {
    return {
      currentPage,
      totalPages,
      totalItems,
      pageSize,
    };
  }

  const startItem = totalItems ? startIndex + 1 : 0;
  const endItem = Math.min(totalItems, endIndex);
  container.hidden = false;
  container.classList.add('crm-table-footer');
  container.innerHTML = `
    <span class="crm-table-total">${CrmNextI18n.t('Total : {count}', {count: CrmNextI18n.number(totalItems)})}</span>
    <nav class="crm-table-pager" aria-label="${CrmNextI18n.t('Pagination du tableau')}">
      <button type="button" class="crm-table-icon" aria-label="${CrmNextI18n.t('Page précédente')}"
        data-panel-table-page="${Math.max(1, currentPage - 1)}" ${!paginate || currentPage <= 1 ? 'disabled' : ''}>
        <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
      </button>
      <span class="crm-table-range" aria-live="polite">${CrmNextI18n.t('{start} à {end}', {start: CrmNextI18n.number(startItem), end: CrmNextI18n.number(endItem)})}</span>
      <button type="button" class="crm-table-icon" aria-label="${CrmNextI18n.t('Page suivante')}"
        data-panel-table-page="${Math.min(totalPages, currentPage + 1)}" ${!paginate || currentPage >= totalPages ? 'disabled' : ''}>
        <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
      </button>
    </nav>
  `;

  if (container.dataset.bound !== "true") {
    container.dataset.bound = "true";
    container.addEventListener("click", (event) => {
      const button = event.target.closest("[data-panel-table-page]");
      if (!(button instanceof HTMLButtonElement) || button.disabled) {
        return;
      }

      const targetTable = container._panelTableTarget;
      if (!(targetTable instanceof HTMLElement)) {
        return;
      }

      const nextPage = Math.max(1, Number(button.dataset.panelTablePage || 1) || 1);
      const paginationState = getPanelTablePaginationState(targetTable);
      if (!paginationState) {
        return;
      }

      paginationState.currentPage = nextPage;
      window.syncPanelTablePagination(targetTable);
    });
  }

  container._panelTableTarget = tableElement;
  return {
    currentPage,
    totalPages,
    totalItems,
    pageSize,
  };
}

window.syncPanelTablePagination = syncPanelTablePagination;

function enableAdminDatatableColumnSort(datatable, tableElement, sortPrefsKey) {
  if (!datatable || !tableElement || !sortPrefsKey) {
    return;
  }

  annotateAdminDatatableCells(tableElement);

  const savedSort = (typeof userPrefs[sortPrefsKey] === "object" && userPrefs[sortPrefsKey]) || {};
  if (savedSort.col && savedSort.dir && savedSort.dir !== "none") {
    datatable._triplanSortState = { col: savedSort.col, dir: savedSort.dir };
  }

  tableElement.querySelectorAll("thead th").forEach((header) => {
    if (isAdminDatatableUtilityHeader(header)) {
      header.querySelector(".admin-col-actions")?.remove();
      return;
    }

    // Sorting is available only from the column menu, on every screen size.
    header.querySelectorAll(".col-sort-btn").forEach(button => button.remove());
  });

  syncAdminDatatableSortUI(datatable, tableElement);
}

function applyDOMSort(datatable, tableElement) {
  // Server-sorted tables order the whole dataset on the server; skip the
  // per-page DOM sort so it doesn't reorder just the visible page.
  if (datatable?._triplanServerSort || datatable?._triplanLocalDataSort) {
    return;
  }

  const tbody = tableElement.querySelector("tbody");
  if (!tbody) {
    return;
  }

  const sortState = datatable._triplanSortState;
  const dir = sortState?.dir || "none";

  if (dir === "none") {
    // Restore original server order
    const unsorted = datatable._triplanUnsortedRows;
    if (unsorted && unsorted.length) {
      unsorted.forEach((row) => tbody.appendChild(row));
    }
    if (typeof window.applyRelatedLeadTableState === "function") {
      window.applyRelatedLeadTableState(datatable, tableElement);
    }
    logAdminDatatableDebug("column-sort-reset", {
      key: getAdminDatatableDebugKey(datatable),
    });
    if (typeof window.syncPanelTablePagination === "function") {
      window.syncPanelTablePagination(tableElement);
    }
    return;
  }

  // Find visual column index by col name
  const headers = Array.from(tableElement.querySelectorAll("thead th"));
  const colIdx = headers.findIndex(
    (h) =>
      h.dataset.columnKey === sortState.col || h.dataset.colName === sortState.col
  );
  if (colIdx === -1) {
    logAdminDatatableDebug("column-sort-column-missing", {
      key: getAdminDatatableDebugKey(datatable),
      sortColumn: sortState.col,
    }, "warn");
    return;
  }

  if (
    datatable?._triplanRelatedGroupsEnabled &&
    typeof window.applyRelatedLeadGroupedSort === "function" &&
    window.applyRelatedLeadGroupedSort(datatable, tableElement, colIdx, dir)
  ) {
    if (typeof window.syncPanelTablePagination === "function") {
      window.syncPanelTablePagination(tableElement);
    }
    return;
  }

  if (applyGroupedPanelTableSort(datatable, tableElement, colIdx, dir)) {
    return;
  }

  const rows = Array.from(tbody.querySelectorAll("tr"));
  rows.sort((a, b) => {
    return compareAdminDatatableRowsByColumn(a, b, colIdx, dir);
  });

  rows.forEach((row) => tbody.appendChild(row));

  if (typeof window.applyRelatedLeadTableState === "function") {
    window.applyRelatedLeadTableState(datatable, tableElement);
  }
  if (typeof window.syncPanelTablePagination === "function") {
    window.syncPanelTablePagination(tableElement);
  }

  logAdminDatatableDebug("column-sort-applied", {
    key: getAdminDatatableDebugKey(datatable),
    sortColumn: sortState.col,
    sortDir: dir,
    rowCount: rows.length,
  });
}

function filterDatatableRowsLocally(tableElement, query) {
  const tbody = tableElement.querySelector("tbody");
  if (!tbody) {
    return;
  }

  Array.from(tbody.querySelectorAll("tr")).forEach((row) => {
    if (!query) {
      delete row.dataset.localSearchMatch;
      row.style.display = "";
      return;
    }
    const isMatch = row.textContent.toLowerCase().includes(query);
    row.dataset.localSearchMatch = isMatch ? "1" : "0";
    row.style.display = isMatch ? "" : "none";
  });
}

function initLocalDatatableSearch(datatable, tableElement, hostSelector) {
  // DataTables renders its search input after init — wait one frame
  requestAnimationFrame(() => {
    const host = typeof hostSelector === "string" ? document.querySelector(hostSelector) : null;
    const dtSearch = host?.querySelector(".dt-search input, .dataTables_filter input");
    if (!dtSearch) {
      return;
    }

    // Replace input to remove DataTables' own event listeners (no AJAX on type)
    const clone = dtSearch.cloneNode(true);
    dtSearch.parentNode.replaceChild(clone, dtSearch);
    clone.value = "";
    datatable._triplanSearchInput = clone;
    datatable._triplanSearchQuery = "";

    clone.addEventListener("input", () => {
      const query = clone.value.toLowerCase().trim();
      if (datatable._triplanBulkCommunicationRunning) {
        clone.value = datatable._triplanSearchQuery || "";
        return;
      }
      if (
        query !== (datatable._triplanSearchQuery || "") &&
        datatable._triplanSelectedIds?.size
      ) {
        clearAdminDatatableBulkSelection(datatable);
      }
      datatable._triplanSearchQuery = query;
      filterDatatableRowsLocally(tableElement, query);
      if (typeof window.applyRelatedLeadTableState === "function") {
        window.applyRelatedLeadTableState(datatable, tableElement);
      }
      _adminBulkUpdateSelectAllState(tableElement);
    });
  });
}

let _adminColMenuOpenDropdown = null;
let _adminColMenuPortal = null;

function closeAdminDatatableColumnMenus(datatable = null) {
  const dropdown = _adminColMenuOpenDropdown;
  if (
    !dropdown ||
    (datatable && dropdown._triplanDatatable !== datatable)
  ) {
    return false;
  }

  closeAdminColMenuDropdown(dropdown);
  return true;
}

window.closeAdminDatatableColumnMenus = closeAdminDatatableColumnMenus;

function getAdminColMenuPortal() {
  if (!_adminColMenuPortal) {
    _adminColMenuPortal = document.createElement("div");
    _adminColMenuPortal.id = "crm-col-menu-portal";
    _adminColMenuPortal.style.cssText = "position:fixed;top:0;left:0;z-index:9999;pointer-events:none;";
    document.body.appendChild(_adminColMenuPortal);
  }
  return _adminColMenuPortal;
}

function getFirstVisibleAdminColMenuControl(dropdown) {
  return Array.from(
    dropdown?.querySelectorAll?.(
      'summary, input:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    ) || []
  ).find((control) => {
    const style = window.getComputedStyle(control);
    const collapsed = control.closest('details:not([open])');
    return (!collapsed || control === collapsed.querySelector('summary')) && !control.hidden && style.display !== "none" && style.visibility !== "hidden";
  }) || null;
}

function openAdminColMenuDropdown(dropdown, triggerBtn) {
  if (_adminColMenuOpenDropdown && _adminColMenuOpenDropdown !== dropdown) {
    closeAdminColMenuDropdown(_adminColMenuOpenDropdown);
  }

  const portal = getAdminColMenuPortal();
  portal.style.pointerEvents = "auto";

  // Teleport to portal so overflow:auto on table container doesn't clip it
  dropdown._colMenuOriginalParent = dropdown.parentNode;
  portal.appendChild(dropdown);

  const MIN_WIDTH = 180;
  const positionDropdown = () => {
    if (!dropdown.classList.contains("open")) {
      return;
    }
    if (
      !triggerBtn.isConnected ||
      (dropdown._colMenuOriginalParent &&
        !dropdown._colMenuOriginalParent.isConnected)
    ) {
      closeAdminColMenuDropdown(dropdown);
      return;
    }
    const rect = triggerBtn.getBoundingClientRect();
    const dropW = Math.max(dropdown.offsetWidth || MIN_WIDTH, MIN_WIDTH);
    let left = rect.right - dropW;
    if (left < 8) {
      left = rect.left;
    }
    if (left + dropW > window.innerWidth - 8) {
      left = window.innerWidth - dropW - 8;
    }
    const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - dropdown.offsetHeight - 8));
    dropdown.style.top = `${top}px`;
    dropdown.style.left = `${left}px`;
    dropdown.querySelectorAll('.crm-column-submenu[open]').forEach(group => group._positionSubmenu?.());
  };

  dropdown.style.position = "fixed";
  dropdown.style.right = "auto";
  dropdown.classList.add("open");
  dropdown._colMenuTrigger = triggerBtn;
  triggerBtn?.setAttribute?.("aria-expanded", "true");
  _adminColMenuOpenDropdown = dropdown;

  positionDropdown();
  dropdown._colMenuReposition = positionDropdown;
  window.addEventListener("scroll", positionDropdown, { capture: true, passive: true });
  window.addEventListener("resize", positionDropdown, { passive: true });

  window.requestAnimationFrame(() => {
    if (!dropdown.classList.contains("open")) {
      return;
    }
    getFirstVisibleAdminColMenuControl(dropdown)?.focus?.();
  });

  logAdminDatatableDebug("column-menu-opened", {
    triggerLabel: triggerBtn?.getAttribute?.("aria-label") || "",
  });
}

function closeAdminColMenuDropdown(dropdown, { focusFallback = null } = {}) {
  if (!dropdown) {
    return;
  }

  const trigger = dropdown._colMenuTrigger || null;
  const shouldRestoreFocus = dropdown.contains(document.activeElement);
  dropdown._triplanFilterControl?.close?.();
  dropdown.querySelectorAll('.crm-column-submenu').forEach(group => group._closeSubmenu?.());
  dropdown.classList.remove("open");
  trigger?.setAttribute?.("aria-expanded", "false");
  dropdown._colMenuTrigger = null;

  if (dropdown._colMenuReposition) {
    window.removeEventListener("scroll", dropdown._colMenuReposition, { capture: true });
    window.removeEventListener("resize", dropdown._colMenuReposition);
    dropdown._colMenuReposition = null;
  }

  if (dropdown._colMenuOriginalParent) {
    dropdown._colMenuOriginalParent.appendChild(dropdown);
    dropdown._colMenuOriginalParent = null;
  }

  if (_adminColMenuPortal) {
    _adminColMenuPortal.style.pointerEvents = "none";
  }

  if (_adminColMenuOpenDropdown === dropdown) {
    _adminColMenuOpenDropdown = null;
  }

  if (shouldRestoreFocus) {
    const focusTarget = focusFallback?.isConnected ? focusFallback : trigger;
    focusTarget?.isConnected && focusTarget.focus();
  }

  logAdminDatatableDebug("column-menu-closed");
}

function renderAdminDatatableTextFilterControl(filterBody, filterValue, filterConfig = {}) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "col-menu-filter-input";
  input.placeholder = filterConfig.placeholder || CrmNextI18n.t("Valeurs séparées par des virgules");
  input.value = getAdminDatatableColumnFilterValues(filterValue).join(", ");
  input.addEventListener("click", (event) => event.stopPropagation());

  filterBody.appendChild(input);

  const suggestions = Array.isArray(filterConfig.suggestions)
    ? filterConfig.suggestions.map((value) => String(value || "").trim()).filter(Boolean)
    : [];
  if (suggestions.length) {
    const listId = `col-filter-suggestions-${Math.random().toString(36).slice(2, 10)}`;
    const datalist = document.createElement("datalist");
    datalist.id = listId;
    suggestions.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      datalist.appendChild(option);
    });
    input.setAttribute("list", listId);
    filterBody.appendChild(datalist);
  }

  if (filterConfig.helperText) {
    const helper = document.createElement("small");
    helper.className = "col-menu-filter-helper";
    helper.textContent = filterConfig.helperText;
    filterBody.appendChild(helper);
  }

  return {
    getValue() {
      const values = splitAdminDatatableFilterValues(input.value);
      if (!values.length) {
        return null;
      }

      if (filterConfig.storeAsString) {
        return values.join(", ");
      }

      return {
        type: filterConfig.type || "text-multi",
        values,
      };
    },
    clear() {
      input.value = "";
    },
    bindEnter(triggerApply) {
      input.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          triggerApply();
        }
      });
    },
  };
}

function renderAdminDatatableLegacyTextFilterControl(filterBody, filterValue) {
  return renderAdminDatatableTextFilterControl(filterBody, filterValue, {
    placeholder: CrmNextI18n.t("Valeur…"),
    storeAsString: true,
  });
}

function renderAdminDatatableDateFilterControl(filterBody, filterValue) {
  const wrapper = document.createElement("div");
  wrapper.className = "col-menu-filter-date";

  const inputRow = document.createElement("div");
  inputRow.className = "col-menu-filter-date-row";

  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.className = "col-menu-filter-input";
  dateInput.addEventListener("click", (event) => event.stopPropagation());

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "col-menu-add-btn";
  addButton.textContent = CrmNextI18n.t("Ajouter");

  const chips = document.createElement("div");
  chips.className = "col-menu-filter-chip-list";

  const selectedDates = new Set(getAdminDatatableColumnFilterValues(filterValue));

  const renderChips = () => {
    chips.innerHTML = "";
    Array.from(selectedDates)
      .sort()
      .forEach((value) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "col-menu-filter-chip";
        chip.innerHTML = `${formatAdminDatatableFilterDateLabel(value)} <span aria-hidden="true">&times;</span>`;
        chip.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          selectedDates.delete(value);
          renderChips();
        });
        chips.appendChild(chip);
      });
  };

  const addCurrentDate = () => {
    if (!dateInput.value) {
      return;
    }

    selectedDates.add(dateInput.value);
    dateInput.value = "";
    renderChips();
  };

  addButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    addCurrentDate();
  });

  dateInput.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      addCurrentDate();
    }
  });

  inputRow.appendChild(dateInput);
  inputRow.appendChild(addButton);
  wrapper.appendChild(inputRow);
  wrapper.appendChild(chips);
  filterBody.appendChild(wrapper);
  renderChips();

  return {
    getValue() {
      const values = new Set(selectedDates);
      if (dateInput.value) {
        values.add(dateInput.value);
      }

      const normalizedValues = Array.from(values).sort();
      if (!normalizedValues.length) {
        return null;
      }

      return {
        type: "date-multi",
        values: normalizedValues,
      };
    },
    clear() {
      selectedDates.clear();
      dateInput.value = "";
      renderChips();
    },
    bindEnter() {},
  };
}

function renderAdminDatatableDateRangeFilterControl(filterBody, filterValue, filterConfig = {}) {
  if (window.TriplanTableRangeFilters) {
    return window.TriplanTableRangeFilters.dateControl(filterBody, filterValue, filterConfig);
  }
  const wrapper = document.createElement("div");
  wrapper.className = "col-menu-filter-date";

  const bounds = getAdminDatatableDateRangeBounds(filterValue);

  const startLabel = document.createElement("label");
  startLabel.className = "col-menu-filter-label";
  startLabel.textContent = "Du";

  const startInput = document.createElement("input");
  startInput.type = "date";
  startInput.className = "col-menu-filter-input";
  startInput.value = bounds.start;
  startInput.addEventListener("click", (event) => event.stopPropagation());

  const endLabel = document.createElement("label");
  endLabel.className = "col-menu-filter-label";
  endLabel.textContent = "Au";

  const endInput = document.createElement("input");
  endInput.type = "date";
  endInput.className = "col-menu-filter-input";
  endInput.value = bounds.end;
  endInput.addEventListener("click", (event) => event.stopPropagation());

  wrapper.appendChild(startLabel);
  wrapper.appendChild(startInput);
  wrapper.appendChild(endLabel);
  wrapper.appendChild(endInput);
  filterBody.appendChild(wrapper);

  // Quick presets (today / this week / this month / this year).
  const toIsoDate = (date) => {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };
  const computeDateRangePreset = (key) => {
    const now = new Date();
    if (key === "today") {
      return [toIsoDate(now), toIsoDate(now)];
    }
    if (key === "week") {
      const day = (now.getDay() + 6) % 7; // Monday = 0
      const start = new Date(now);
      start.setDate(now.getDate() - day);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return [toIsoDate(start), toIsoDate(end)];
    }
    if (key === "month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return [toIsoDate(start), toIsoDate(end)];
    }
    // year
    return [
      toIsoDate(new Date(now.getFullYear(), 0, 1)),
      toIsoDate(new Date(now.getFullYear(), 11, 31)),
    ];
  };

  // Captured from bindEnter() so a preset click can apply the filter directly.
  let applyTrigger = null;

  const presets = document.createElement("div");
  presets.className = "col-menu-filter-presets";
  [
    { key: "today", label: "Aujourd'hui" },
    { key: "week", label: CrmNextI18n.t("Cette semaine") },
    { key: "month", label: CrmNextI18n.t("Ce mois") },
    { key: "year", label: CrmNextI18n.t("Cette annee") },
  ].forEach(({ key, label }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "col-menu-filter-preset";
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const [start, end] = computeDateRangePreset(key);
      startInput.value = start;
      endInput.value = end;
      // Apply the filter immediately when a preset is chosen.
      if (typeof applyTrigger === "function") {
        applyTrigger();
      }
    });
    presets.appendChild(button);
  });
  filterBody.appendChild(presets);

  const stopPropagation = (event) => {
    event.stopPropagation();
  };

  startInput.addEventListener("keydown", stopPropagation);
  endInput.addEventListener("keydown", stopPropagation);

  return {
    getValue() {
      const start = startInput.value.trim();
      const end = endInput.value.trim();

      if (!start && !end) {
        return null;
      }

      return {
        type: "date-range",
        start,
        end,
        values: [start, end].filter(Boolean),
      };
    },
    clear() {
      startInput.value = "";
      endInput.value = "";
    },
    bindEnter(triggerApply) {
      applyTrigger = triggerApply;
    },
  };
}

function renderAdminDatatableMultiSelectFilterControl(
  filterBody,
  filterValue,
  filterConfig,
  columnMeta
) {
  const wrapper = document.createElement("div");
  wrapper.className = "col-menu-filter-select";

  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.className = "col-menu-filter-input";
  searchInput.placeholder = CrmNextI18n.t("Filtrer les options");
  searchInput.setAttribute("aria-label", CrmNextI18n.t("Filtrer les options"));
  searchInput.addEventListener("click", (event) => event.stopPropagation());

  const optionsList = document.createElement("div");
  optionsList.className = "col-menu-filter-options";
  optionsList.textContent = CrmNextI18n.t("Chargement…");

  wrapper.appendChild(searchInput);
  wrapper.appendChild(optionsList);
  filterBody.appendChild(wrapper);

  const selectedValues = new Set(getAdminDatatableColumnFilterValues(filterValue));
  let optionRows = [];

  const updateSearch = () => {
    const query = normalizeAdminDatatableFilterText(searchInput.value);
    optionRows.forEach(({ row, label }) => {
      row.hidden =
        query !== "" && !normalizeAdminDatatableFilterText(label).includes(query);
    });
  };

  searchInput.addEventListener("input", updateSearch);

  resolveAdminDatatableFilterOptions(columnMeta).then((options) => {
    optionsList.innerHTML = "";
    optionRows = [];

    if (!options.length) {
      const empty = document.createElement("div");
      empty.className = "col-menu-filter-empty";
      empty.textContent = CrmNextI18n.t("Aucune option disponible");
      optionsList.appendChild(empty);
      return;
    }

    options.forEach((option, index) => {
      const optionValue = String(option.value || "").trim();
      if (!optionValue) {
        return;
      }

      const optionId = `col-filter-${sanitizeAdminDomId(columnMeta.columnKey)}-${index}`;
      const row = document.createElement("label");
      row.className = "col-menu-filter-option";
      row.setAttribute("for", optionId);

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "form-check-input";
      checkbox.id = optionId;
      checkbox.value = optionValue;
      checkbox.checked = selectedValues.has(optionValue);
      checkbox.addEventListener("click", (event) => event.stopPropagation());

      const label = document.createElement("span");
      label.textContent = option.label || optionValue;

      row.appendChild(checkbox);
      row.appendChild(label);
      optionsList.appendChild(row);
      optionRows.push({ row, label: label.textContent, checkbox });
    });

    updateSearch();
  });

  return {
    getValue() {
      const selected = optionRows
        .filter(({ checkbox }) => checkbox.checked)
        .map(({ checkbox, label }) => ({
          value: checkbox.value,
          label,
        }));

      if (!selected.length) {
        return null;
      }

      return {
        type: filterConfig.type || "multi-select",
        values: selected.map((item) => item.value),
        labels: selected.map((item) => item.label),
      };
    },
    clear() {
      searchInput.value = "";
      selectedValues.clear();
      optionRows.forEach(({ checkbox, row }) => {
        checkbox.checked = false;
        row.hidden = false;
      });
    },
    bindEnter() {},
  };
}

function renderAdminDatatableSingleChoiceFilterControl(
  filterBody,
  filterValue,
  filterConfig,
  columnMeta
) {
  const wrapper = document.createElement("div");
  wrapper.className = "col-menu-filter-radio-list";
  filterBody.appendChild(wrapper);

  const currentValue = getAdminDatatableColumnFilterValues(filterValue)[0] || "";
  let radioInputs = [];

  resolveAdminDatatableFilterOptions(columnMeta).then((options) => {
    wrapper.innerHTML = "";
    radioInputs = [];

    options.forEach((option, index) => {
      const optionValue = String(option.value || "").trim();
      if (!optionValue) {
        return;
      }

      const optionId = `col-filter-${sanitizeAdminDomId(columnMeta.columnKey)}-radio-${index}`;
      const row = document.createElement("label");
      row.className = "col-menu-filter-radio";
      row.setAttribute("for", optionId);

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.className = "form-check-input";
      radio.name = `col-filter-${sanitizeAdminDomId(columnMeta.columnKey)}-radio`;
      radio.id = optionId;
      radio.value = optionValue;
      radio.checked = currentValue === optionValue;
      radio.addEventListener("click", (event) => event.stopPropagation());

      const label = document.createElement("span");
      label.textContent = option.label || optionValue;

      row.appendChild(radio);
      row.appendChild(label);
      wrapper.appendChild(row);
      radioInputs.push({ radio, label: label.textContent });
    });
  });

  return {
    getValue() {
      const selected = radioInputs.find(({ radio }) => radio.checked);
      if (!selected) {
        return null;
      }

      return {
        type: filterConfig.type || "single-choice",
        value: selected.radio.value,
        label: selected.label,
      };
    },
    clear() {
      radioInputs.forEach(({ radio }) => {
        radio.checked = false;
      });
    },
    bindEnter() {},
  };
}

// Simple boolean "has a value" filter: a single checkbox that, when ticked,
// keeps only rows whose cell is non-empty. Used for free-text columns (notes,
// comments) where matching the actual text is not meaningful.
function renderAdminDatatableHasValueFilterControl(
  filterBody,
  filterValue,
  filterConfig
) {
  const label = String(filterConfig?.checkboxLabel || CrmNextI18n.t("A une valeur"));

  const wrapper = document.createElement("label");
  wrapper.className = "col-menu-filter-option col-menu-filter-hasvalue";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "form-check-input";
  checkbox.checked = isAdminDatatableColumnFilterActive(filterValue);
  checkbox.addEventListener("click", (event) => event.stopPropagation());

  const text = document.createElement("span");
  text.textContent = label;

  wrapper.appendChild(checkbox);
  wrapper.appendChild(text);
  filterBody.appendChild(wrapper);

  // Apply immediately on toggle for a snappier single-click experience.
  let applyTrigger = null;
  checkbox.addEventListener("change", () => {
    if (typeof applyTrigger === "function") {
      applyTrigger();
    }
  });

  return {
    getValue() {
      if (!checkbox.checked) {
        return null;
      }
      return {
        type: "has-value",
        values: ["1"],
        labels: [label],
      };
    },
    clear() {
      checkbox.checked = false;
    },
    bindEnter(triggerApply) {
      applyTrigger = triggerApply;
    },
  };
}

function renderAdminDatatableNumberFilterControl(filterBody, filterValue) {
  const wrapper = document.createElement('div');
  wrapper.className = 'col-menu-filter-date';
  const operatorLabel = document.createElement('label');
  operatorLabel.className = 'col-menu-filter-label';
  operatorLabel.textContent = CrmNextI18n.t('Comparateur');
  const select = document.createElement('select');
  select.className = 'col-menu-filter-input';
  select.setAttribute('aria-label', CrmNextI18n.t('Comparateur'));
  [['eq', CrmNextI18n.t('= Égal à')], ['ne', CrmNextI18n.t('≠ Différent de')], ['gt', CrmNextI18n.t('> Supérieur à')], ['gte', CrmNextI18n.t('≥ Supérieur ou égal à')], ['lt', CrmNextI18n.t('< Inférieur à')], ['lte', CrmNextI18n.t('≤ Inférieur ou égal à')]].forEach(([value, text]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    select.appendChild(option);
  });
  select.value = filterValue?.operator || 'eq';
  const valueLabel = document.createElement('label');
  valueLabel.className = 'col-menu-filter-label';
  valueLabel.textContent = CrmNextI18n.t('Valeur');
  const input = document.createElement('input');
  input.type = 'number';
  input.step = 'any';
  input.className = 'col-menu-filter-input';
  input.setAttribute('aria-label', CrmNextI18n.t('Valeur numérique'));
  input.value = getAdminDatatableColumnFilterValues(filterValue)[0] ?? '';
  operatorLabel.appendChild(select);
  valueLabel.appendChild(input);
  wrapper.append(operatorLabel, valueLabel);
  filterBody.appendChild(wrapper);
  wrapper.addEventListener('click', event => event.stopPropagation());
  wrapper.addEventListener('keydown', event => event.stopPropagation());
  return {
    getValue() {
      if (input.value === '' || !input.validity.valid) return null;
      return { type: 'number', operator: select.value, values: [input.value] };
    },
    clear() { input.value = ''; select.value = 'eq'; },
    bindEnter(apply) { input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }); },
  };
}

function createAdminDatatableColumnFilterControl(
  filterBody,
  filterValue,
  filterConfig,
  columnMeta
) {
  if (!filterConfig) {
    return renderAdminDatatableLegacyTextFilterControl(filterBody, filterValue);
  }

  switch (filterConfig?.type) {
    case "number":
      return renderAdminDatatableNumberFilterControl(filterBody, filterValue);
    case "date-range":
      return renderAdminDatatableDateRangeFilterControl(filterBody, filterValue, filterConfig);
    case "time-range":
      return window.TriplanTableRangeFilters.timeControl(filterBody, filterValue);
    case "date-multi":
      return renderAdminDatatableDateFilterControl(filterBody, filterValue);
    case "has-value":
      return renderAdminDatatableHasValueFilterControl(
        filterBody,
        filterValue,
        filterConfig
      );
    case "multi-select":
      return renderAdminDatatableMultiSelectFilterControl(
        filterBody,
        filterValue,
        filterConfig,
        columnMeta
      );
    case "single-choice":
      return renderAdminDatatableSingleChoiceFilterControl(
        filterBody,
        filterValue,
        filterConfig,
        columnMeta
      );
    case "name-multi":
    case "text-multi":
    default:
      return renderAdminDatatableTextFilterControl(filterBody, filterValue, filterConfig);
  }
}

function ensureAdminDatatableColumnSortMenuItem(
  datatable,
  tableElement,
  header,
  dropdown
) {
  if (
    !datatable ||
    !tableElement ||
    !header ||
    !dropdown ||
    header.dataset.orderable !== "true" ||
    !datatable._triplanSortPrefsKey
  ) {
    return null;
  }

  const existingItem = dropdown.querySelector(".col-menu-sort-item");
  if (existingItem) {
    return existingItem;
  }

  const sortGroup = createAdminColumnSubmenu(dropdown, CrmNextI18n.t("Trier"), "arrow-down-wide-short");
  ["asc", "desc"].forEach(direction => {
    const sortItem = document.createElement("button");
    sortItem.type = "button";
    sortItem.className = "col-menu-item col-menu-sort-item";
    sortItem.dataset.columnMenuAction = "sort";
    sortItem.dataset.sortDirection = direction;
    sortItem.innerHTML =
      `<i class="fa-solid fa-arrow-${direction === "asc" ? "up" : "down"} col-menu-item__icon" aria-hidden="true"></i>` +
      `<span class="col-menu-sort-label">${direction.toUpperCase()}</span>`;
    sortItem.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleAdminDatatableColumnSort(
        datatable,
        tableElement,
        header,
        datatable._triplanSortPrefsKey,
        { dropdown, direction }
      );
    });
    sortGroup.appendChild(sortItem);
  });
  return dropdown.querySelector(".col-menu-sort-item");
}

function createAdminColumnSubmenu(parent, label, icon) {
  const group = document.createElement('details'); group.className = 'crm-column-submenu';
  const summary = document.createElement('summary'); summary.className = 'col-menu-item';
  summary.innerHTML = `<i class="fa-solid fa-${icon} col-menu-item__icon" aria-hidden="true"></i><span>${label}</span><i class="fa-solid fa-chevron-right crm-column-submenu__arrow" aria-hidden="true"></i>`;
  const body = document.createElement('div'); body.className = 'crm-column-submenu__options';
  group.append(summary, body); parent.append(group);
  let closeTimer, keyboardNavigation = false;
  const cancelClose = () => window.clearTimeout(closeTimer);
  group._closeSubmenu = () => { cancelClose(); group.open = false; };
  group._positionSubmenu = () => {
    const rect = summary.getBoundingClientRect();
    const width = body.offsetWidth || 176;
    const height = body.offsetHeight;
    const right = rect.right + 3;
    const left = right + width <= window.innerWidth - 8 ? right : rect.left - width - 3;
    body.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
    body.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - height - 8))}px`;
  };
  function open() {
    cancelClose();
    parent.querySelectorAll('.crm-column-submenu').forEach(other => { if (other !== group) other._closeSubmenu?.(); });
    if (!group.open) group.open = true;
    group._positionSubmenu();
  }
  group.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') { keyboardNavigation = false; open(); } });
  group.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch' && !keyboardNavigation) closeTimer = window.setTimeout(group._closeSubmenu, 180);
  });
  body.addEventListener('pointerenter', cancelClose);
  group.addEventListener('focusout', event => { if (!group.contains(event.relatedTarget)) group._closeSubmenu(); });
  summary.addEventListener('click', event => {
    // Mouse clicks keep a hovered submenu open; native keyboard/touch toggling remains available.
    if (event.detail && event.pointerType !== 'touch' && window.matchMedia?.('(hover: hover)').matches) {
      event.preventDefault(); open();
    }
  });
  group.addEventListener('toggle', () => { if (group.open) open(); });
  group.addEventListener('keydown', event => {
    keyboardNavigation = true;
    if (event.target === summary && ['ArrowRight', 'ArrowDown'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); open(); body.querySelector('button:not(:disabled)')?.focus();
    } else if (group.open && ['ArrowLeft', 'Escape'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); group._closeSubmenu(); summary.focus();
    } else if (event.target.closest('.crm-column-submenu__options') && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation();
      const buttons = Array.from(body.querySelectorAll('button:not(:disabled)'));
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  });
  return body;
}

function getAdminColumnMoveTarget(datatable, table, header, edge) {
  const headers = getAdminDatatableDataHeaders(table).filter(isAdminDatatableCellVisible);
  const target = headers[headers.indexOf(header) + (edge === 'left' ? -1 : 1)];
  const sourceMeta = getAdminDatatableColumnMeta(datatable, '', '', Number(header.dataset.columnIndex));
  const targetMeta = target && getAdminDatatableColumnMeta(datatable, '', '', Number(target.dataset.columnIndex));
  return targetMeta && isAdminDatatableColumnReorderable(targetMeta) && getAdminDatatableColumnPinSide(datatable, sourceMeta) === getAdminDatatableColumnPinSide(datatable, targetMeta) ? target : null;
}

function decorateAdminDatatableCells(table) {
  // Decorations leave raw data, sorting, exports and existing ID renderers intact.
  table.querySelectorAll('tbody td[data-column-key="id"], tbody td[data-column-key="ID"]').forEach(cell => {
    if (cell.querySelector('[data-copy-lead-id], [data-record-copy-id], [data-table-copy-id]')) return;
    const match = cell.textContent.trim().match(/^#?\s*(\d+)$/); if (!match) return;
    const id = match[1];
    const button = document.createElement('button'); button.type = 'button';
    button.className = 'crm-table-id-copy'; button.dataset.tableCopyId = id; button.dataset.adminRowClickIgnore = '1';
    button.setAttribute('aria-label', CrmNextI18n.t('Copier l’ID {id}', {id})); button.title = CrmNextI18n.t('Copier l’ID {id}', {id});
    button.innerHTML = '<i class="fa-regular fa-copy" aria-hidden="true"></i>';
    const status = document.createElement('span'); status.className = 'visually-hidden'; status.setAttribute('role', 'status'); status.dataset.crmFeedback = '';
    button.addEventListener('click', async event => {
      event.preventDefault(); event.stopPropagation();
      button.dataset.recordCopyId = id;
      if (window.TriplanRecordPanels?.copyId) await window.TriplanRecordPanels.copyId(button, status);
      else { status.textContent = ''; try { await navigator.clipboard.writeText(id); status.dataset.crmFeedback = 'success'; status.textContent = CrmNextI18n.t('ID copié'); } catch (_) { status.dataset.crmFeedback = 'error'; status.textContent = CrmNextI18n.t('Copie impossible'); } }
    });
    cell.append(button, status);
  });
  if (table.__columnHoverBound) return;
  table.__columnHoverBound = true;
  let hovered = null;
  function highlight(cell) {
    const key = cell?.dataset.columnId || cell?.dataset.columnKey || null;
    if (key === hovered) return;
    hovered = key;
    table.querySelectorAll('th[data-column-id], td[data-column-id]').forEach(el => el.classList.toggle('crm-column-hover', !!key && (el.dataset.columnId || el.dataset.columnKey) === key));
  }
  table.addEventListener('pointerover', event => { if (event.pointerType !== 'touch') highlight(event.target.closest('td, th')); });
  table.addEventListener('pointerleave', () => highlight(null));
}

function enableAdminDatatableColumnMenu(datatable, tableElement) {
  if (!datatable || !tableElement) {
    return;
  }

  ensureAdminDatatableUtilityColumnIsolation(datatable, tableElement);

  // Close on outside click (bound once)
  if (!document._crmColMenuOutsideBound) {
    document._crmColMenuOutsideBound = true;
    document.addEventListener("click", (e) => {
      // Calendar navigation replaces the clicked arrow before this bubbles.
      // The event path retains the original menu even when its target is detached.
      const clickedInsideMenu = e.composedPath().some((node) =>
        node instanceof Element && node.matches(".col-menu-btn, .col-menu-dropdown")
      );
      if (!clickedInsideMenu) {
        if (_adminColMenuOpenDropdown) {
          closeAdminColMenuDropdown(_adminColMenuOpenDropdown);
        }
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !_adminColMenuOpenDropdown) {
        return;
      }

      event.preventDefault();
      closeAdminColMenuDropdown(_adminColMenuOpenDropdown);
    });
  }

  tableElement.querySelectorAll("thead th").forEach((header) => {
    if (header.hasAttribute("data-select-col")) {
      return;
    }

    const actions = getOrCreateAdminHeaderActions(header);
    if (actions.querySelector(".col-menu-btn")) {
      syncAdminDatatableColumnPinMenuState(datatable);
      return;
    }

    const columnId = header.dataset.columnId || header.dataset.columnKey || header.dataset.colName || "";
    const columnKey = header.dataset.columnKey || header.dataset.colName || "";
    const isFilterable = header.dataset.filterable === "true";
    const columnMeta = getAdminDatatableColumnMeta(
      datatable,
      columnId,
      columnKey,
      Number(header.dataset.columnIndex)
    );

    if (columnMeta?.fixedRight === true && !isFilterable &&
        header.dataset.orderable !== "true" && !isAdminDatatableColumnToggleable(columnMeta) &&
        !isAdminDatatableColumnReorderable(columnMeta)) return;

    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "col-menu-btn";
    menuBtn.title = CrmNextI18n.t("Options de colonne");
    menuBtn.setAttribute("aria-label", CrmNextI18n.t("Options de colonne"));
    menuBtn.setAttribute("aria-haspopup", "dialog");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.innerHTML = '<i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>';

    const dropdown = document.createElement("div");
    dropdown.className = "col-menu-dropdown";
    dropdown.id = `crm-col-menu-${Math.random().toString(36).slice(2, 10)}`;
    dropdown.setAttribute("role", "dialog");
    dropdown.setAttribute(
      "aria-label",
      CrmNextI18n.t('Options de la colonne {column}', {column: getAdminDatatableReorderColumnLabel(header)})
    );
    dropdown._triplanDatatable = datatable;
    menuBtn.setAttribute("aria-controls", dropdown.id);

    // ── Filter row ────────────────────────────────────────────────────────────
    if (columnKey && isFilterable) {
      const filterRow = document.createElement("div");
      filterRow.className = "col-menu-filter";
      const filterConfig = getAdminDatatableColumnFilterConfig(columnMeta);
      const filterValue = datatable._triplanColFilters?.[columnKey] || null;

      const filterLabel = document.createElement("span");
      filterLabel.className = "col-menu-filter-label";
      filterLabel.textContent = CrmNextI18n.t("Filtrer");

      const filterBody = document.createElement("div");
      filterBody.className = "col-menu-filter-body";
      const filterControl = createAdminDatatableColumnFilterControl(
        filterBody,
        filterValue,
        filterConfig,
        columnMeta || { columnKey }
      );

      // Register the control so "clear all filters" can reset its inputs
      // (checkboxes / text / dates) and not just the stored filter state.
      if (!Array.isArray(datatable._triplanFilterControls)) {
        datatable._triplanFilterControls = [];
      }
      datatable._triplanFilterControls.push({ columnKey, control: filterControl });
      dropdown._triplanFilterControl = filterControl;

      const filterActions = document.createElement("div");
      filterActions.className = "col-menu-filter-actions";

      const filterApply = document.createElement("button");
      filterApply.type = "button";
      filterApply.className = "col-menu-apply-btn";
      filterApply.title = CrmNextI18n.t("Appliquer le filtre");
      filterApply.setAttribute("aria-label", CrmNextI18n.t("Appliquer le filtre"));
      filterApply.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i>';
      filterApply.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (datatable._triplanBulkCommunicationRunning) {
          return;
        }
        if (!datatable._triplanColFilters) {
          datatable._triplanColFilters = {};
        }
        const nextValue = filterControl.getValue();
        if (isAdminDatatableColumnFilterActive(nextValue)) {
          datatable._triplanColFilters[columnKey] = nextValue;
        } else {
          delete datatable._triplanColFilters[columnKey];
        }
        header.classList.toggle(
          "col-filter-active",
          isAdminDatatableColumnFilterActive(datatable._triplanColFilters[columnKey])
        );
        updateAdminDatatableColumnFilterSummary(datatable);
        reloadAdminDatatable(datatable, true);
        persistAdminDatatableColumnFiltersPrefs(datatable);
        // Close the column menu automatically once the filter is applied.
        closeAdminColMenuDropdown(dropdown);
      });

      const filterClear = document.createElement("button");
      filterClear.type = "button";
      filterClear.className = "col-menu-clear-btn";
      filterClear.title = CrmNextI18n.t("Effacer le filtre");
      filterClear.setAttribute("aria-label", CrmNextI18n.t("Effacer le filtre"));
      filterClear.innerHTML = '<i class="fas fa-times" aria-hidden="true"></i>';
      filterClear.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (datatable._triplanBulkCommunicationRunning) {
          return;
        }
        filterControl.clear();
        if (datatable._triplanColFilters) {
          delete datatable._triplanColFilters[columnKey];
        }
        header.classList.remove("col-filter-active");
        updateAdminDatatableColumnFilterSummary(datatable);
        reloadAdminDatatable(datatable, true);
        persistAdminDatatableColumnFiltersPrefs(datatable);
        closeAdminColMenuDropdown(dropdown);
      });

      filterControl.bindEnter(() => filterApply.click());

      filterRow.appendChild(filterLabel);
      filterRow.appendChild(filterBody);
      filterActions.appendChild(filterApply);
      filterActions.appendChild(filterClear);
      filterRow.appendChild(filterActions);
      dropdown.appendChild(filterRow);

      const separator = document.createElement("div");
      separator.className = "col-menu-separator";
      dropdown.appendChild(separator);

      header.classList.toggle(
        "col-filter-active",
        isAdminDatatableColumnFilterActive(datatable._triplanColFilters?.[columnKey])
      );
    }

    if (columnMeta && columnMeta.fixedRight !== true && columnMeta.pinnable !== false && !isAdminDatatableColumnAlwaysHidden(columnMeta)) {
      const pinGroup = createAdminColumnSubmenu(dropdown, CrmNextI18n.t("Fixer"), "thumbtack");
      ["left", "right"].forEach((edge) => {
        const pinItem = document.createElement("button");
        pinItem.type = "button";
        pinItem.className = "col-menu-item col-menu-pin-item";
        pinItem.dataset.columnPinEdge = edge;
        pinItem.dataset.columnId = columnMeta.columnId;
        pinItem._triplanDatatable = datatable;
        pinItem.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          closeAdminColMenuDropdown(dropdown);
          setAdminDatatableColumnPin(datatable, columnMeta, edge);
        });
        pinGroup.appendChild(pinItem);
      });
    }

    if (columnMeta && isAdminDatatableColumnReorderable(columnMeta)) {
      const moveGroup = createAdminColumnSubmenu(dropdown, CrmNextI18n.t("Déplacer"), "arrows-left-right");
      ["left", "right"].forEach(edge => {
        const button = document.createElement("button");
        button.type = "button"; button.className = "col-menu-item col-menu-move-item";
        button.dataset.moveDirection = edge;
        button.innerHTML = `<i class="fa-solid fa-arrow-${edge} col-menu-item__icon" aria-hidden="true"></i><span>${edge === "left" ? CrmNextI18n.t("À gauche") : CrmNextI18n.t("À droite")}</span>`;
        button.addEventListener("click", event => {
          event.preventDefault(); event.stopPropagation();
          if (datatable._triplanBulkCommunicationRunning) return;
          const target = getAdminColumnMoveTarget(datatable, tableElement, header, edge);
          if (!target) return;
          closeAdminColMenuDropdown(dropdown);
          if (moveAdminDatatableColumn(datatable, Number(header.dataset.columnIndex), Number(target.dataset.columnIndex), edge === "left" ? "before" : "after")) {
            scheduleAdminDatatableInteractionRefresh(datatable);
            showAdminInlineNotice(tableElement, CrmNextI18n.t('Colonne {column} déplacée', {column: getAdminDatatableReorderColumnLabel(header)}), 'info');
          }
        });
        moveGroup.append(button);
      });
    }
    const canHide = columnMeta && isAdminDatatableColumnToggleable(columnMeta);
    const canSort = header.dataset.orderable === "true" && datatable._triplanSortPrefsKey;
    if (canHide || canSort) {
      if (dropdown.lastElementChild && !dropdown.lastElementChild.classList.contains("col-menu-separator")) {
        const separator = document.createElement("div");
        separator.className = "col-menu-separator";
        dropdown.appendChild(separator);
      }
    }
    ensureAdminDatatableColumnSortMenuItem(datatable, tableElement, header, dropdown);

    if (canHide) {
      const hideItem = document.createElement("button");
      hideItem.type = "button";
      hideItem.className = "col-menu-item col-menu-hide-item";
      hideItem.innerHTML = '<i class="fa-solid fa-eye-slash col-menu-item__icon" aria-hidden="true"></i><span>' + CrmNextI18n.t('Masquer la colonne') + '</span>';
      hideItem.addEventListener("click", (e) => {
        e.stopPropagation();
        const visibleHeaders = getAdminDatatableDataHeaders(tableElement).filter(
          (candidate) => candidate !== header && isAdminDatatableCellVisible(candidate)
        );
        const headerPosition = getAdminDatatableDataHeaders(tableElement).indexOf(header);
        const adjacentHeader =
          visibleHeaders.find(
            (candidate) =>
              getAdminDatatableDataHeaders(tableElement).indexOf(candidate) > headerPosition
          ) || visibleHeaders[visibleHeaders.length - 1] || null;
        const focusFallback =
          adjacentHeader?.querySelector?.(".col-menu-btn") ||
          datatable._triplanContainer?.querySelector?.(
            '.column-dropdown [data-bs-toggle="dropdown"]'
          ) ||
          null;
        closeAdminColMenuDropdown(dropdown, { focusFallback });
        persistAdminDatatableColumnVisibility(
          datatable,
          columnMeta,
          false,
          datatable._triplanContainer
        );
        withAdminDatatableVisibilityRefreshSuppressed(datatable, () => {
          setAdminDatatableColumnVisible(datatable, columnMeta, false);
        });
        renderAdminDatatableColumnDropdown(datatable, datatable._triplanContainer);
        queueAdminDatatableAdjust(datatable);
        scheduleAdminDatatableInteractionRefresh(datatable);

        logAdminDatatableDebug("column-hidden-from-menu", {
          key: getAdminDatatableDebugKey(datatable),
          columnId: columnMeta.columnId || columnId,
          columnKey: columnMeta.columnKey || columnKey,
        });
      });

      dropdown.appendChild(hideItem);
    }
    actions.appendChild(menuBtn);
    header.appendChild(dropdown);
    syncAdminDatatableColumnPinMenuState(datatable);

    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dropdown.classList.contains("open");
      if (isOpen) {
        closeAdminColMenuDropdown(dropdown);
      } else {
        dropdown.querySelectorAll('.col-menu-move-item').forEach(button => {
          button.disabled = !!datatable._triplanBulkCommunicationRunning || !getAdminColumnMoveTarget(datatable, tableElement, header, button.dataset.moveDirection);
        });
        openAdminColMenuDropdown(dropdown, menuBtn);
      }
    });
  });

  syncAdminDatatableSortUI(datatable, tableElement);
  decorateAdminDatatableCells(tableElement);
}

function refreshAdminDatatableInteractions(datatable) {
  if (window.TriplanMobileLeads?.isMobileTable(datatable)) {
    window.TriplanDatatableChrome?.mount(datatable);
    return;
  }
  if (!datatable || !datatable._triplanTableElement) {
    return;
  }

  if (datatable._triplanRefreshing) {
    return;
  }

  datatable._triplanRefreshing = true;

  try {
    const tableElement = datatable._triplanTableElement;
    tableElement.classList.add("admin-column-interactions-table");
    tableElement._triplanDatatable = datatable;

    if (datatable._triplanPlainTable) {
      const driftedColumns = enforceAdminDatatableColumnVisibility(datatable);

      syncAdminDatatableScrollableWidth(datatable, tableElement);
      applyAdminDatatableColumnOrder(
        tableElement,
        datatable._triplanColumnOrderPrefsKey,
        getAdminDatatableColumnsMeta(datatable).length
      );
      applyAdminDatatableColumnWidths(
        tableElement,
        datatable._triplanColumnWidthPrefsKey
      );
      applyAdminDatatableColumnPins(datatable, tableElement);
      addColDragHandles(tableElement);
      enableAdminDatatableColumnResize(
        datatable,
        tableElement,
        datatable._triplanColumnWidthPrefsKey
      );
      enableAdminDatatableColumnSort(
        datatable,
        tableElement,
        datatable._triplanSortPrefsKey
      );
      enableAdminDatatableColumnMenu(datatable, tableElement);
      enableAdminDatatableColReorder(
        datatable,
        tableElement,
        datatable._triplanColumnOrderPrefsKey
      );
      applyAdminDatatableColumnWidths(
        tableElement,
        datatable._triplanColumnWidthPrefsKey
      );
      renderAdminDatatableColumnDropdown(
        datatable,
        datatable._triplanContainer || document
      );
      applyAdminDatatableColumnPins(datatable, tableElement);
      syncAdminDatatableSortUI(datatable, tableElement);
      applyDOMSort(datatable, tableElement);
      if (typeof window.syncPanelTablePagination === "function") {
        window.syncPanelTablePagination(tableElement, {
          paginate: datatable._triplanPaginate,
          pageSize: datatable._triplanPageSize,
          paginationContainer: datatable._triplanPaginationContainer,
        });
      }
      validateAdminDatatableAlignment(datatable, tableElement);

      logAdminDatatableDebug("plain-table-interactions-refreshed", {
        key: getAdminDatatableDebugKey(datatable),
        columnCount: getAdminDatatableColumnsMeta(datatable).length,
        driftedColumnCount: driftedColumns.length,
        ...getAdminDatatableScrollMetrics(tableElement),
      });
      return;
    }

    const driftedColumns = enforceAdminDatatableColumnVisibility(datatable);
    if (datatable._triplanBulkSelectEnabled) {
      ensureAdminDatatableBulkSelectStructure(
        datatable,
        tableElement,
        datatable._triplanBulkContainer || datatable._triplanContainer,
        datatable._triplanBulkActions || []
      );
    }

    syncAdminDatatableScrollableWidth(datatable, tableElement);

    applyAdminDatatableColumnOrder(
      tableElement,
      datatable._triplanColumnOrderPrefsKey,
      getAdminDatatableColumnsMeta(datatable).length
    );

    // Column widths (resize)
    applyAdminDatatableColumnWidths(tableElement, datatable._triplanColumnWidthPrefsKey);
    applyAdminDatatableColumnPins(datatable, tableElement);
    enableAdminDatatableColumnResize(datatable, tableElement, datatable._triplanColumnWidthPrefsKey);

    // Drag handles (must come before sort/menu)
    addColDragHandles(tableElement);

    // Column sort
    enableAdminDatatableColumnSort(datatable, tableElement, datatable._triplanSortPrefsKey);

    // Column menu
    enableAdminDatatableColumnMenu(datatable, tableElement);

    // Column order: keep a stable DOM-based reorder path so hidden tabs and redraws stay in sync
    enableAdminDatatableColReorder(datatable, tableElement, datatable._triplanColumnOrderPrefsKey);
    applyAdminDatatableColumnWidths(tableElement, datatable._triplanColumnWidthPrefsKey);

    renderAdminDatatableColumnDropdown(datatable, datatable._triplanContainer);
    applyAdminDatatableColumnPins(datatable, tableElement);
    syncAdminDatatableSortUI(datatable, tableElement);
    updateAdminDatatableColumnFilterSummary(datatable);
    validateAdminDatatableAlignment(datatable, tableElement);

    logAdminDatatableDebug("datatable-interactions-refreshed", {
      key: getAdminDatatableDebugKey(datatable),
      columnCount: getAdminDatatableColumnsMeta(datatable).length,
      driftedColumnCount: driftedColumns.length,
      ...getAdminDatatableScrollMetrics(tableElement),
    });
  } finally {
    datatable._triplanRefreshing = false;
  }
}

window.adjustVisibleAdminDatatables = function adjustVisibleAdminDatatables() {
  adminDatatableRegistry.forEach((datatable) => {
    const tableElement = datatable?._triplanTableElement || null;
    if (!tableElement) {
      unregisterAdminDatatable(datatable);
      return;
    }

    if (!tableElement.isConnected) {
      unregisterAdminDatatable(datatable);
      return;
    }

    if (tableElement.offsetParent === null) {
      return;
    }

    refreshAdminDatatableInteractions(datatable);
    queueAdminDatatableAdjust(datatable);
  });
};

function setLeadTrashPanelState(panel, lead) {
  if (!panel || !lead || !Object.prototype.hasOwnProperty.call(lead, "post_status")) return;
  panel.dataset.trashLeadId = String(lead.id || "");
  panel.dataset.trashPostStatus = String(lead.post_status || "");
  const confirm = panel.querySelector("#confirm-btn");
  if (confirm) confirm.textContent = lead.post_status === "trash" ? CrmNextI18n.t("Restaurer") : CrmNextI18n.t("Supprimer");
}

function requestLeadTrashTransition(leadId, operation) {
  const id = String(leadId || "").trim();
  if (!/^[1-9]\d*$/.test(id) || !["trash", "restore"].includes(operation)) {
    return Promise.reject(new Error(CrmNextI18n.t("Actualisez le lead avant de modifier la corbeille.")));
  }
  const pending = requestLeadTrashTransition.pending || (requestLeadTrashTransition.pending = new Map());
  if (pending.has(id)) {
    const active = pending.get(id);
    return active.operation === operation ? active.promise
      : Promise.reject(new Error(CrmNextI18n.t("Une action sur ce lead est déjà en cours.")));
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 90000);
  const promise = Promise.resolve().then(async () => {
    try {
      const response = await fetch(window.triplanAdminData?.ajaxUrl || new URL("/wp-admin/admin-ajax.php", window.location.origin), {
        method: "POST", signal: controller.signal,
        body: new URLSearchParams({ action: "delete_lead", nonce: window.triplanAdminData?.nonce || "", lead_id: id, operation }),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) {
        const error = new Error(result?.data?.message || CrmNextI18n.t("Impossible de modifier la corbeille."));
        error.code = result?.data?.code || "";
        throw error;
      }
      const outcome = result.data || {};
      if (outcome.local_success !== true || String(outcome.lead_id) !== id || outcome.operation !== operation) {
        throw new SyntaxError("Unconfirmed local transition");
      }
      return result;
    } catch (error) {
      if (error?.name === "AbortError" || error instanceof TypeError || error instanceof SyntaxError) {
        const uncertain = new Error(CrmNextI18n.t("Réponse incertaine : l’action a peut-être déjà été appliquée dans le CRM. Actualisez le tableau avant de réessayer."));
        uncertain.code = "transition_unconfirmed";
        throw uncertain;
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
      pending.delete(id);
    }
  });
  pending.set(id, { operation, promise });
  return promise;
}

function getLeadTrashOutcome(data, fallbackId = "") {
  const operation = data?.operation === "restore" ? "restore" : "trash";
  const id = String(data?.lead_id || fallbackId);
  const local = CrmNextI18n.t('Lead #{id} {result} dans le CRM.', {id, result: operation === "restore" ? CrmNextI18n.t('restauré') : CrmNextI18n.t('mis à la corbeille')});
  const confirmed = data?.sheets_confirmed === true;
  const warning = confirmed ? "" : String(data?.warning || (
    data?.retry_scheduled === true
      ? CrmNextI18n.t("Google Sheets : synchronisation en attente, une nouvelle tentative est programmée.")
      : CrmNextI18n.t("Google Sheets : synchronisation non confirmée. Vérifiez la configuration ou contactez un administrateur.")
  ));
  return { id, operation, confirmed, warning,
    message: `${local} ${confirmed ? CrmNextI18n.t("Google Sheets : opération confirmée.") : warning}` };
}

function showLeadTrashResults(container, results, operation = "trash", { persistent = false } = {}) {
  const target = container?.querySelector?.(".leads-header, .crm-leads-workspace-shell__header") || container;
  const accepted = results.filter((result) => result.success);
  const failures = results.filter((result) => !result.success);
  const outcomes = accepted.map((result) => getLeadTrashOutcome(result.response?.data, result.id));
  const unconfirmed = outcomes.filter((outcome) => !outcome.confirmed);
  const summary = CrmNextI18n.t('{count} lead(s) {result} dans le CRM.', {count: accepted.length, result: operation === "restore" ? CrmNextI18n.t('restauré(s)') : CrmNextI18n.t('mis à la corbeille')}) +
    (failures.length ? " " + CrmNextI18n.t('{count} action(s) CRM non confirmée(s).', {count: failures.length}) : "") +
    (unconfirmed.length ? " " + CrmNextI18n.t('Google Sheets : {count} synchronisation(s) non confirmée(s).', {count: unconfirmed.length}) : "");
  if (!target) {
    const level = unconfirmed.length || failures.length ? "warning" : "success";
    window.toastr?.[level]?.(outcomes.length === 1 ? outcomes[0].message : summary, CrmNextI18n.t("Corbeille CRM"));
    return;
  }
  target.querySelector("[data-lead-trash-report]")?.remove();
  if (!persistent && !unconfirmed.length && !failures.length) {
    showAdminInlineNotice(container, outcomes.length === 1 ? outcomes[0].message : summary, "success", 5000);
    return;
  }
  const report = document.createElement("div");
  report.dataset.leadTrashReport = "true";
  report.className = `alert ${unconfirmed.length || failures.length ? "alert-warning" : "alert-success"}`;
  const title = document.createElement("p");
  title.className = "mb-1";
  title.setAttribute("role", "status");
  title.setAttribute("aria-live", "polite");
  title.textContent = summary;
  report.appendChild(title);
  const details = document.createElement("details");
  details.open = results.length === 1;
  const label = document.createElement("summary");
  label.textContent = CrmNextI18n.t("Voir les leads concernés");
  const list = document.createElement("ul");
  unconfirmed.forEach((outcome) => {
    const item = document.createElement("li");
    item.textContent = `#${outcome.id} — ${outcome.warning}`;
    list.appendChild(item);
  });
  failures.forEach((result) => {
    const item = document.createElement("li");
    item.textContent = `#${result.id} — CRM : ${result.error?.message || CrmNextI18n.t("Action non confirmée. Actualisez avant de réessayer.")}`;
    list.appendChild(item);
  });
  details.append(label, list);
  if (unconfirmed.length || failures.length) report.append(details);
  target.appendChild(report);
  window.TriplanAlerts.mount(report, {completed: true, closeLabel: CrmNextI18n.t("Fermer le bilan CRM")});
}

async function runLeadTrashPanelAction({ leadId, panel, noticeContainer, datatable, workspaceKind, entityType, onSuccess, onSettled }) {
  if (!panel) return;
  const id = String(leadId || "");
  if (panel.dataset.trashLeadId !== id || !panel.dataset.trashPostStatus) {
    showAdminInlineNotice(noticeContainer || panel, CrmNextI18n.t("Actualisez ce lead avant de modifier la corbeille."), "warning", 7000);
    return;
  }
  const operation = panel.dataset.trashPostStatus === "trash" ? "restore" : "trash";
  const results = await runLeadTrashJob({ ids: [id], operation, container: noticeContainer || panel,
    datatable, workspaceKind, entityType,
    onSettled: async (completed) => {
      const result = completed.find((item) => item.id === id);
      // A reused panel belongs to the newly opened lead, not this background job.
      if (result?.success && panel.dataset.trashLeadId === id) {
        setLeadTrashPanelState(panel, { id, post_status: operation === "trash" ? "trash" : "publish" });
        await onSuccess?.(result.response);
      }
      await onSettled?.(completed);
    },
  });
  return results.find((result) => result.id === id && result.success)?.response || null;
}

function getPendingLeadTrashTransitions() {
  return runLeadTrashJob.pending || (runLeadTrashJob.pending = new Map());
}

function filterPendingLeadTrashRows(rows, rowIdPrefix) {
  if (rowIdPrefix !== "lead-") return rows;
  const pending = getPendingLeadTrashTransitions();
  return rows.filter((row) => !pending.has(String(row.id)));
}

function getLeadTrashDatatables(datatable) {
  const tables = new Set(typeof adminDatatableRegistry === "undefined" ? [] : adminDatatableRegistry);
  if (datatable) tables.add(datatable);
  return Array.from(tables).filter((table) => !table._triplanDestroying &&
    (table === datatable || table._triplanRowIdPrefix === "lead-"));
}

function hidePendingLeadTrashRows(datatable, ids) {
  const selected = Array.from(datatable._triplanSelectedIds || []).filter((id) => !ids.includes(String(id)));
  window.setAdminDatatableBulkSelection?.(datatable, selected);
  ids.forEach((id) => {
    const row = datatable.row?.(`#lead-${id}`);
    if (!row?.any?.()) return;
    const node = row.node();
    // No server-side draw here: it would fetch the old CRM state before mutation.
    row.remove();
    node?.remove();
  });
  if (datatable._triplanServerSide !== true) datatable._triplanLocalReload?.(false);
  queueAdminDatatableAdjust(datatable);
}

function warnPendingLeadTrashNavigation(event) {
  if (!Array.from(getPendingLeadTrashTransitions().values()).some((state) => !state?.persisted)) return;
  event.preventDefault();
  event.returnValue = "";
}

async function runLeadTrashJob({ ids, operation, scope = "single", container, datatable, workspaceKind, entityType, onSettled }) {
  if (!["trash", "restore"].includes(operation)) return [];
  const pending = getPendingLeadTrashTransitions();
  const requested = Array.from(new Set((ids || []).map(String))).filter((id) => /^[1-9]\d*$/.test(id));
  if (requested.length > 200) {
    showAdminInlineNotice(container, CrmNextI18n.t("Sélectionnez au maximum 200 leads par action."), "warning", 7000);
    return [];
  }
  let accepted = requested.filter((id) => !pending.has(id));
  if (!accepted.length) {
    showAdminInlineNotice(container, CrmNextI18n.t("Une action sur ces leads est déjà en cours. Consultez le suivi en haut de page."), "warning", 7000);
    return [];
  }
  // Reserve the entire selection synchronously, including IDs still queued.
  accepted.forEach((id) => pending.set(id, {operation, persisted: false}));
  window.addEventListener("beforeunload", warnPendingLeadTrashNavigation);
  const host = container?.closest?.(".crm-workspace-page") || container || document.body;
  const notices = window.TriplanAlerts.getTaskHost();
  const job = document.createElement("div");
  job.dataset.leadTrashJob = "true";
  const progress = document.createElement("div");
  progress.className = "crm-bulk-menu__progress crm-lead-trash-progress";
  progress.dataset.leadCrmProgress = "true";
  progress.setAttribute("role", "status");
  progress.setAttribute("aria-live", "polite");
  progress.setAttribute("aria-atomic", "true");
  const label = operation === "restore" ? CrmNextI18n.t("Restauration") : CrmNextI18n.t("Mise à la corbeille");
  const updateProgress = (count) => {
    window.TriplanLeadBackgroundJobs.renderCrmProgress(job,
      accepted.length === 1
        ? CrmNextI18n.t('{action} du lead #{id} — CRM : {count}/{total}. Google Sheets sera traité séparément.', {action: label, id: accepted[0], count, total: accepted.length})
        : CrmNextI18n.t('{action} — CRM : {count}/{total}. Google Sheets sera traité séparément.', {action: label, count, total: accepted.length}), progress);
  };
  job.append(progress);
  notices.prepend(job);
  updateProgress(0);
  let refreshFailed = false;
  getLeadTrashDatatables(datatable).forEach((table) => {
    try { hidePendingLeadTrashRows(table, accepted); } catch (_error) { refreshFailed = true; }
  });
  const previousFocus = document.activeElement;
  accepted.forEach((id) => {
    if (!workspaceKind || !entityType) return;
    try { window.closeLeadWorkspaceTabByRecord?.({ workspaceKind, entityType, id, returnToTable: true }); }
    catch (_error) { refreshFailed = true; }
  });
  if (previousFocus && !previousFocus.isConnected) {
    // Return to the workspace, not the transient message: automatic focus in
    // an alert would pause its completion countdown without user intent.
    if (!host.hasAttribute("tabindex")) host.tabIndex = -1;
    host.focus({ preventScroll: true });
  }
  let results = [];
  let trackingInterrupted = false;
  try {
    results = await window.TriplanLeadBackgroundJobs.runCrm({ids: accepted, operation, scope, job,
      onProgress: updateProgress,
      onAccepted: (snapshot, jobId) => {
        const added = (snapshot.ids || []).filter((id) => !accepted.includes(id));
        accepted = Array.from(new Set([...accepted, ...added]));
        accepted.forEach((id) => {
          if (!pending.has(id) || !pending.get(id).jobId || pending.get(id).jobId === jobId) {
            pending.set(id, {operation, persisted: snapshot.queue_scheduled === true, jobId});
          }
        });
        if (added.length) {
          getLeadTrashDatatables(datatable).forEach((table) => hidePendingLeadTrashRows(table, added));
          added.forEach((id) => {
            if (workspaceKind && entityType) window.closeLeadWorkspaceTabByRecord?.({workspaceKind, entityType, id, returnToTable: true});
          });
          updateProgress(snapshot.crm_completed || 0);
        }
      },
    });
  } catch (error) {
    trackingInterrupted = error.accepted === true;
    results = accepted.map((id) => ({id, success: false, error}));
  } finally {
    if (!trackingInterrupted) accepted.forEach((id) => {
      if (!pending.get(id)?.jobId || pending.get(id).jobId === job.dataset.leadJobId) pending.delete(id);
    });
    if (!pending.size) window.removeEventListener("beforeunload", warnPendingLeadTrashNavigation);
  }
  if (trackingInterrupted) {
    window.TriplanLeadBackgroundJobs.renderCrmProgress(job, results[0].error.message, progress, true);
    return [];
  }
  const successIds = results.filter((result) => result.success).map((result) => result.id);
  getLeadTrashDatatables(datatable).forEach((table) => {
    try {
      // Local tables retain their full source separately; commit only confirmed
      // CRM changes. Failed rows are restored from that source on reload.
      table._triplanCommitLeadTrashRows?.(successIds);
      reloadAdminDatatable(table, false, { suppressLoader: true, preserveSelection: true });
    } catch (_error) { refreshFailed = true; }
  });
  try { await onSettled?.(results); } catch (_error) { refreshFailed = true; }
  window.TriplanLeadBackgroundJobs.renderCrm(job, results, operation);
  if (refreshFailed) {
    const warning = document.createElement("div");
    warning.className = "alert alert-warning";
    warning.textContent = CrmNextI18n.t("Les réponses CRM ci-dessus restent valables. Actualisez le tableau pour afficher son état actuel.");
    job.append(warning);
    job.hidden = false;
    window.TriplanAlerts.mount(warning, {completed: true,
      onClose: () => { job.hidden = !job.querySelector("[data-crm-alert]"); }});
  }
  return results;
}

function showAdminInlineNotice(
  container,
  message,
  type = "success",
  _legacyTimeoutMs = 5000
) {
  window.TriplanAlerts.notify(container, {message, completed: true,
    className: `admin-inline-notice visible ${type}`,
    role: type === "error" ? "alert" : "status", live: type === "error" ? "assertive" : "polite"});
}

function getAdminPageSizePref(
  prefsKey,
  fallback = ADMIN_DATATABLE_DEFAULT_PAGE_SIZE
) {
  return normalizeAdminPageSize(userPrefs?.[prefsKey], fallback);
}

function getAdminDatatableZoomPref(datatable) {
  const key = datatable?._triplanColumnPrefsKey || datatable?._triplanTableElement?.id;
  const value = Number(userPrefs?.datatableZoom?.[key]);
  return [80, 90, 100, 110, 125, 150].includes(value) ? value : 100;
}

function setAdminDatatableZoomPref(datatable, zoom) {
  const key = datatable?._triplanColumnPrefsKey || datatable?._triplanTableElement?.id;
  if (!key || ![80, 90, 100, 110, 125, 150].includes(Number(zoom))) return;
  if (!userPrefs.datatableZoom || typeof userPrefs.datatableZoom !== 'object' || Array.isArray(userPrefs.datatableZoom)) userPrefs.datatableZoom = {};
  userPrefs.datatableZoom[key] = Number(zoom);
  scheduleAdminUserPrefsSync();
}

function bindAdminDatatablePageSizePref(datatable, prefsKey) {
  if (!datatable || !prefsKey || typeof datatable.on !== "function") {
    return;
  }

  datatable.on("length", (_event, _settings, len) => {
    userPrefs[prefsKey] = normalizeAdminPageSize(len);
    updateUserPrefs();
  });
}

function queueAdminDatatableAdjust(datatable) {
  if (
    !datatable ||
    datatable._triplanDestroying ||
    !datatable.columns ||
    typeof datatable.columns.adjust !== "function"
  ) {
    return;
  }

  if (datatable._triplanAdjustRaf) {
    return;
  }

  datatable._triplanAdjustRaf = window.requestAnimationFrame(() => {
    datatable._triplanAdjustRaf = null;
    const tableElement = datatable._triplanTableElement;
    if (
      datatable._triplanDestroying ||
      (tableElement instanceof HTMLElement && !tableElement.isConnected)
    ) {
      return;
    }
    datatable.columns.adjust();
  });
}

function cancelAdminDatatableScheduledWork(datatable) {
  if (!datatable) {
    return;
  }

  if (datatable._triplanAdjustRaf) {
    window.cancelAnimationFrame(datatable._triplanAdjustRaf);
    datatable._triplanAdjustRaf = null;
  }
  if (datatable._triplanRefreshRaf) {
    window.cancelAnimationFrame(datatable._triplanRefreshRaf);
    datatable._triplanRefreshRaf = null;
  }
  if (datatable._triplanRefreshTimeout) {
    window.clearTimeout(datatable._triplanRefreshTimeout);
    datatable._triplanRefreshTimeout = null;
  }
}

window.cancelAdminDatatableScheduledWork = cancelAdminDatatableScheduledWork;

function runVisibleAdminDatatableRefresh() {
  if (typeof window.adjustVisibleAdminDatatables === "function") {
    window.adjustVisibleAdminDatatables();
  }
}

function bindAdminDatatableResponsiveRefresh() {
  if (window._triplanAdminDatatableResponsiveRefreshBound) {
    return;
  }
  window._triplanAdminDatatableResponsiveRefreshBound = true;

  let refreshTimeout = null;
  const scheduleResponsiveRefresh = () => {
    window.clearTimeout(refreshTimeout);
    refreshTimeout = window.setTimeout(() => {
      refreshTimeout = null;
      runVisibleAdminDatatableRefresh();
    }, 80);
  };
  const touchLayoutQuery = window.matchMedia?.(
    "(max-width: 768px)"
  );
  const handleResponsiveLayoutChange = () => {
    const menuTrigger = _adminColMenuOpenDropdown?._colMenuTrigger || null;
    closeAdminDatatableColumnMenus();
    if (menuTrigger?.isConnected && document.activeElement !== menuTrigger) {
      menuTrigger.focus();
    }
    scheduleResponsiveRefresh();
  };

  window.addEventListener("resize", scheduleResponsiveRefresh, { passive: true });
  window.addEventListener("orientationchange", scheduleResponsiveRefresh, {
    passive: true,
  });
  if (typeof touchLayoutQuery?.addEventListener === "function") {
    touchLayoutQuery.addEventListener("change", handleResponsiveLayoutChange);
  } else {
    touchLayoutQuery?.addListener?.(handleResponsiveLayoutChange);
  }
}

bindAdminDatatableResponsiveRefresh();

function scheduleAdminDatatableInteractionRefresh(datatable) {
  if (!datatable || datatable._triplanDestroying) {
    return;
  }

  if (datatable._triplanRefreshRaf) {
    window.cancelAnimationFrame(datatable._triplanRefreshRaf);
    datatable._triplanRefreshRaf = null;
  }
  if (datatable._triplanRefreshTimeout) {
    window.clearTimeout(datatable._triplanRefreshTimeout);
    datatable._triplanRefreshTimeout = null;
  }

  refreshAdminDatatableInteractions(datatable);
  datatable._triplanRefreshRaf = requestAnimationFrame(() => {
    datatable._triplanRefreshRaf = null;
    if (datatable._triplanDestroying) {
      return;
    }
    runVisibleAdminDatatableRefresh();
  });
  datatable._triplanRefreshTimeout = window.setTimeout(() => {
    datatable._triplanRefreshTimeout = null;
    if (datatable._triplanDestroying) {
      return;
    }
    refreshAdminDatatableInteractions(datatable);
    runVisibleAdminDatatableRefresh();
  }, 60);
}

function flashAdminDatatableRowById(
  datatable,
  rowId,
  { rowIdPrefix = "row-", className = "dt-row-updated", duration = 1500 } = {}
) {
  if (!datatable || !rowId) {
    return;
  }

  const rowNode = datatable.row(`#${rowIdPrefix}${rowId}`).node();
  if (!rowNode) {
    return;
  }

  rowNode.classList.remove(className);
  void rowNode.offsetWidth;
  rowNode.classList.add(className);

  window.setTimeout(() => {
    rowNode.classList.remove(className);
  }, duration);
}

function ensureAdminDatatableTable(
  hostSelector,
  tableId,
  columns,
  className = "hover stripe order-column admin-paginated-datatable"
) {
  const host =
    typeof hostSelector === "string"
      ? document.querySelector(hostSelector)
      : hostSelector;

  if (!host) {
    return null;
  }

  host.innerHTML = "";
  host.classList.add("admin-datatable-host");
  host
    .closest(".leads-container, #table-container")
    ?.classList.add("admin-datatable-shell");

  const table = document.createElement("table");
  table.id = tableId;
  table.className = className;
  // width is handled via CSS min-width: 100% on .admin-datatable-host table.dataTable

  const thead = document.createElement("thead");
  const headerTr = document.createElement("tr");
  columns.forEach((column, index) => {
    const th = document.createElement("th");
    th.textContent = column.title || column.label || "";
    th.dataset.colName = column.name || column.data || "";
    th.dataset.columnId = getAdminDatatableColumnId(column, index);
    th.dataset.columnKey = getAdminDatatableColumnKey(column, index);
    th.dataset.columnIndex = String(index);
    th.dataset.orderable = column.orderable === false ? "false" : "true";
    th.dataset.filterable = column.filterable === true ? "true" : "false";
    th.dataset.reorderable = column.reorderable === false ? "false" : "true";
    th.dataset.resizable = column.resizable === false ? "false" : "true";
    th.dataset.toggleable = column.toggleable === false ? "false" : "true";
    th.dataset.alwaysHidden = column.alwaysHidden === true ? "true" : "false";
    headerTr.appendChild(th);
  });
  thead.appendChild(headerTr);
  table.appendChild(thead);
  host.appendChild(table);

  return table;
}

function getAdminColumnSortPrefsKey(columnPrefsKey) {
  return getAdminDatatableDerivedPrefsKey(columnPrefsKey, "Sort");
}

// ─── Bulk row selection (#10) ─────────────────────────────────────────────────

function _adminBulkVisibleRows(table) {
  return Array.from(table?.querySelectorAll?.("tbody tr") || []).filter(
    (row) => !row.hidden && row.style.display !== "none"
  );
}

function _adminBulkForgetCommunicationRetry(datatable, ids = null) {
  const retryStore = datatable?._triplanBulkCommunicationRetries;
  if (!retryStore || typeof retryStore !== "object") {
    return;
  }
  if (ids === null) {
    datatable._triplanBulkCommunicationRetries = {};
    return;
  }

  const forgottenIds = new Set(
    (ids || []).map((id) => String(id || "").trim()).filter(Boolean)
  );
  Object.entries(retryStore).forEach(([retryKey, retry]) => {
    forgottenIds.forEach((id) => {
      retry?.ids?.delete?.(id);
      retry?.batchIds?.delete?.(id);
    });
    if (!retry?.ids?.size) {
      delete retryStore[retryKey];
    }
  });
}

function _adminBulkUpdateSelectAllState(table) {
  const allCbs = _adminBulkVisibleRows(table)
    .map((row) => row.querySelector(".dt-select-checkbox"))
    .filter(Boolean);
  const allChecked = allCbs.length > 0 && allCbs.every((cb) => cb.checked);
  const someChecked = allCbs.some((cb) => cb.checked);
  const headerCb = table.querySelector("thead .dt-select-all");
  if (headerCb) {
    headerCb.checked = allChecked;
    headerCb.indeterminate = someChecked && !allChecked;
  }
}

function _adminBulkRenderMenu(datatable, table, container, bulkActions) {
  const count = datatable._triplanSelectedIds?.size || 0;
  const workspace =
    container instanceof HTMLElement
      ? container.closest("[data-leads-workspace]") || container
      : table?.closest?.("[data-leads-workspace]") || document.body;
  workspace.dataset.selectedCount = String(count);
  window.TriplanMobileLeads?.syncSelection?.(datatable);

  const bulkMenu = workspace.querySelector("[data-workspace-bulk-menu]");
  if (!bulkMenu) {
    return;
  }

  // DataTables can redraw while a batch is running. Preserve the progress UI
  // and its disabled controls instead of rebuilding an actionable menu.
  if (datatable?._triplanBulkCommunicationRunning) {
    bulkMenu.hidden = false;
    return;
  }

  if (count === 0) {
    bulkMenu.querySelectorAll('[popover]').forEach(menu => {
      if (menu.hidePopover && menu.matches(':popover-open')) menu.hidePopover();
    });
    bulkMenu.hidden = true;
    return;
  }

  bulkMenu.querySelectorAll('[popover]').forEach(menu => {
    if (menu.hidePopover && menu.matches(':popover-open')) menu.hidePopover();
  });
  bulkMenu.hidden = false;
  bulkMenu.classList.add('crm-record-action-bar');
  bulkMenu.setAttribute('role', 'group');
  bulkMenu.setAttribute('aria-label', CrmNextI18n.t('Actions sur la sélection'));
  bulkMenu.replaceChildren();

  const countBadge = document.createElement('span');
  countBadge.className = 'crm-bulk-menu__count';
  countBadge.textContent = CrmNextI18n.tn(count, '{count} sélectionné', '{count} sélectionnés');
  bulkMenu.append(countBadge);

  function closeMenus() {
    bulkMenu.querySelectorAll('[popover]').forEach(menu => {
      if (menu.hidePopover && menu.matches(':popover-open')) menu.hidePopover();
    });
  }
  function invoke(bulkAction, value) {
    if (datatable._triplanBulkCommunicationRunning) return;
    const ids = Array.from(datatable._triplanSelectedIds || []);
    if (!ids.length || typeof bulkAction.action !== 'function') return;
    closeMenus();
    if (bulkAction.type === 'select') bulkAction.action(ids, value, datatable);
    else bulkAction.action(ids, datatable);
  }
  function actionButton(label, icon = '', danger = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm crm-bulk-action-btn' + (danger ? ' btn-outline-danger' : ' btn-outline-primary');
    if (icon) {
      const glyph = document.createElement('i');
      glyph.className = `fa-solid ${icon}`;
      glyph.setAttribute('aria-hidden', 'true');
      button.append(glyph);
    }
    button.append(document.createTextNode(label));
    return button;
  }
  function makeMenu(button, label) {
    const wrapper = document.createElement('div');
    wrapper.className = 'crm-record-secondary-actions';
    const menu = document.createElement('div');
    _adminBulkRenderMenu.sequence = (_adminBulkRenderMenu.sequence || 0) + 1;
    menu.id = 'crm-bulk-actions-' + _adminBulkRenderMenu.sequence;
    menu.className = 'crm-record-secondary-actions__content crm-bulk-actions-popover';
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('aria-label', label);
    button.setAttribute('popovertarget', menu.id);
    button.setAttribute('aria-controls', menu.id);
    button.setAttribute('aria-expanded', 'false');
    window.TriplanRecordPanels?.bindActionMenu(button, menu);
    wrapper.append(button, menu);
    bulkMenu.append(wrapper);
    return menu;
  }
  function optionsFor(bulkAction) {
    return typeof bulkAction.options === 'function'
      ? bulkAction.options({ count, datatable, table, container, workspace }) || []
      : bulkAction.options || [];
  }
  function appendOptions(parent, bulkAction) {
    const options = optionsFor(bulkAction).filter(option => String(option?.value || '').trim());
    options.forEach(option => {
      const button = actionButton(String(option.label || option.value), bulkAction.primary === 'email' ? 'fa-envelope' : '');
      button.dataset.bulkActionValue = String(option.value);
      button.addEventListener('click', () => invoke(bulkAction, String(option.value)));
      parent.append(button);
    });
    if (!options.length) {
      const empty = document.createElement('p');
      empty.className = 'crm-bulk-actions-empty';
      empty.textContent = CrmNextI18n.t('Aucune action disponible.');
      parent.append(empty);
    }
  }
  const actions = (bulkActions || []).filter(item => typeof item?.action === 'function');
  ['delete', 'email', 'publish'].forEach(primary => {
    const bulkAction = actions.find(item => item.primary === primary);
    if (!bulkAction) return;
    const button = actionButton(bulkAction.label, bulkAction.icon, bulkAction.danger === true || bulkAction.variant === 'danger');
    button.dataset.bulkPrimary = primary;
    button.classList.add('crm-record-action-save');
    if (bulkAction.type === 'select') {
      const menu = makeMenu(button, bulkAction.label);
      appendOptions(menu, bulkAction);
    } else {
      button.addEventListener('click', () => invoke(bulkAction));
      bulkMenu.append(button);
    }
  });
  const secondary = actions.filter(item => !['delete', 'email', 'publish'].includes(item.primary));
  if (secondary.length) {
    const more = actionButton('', 'fa-ellipsis');
    more.setAttribute('aria-label', CrmNextI18n.t('Autres actions sur la sélection'));
    more.title = CrmNextI18n.t('Autres actions sur la sélection');
    const menu = makeMenu(more, CrmNextI18n.t('Autres actions sur la sélection'));
    secondary.forEach(bulkAction => {
      if (bulkAction.type === 'select') {
        const details = document.createElement('details');
        details.className = 'crm-record-action-group crm-bulk-action-options';
        const summary = document.createElement('summary');
        summary.textContent = bulkAction.label;
        const list = document.createElement('div');
        appendOptions(list, bulkAction);
        details.append(summary, list);
        menu.append(details);
      } else {
        const button = actionButton(bulkAction.label, bulkAction.icon, bulkAction.danger === true || bulkAction.variant === 'danger');
        button.addEventListener('click', () => invoke(bulkAction));
        menu.append(button);
      }
    });
  }

  const clearBtn = actionButton('', 'fa-xmark');
  clearBtn.className = 'btn btn-sm crm-bulk-clear-btn';
  clearBtn.title = CrmNextI18n.t('Désélectionner tout');
  clearBtn.setAttribute('aria-label', CrmNextI18n.t('Désélectionner tout'));
  clearBtn.addEventListener('click', () => {
    if (datatable._triplanBulkCommunicationRunning) return;
    closeMenus();
    _adminBulkForgetCommunicationRetry(datatable);
    datatable._triplanSelectedIds.clear();
    table.querySelectorAll('tbody .dt-select-checkbox').forEach(cb => {
      cb.checked = false;
      cb.closest('tr')?.classList.remove('dt-row-selected');
      cb.closest('tr')?.setAttribute('aria-selected', 'false');
    });
    _adminBulkUpdateSelectAllState(table);
    _adminBulkRenderMenu(datatable, table, container, bulkActions);
    table.querySelector('thead .dt-select-all')?.focus({ preventScroll: true });
  });
  bulkMenu.append(clearBtn);
}

function clearAdminDatatableBulkSelection(datatable) {
  if (!datatable?._triplanBulkSelectEnabled) {
    return;
  }
  if (datatable._triplanBulkCommunicationRunning) {
    return;
  }

  const table = datatable._triplanTableElement || null;
  const container =
    datatable._triplanBulkContainer ||
    datatable._triplanContainer ||
    table?.closest?.("[data-leads-workspace]") ||
    document.body;
  if (datatable._triplanSelectedIds instanceof Set) {
    datatable._triplanSelectedIds.clear();
  }
  _adminBulkForgetCommunicationRetry(datatable);

  if (table instanceof HTMLElement) {
    table.querySelectorAll("tbody .dt-select-checkbox").forEach((checkbox) => {
      checkbox.checked = false;
    });
    table.querySelectorAll("tbody tr").forEach((row) => {
      row.classList.remove("dt-row-selected");
      row.setAttribute("aria-selected", "false");
    });
    _adminBulkUpdateSelectAllState(table);
  }

  _adminBulkRenderMenu(
    datatable,
    table,
    container,
    Array.isArray(datatable._triplanBulkActions) ? datatable._triplanBulkActions : []
  );
}

window.clearAdminDatatableBulkSelection = clearAdminDatatableBulkSelection;

function setAdminDatatableBulkSelection(datatable, ids = [], options = {}) {
  if (!datatable?._triplanBulkSelectEnabled) {
    return;
  }

  const selectedIds = datatable._triplanSelectedIds instanceof Set
    ? datatable._triplanSelectedIds
    : new Set();
  if (options.userInitiated) {
    const next = new Set(ids.map(String));
    _adminBulkForgetCommunicationRetry(datatable, [...selectedIds].filter(id => !next.has(id)));
  }
  selectedIds.clear();
  (ids || [])
    .map((id) => String(id || "").trim())
    .filter(Boolean)
    .forEach((id) => selectedIds.add(id));
  datatable._triplanSelectedIds = selectedIds;

  const table = datatable._triplanTableElement || null;
  const container =
    datatable._triplanBulkContainer ||
    datatable._triplanContainer ||
    table?.closest?.("[data-leads-workspace]") ||
    document.body;

  if (table instanceof HTMLElement) {
    table.querySelectorAll("tbody tr").forEach((row) => {
      const rowData = datatable.row(row).data();
      const id = String(rowData?.id || rowData?.ID || "").trim();
      const isSelected = id !== "" && selectedIds.has(id);
      const checkbox = row.querySelector(".dt-select-checkbox");
      if (checkbox) {
        checkbox.checked = isSelected;
      }
      row.classList.toggle("dt-row-selected", isSelected);
      row.setAttribute("aria-selected", String(isSelected));
    });
    _adminBulkUpdateSelectAllState(table);
  }

  _adminBulkRenderMenu(
    datatable,
    table,
    container,
    Array.isArray(datatable._triplanBulkActions) ? datatable._triplanBulkActions : []
  );
}

window.setAdminDatatableBulkSelection = setAdminDatatableBulkSelection;

function _adminBulkEnsureHeaderCheckbox(datatable, table, container, bulkActions) {
  const theadTr = table?.querySelector("thead tr");
  if (!theadTr) {
    return;
  }

  let th = theadTr.querySelector("[data-select-col]");
  if (!th) {
    th = document.createElement("th");
    th.setAttribute("data-select-col", "1");
    th.className = "dt-select-col";
    th.dataset.columnIndex = "-1";
    th.dataset.columnKey = "__select__";
    theadTr.prepend(th);
  }

  let checkbox = th.querySelector(".dt-select-all");
  if (!checkbox) {
    checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "dt-select-all";
    checkbox.title = CrmNextI18n.t("Sélectionner les lignes affichées");
    checkbox.setAttribute("aria-label", CrmNextI18n.t("Sélectionner les lignes affichées"));
    th.replaceChildren(checkbox);
  }

  if (checkbox.dataset.bound !== "true") {
    checkbox.dataset.bound = "true";
    checkbox.addEventListener("change", () => {
      if (datatable._triplanBulkCommunicationRunning) {
        _adminBulkUpdateSelectAllState(table);
        return;
      }
      const isChecked = checkbox.checked;
      if (!isChecked) {
        _adminBulkForgetCommunicationRetry(
          datatable,
          _adminBulkVisibleRows(table).map((row) => {
            const rowData = datatable.row(row).data();
            return rowData?.id || rowData?.ID || "";
          })
        );
      }
      _adminBulkVisibleRows(table).forEach((row) => {
        const rowData = datatable.row(row).data();
        if (!rowData) {
          return;
        }
        const id = String(rowData.id || rowData.ID || "");
        if (!id) {
          return;
        }
        if (isChecked) {
          datatable._triplanSelectedIds.add(id);
        } else {
          datatable._triplanSelectedIds.delete(id);
        }
        const rowCb = row.querySelector(".dt-select-checkbox");
        if (rowCb) {
          rowCb.checked = isChecked;
        }
        row.classList.toggle("dt-row-selected", isChecked);
        row.setAttribute("aria-selected", String(isChecked));
      });
      _adminBulkRenderMenu(datatable, table, container, bulkActions);
    });
  }

  checkbox.disabled = Boolean(datatable._triplanBulkCommunicationRunning);
  _adminBulkUpdateSelectAllState(table);
}

function _adminBulkInjectRowCheckboxes(datatable, table, container, bulkActions) {
  const selectedIds = datatable._triplanSelectedIds || new Set();

  table.querySelectorAll("tbody tr").forEach((row) => {
    const existingCheckbox = row.querySelector(".dt-select-checkbox");
    if (existingCheckbox) {
      existingCheckbox.disabled = Boolean(datatable._triplanBulkCommunicationRunning);
      return;
    }

    const td = document.createElement("td");
    td.setAttribute("data-select-col", "1");
    td.className = "dt-select-col";
    td.dataset.columnIndex = "-1";
    td.dataset.columnKey = "__select__";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "dt-select-checkbox";
    checkbox.disabled = Boolean(datatable._triplanBulkCommunicationRunning);

    const rowData = datatable.row(row).data();
    const id = rowData ? String(rowData.id || rowData.ID || "") : "";
    if (id) {
      checkbox.checked = selectedIds.has(id);
      row.classList.toggle("dt-row-selected", selectedIds.has(id));
      row.setAttribute("aria-selected", String(selectedIds.has(id)));
    }

    checkbox.addEventListener("change", (event) => {
      event.stopPropagation();
      if (datatable._triplanBulkCommunicationRunning) {
        checkbox.checked = selectedIds.has(id);
        _adminBulkUpdateSelectAllState(table);
        return;
      }
      if (!id) {
        return;
      }
      if (checkbox.checked) {
        selectedIds.add(id);
        row.classList.add("dt-row-selected");
      } else {
        selectedIds.delete(id);
        _adminBulkForgetCommunicationRetry(datatable, [id]);
        row.classList.remove("dt-row-selected");
      }
      row.setAttribute("aria-selected", String(checkbox.checked));
      _adminBulkUpdateSelectAllState(table);
      _adminBulkRenderMenu(datatable, table, container, bulkActions);
    });

    td.appendChild(checkbox);
    row.prepend(td);
  });

  ensureAdminDatatableUtilityColumnIsolation(datatable, table);
  _adminBulkUpdateSelectAllState(table);
}

function ensureAdminDatatableBulkSelectStructure(datatable, table, container, bulkActions) {
  if (!datatable || !table) {
    return;
  }

  _adminBulkEnsureHeaderCheckbox(datatable, table, container, bulkActions);
  _adminBulkInjectRowCheckboxes(datatable, table, container, bulkActions);
  _adminBulkUpdateSelectAllState(table);
  _adminBulkRenderMenu(datatable, table, container, bulkActions);
}

function initAdminDatatableBulkSelect(datatable, table, container, bulkActions) {
  datatable._triplanSelectedIds = new Set();
  datatable._triplanBulkActions = Array.isArray(bulkActions) ? bulkActions : [];
  datatable._triplanBulkContainer = container;
  datatable._triplanBulkSelectEnabled = true;
  // Checkbox selection owns bulk state; clicking a record only opens its panel.
  // DataTables Select otherwise adds a separate blue `selected` row highlight.
  datatable.select?.style?.("api");

  // Inject the <th> select-all header cell once
  const theadTr = table.querySelector("thead tr");
  if (theadTr && !theadTr.querySelector("[data-select-col]")) {
    const th = document.createElement("th");
    th.setAttribute("data-select-col", "1");
    th.className = "dt-select-col";
    th.dataset.columnIndex = "-1";
    th.dataset.columnKey = "__select__";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "dt-select-all";
    checkbox.dataset.bound = "true";
    checkbox.title = CrmNextI18n.t("Sélectionner les lignes affichées");
    checkbox.setAttribute("aria-label", CrmNextI18n.t("Sélectionner les lignes affichées"));

    checkbox.addEventListener("change", () => {
      if (datatable._triplanBulkCommunicationRunning) {
        _adminBulkUpdateSelectAllState(table);
        return;
      }
      const isChecked = checkbox.checked;
      if (!isChecked) {
        _adminBulkForgetCommunicationRetry(
          datatable,
          _adminBulkVisibleRows(table).map((row) => {
            const rowData = datatable.row(row).data();
            return rowData?.id || rowData?.ID || "";
          })
        );
      }
      _adminBulkVisibleRows(table).forEach((row) => {
        const rowData = datatable.row(row).data();
        if (!rowData) {
          return;
        }
        const id = String(rowData.id || rowData.ID || "");
        if (!id) {
          return;
        }
        if (isChecked) {
          datatable._triplanSelectedIds.add(id);
        } else {
          datatable._triplanSelectedIds.delete(id);
        }
        const rowCb = row.querySelector(".dt-select-checkbox");
        if (rowCb) {
          rowCb.checked = isChecked;
        }
        row.classList.toggle("dt-row-selected", isChecked);
        row.setAttribute("aria-selected", String(isChecked));
      });
      _adminBulkRenderMenu(datatable, table, container, bulkActions);
    });

    th.appendChild(checkbox);
    theadTr.prepend(th);
  }

  // Re-inject row checkboxes on every draw (DataTables rebuilds tbody on draw)
  datatable.on("draw", () => {
    ensureAdminDatatableBulkSelectStructure(
      datatable,
      table,
      container,
      datatable._triplanBulkActions
    );
  });

  ensureAdminDatatableBulkSelectStructure(datatable, table, container, datatable._triplanBulkActions);
  syncAdminDatatableScrollableWidth(datatable, table);
  logAdminDatatableDebug("bulk-select-column-initialized", {
    key: getAdminDatatableDebugKey(datatable),
    bulkActionCount: Array.isArray(bulkActions) ? bulkActions.length : 0,
  });
}

function createPaginatedAdminDatatable({
  hostSelector,
  tableId,
  columns,
  container = document,
  loadingSelector = ".loading",
  action,
  extraData = {},
  pageSizePrefsKey,
  hiddenColumns = [],
  onRowClick = null,
  rowIdPrefix = "row-",
  datatableOverrides = {},
  bulkActions = [],
  serverSort = false,
  onLoadError = null,
}) {
  const table = ensureAdminDatatableTable(hostSelector, tableId, columns);
  if (!table) {
    logAdminDatatableDebug("paginated-datatable-host-missing", {
      tableId,
      hostSelector: String(hostSelector || ""),
    }, "warn");
    return null;
  }
  const columnPrefsKey = datatableOverrides.columnPrefsResolved ? datatableOverrides.columnPrefsKey : resolveAdminDatatablePrefsKey(datatableOverrides.columnPrefsKey || null, {
    key: tableId || hostSelector || "",
    tableId,
    hostSelector,
  });
  const columnOrderPrefsKey = getAdminColumnOrderPrefsKey(columnPrefsKey);
  const columnWidthPrefsKey = getAdminColumnWidthPrefsKey(columnPrefsKey);
  const columnSortPrefsKey = getAdminColumnSortPrefsKey(columnPrefsKey);
  const columnFiltersPrefsKey = getAdminColumnFiltersPrefsKey(columnPrefsKey);
  const columnPinPrefsKey = getAdminColumnPinPrefsKey(columnPrefsKey);
  const initialColumnFilters = restoreAdminDatatableColumnFiltersPrefs(
    columnFiltersPrefsKey
  );

  const columnDefs = columns.map((column) => ({
    data: column.data,
    name: column.name || column.data || "",
    orderable: column.orderable ?? true,
    searchable: column.searchable ?? false,
    className: column.className || "",
    render: column.render,
  }));
  const defaultLayout = {
    topStart: ["pageLength", "info"],
    topEnd: {
      search: {
        placeholder: CrmNextI18n.t("Taper pour chercher..."),
      },
    },
    bottomStart: "paging",
    bottomEnd: null,
  };
  const {
    layout: datatableOverrideLayout,
    language: datatableOverrideLanguage,
    ...datatableOverrideRest
  } = datatableOverrides;

  let datatableRef = null;
  let latestFilterPayload = "";
  let latestLoad = 0;
  const datatable = createAdminDatatable(`#${tableId}`, {
    paging: true,
    processing: false,
    serverSide: true,
    deferRender: true,
    autoWidth: false,
    scrollX: false,
    scrollY: "",
    scrollCollapse: false,
    searchDelay: 250,
    pageLength: getAdminPageSizePref(pageSizePrefsKey),
    lengthMenu: getAdminDatatablePageSizeOptions(),
    ordering: false,
    colReorder: false,
    columns: columnDefs,
    rowId: (row) => `${rowIdPrefix}${row.id}`,
    initComplete: function () {
      window.setTimeout(() => {
        scheduleAdminDatatableInteractionRefresh(datatableRef);
      }, 0);
    },
    ajax: (request, callback) => {
      const load = ++latestLoad;
      const suppressLoader = Boolean(datatableRef?._triplanSuppressLoader);
      if (datatableRef) {
        datatableRef._triplanSuppressLoader = false;
      }

      if (!suppressLoader) {
        setAdminDatatableState({
          container,
          tableSelector: hostSelector,
          loadingSelector,
          isLoading: true,
          readyDisplay: "block",
        });
      }

      const url = new URL("/wp-admin/admin-ajax.php", window.location.origin);
      const data = new FormData();
      data.append("action", action);
      data.append("nonce", triplanAdminData.nonce);
      data.append("datatable_mode", "1");
      data.append("draw", request.draw ?? 0);
      data.append("start", request.start ?? 0);
      data.append("length", request.length ?? getAdminPageSizePref(pageSizePrefsKey));
      data.append("search", request.search?.value || "");

      // Forward the active column sort (opt-in via serverSort). The framework
      // disables DataTables' native ordering and tracks the sort itself in
      // _triplanSortState, so read it from there and order the whole dataset.
      if (serverSort) {
        const sortState = datatableRef?._triplanSortState || userPrefs[columnSortPrefsKey];
        if (sortState?.col && sortState.dir && sortState.dir !== "none") {
          data.append("order_col", sortState.col);
          data.append("order_dir", sortState.dir === "asc" ? "ASC" : "DESC");
        }
      }

      const colFilters = datatableRef?._triplanColFilters || initialColumnFilters;
      if (colFilters) {
        Object.entries(colFilters).forEach(([col, val]) => {
          const serializedValue = serializeAdminDatatableColumnFilter(val);
          if (serializedValue) {
            data.append("col_filter_" + col, serializedValue);
          }
        });
      }

      const resolvedExtraData =
        typeof extraData === "function" ? extraData() : extraData;
      Object.entries(resolvedExtraData || {}).forEach(([key, value]) => {
        if (value === undefined || value === null) {
          return;
        }
        data.append(key, value);
      });

      latestFilterPayload = new URLSearchParams(data).toString();
      if (datatableRef) datatableRef._triplanFilterPayload = latestFilterPayload;

      fetch(url, {
        method: "POST",
        body: new URLSearchParams(data),
      })
        .then((response) => response.json())
        .then((result) => {
          if (load !== latestLoad) return;
          if (!result.success) {
            throw new Error(result?.data?.message || result?.message || "Datatable load failed");
          }

          const payload = result.data || {};
          if (datatableRef) datatableRef._triplanLastLoadFailed = false;
          callback({
            draw: payload.draw ?? request.draw ?? 0,
            recordsTotal: payload.recordsTotal ?? 0,
            recordsFiltered: payload.recordsFiltered ?? 0,
            data: filterPendingLeadTrashRows(payload.data || [], rowIdPrefix),
          });
        })
        .catch((error) => {
          if (load !== latestLoad) return;
          console.error("Datatable fetch error:", error);
          if (datatableRef) datatableRef._triplanLastLoadFailed = true;
          if (typeof onLoadError === "function") onLoadError(error);
          if (datatableRef?._triplanPresenceReload) {
            datatableRef._triplanLastLoadFailed = true;
            const info = datatableRef.page.info();
            callback({draw:request.draw ?? 0, recordsTotal:info.recordsTotal, recordsFiltered:info.recordsDisplay, data:Array.from(datatableRef.rows().data())});
            return;
          }
          callback({
            draw: request.draw ?? 0,
            recordsTotal: 0,
            recordsFiltered: 0,
            data: [],
          });
        })
        .finally(() => {
          if (load !== latestLoad) return;
          if (!suppressLoader) {
            setAdminDatatableState({
              container,
              tableSelector: hostSelector,
              loadingSelector,
              isLoading: false,
              readyDisplay: "block",
            });
          }

          queueAdminDatatableAdjust(datatableRef);
        });
    },
    layout: datatableOverrideLayout ?? defaultLayout,
    language: {
      info: CrmNextI18n.t("_TOTAL_ enregistrements"),
      infoEmpty: CrmNextI18n.t("0 enregistrement"),
      lengthMenu: CrmNextI18n.t("_MENU_ par page"),
      processing: CrmNextI18n.t("Chargement..."),
      emptyTable: CrmNextI18n.t("Aucune donnée"),
      ...(datatableOverrideLanguage || {}),
    },
    ...datatableOverrideRest,
  });
  datatableRef = datatable;
  datatable._triplanFilterPayload = latestFilterPayload;
  datatable._triplanServerSide = true;
  datatable._triplanRowIdPrefix = rowIdPrefix;
  datatable._triplanServerSort = serverSort === true;
  datatable._triplanFrameworkMode = "server";
  delete datatable._triplanLocalReload;
  datatable._triplanDebugKey = tableId || hostSelector || "";
  datatable._triplanTableElement = table;
  table._triplanDatatable = datatable;
  datatable._triplanContainer = container;
  datatable._triplanColumnsMeta = columns.map((column, index) => ({
    ...column,
    columnId: getAdminDatatableColumnId(column, index),
    columnKey: getAdminDatatableColumnKey(column, index),
    originalIndex: index,
    reorderable: column.reorderable !== false,
    resizable: column.resizable !== false,
    toggleable: column.toggleable !== false,
    hiddenByDefault: hiddenColumns.some((hiddenColumn) =>
      typeof hiddenColumn === "string"
        ? [
            getAdminDatatableColumnId(column, index),
            getAdminDatatableColumnKey(column, index),
            column.name || "",
            column.data || "",
          ].includes(hiddenColumn)
        : Number(hiddenColumn) === index
    ),
  }));
  datatable._triplanColumnFiltersPrefsKey = columnFiltersPrefsKey;
  datatable._triplanColFilters = { ...initialColumnFilters };
  datatable._triplanColumnPrefsKey = columnPrefsKey;
  datatable._triplanColumnOrderPrefsKey = columnOrderPrefsKey;
  datatable._triplanColumnWidthPrefsKey = columnWidthPrefsKey;
  datatable._triplanColumnPinPrefsKey = columnPinPrefsKey;
  datatable._triplanSortPrefsKey = columnSortPrefsKey;
  datatable._triplanSortState = (() => {
    const saved = (typeof userPrefs[columnSortPrefsKey] === "object" && userPrefs[columnSortPrefsKey]) || {};
    return (saved.col && saved.dir && saved.dir !== "none") ? { col: saved.col, dir: saved.dir } : { col: "", dir: "none" };
  })();
  adminDatatableRegistry.add(datatable);
  syncAdminDatatableScrollableWidth(datatable, table);
  logAdminDatatableDebug("paginated-datatable-created", {
    key: getAdminDatatableDebugKey(datatable),
    tableId,
    hostSelector: String(hostSelector || ""),
    scrollStrategy: "css-overflow",
    columnCount: columns.length,
  });


  bindAdminDatatablePageSizePref(datatable, pageSizePrefsKey);
  syncAdminColumnPrefs({
    datatable,
    prefsKey: columnPrefsKey,
    container,
    hiddenColumns,
  });
  refreshAdminDatatableInteractions(datatable);
  scheduleAdminDatatableInteractionRefresh(datatable);

  if (typeof datatable.on === "function") {
    datatable.on("draw", () => {
      setAdminDatatableState({
        container,
        tableSelector: hostSelector,
        loadingSelector,
        isLoading: false,
        readyDisplay: "block",
      });

      // Remove data-loading indicator (set by page/search/filter events)
      container.classList.remove("admin-datatable-data-loading");

      // Save the server-provided row order before any DOM sort is applied
      const drawTbody = table.querySelector("tbody");
      if (drawTbody) {
        datatable._triplanUnsortedRows = Array.from(drawTbody.querySelectorAll("tr"));
      }

      // Clear local search so new page rows are fully visible
      if (datatable._triplanSearchInput) {
        datatable._triplanSearchInput.value = "";
        datatable._triplanSearchQuery = "";
      }

      applyDOMSort(datatable, table);
      if (typeof window.applyRelatedLeadTableState === "function") {
        window.applyRelatedLeadTableState(datatable, table);
      }
      scheduleAdminDatatableInteractionRefresh(datatable);
      updateAdminDatatableColumnFilterSummary(datatable);
      syncAdminDatatableScrollableWidth(datatable, table);
      logAdminDatatableDebug("paginated-datatable-draw", {
        key: getAdminDatatableDebugKey(datatable),
        rowCount: table.querySelectorAll("tbody tr").length,
        ...getAdminDatatableScrollMetrics(table),
      });
    });

    // Page navigation: suppress full skeleton, show row-level data indicator instead
    datatable.on("page", () => {
      datatableRef._triplanSuppressLoader = true;
      container.classList.add("admin-datatable-data-loading");
    });

    datatable.on("column-visibility", () => {
      if (shouldSkipAdminDatatableVisibilityRefresh(datatable)) {
        return;
      }
      scheduleAdminDatatableInteractionRefresh(datatable);
    });

    datatable.on("length", () => {
      scheduleAdminDatatableInteractionRefresh(datatable);
    });
  }

  initLocalDatatableSearch(datatable, table, hostSelector);

  // Bulk row selection — inject select column and wire up menu
  initAdminDatatableBulkSelect(datatable, table, container, bulkActions);

  datatable._triplanPresenceLeads = rowIdPrefix === 'lead-';

  if (typeof onRowClick === "function") {
    table.addEventListener("click", (event) => {
      // Ignore direct clicks on checkbox inputs (bulk-select toggles),
      // but allow clicks on the select-col <td> cell itself so that
      // clicking anywhere in the first column opens the row just like
      // clicking the rest of the row does.
      if (
        event.target.classList.contains("dt-select-checkbox") ||
        event.target.classList.contains("dt-select-all")
      ) {
        return;
      }

      if (event.target.closest("[data-admin-row-click-ignore]")) {
        return;
      }

      const rowElement = event.target.closest("tbody tr");
      if (!rowElement) {
        return;
      }

      const rowData = datatable.row(rowElement).data();
      if (!rowData) {
        return;
      }

      onRowClick(rowData, event);
    });
  }

  return datatable;
}

function upsertAdminDatatableRow(
  datatable,
  rowData,
  { fallbackReload = false, rowIdPrefix = "row-" } = {}
) {
  if (!datatable || !rowData || !rowData.id) {
    return;
  }

  const row = datatable.row(`#${rowIdPrefix}${rowData.id}`);
  if (row && typeof row.any === "function" && row.any()) {
    datatable._triplanSuppressLoader = true;
    row.data(rowData).draw(false);
    flashAdminDatatableRowById(datatable, rowData.id, {
      rowIdPrefix,
      className: "dt-row-updated",
    });
    return;
  }

  if (fallbackReload && datatable.ajax && typeof datatable.ajax.reload === "function") {
    reloadAdminDatatable(datatable, false, { suppressLoader: true });
  }
}

function removeAdminDatatableRow(
  datatable,
  rowId,
  { fallbackReload = false, rowIdPrefix = "row-" } = {}
) {
  if (!datatable || !rowId) {
    return;
  }

  const row = datatable.row(`#${rowIdPrefix}${rowId}`);
  if (row && typeof row.any === "function" && row.any()) {
    const rowNode = row.node();
    if (rowNode) {
      rowNode.classList.add("dt-row-removing");
      window.setTimeout(() => {
        row.remove().draw(false);
      }, 180);
    } else {
      row.remove().draw(false);
    }
    return;
  }

  if (fallbackReload && datatable.ajax && typeof datatable.ajax.reload === "function") {
    reloadAdminDatatable(datatable, false, { suppressLoader: true });
  }
}

function reloadAdminDatatable(
  datatable,
  resetPaging = false,
  { suppressLoader = false, preserveSelection = false } = {}
) {
  if (datatable?._triplanBulkCommunicationRunning) {
    return;
  }

  // A refreshed or re-filtered server dataset can hide previously selected
  // rows. Clear that stale selection so an outbound bulk action always targets
  // only the records the user deliberately selected in the current view.
  if (!preserveSelection && datatable?._triplanSelectedIds?.size) {
    clearAdminDatatableBulkSelection(datatable);
  }

  const canReloadServer =
    datatable?.ajax && typeof datatable.ajax.reload === "function";
  const shouldUseLocalReload =
    datatable &&
    typeof datatable._triplanLocalReload === "function" &&
    datatable._triplanServerSide !== true &&
    (
      datatable._triplanFrameworkMode === "local" ||
      datatable._triplanPlainTable ||
      !canReloadServer
    );

  if (shouldUseLocalReload) {
    datatable._triplanLocalReload(resetPaging);
    return;
  }

  if (!canReloadServer) {
    return;
  }

  datatable._triplanSuppressLoader = suppressLoader;
  datatable.ajax.reload(null, resetPaging);
}

window.clearAdminDatatableColumnFilters = function clearAdminDatatableColumnFilters(
  workspace
) {
  if (!workspace) {
    return;
  }

  adminDatatableRegistry.forEach((datatable) => {
    const container = datatable?._triplanContainer;
    if (!container || !workspace.contains(container)) {
      return;
    }
    if (datatable._triplanBulkCommunicationRunning) {
      return;
    }

    datatable._triplanColFilters = {};
    datatable._triplanTableElement
      ?.querySelectorAll("thead th.col-filter-active")
      .forEach((header) => header.classList.remove("col-filter-active"));
    // Reset the column-menu filter controls (checkboxes / text / dates) so the
    // UI matches the cleared state, not just the stored filter values.
    if (Array.isArray(datatable._triplanFilterControls)) {
      datatable._triplanFilterControls.forEach((entry) => {
        if (typeof entry?.control?.clear === "function") {
          entry.control.clear();
        }
      });
    }
    updateAdminDatatableColumnFilterSummary(datatable);
    persistAdminDatatableColumnFiltersPrefs(datatable);
    reloadAdminDatatable(datatable, true);
  });
};
function syncAdminColumnPrefs({
  datatable,
  prefsKey,
  container = document,
  hiddenColumns = [],
}) {
  const effectivePrefsKey =
    datatable?._triplanColumnPrefsKey ||
    resolveAdminDatatablePrefsKey(prefsKey, datatable);

  if (!datatable || !effectivePrefsKey) {
    return;
  }

  if (!datatable._triplanColumnPrefsKey) {
    datatable._triplanColumnPrefsKey = effectivePrefsKey;
  }

  userPrefs[effectivePrefsKey] = normalizeAdminVisibleColumnPrefs(
    userPrefs[effectivePrefsKey],
    getAdminDatatableColumnsMeta(datatable)
  );
  const driftedColumns = enforceAdminDatatableColumnVisibility(datatable, { logEvent: true });

  applyAdminDatatableColumnOrder(
    datatable._triplanTableElement,
    datatable._triplanColumnOrderPrefsKey,
    getAdminDatatableColumnsMeta(datatable).length
  );
  renderAdminDatatableColumnDropdown(datatable, container);
  queueAdminDatatableAdjust(datatable);
  logAdminDatatableDebug("column-prefs-synced", {
    key: getAdminDatatableDebugKey(datatable),
    prefsKey: effectivePrefsKey,
    visiblePrefs: userPrefs[effectivePrefsKey],
    hiddenColumns,
    driftedColumnCount: driftedColumns.length,
  });
}

// ── Plain-table column interactions (panel/related-records tables) ─────────

window.initPanelTableColumnInteractions = function initPanelTableColumnInteractions(
  tableElement,
  opts
) {
  if (!tableElement) return null;

  if (tableElement._panelTableDatatable) {
    unregisterAdminDatatable(tableElement._panelTableDatatable);
  }

  opts = opts || {};

  var columnPrefsKey =
    opts.columnPrefsKey || null;
  migratePanelTablePrefsFromScopedVariants(columnPrefsKey);
  var widthPrefsKey =
    opts.widthPrefsKey ||
    getAdminColumnWidthPrefsKey(columnPrefsKey) ||
    "crm_panel_table_col_widths";
  var orderPrefsKey =
    opts.orderPrefsKey ||
    getAdminColumnOrderPrefsKey(columnPrefsKey) ||
    "crm_panel_table_col_order";
  var sortPrefsKey =
    opts.sortPrefsKey ||
    getAdminColumnSortPrefsKey(columnPrefsKey) ||
    "crm_panel_table_col_sort";
  var pinPrefsKey =
    opts.pinPrefsKey ||
    getAdminColumnPinPrefsKey(columnPrefsKey) ||
    "crm_panel_table_col_pins";
  var container =
    (opts.container || opts.columnDropdownContainer) ||
    tableElement.closest("[data-panel-table-controls]") ||
    tableElement.parentElement ||
    null;
  var pageSize = Math.max(1, Number(opts.pageSize || 20) || 20);
  var paginate = opts.paginate === false ? false : true;
  var paginationContainer =
    opts.paginationContainer instanceof HTMLElement ? opts.paginationContainer : null;

  var headers = getAdminDatatableDataHeaders(tableElement);
  var columnsMeta = headers.map(function (header, index) {
    return {
      title:         (header.textContent || "").trim() || CrmNextI18n.t("Colonne {number}", {number: index + 1}),
      columnId:      header.dataset.columnKey || ("col_" + index),
      columnKey:     header.dataset.columnKey || ("col_" + index),
      originalIndex: index,
      reorderable:   header.dataset.reorderable !== "false",
      resizable:     header.dataset.resizable !== "false",
      toggleable:    header.dataset.toggleable !== "false",
    };
  });

  var fakeDt = {
    _triplanColumnsMeta:          columnsMeta,
    _triplanTableElement:         tableElement,
    _triplanColumnPrefsKey:       columnPrefsKey,
    _triplanColumnWidthPrefsKey:  widthPrefsKey,
    _triplanColumnOrderPrefsKey:  orderPrefsKey,
    _triplanColumnPinPrefsKey:    pinPrefsKey,
    _triplanSortPrefsKey:         sortPrefsKey,
    _triplanSortState:            { col: "", dir: "none" },
    _triplanUnsortedRows:         null,
    _triplanRelatedGroupsEnabled: true,
    _triplanContainer:            container,
    _triplanPlainTable:           true,
    _triplanPageSize:             pageSize,
    _triplanPaginate:             paginate,
    _triplanPaginationContainer:  paginationContainer,
    columns: {
      adjust: function () {},
    },
  };

  fakeDt.column = function (reference) {
    var originalIndex = Number(reference);
    if (!Number.isInteger(originalIndex) && typeof reference === "string") {
      var normalizedReference = String(reference).replace(/:name$/, "");
      var meta = getAdminDatatableColumnMeta(fakeDt, normalizedReference, normalizedReference);
      originalIndex = Number(meta && meta.originalIndex);
    }

    return {
      visible: function (nextValue) {
        if (!Number.isInteger(originalIndex)) {
          return typeof nextValue === "undefined" ? true : undefined;
        }

        if (typeof nextValue === "undefined") {
          return isPlainTableColumnVisible(tableElement, originalIndex);
        }

        setPlainTableColumnVisible(tableElement, originalIndex, Boolean(nextValue));
        return undefined;
      },
    };
  };

  tableElement._panelTableDatatable = fakeDt;
  tableElement._triplanDatatable = fakeDt;
  adminDatatableRegistry.add(fakeDt);

  syncAdminDatatableScrollableWidth(fakeDt, tableElement);
  applyAdminDatatableColumnOrder(tableElement, orderPrefsKey, columnsMeta.length);
  enforceAdminDatatableColumnVisibility(fakeDt);
  applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);
  applyAdminDatatableColumnPins(fakeDt, tableElement);
  addColDragHandles(tableElement);
  enableAdminDatatableColumnResize(fakeDt, tableElement, widthPrefsKey);
  enableAdminDatatableColumnSort(fakeDt, tableElement, sortPrefsKey);
  enableAdminDatatableColumnMenu(fakeDt, tableElement);
  enableAdminDatatableColReorder(fakeDt, tableElement, orderPrefsKey);
  applyAdminDatatableColumnWidths(tableElement, widthPrefsKey);
  renderAdminDatatableColumnDropdown(fakeDt, container || document);
  applyAdminDatatableColumnPins(fakeDt, tableElement);
  syncAdminDatatableSortUI(fakeDt, tableElement);

  var tbody = tableElement.querySelector("tbody");
  if (tbody) {
    fakeDt._triplanUnsortedRows = Array.from(tbody.querySelectorAll("tr"));
  }
  applyDOMSort(fakeDt, tableElement);
  window.syncPanelTablePagination?.(tableElement, {
    paginate: paginate,
    pageSize: pageSize,
    paginationContainer: paginationContainer,
  });
  window.TriplanDatatableChrome?.mount(fakeDt);

  return fakeDt;
};

window.refreshPanelTableColumnInteractions = function refreshPanelTableColumnInteractions(
  tableElement,
  opts
) {
  var fakeDt = tableElement && tableElement._panelTableDatatable;
  if (!fakeDt) return;
  opts = opts || {};
  migratePanelTablePrefsFromScopedVariants(
    opts.columnPrefsKey || fakeDt._triplanColumnPrefsKey || null
  );

  var tbody = tableElement.querySelector("tbody");
  if (tbody) {
    fakeDt._triplanUnsortedRows = Array.from(tbody.querySelectorAll("tr"));
  }

  if (opts.container) {
    fakeDt._triplanContainer = opts.container;
  }
  if (opts.paginationContainer instanceof HTMLElement) {
    fakeDt._triplanPaginationContainer = opts.paginationContainer;
  }
  if (opts.paginate === false || opts.paginate === true) {
    fakeDt._triplanPaginate = opts.paginate !== false;
  }
  if (opts.pageSize) {
    fakeDt._triplanPageSize = Math.max(1, Number(opts.pageSize) || fakeDt._triplanPageSize || 20);
  }

  var savedSort =
    (typeof userPrefs[fakeDt._triplanSortPrefsKey] === "object" &&
      userPrefs[fakeDt._triplanSortPrefsKey]) ||
    {};
  fakeDt._triplanSortState =
    savedSort.col && savedSort.dir && savedSort.dir !== "none"
      ? { col: savedSort.col, dir: savedSort.dir }
      : { col: "", dir: "none" };

  refreshAdminDatatableInteractions(fakeDt);
};
