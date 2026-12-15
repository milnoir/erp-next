/* Compatibility module `legacy-names` (#1187). Core globals were first named Triplan* or Prototype*; core files now use
   only their neutral CrmNext* names. This module keeps the earlier names working for the application and module code
   that still uses them: each neutral name reads and writes its earlier one, so code that sets, deletes or redefines
   the earlier name is seen through the neutral one, whichever script runs first. A value already set under either
   name before this file loads is kept (the page bootstrap sets the configuration first). It loads right after the
   dictionaries, before hooks.js. An application copies it only while its modules still read an earlier name; it goes
   once they all use the neutral names (docs/crm-next-core.md, « Neutral names »). */
(() => {
  'use strict';
  const earlier = {
    CrmNextConfig: 'TriplanNextConfig', CrmNextAssets: 'TriplanNextAssets', CrmNextFormat: 'TriplanNextFormat',
    CrmNextEditor: 'TriplanNextEditor', CrmNextActions: 'TriplanNextActions', CrmNextMenuNav: 'TriplanNextMenuNav',
    CrmNextAvatar: 'TriplanNextAvatar', CrmNextTheme: 'TriplanTheme', CrmNextAccountMenu: 'TriplanAccountMenu',
    CrmNextWorkspacePreferences: 'TriplanWorkspacePreferences', CrmNextResponsiveWorkspace: 'TriplanResponsiveWorkspace',
    CrmNextRowContextMenu: 'TriplanRowContextMenu', CrmNextControls: 'PrototypeControls',
    CrmNextCalendarPicker: 'PrototypeCalendar', CrmNextCopy: 'PrototypeCopy', CrmNextLayout: 'PrototypeLayout',
    CrmNextMotion: 'PrototypeMotion', CrmNextUiMotion: 'TriplanUiMotion', CrmNextRecordActions: 'PrototypeRecordActions',
    CrmNextRecords: 'PrototypeRecords', CrmNextSegments: 'PrototypeSegments', CrmNextUiSegments: 'TriplanSegments',
    CrmNextShell: 'PrototypeShell', CrmNextSkeleton: 'PrototypeSkeleton', CrmNextTabs: 'PrototypeTabs',
    CrmNextConfirm: 'TriplanConfirm', CrmNextAlerts: 'TriplanAlerts', CrmNextReservationDropdown: 'TriplanReservationDropdown', CrmNextReservationScope: 'TriplanLeadEditionFilter',
    CrmNextPipelineDropdown: 'TriplanPipelineDropdown', CrmNextContactPhone: 'TriplanContactPhone',
    CrmNextCollectionTable: 'PrototypeCollectionTable', CrmNextTableReorder: 'PrototypeTableReorder',
    CrmNextTableChrome: 'TriplanDatatableChrome', CrmNextTableFramework: 'TriplanAdminDatatableFramework',
    CrmNextTableExport: 'TriplanTableExport', CrmNextTableExportFormats: 'TriplanTableExportFormats',
    CrmNextDateRangePresets: 'TriplanDateRangePresets', CrmNextTableRangeFilters: 'TriplanTableRangeFilters',
  };
  for (const [name, old] of Object.entries(earlier)) {
    const own = Object.getOwnPropertyDescriptor(window, name);
    if (own && (own.get || own.set || !own.configurable)) continue;
    if (own && window[old] === undefined) window[old] = own.value;
    Object.defineProperty(window, name, {configurable: true, get: () => window[old], set: value => { window[old] = value; }});
  }
})();
