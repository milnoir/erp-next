(function (root) {
  "use strict";
  const {t} = window.CrmNextI18n;

  const locale = {
    format: "DD/MM/YYYY", separator: " - ", applyLabel: t("Appliquer"),
    cancelLabel: t("Annuler"), customRangeLabel: t("Personnalisé"), firstDay: 1,
    daysOfWeek: [t("Dim",null,"jour"), t("Lun",null,"jour"), t("Mar",null,"jour"), t("Mer",null,"jour"), t("Jeu",null,"jour"), t("Ven",null,"jour"), t("Sam",null,"jour")],
    monthNames: [t("Janvier"), t("Février"), t("Mars"), t("Avril"), t("Mai"), t("Juin"), t("Juillet"), t("Août"), t("Septembre"), t("Octobre"), t("Novembre"), t("Décembre")],
  };

  function dateControl(host, value, config = {}) {
    const wrapper = document.createElement("div");
    wrapper.className = "crm-table-range-control";
    wrapper.id = "crm-range-" + Math.random().toString(36).slice(2, 10);
    const input = document.createElement("input");
    input.type = "text";
    input.readOnly = true;
    input.className = "col-menu-filter-input";
    input.placeholder = t("Choisir une période");
    input.setAttribute("aria-label", config.label || t("Période du filtre"));
    input.setAttribute("aria-haspopup", "dialog");
    input.setAttribute("aria-expanded", "false");
    const status = document.createElement("p");
    status.className = "crm-table-range-status";
    status.setAttribute("role", "status");
    status.hidden = !config.highlightLeads;
    wrapper.append(input, status);
    host.appendChild(wrapper);
    let bounds = root.getAdminDatatableDateRangeBounds(value);
    let picker = null;
    let apply = null;
    let controller = null;
    let requestKey = "";
    let counts = {};
    let generation = 0;

    function renderValue() {
      input.value = [bounds.start, bounds.end].filter(Boolean)
        .map((day) => root.moment(day, "YYYY-MM-DD").format(locale.format)).join(locale.separator);
    }

    function decorate() {
      if (!picker) return;
      const container = picker.container[0];
      container.querySelectorAll("td.available").forEach((cell) => {
        const side = cell.closest(".drp-calendar").classList.contains("left") ? "left" : "right";
        const position = cell.getAttribute("data-title").match(/r(\d+)c(\d+)/);
        const day = picker[side + "Calendar"].calendar[Number(position[1])][Number(position[2])];
        const count = counts[day.format("YYYY-MM-DD")] || 0;
        cell.classList.toggle("crm-date-has-leads", count > 0);
        cell.tabIndex = 0;
        cell.setAttribute("role", "button");
        cell.setAttribute("aria-label", day.format("DD/MM/YYYY") + (count ? `, ${count} lead${count > 1 ? "s" : ""}` : ""));
        cell.setAttribute("aria-pressed", String(cell.classList.contains("active")));
        cell.title = count ? `${count} lead${count > 1 ? "s" : ""}` : "";
      });
      container.querySelectorAll("th.prev, th.next, .ranges li").forEach((control) => {
        control.tabIndex = 0;
        control.setAttribute("role", "button");
        if (control.matches("th")) control.setAttribute("aria-label", control.classList.contains("prev") ? t("Mois précédent") : t("Mois suivant"));
      });
    }

    async function loadHighlights() {
      if (!config.highlightLeads || !picker) return;
      const table = config.table || host.closest(".col-menu-dropdown")?._triplanDatatable;
      if (!table?._triplanFilterPayload) return;
      const body = new URLSearchParams(table._triplanFilterPayload);
      if (table._triplanSearchQuery) body.set("search", table._triplanSearchQuery);
      body.set("action", config.calendarAction || "get_lead_departure_calendar");
      body.set("calendar_start", picker.leftCalendar.calendar[0][0].format("YYYY-MM-DD"));
      body.set("calendar_end", picker.rightCalendar.calendar[5][6].format("YYYY-MM-DD"));
      ["start", "length", "draw", "order_col", "order_dir"].forEach((key) => body.delete(key));
      const key = body.toString();
      if (key === requestKey) return;
      requestKey = key;
      controller?.abort();
      controller = new AbortController();
      const current = ++generation;
      counts = {};
      decorate();
      status.textContent = t("Chargement des dates avec des leads…");
      try {
        // Through the shared transport (#1187), with the table's own payload and nonce; any failure but a cancel says
        // « Dates indisponibles ».
        const data = await root.CrmNextTransport.read(body.get("action"), body, controller.signal, "POST", {nonce: body.get("nonce") || undefined, object: true});
        if (current !== generation || !picker) return;
        counts = data.dates || {};
        status.textContent = Object.keys(counts).length
          ? t("Dates soulignées : leads correspondant aux filtres actuels.")
          : t("Aucun lead sur ces dates avec les filtres actuels.");
        decorate();
      } catch (error) {
        if (error.name === "AbortError" || current !== generation) return;
        requestKey = "";
        status.textContent = t("Dates indisponibles. Rouvrez le calendrier pour réessayer.");
      }
    }

    function close() {
      ++generation;
      controller?.abort();
      controller = null;
      requestKey = "";
      if (picker) {
        const previous = picker;
        picker = null;
        previous.hide();
        previous.remove();
      }
      input.setAttribute("aria-expanded", "false");
      host.closest(".col-menu-dropdown")?.classList.remove("crm-col-menu--calendar");
    }

    function open() {
      if (picker) { picker.show(); loadHighlights(); return; }
      const $ = root.jQuery;
      if (!root.moment || typeof $?.fn?.daterangepicker !== "function") {
        status.hidden = false;
        status.textContent = t("Calendrier indisponible. Rechargez la page.");
        return;
      }
      const menu = host.closest(".col-menu-dropdown");
      menu?.classList.add("crm-col-menu--calendar");
      $(input).daterangepicker({
        parentEl: "#" + wrapper.id, startDate: bounds.start ? root.moment(bounds.start) : root.moment(),
        endDate: bounds.end ? root.moment(bounds.end) : (bounds.start ? root.moment(bounds.start) : root.moment()),
        autoUpdateInput: false, autoApply: true, alwaysShowCalendars: true,
        ranges: root.CrmNextDateRangePresets.ranges(root.moment), locale,
      });
      picker = $(input).data("daterangepicker");
      picker.container.addClass("crm-table-date-picker").attr("role", "dialog").attr("aria-label", t("Choisir une période"));
      const update = picker.updateCalendars.bind(picker);
      picker.updateCalendars = function () { update(); decorate(); loadHighlights(); };
      picker.container.on("keydown.crmRange", "td.available, th.prev, th.next, .ranges li", function (event) {
        const label = this.getAttribute("aria-label");
        const shifts = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        if (this.matches("td") && event.key in shifts) {
          event.preventDefault(); event.stopPropagation();
          const target = root.moment(label.slice(0, 10), "DD/MM/YYYY").add(shifts[event.key], "days");
          const selector = `td.available[aria-label^="${target.format("DD/MM/YYYY")}"]`;
          if (!picker.container[0].querySelector(selector)) {
            picker.container.find(shifts[event.key] < 0 ? "th.prev" : "th.next").trigger("click");
          }
          picker.container[0].querySelector(selector)?.focus();
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault(); event.stopPropagation();
          $(this).trigger(this.matches("td") ? "mousedown" : "click");
          // Date selection redraws the cells; preserve keyboard focus for the end date.
          if (picker?.isShowing && this.matches("td")) {
            picker.container[0].querySelector(`td.available[aria-label="${label}"]`)?.focus();
          }
        }
      });
      $(input).on("hide.daterangepicker", () => input.setAttribute("aria-expanded", "false"));
      $(input).on("show.daterangepicker", () => input.setAttribute("aria-expanded", "true"));
      $(input).on("apply.daterangepicker", (_event, selected) => {
        bounds = { start: selected.startDate.format("YYYY-MM-DD"), end: selected.endDate.format("YYYY-MM-DD") };
        renderValue();
        apply?.();
      });
      picker.show();
      decorate();
      loadHighlights();
      input.setAttribute("aria-expanded", "true");
      menu?._colMenuReposition?.();
    }

    input.addEventListener("click", (event) => { event.stopPropagation(); open(); });
    input.addEventListener("keydown", (event) => {
      if (["Enter", " ", "ArrowDown"].includes(event.key)) {
        event.preventDefault(); event.stopPropagation(); open();
      }
    });
    wrapper.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && picker?.isShowing) {
        event.preventDefault(); event.stopPropagation(); close(); input.focus();
      }
    });
    renderValue();
    return {
      getValue: () => bounds.start || bounds.end
        ? { type: "date-range", ...bounds, values: [bounds.start, bounds.end].filter(Boolean) } : null,
      clear() { bounds = { start: "", end: "" }; close(); renderValue(); },
      bindEnter(callback) { apply = callback; },
      close,
    };
  }

  function timeControl(host, value) {
    const wrapper = document.createElement("div");
    wrapper.className = "crm-table-time-range";
    const bounds = root.getAdminDatatableDateRangeBounds(value);
    const inputs = ["start", "end"].map((key, index) => {
      const label = document.createElement("label");
      label.className = "col-menu-filter-label";
      label.textContent = index ? t("Jusqu’à") : t("À partir de");
      const input = document.createElement("input");
      input.type = "time";
      input.step = "60";
      input.className = "col-menu-filter-input";
      input.value = bounds[key];
      label.appendChild(input);
      wrapper.appendChild(label);
      return input;
    });
    const helper = document.createElement("p");
    helper.className = "crm-table-range-status";
    helper.textContent = t("Heure locale du site. Une fin avant le début inclut le passage à minuit.");
    wrapper.appendChild(helper);
    host.appendChild(wrapper);
    return {
      getValue() {
        const [start, end] = inputs.map((input) => input.value);
        return start || end ? { type: "time-range", start, end, values: [start, end].filter(Boolean) } : null;
      },
      clear() { inputs.forEach((input) => { input.value = ""; }); },
      bindEnter(apply) {
        inputs.forEach((input) => input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); apply(); }
        }));
      },
    };
  }

  function migrateColumnPrefs(prefs, oldKey, newKey, insertionIndex, columnName = "reservation_time") {
    const scopes = new Set(['']);
    Object.keys(prefs).filter(key => key.startsWith(oldKey + '__')).forEach(key => {
      scopes.add(key.slice(oldKey.length).replace(/(Order|Widths|Sort|ColFilters|Pins)$/, ''));
    });
    scopes.forEach(scope => {
      const from = oldKey + scope;
      const to = newKey + scope;
      if (to in prefs) return;
      const visible = prefs[from];
      prefs[to] = Array.isArray(visible) ? [...visible, columnName] : "all";
      ["Order", "Widths", "Sort", "ColFilters", "Pins"].forEach((suffix) => {
        if (!(from + suffix in prefs)) return;
        let saved = JSON.parse(JSON.stringify(prefs[from + suffix]));
        if (suffix === "Order" && Array.isArray(saved)) {
          saved = saved.map((index) => Number(index) >= insertionIndex ? Number(index) + 1 : Number(index));
          saved.splice(Math.max(0, saved.indexOf(insertionIndex - 1) + 1), 0, insertionIndex);
        }
        prefs[to + suffix] = saved;
      });
    });
  }

  root.CrmNextTableRangeFilters = { dateControl, timeControl, migrateColumnPrefs };
})(window);
