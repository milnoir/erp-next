(function (root, factory) {
  "use strict";

  var api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.CrmNextDateRangePresets = api;
  }
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  var ALL_DATA_START = "1970-01-01";
  var LABELS = [
    "Aujourd’hui",
    "Hier",
    "7 derniers jours",
    "Cette semaine",
    "Semaine dernière",
    "14 derniers jours",
    "28 derniers jours",
    "Ce mois-ci",
    "Mois dernier",
    "Ce Q1 (Début d’année)",
    "Ce Q2 (Ce printemps)",
    "Ce Q3 (Cet été)",
    "Ce Q4 (Cette fin d’année)",
    "Cette année",
    "Année dernière",
    "Toutes les données",
  ];

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function toIso(date) {
    return [date.getUTCFullYear(), pad(date.getUTCMonth() + 1), pad(date.getUTCDate())].join("-");
  }

  function parseIso(value) {
    var parts = String(value).split("-");
    return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  }

  function todayIso() {
    var now = new Date();
    return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join("-");
  }

  function addDays(date, amount) {
    var result = new Date(date.getTime());
    result.setUTCDate(result.getUTCDate() + amount);
    return result;
  }

  function startOfMonth(year, month) {
    return new Date(Date.UTC(year, month, 1));
  }

  function endOfMonth(year, month) {
    return new Date(Date.UTC(year, month + 1, 0));
  }

  function pair(start, end) {
    return [toIso(start), toIso(end)];
  }

  function dateRanges(referenceDate) {
    var today = parseIso(referenceDate || todayIso());
    var year = today.getUTCFullYear();
    var month = today.getUTCMonth();
    var dayOfWeek = today.getUTCDay();
    var daysSinceMonday = (dayOfWeek + 6) % 7;
    var thisWeekStart = addDays(today, -daysSinceMonday);
    var lastWeekStart = addDays(thisWeekStart, -7);
    var previousMonth = month - 1;
    var previousYear = year - 1;
    var ranges = {};

    ranges[LABELS[0]] = pair(today, today);
    ranges[LABELS[1]] = pair(addDays(today, -1), addDays(today, -1));
    ranges[LABELS[2]] = pair(addDays(today, -6), today);
    ranges[LABELS[3]] = pair(thisWeekStart, today);
    ranges[LABELS[4]] = pair(lastWeekStart, addDays(lastWeekStart, 6));
    ranges[LABELS[5]] = pair(addDays(today, -13), today);
    ranges[LABELS[6]] = pair(addDays(today, -27), today);
    ranges[LABELS[7]] = pair(startOfMonth(year, month), today);
    ranges[LABELS[8]] = pair(startOfMonth(year, previousMonth), endOfMonth(year, previousMonth));
    ranges[LABELS[9]] = pair(startOfMonth(year, 0), endOfMonth(year, 2));
    ranges[LABELS[10]] = pair(startOfMonth(year, 3), endOfMonth(year, 5));
    ranges[LABELS[11]] = pair(startOfMonth(year, 6), endOfMonth(year, 8));
    ranges[LABELS[12]] = pair(startOfMonth(year, 9), endOfMonth(year, 11));
    ranges[LABELS[13]] = pair(startOfMonth(year, 0), today);
    ranges[LABELS[14]] = pair(startOfMonth(previousYear, 0), endOfMonth(previousYear, 11));
    ranges[LABELS[15]] = [ALL_DATA_START, toIso(today)];

    return ranges;
  }

  // CRM Next interface language (#1047): the picker shows each label in the user's language (CrmNextI18n);
  // dateRanges() and labels keep the French labels.
  function shown(label) {
    var i18n = typeof window !== "undefined" && window.CrmNextI18n;
    return i18n ? i18n.t(label) : label;
  }

  function ranges(momentFactory, referenceDate) {
    var dates = dateRanges(referenceDate);
    var result = {};

    if (typeof momentFactory !== "function") {
      throw new TypeError("A Moment factory is required to build date-range presets.");
    }

    LABELS.forEach(function (label) {
      result[shown(label)] = [momentFactory(dates[label][0], "YYYY-MM-DD"), momentFactory(dates[label][1], "YYYY-MM-DD")];
    });

    return result;
  }

  return {
    allDataStart: ALL_DATA_START,
    labels: LABELS.slice(),
    dateRanges: dateRanges,
    ranges: ranges,
  };
});
