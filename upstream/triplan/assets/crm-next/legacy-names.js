/* Compatibility module `legacy-names` (#1187, #1298). Core and module globals were first named Triplan* or Prototype*;
   core and module files now use only their neutral CrmNext* names. This module keeps the earlier names working for
   Triplan's code and tests: each neutral name reads and writes its earlier one, so code that sets, deletes or redefines
   the earlier name is seen through the neutral one, whichever script runs first. A value already set under either
   name before this file loads is kept (the page bootstrap sets the configuration first). It loads right after the
   dictionaries, before hooks.js. It is Triplan's: no other module lists it in its uses, so an application built from
   the generic modules does not copy it (docs/crm-next-core.md, « Neutral names »). */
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
    // Module globals (#1298): each module defines its own under the neutral name; Triplan's code still reads the earlier one.
    CrmNextRichEditor: 'TriplanRichEditor', CrmNextMentionCards: 'TriplanMentionCards', CrmNextRichMedia: 'TriplanRichMedia',
    CrmNextRich: 'PrototypeRich', CrmNextComments: 'TriplanNextComments', CrmNextContactsPage: 'PrototypeContactsPage',
    CrmNextUserData: 'TriplanNextUsers', CrmNextUserPhone: 'TriplanNextUserPhone',
    CrmNextDashboards: 'PrototypeDashboards', CrmNextDashboardCharts: 'PrototypeDashboardCharts',
    CrmNextTaskPage: 'PrototypeTaskPage', CrmNextTaskTypesPage: 'PrototypeTaskTypesPage',
  };
  for (const [name, old] of Object.entries(earlier)) {
    const own = Object.getOwnPropertyDescriptor(window, name);
    if (own && (own.get || own.set || !own.configurable)) continue;
    if (own && window[old] === undefined) window[old] = own.value;
    Object.defineProperty(window, name, {configurable: true, get: () => window[old], set: value => { window[old] = value; }});
  }
})();
