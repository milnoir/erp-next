(function () {
  const registry = new Map();

  function debugDatatableFramework(eventName, payload = {}, level = "debug") {
    if (typeof window.logAdminDatatableDebug === "function") {
      window.logAdminDatatableDebug(eventName, payload, level);
      return;
    }

    const consoleMethod = typeof console[level] === "function" ? level : "debug";
    console[consoleMethod]("[TriplanDT]", {
      at: new Date().toISOString(),
      event: eventName,
      ...payload,
    });
  }

  function resolveValue(value, ...args) {
    return typeof value === "function" ? value(...args) : value;
  }

  function resolveMode(mode) {
    return mode === "local" ? "local" : "server";
  }

  function resolveKey(config) {
    return (
      String(config?.key || "").trim() ||
      String(config?.tableId || "").trim() ||
      String(config?.hostSelector || "").trim()
    );
  }

  function resolveContainer(config) {
    return config?.container instanceof HTMLElement ? config.container : document;
  }

  function resolveHost(config) {
    if (config?.hostSelector instanceof HTMLElement) {
      return config.hostSelector;
    }

    if (typeof config?.hostSelector === "string" && config.hostSelector) {
      return document.querySelector(config.hostSelector);
    }

    return null;
  }

  function resolveColumns(config) {
    const columns = resolveValue(config?.columns, config) || [];
    return Array.isArray(columns) ? columns : [];
  }

  function resolveColumnDropdownItems(config, columns) {
    const items = resolveValue(config?.columnDropdownItems, columns, config);
    return items || columns;
  }

  function resolveDatatableOverrides(config, mode) {
    const baseOverrides =
      typeof config?.datatableOverrides === "object" && config.datatableOverrides
        ? config.datatableOverrides
        : {};
    const scopedOverrides =
      mode === "local"
        ? config?.localDatatableOverrides
        : config?.serverDatatableOverrides;

    return {
      ...baseOverrides,
      ...((typeof scopedOverrides === "object" && scopedOverrides) || {}),
    };
  }

  function resolveColumnPrefsKey(config, overrides) {
    const rawKey =
      String(config?.columnPrefsKey || "").trim() ||
      String(overrides?.columnPrefsKey || "").trim() ||
      null;

    if (typeof resolveAdminDatatablePrefsKey === "function") {
      return resolveAdminDatatablePrefsKey(rawKey, {
        key: resolveKey(config),
        tableId: config?.tableId,
        hostSelector: config?.hostSelector,
      });
    }

    return rawKey;
  }

  function migrateServerColumnPrefs(key, config) {
    if (!key || typeof userPrefs !== 'object' || !userPrefs || typeof getAdminDatatablePrefsScopeKey !== 'function') return;
    const scope = getAdminDatatablePrefsScopeKey({key: config.tableId || config.hostSelector || '', tableId: config.tableId, hostSelector: config.hostSelector});
    if (!scope || key.endsWith(`__${scope}`)) return;
    const previous = `${key}__${scope}`;
    let changed = false;
    // The old server mount appended its DOM-table scope after the framework scope.
    // Move those actual table settings once, including over the old default copy.
    ['', 'Order', 'Widths', 'Sort', 'ColFilters', 'Pins'].forEach(suffix => {
      if (!Object.prototype.hasOwnProperty.call(userPrefs, previous + suffix)) return;
      userPrefs[key + suffix] = userPrefs[previous + suffix];
      delete userPrefs[previous + suffix];
      changed = true;
    });
    if (changed && typeof scheduleAdminUserPrefsSync === 'function') scheduleAdminUserPrefsSync();
  }

  function localEnsureAdminDatatableTable(
    hostSelector,
    tableId,
    columns,
    className = "hover stripe order-column admin-paginated-datatable"
  ) {
    const host =
      hostSelector instanceof HTMLElement
        ? hostSelector
        : document.querySelector(hostSelector);

    if (!host) {
      debugDatatableFramework("local-datatable-host-missing", {
        hostSelector: String(hostSelector || ""),
        tableId,
      }, "warn");
      return null;
    }

    host.innerHTML = "";
    host.classList.add("admin-datatable-host");
    host.classList.add("crm-datatable-component__host");
    host
      .closest(".leads-container, #table-container")
      ?.classList.add("admin-datatable-shell");

    const table = document.createElement("table");
    table.id = tableId;
    table.className = className;

    const thead = document.createElement("thead");
    const headerTr = document.createElement("tr");

    columns.forEach((column, index) => {
      const th = document.createElement("th");
      th.textContent =
        typeof getAdminDatatableColumnTitle === "function"
          ? getAdminDatatableColumnTitle(column)
          : String(column?.title || column?.label || "");
      th.dataset.colName = column?.name || column?.data || "";
      th.dataset.columnId =
        typeof getAdminDatatableColumnId === "function"
          ? getAdminDatatableColumnId(column, index)
          : String(column?.id || column?.name || column?.data || `col_${index}`);
      th.dataset.columnKey =
        typeof getAdminDatatableColumnKey === "function"
          ? getAdminDatatableColumnKey(column, index)
          : String(column?.name || column?.data || `col_${index}`);
      th.dataset.columnIndex = String(index);
      th.dataset.orderable = column?.orderable === false ? "false" : "true";
      th.dataset.filterable = column?.filterable === true ? "true" : "false";
      headerTr.appendChild(th);
    });

    thead.appendChild(headerTr);
    table.appendChild(thead);
    host.appendChild(table);

    return table;
  }

  function ensureTable(config, columns) {
    const ensureFn =
      typeof ensureAdminDatatableTable === "function"
        ? ensureAdminDatatableTable
        : localEnsureAdminDatatableTable;

    const table = ensureFn(config.hostSelector, config.tableId, columns);
    if (table) {
      if (config.fillContainer) table.dataset.crmFillContainer = 'true';
      if (config.toolbarControls) table.dataset.crmTableControls = config.toolbarControls;
      if (config.toolbarHostSelector) table.dataset.crmToolbarHost = config.toolbarHostSelector;
    }
    if (!table) {
      debugDatatableFramework("framework-ensure-table-failed", {
        key: resolveKey(config),
        tableId: config?.tableId || "",
        hostSelector: String(config?.hostSelector || ""),
      }, "warn");
    }
    return table;
  }

  function buildColumnDefs(columns) {
    return columns.map((column) => ({
      data: column.data,
      name: column.name || column.data || "",
      orderable: column.orderable ?? true,
      searchable: column.searchable ?? !isAdminDatatableColumnAlwaysHidden(column),
      className: column.className || "",
      render: column.render,
      ...(Object.hasOwn(column,'defaultContent') ? {defaultContent:column.defaultContent} : {}),
      createdCell: column.createdCell,
    }));
  }

  function buildColumnsMeta(columns, hiddenColumns) {
    return columns.map((column, index) => ({
      ...column,
      columnId:
        typeof getAdminDatatableColumnId === "function"
          ? getAdminDatatableColumnId(column, index)
          : String(column?.id || column?.name || column?.data || `col_${index}`),
      columnKey:
        typeof getAdminDatatableColumnKey === "function"
          ? getAdminDatatableColumnKey(column, index)
          : String(column?.name || column?.data || `col_${index}`),
      originalIndex: index,
      hiddenByDefault: (hiddenColumns || []).some((hiddenColumn) =>
        typeof hiddenColumn === "string"
          ? [
              typeof getAdminDatatableColumnId === "function"
                ? getAdminDatatableColumnId(column, index)
                : String(column?.id || column?.name || column?.data || `col_${index}`),
              typeof getAdminDatatableColumnKey === "function"
                ? getAdminDatatableColumnKey(column, index)
                : String(column?.name || column?.data || `col_${index}`),
              column.name || "",
              column.data || "",
            ].includes(hiddenColumn)
          : Number(hiddenColumn) === index
      ),
    }));
  }

  function getColumnFilterValues(filterValue) {
    if (typeof getAdminDatatableColumnFilterValues === "function") {
      return getAdminDatatableColumnFilterValues(filterValue);
    }

    if (!filterValue) {
      return [];
    }

    if (typeof filterValue === "string") {
      return filterValue
        .split(/[\n,]+/)
        .map((value) => value.trim())
        .filter(Boolean);
    }

    if (Array.isArray(filterValue.values)) {
      return filterValue.values.map((value) => String(value || "").trim()).filter(Boolean);
    }

    return String(filterValue.value || "").trim() ? [String(filterValue.value).trim()] : [];
  }

  function normalizeFilterText(value = "") {
    if (typeof normalizeAdminDatatableFilterText === "function") {
      return normalizeAdminDatatableFilterText(value);
    }

    const text = String(value || "");
    const normalized =
      typeof text.normalize === "function" ? text.normalize("NFD") : text;

    return normalized.replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function stripHtml(value) {
    const raw = String(value ?? "");
    if (!raw.includes("<")) {
      return raw;
    }

    const scratch = document.createElement("div");
    scratch.innerHTML = raw;
    return scratch.textContent || scratch.innerText || raw;
  }

  function getLocalColumnFilterValue(row, column) {
    if (typeof column?.filterValue === "function") {
      return column.filterValue(row, column);
    }

    if (typeof column?.filterAccessor === "function") {
      return column.filterAccessor(row, column);
    }

    const dataKey = column?.data;
    if (typeof dataKey === "function") {
      return dataKey(row);
    }

    return row?.[dataKey] ?? row?.[column?.name] ?? "";
  }

  function doesLocalRowMatchColumnFilter(row, column, filterValue) {
    const values = getColumnFilterValues(filterValue);
    if (!values.length) {
      return true;
    }

    const type = String(filterValue?.type || column?.filterConfig?.type || "");
    const rawValue = getLocalColumnFilterValue(row, column);
    const normalizedRowValue = normalizeFilterText(stripHtml(rawValue));

    if (type === "number") {
      if (rawValue === null || String(rawValue).trim() === "") return false;
      const actual = Number(rawValue);
      const expected = Number(values[0]);
      if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
      switch (filterValue.operator) {
        case "ne": return actual !== expected;
        case "gt": return actual > expected;
        case "gte": return actual >= expected;
        case "lt": return actual < expected;
        case "lte": return actual <= expected;
        case "eq": return actual === expected;
        default: return false;
      }
    }

    if (type === "date-range") {
      const rowDate = String(rawValue || "").slice(0, 10);
      const start = String(filterValue?.start || values[0] || "").trim();
      const end = String(filterValue?.end || values[1] || "").trim();
      if (!rowDate) {
        return false;
      }
      if (start && rowDate < start) {
        return false;
      }
      if (end && rowDate > end) {
        return false;
      }
      return true;
    }

    if (type === "date-multi" || type === "multi-select" || type === "single-choice") {
      const rowValues = Array.isArray(rawValue) ? rawValue.map(value => normalizeFilterText(stripHtml(value))) : [normalizedRowValue];
      return values.some((value) => rowValues.includes(normalizeFilterText(value)));
    }

    return values.some((value) => normalizedRowValue.includes(normalizeFilterText(value)));
  }

  function filterLocalRows(rows, columns, filters) {
    const activeFilters =
      filters && typeof filters === "object" && !Array.isArray(filters) ? filters : {};

    const activeEntries = Object.entries(activeFilters).filter(([, value]) => {
      return typeof isAdminDatatableColumnFilterActive === "function"
        ? isAdminDatatableColumnFilterActive(value)
        : getColumnFilterValues(value).length > 0;
    });

    if (!activeEntries.length) {
      return Array.isArray(rows) ? rows : [];
    }

    return (Array.isArray(rows) ? rows : []).filter((row) =>
      activeEntries.every(([columnKey, filterValue]) => {
        const column = columns.find((candidate, index) => {
          const candidateKey =
            typeof getAdminDatatableColumnKey === "function"
              ? getAdminDatatableColumnKey(candidate, index)
              : String(candidate?.name || candidate?.data || `col_${index}`);
          return candidateKey === columnKey;
        });

        return column ? doesLocalRowMatchColumnFilter(row, column, filterValue) : true;
      })
    );
  }

  function decorateDatatableHost(instance, config, mode) {
    const host = resolveHost(config);
    const container = resolveContainer(config);
    const shell =
      host?.closest(".admin-datatable-shell, .leads-container, #table-container") || null;

    if (container instanceof HTMLElement) {
      container.classList.add("crm-datatable-component");
      container.dataset.datatableComponentKey = instance.key;
      container.dataset.datatableComponentMode = mode;
    }

    if (shell instanceof HTMLElement) {
      shell.classList.add("crm-datatable-component-shell");
      shell.dataset.datatableComponentKey = instance.key;
      shell.dataset.datatableComponentMode = mode;
    }

    if (host instanceof HTMLElement) {
      host.classList.add("crm-datatable-component__host");
      host.dataset.datatableComponentKey = instance.key;
      host.dataset.datatableComponentMode = mode;
    }
  }

  function setSharedDatatableMetadata(instance, datatable, table, columns, config, overrides) {
    const container = resolveContainer(config);
    const hiddenColumns = Array.isArray(config.hiddenColumns) ? config.hiddenColumns : [];
    const columnPrefsKey = resolveColumnPrefsKey(config, overrides);
    const columnOrderPrefsKey =
      typeof getAdminColumnOrderPrefsKey === "function"
        ? getAdminColumnOrderPrefsKey(columnPrefsKey)
        : null;
    const columnWidthPrefsKey =
      typeof getAdminColumnWidthPrefsKey === "function"
        ? getAdminColumnWidthPrefsKey(columnPrefsKey)
        : null;
    const columnSortPrefsKey =
      typeof getAdminColumnSortPrefsKey === "function"
        ? getAdminColumnSortPrefsKey(columnPrefsKey)
        : null;
    const columnFiltersPrefsKey =
      typeof getAdminColumnFiltersPrefsKey === "function"
        ? getAdminColumnFiltersPrefsKey(columnPrefsKey)
        : null;
    const columnPinPrefsKey =
      typeof getAdminColumnPinPrefsKey === "function"
        ? getAdminColumnPinPrefsKey(columnPrefsKey)
        : null;
    const savedColumnFilters = config.columnFilters === false ? {} :
      typeof restoreAdminDatatableColumnFiltersPrefs === "function"
        ? restoreAdminDatatableColumnFiltersPrefs(columnFiltersPrefsKey)
        : typeof cloneAdminDatatableColumnFiltersState === "function"
          ? cloneAdminDatatableColumnFiltersState(userPrefs?.[columnFiltersPrefsKey])
          : {};

    datatable._triplanTableElement = table;
    table._triplanDatatable = datatable;
    datatable._triplanContainer = container;
    datatable._triplanColumnsMeta = buildColumnsMeta(columns, hiddenColumns);
    datatable._triplanServerSide = false;
    datatable._triplanFrameworkMode = "local";
    datatable._triplanLocalDataSort = config.localDataSort !== false;
    datatable._triplanColFilters = { ...savedColumnFilters };
    datatable._triplanColumnFiltersPrefsKey = columnFiltersPrefsKey;
    datatable._triplanColumnPrefsKey = columnPrefsKey;
    datatable._triplanColumnOrderPrefsKey = columnOrderPrefsKey;
    datatable._triplanColumnWidthPrefsKey = columnWidthPrefsKey;
    datatable._triplanColumnPinPrefsKey = columnPinPrefsKey;
    datatable._triplanSortPrefsKey = columnSortPrefsKey;
    datatable._triplanSortState = (() => {
      const saved =
        (typeof userPrefs === "object" &&
          userPrefs &&
          columnSortPrefsKey &&
          typeof userPrefs[columnSortPrefsKey] === "object" &&
          userPrefs[columnSortPrefsKey]) ||
        {};
      return saved.col && saved.dir && saved.dir !== "none"
        ? { col: saved.col, dir: saved.dir }
        : { col: "", dir: "none" };
    })();
    datatable._triplanRowIdPrefix = config.rowIdPrefix || "row-";
    datatable._triplanDebugKey = instance.key;
    datatable._triplanLocalSourceData = Array.isArray(instance.currentData)
      ? [...instance.currentData]
      : [];
    datatable._triplanLocalReload = (resetPaging = false) => {
      const nextRows = filterLocalRows(
        typeof filterPendingLeadTrashRows === "function"
          ? filterPendingLeadTrashRows(datatable._triplanLocalSourceData, datatable._triplanRowIdPrefix)
          : datatable._triplanLocalSourceData,
        columns,
        datatable._triplanColFilters
      ).slice();
      if (datatable._triplanLocalDataSort) {
        const state = datatable._triplanSortState;
        const column = columns.find(column => (column.name || column.data) === state?.col);
        if (column && ['asc', 'desc'].includes(state?.dir)) {
          const sortValue = row => typeof column.render === 'function'
            ? column.render(row[column.data], 'sort', row) : row[column.data];
          nextRows.sort((left, right) => compareAdminDatatableSortValues(sortValue(left), sortValue(right), state.dir, column));
        }
      }
      datatable.clear();
      datatable.rows.add(nextRows);
      datatable.draw(resetPaging === true);
      if (typeof scheduleAdminDatatableInteractionRefresh === "function") {
        scheduleAdminDatatableInteractionRefresh(datatable);
      }
      return nextRows;
    };
    datatable._triplanCommitLeadTrashRows = (ids) => {
      if (datatable._triplanRowIdPrefix !== "lead-") return;
      const removed = new Set(ids.map(String));
      instance.currentData = instance.currentData.filter((row) => !removed.has(String(row.id)));
      datatable._triplanLocalSourceData = datatable._triplanLocalSourceData.filter((row) => !removed.has(String(row.id)));
    };

    if (
      typeof adminDatatableRegistry !== "undefined" &&
      adminDatatableRegistry &&
      typeof adminDatatableRegistry.add === "function"
    ) {
      adminDatatableRegistry.add(datatable);
    }

    if (typeof addCompactToggleOnce === "function") {
      addCompactToggleOnce(container);
    }

    if (config.pageSizePrefsKey && typeof bindAdminDatatablePageSizePref === "function") {
      bindAdminDatatablePageSizePref(datatable, config.pageSizePrefsKey);
    }

    if (typeof syncAdminColumnPrefs === "function") {
      syncAdminColumnPrefs({
        datatable,
        prefsKey: columnPrefsKey,
        container,
        hiddenColumns,
      });
    }

    if (typeof applyAdminDatatableColumnWidths === "function") {
      applyAdminDatatableColumnWidths(table, columnWidthPrefsKey);
    }

    if (typeof refreshAdminDatatableInteractions === "function") {
      refreshAdminDatatableInteractions(datatable);
    }

    if (typeof scheduleAdminDatatableInteractionRefresh === "function") {
      scheduleAdminDatatableInteractionRefresh(datatable);
    }

    if (typeof initLocalDatatableSearch === "function") {
      initLocalDatatableSearch(datatable, table, config.hostSelector);
    }

    if (config.selectable !== false && typeof initAdminDatatableBulkSelect === "function") {
      initAdminDatatableBulkSelect(
        datatable,
        table,
        container,
        Array.isArray(config.bulkActions) ? config.bulkActions : []
      );
    }

    if (typeof config.afterMount === "function") {
      config.afterMount(datatable, table, config);
    }

    if (
      typeof datatable._triplanLocalReload === "function" &&
      (Object.keys(datatable._triplanColFilters || {}).length || datatable._triplanLocalDataSort)
    ) {
      datatable._triplanLocalReload(false);
    }

    debugDatatableFramework("framework-shared-metadata-bound", {
      key: instance.key,
      mode: instance.mode || resolveMode(config.mode),
      columnCount: columns.length,
      columnPrefsKey,
    });
  }

  function bindDatatableRowClick(datatable, table, config) {
    if (typeof config.onRowClick !== "function" || !table || table.dataset.dtRowClickBound === "1") {
      return;
    }

    table.dataset.dtRowClickBound = "1";
    table.addEventListener("click", (event) => {
      if (
        event.target.closest('[data-admin-row-click-ignore]') ||
        event.target.classList.contains("dt-select-checkbox") ||
        event.target.classList.contains("dt-select-all")
      ) {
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

      config.onRowClick(rowData, event);
    });
  }

  function bindLocalDatatableLifecycle(instance, datatable, table, config) {
    if (!datatable || typeof datatable.on !== "function" || datatable._triplanFrameworkDrawBound) {
      return;
    }

    datatable._triplanFrameworkDrawBound = "1";

    datatable.on("draw", () => {
      const container = resolveContainer(config);
      setAdminDatatableState({
        container,
        tableSelector: config.hostSelector,
        loadingSelector: config.loadingSelector || ".loading",
        isLoading: false,
        readyDisplay: config.readyDisplay || "block",
      });

      if (container instanceof HTMLElement) {
        container.classList.remove("admin-datatable-data-loading");
      }

      if (datatable._triplanSearchInput) {
        datatable._triplanSearchInput.value = "";
      }

      const drawTbody = table?.querySelector("tbody");
      if (drawTbody) {
        datatable._triplanUnsortedRows = Array.from(drawTbody.querySelectorAll("tr"));
      }

      if (typeof applyDOMSort === "function") {
        applyDOMSort(datatable, table);
      }

      if (typeof scheduleAdminDatatableInteractionRefresh === "function") {
        scheduleAdminDatatableInteractionRefresh(datatable);
      }

      if (typeof updateAdminDatatableColumnFilterSummary === "function") {
        updateAdminDatatableColumnFilterSummary(datatable);
      }

      if (typeof syncAdminDatatableScrollableWidth === "function") {
        syncAdminDatatableScrollableWidth(datatable, table);
      }

      if (typeof config.onDraw === "function") {
        config.onDraw(datatable, table, config);
      }

      debugDatatableFramework("framework-local-draw", {
        key: instance.key,
        rowCount: table?.querySelectorAll?.("tbody tr")?.length || 0,
      });
    });

    datatable.on("column-visibility", () => {
      if (
        (typeof shouldSkipAdminDatatableVisibilityRefresh === "function" &&
          shouldSkipAdminDatatableVisibilityRefresh(datatable)) ||
        datatable._triplanEnforcingVisibility
      ) {
        return;
      }
      if (typeof scheduleAdminDatatableInteractionRefresh === "function") {
        scheduleAdminDatatableInteractionRefresh(datatable);
      }
    });

    datatable.on("length", () => {
      if (typeof scheduleAdminDatatableInteractionRefresh === "function") {
        scheduleAdminDatatableInteractionRefresh(datatable);
      }
    });

    bindDatatableRowClick(datatable, table, config);
  }

  class TriplanAdminDatatableComponent {
    constructor(config) {
      this.key = resolveKey(config);
      this.baseConfig = { ...config };
      this.currentConfig = { ...config };
      this.mode = null;
      this.datatable = null;
      this.currentData = [];
    }

    updateConfig(config = {}) {
      this.baseConfig = {
        ...this.baseConfig,
        ...config,
        datatableOverrides: {
          ...(this.baseConfig.datatableOverrides || {}),
          ...(config.datatableOverrides || {}),
        },
        localDatatableOverrides: {
          ...(this.baseConfig.localDatatableOverrides || {}),
          ...(config.localDatatableOverrides || {}),
        },
        serverDatatableOverrides: {
          ...(this.baseConfig.serverDatatableOverrides || {}),
          ...(config.serverDatatableOverrides || {}),
        },
      };
      return this;
    }

    resolveConfig(config = {}) {
      this.currentConfig = {
        ...this.baseConfig,
        ...config,
        datatableOverrides: {
          ...(this.baseConfig.datatableOverrides || {}),
          ...(config.datatableOverrides || {}),
        },
        localDatatableOverrides: {
          ...(this.baseConfig.localDatatableOverrides || {}),
          ...(config.localDatatableOverrides || {}),
        },
        serverDatatableOverrides: {
          ...(this.baseConfig.serverDatatableOverrides || {}),
          ...(config.serverDatatableOverrides || {}),
        },
      };
      return this.currentConfig;
    }

    destroy() {
      if (this.datatable) {
        this.datatable._triplanDestroying = true;
      }

      if (
        this.datatable &&
        typeof window.cancelAdminDatatableActiveInteraction === "function"
      ) {
        window.cancelAdminDatatableActiveInteraction(this.datatable, {
          teardown: true,
        });
      }

      if (
        this.datatable &&
        typeof window.cancelAdminDatatableScheduledWork === "function"
      ) {
        window.cancelAdminDatatableScheduledWork(this.datatable);
      }

      if (
        this.datatable &&
        typeof adminDatatableRegistry !== "undefined" &&
        adminDatatableRegistry &&
        typeof adminDatatableRegistry.delete === "function"
      ) {
        adminDatatableRegistry.delete(this.datatable);
      }

      if (
        this.datatable &&
        typeof window.closeAdminDatatableColumnMenus === "function"
      ) {
        window.closeAdminDatatableColumnMenus(this.datatable);
      }

      if (this.datatable && typeof this.datatable.destroy === "function") {
        try {
          this.datatable.destroy();
        } catch (_error) {
          // Ignore teardown errors and continue clearing the host.
        }
      }

      const host = resolveHost(this.currentConfig || this.baseConfig);
      if (host) {
        host.innerHTML = "";
      }

      debugDatatableFramework("framework-destroy", {
        key: this.key,
      });

      this.datatable = null;
      this.mode = null;
      return this;
    }

    mount(config = {}) {
      const nextConfig = this.resolveConfig(config);
      const nextMode = resolveMode(nextConfig.mode);
      const forceRemount = nextConfig.forceRemount === true;

      if (
        this.datatable &&
        this.mode === nextMode &&
        !forceRemount &&
        nextMode === "server"
      ) {
        decorateDatatableHost(this, nextConfig, nextMode);
        debugDatatableFramework("framework-reuse-server-instance", {
          key: this.key,
          mode: nextMode,
        });
        return this;
      }

      if (nextMode === "local") {
        const resolvedData = resolveValue(nextConfig.data, nextConfig);
        this.currentData = Array.isArray(resolvedData) ? resolvedData : [];
      }

      if (this.datatable) {
        this.destroy();
      }

      const datatable =
        nextMode === "local"
          ? this.mountLocal(nextConfig)
          : this.mountServer(nextConfig);

      this.datatable = datatable || null;
      this.mode = datatable ? nextMode : null;
      debugDatatableFramework("framework-mounted", {
        key: this.key,
        mode: this.mode || nextMode,
        mounted: Boolean(datatable),
      });
      return this;
    }

    mountServer(config) {
      const columns = resolveColumns(config);
      const container = resolveContainer(config);
      const serverOverrides = resolveDatatableOverrides(config, "server");
      // columnPrefsKey is passed as a top-level framework config prop (e.g.
      // columnPrefsKey: "leadsCols") but createPaginatedAdminDatatable reads
      // it from datatableOverrides.columnPrefsKey. Inject it here so that all
      // _triplan*PrefsKey fields are set on the datatable instance and every
      // column control feature (resize, sort, reorder, visibility persist) works.
      const resolvedColumnPrefsKey = resolveColumnPrefsKey(config, serverOverrides);
      migrateServerColumnPrefs(resolvedColumnPrefsKey, config);
      const serverOverridesWithPrefs = resolvedColumnPrefsKey
        ? { ...serverOverrides, columnPrefsKey: resolvedColumnPrefsKey, columnPrefsResolved: true }
        : serverOverrides;

      renderColumnDropdown(resolveColumnDropdownItems(config, columns), config.columnDropdownContainer || container);

      const datatable = createPaginatedAdminDatatable({
        hostSelector: config.hostSelector,
        tableId: config.tableId,
        columns,
        container,
        loadingSelector: config.loadingSelector || ".loading",
        action: config.action,
        extraData: config.extraData || {},
        pageSizePrefsKey: config.pageSizePrefsKey,
        hiddenColumns: Array.isArray(config.hiddenColumns) ? config.hiddenColumns : [],
        onRowClick: config.onRowClick,
        rowIdPrefix: config.rowIdPrefix || "row-",
        datatableOverrides: serverOverridesWithPrefs,
        bulkActions: Array.isArray(config.bulkActions) ? config.bulkActions : [],
        serverSort: config.serverSort === true,
        onLoadError: config.onLoadError,
      });

      if (datatable && typeof config.onDraw === "function" && typeof datatable.on === "function") {
        datatable.on("draw", () => {
          config.onDraw(datatable, datatable._triplanTableElement, config);
        });
      }

      decorateDatatableHost(this, config, "server");
      debugDatatableFramework("framework-server-mounted", {
        key: this.key,
        tableId: config.tableId || "",
        columnCount: columns.length,
        columnPrefsKey: resolvedColumnPrefsKey || null,
        scrollStrategy: "css-overflow",
      });
      return datatable;
    }

    mountLocal(config) {
      const columns = resolveColumns(config);
      const container = resolveContainer(config);
      const overrides = resolveDatatableOverrides(config, "local");
      const columnDefs = buildColumnDefs(columns);
      const table = ensureTable(config, columns);

      if (!table) {
        return null;
      }

      const rowIdPrefix = config.rowIdPrefix || "row-";
      const pageLength =
        config.pageLength ??
        (config.pageSizePrefsKey && typeof getAdminPageSizePref === "function"
          ? getAdminPageSizePref(config.pageSizePrefsKey)
          : 20);

      renderColumnDropdown(resolveColumnDropdownItems(config, columns), config.columnDropdownContainer || container);

      decorateDatatableHost(this, config, "local");

      const datatable = createAdminDatatable(`#${config.tableId}`, {
        paging: config.paging ?? true,
        autoWidth: false,
        scrollX: false,
        scrollY: "",
        scrollCollapse: false,
        ordering: false,
        pageLength,
        lengthMenu:
          config.lengthMenu ||
          (typeof getAdminDatatablePageSizeOptions === "function"
            ? getAdminDatatablePageSizeOptions()
            : [20, 50, 100, 200]),
        data: typeof filterPendingLeadTrashRows === "function"
          ? filterPendingLeadTrashRows(this.currentData, rowIdPrefix)
          : this.currentData,
        columns: columnDefs,
        rowId: (row) => `${rowIdPrefix}${row.id}`,
        ...overrides,
      });

      setSharedDatatableMetadata(this, datatable, table, columns, config, overrides);
      bindLocalDatatableLifecycle(this, datatable, table, config);

      if (typeof syncAdminDatatableScrollableWidth === "function") {
        syncAdminDatatableScrollableWidth(datatable, table);
      }

      setAdminDatatableState({
        container,
        tableSelector: config.hostSelector,
        loadingSelector: config.loadingSelector || ".loading",
        isLoading: false,
        readyDisplay: config.readyDisplay || "block",
      });

      if (typeof config.onDraw === "function") {
        config.onDraw(datatable, table, config);
      }

      debugDatatableFramework("framework-local-mounted", {
        key: this.key,
        tableId: config.tableId || "",
        columnCount: columns.length,
        rowCount: this.currentData.length,
        scrollStrategy: "css-overflow",
      });

      return datatable;
    }

    getDatatable() {
      return this.datatable;
    }

    reload(resetPaging = false, options = {}) {
      if (!this.datatable) {
        return this;
      }

      if (this.mode === "server") {
        reloadAdminDatatable(this.datatable, resetPaging, options);
        return this;
      }

      return this.mount({
        mode: "local",
        data: this.currentData,
        forceRemount: true,
      });
    }

    setData(data, config = {}) {
      this.currentData = Array.isArray(data) ? data : [];
      return this.mount({
        ...config,
        mode: "local",
        data: this.currentData,
        forceRemount: true,
      });
    }

    upsertRow(rowData, options = {}) {
      if (!this.datatable) {
        return this;
      }

      upsertAdminDatatableRow(this.datatable, rowData, {
        rowIdPrefix: this.currentConfig?.rowIdPrefix || "row-",
        ...options,
      });
      return this;
    }

    removeRow(rowId, options = {}) {
      if (!this.datatable) {
        return this;
      }

      removeAdminDatatableRow(this.datatable, rowId, {
        rowIdPrefix: this.currentConfig?.rowIdPrefix || "row-",
        ...options,
      });
      return this;
    }
  }

  function create(config) {
    const key = resolveKey(config);
    if (!key) {
      return null;
    }

    if (!registry.has(key)) {
      registry.set(key, new TriplanAdminDatatableComponent(config));
    } else {
      registry.get(key).updateConfig(config);
    }

    return registry.get(key);
  }

  function mount(config) {
    const key = resolveKey(config);
    if (!key) {
      return null;
    }

    if (!registry.has(key)) {
      registry.set(key, new TriplanAdminDatatableComponent(config));
    }

    const instance = registry.get(key);
    return instance.mount(config);
  }

  function get(key) {
    return registry.get(String(key || "").trim()) || null;
  }

  function destroy(key) {
    const instance = get(key);
    if (!instance) {
      return;
    }

    instance.destroy();
    registry.delete(instance.key);
  }

  window.TriplanAdminDatatableFramework = {
    create,
    mount,
    get,
    destroy,
  };

  window.mountTriplanAdminDatatable = mount;
})();
