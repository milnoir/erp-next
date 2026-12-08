/* Calendar module (#1116): requests of the « Agenda » page (crm_next_calendar, docs/crm-next-protocol.md). Reads are
   GET; a save or a deletion is a write (an unknown outcome is reported as uncertain by the core transport). */
(() => {
  'use strict';
  const ACTION='crm_next_calendar';
  const call=(operation,values,signal,method='GET',options={})=>window.CrmNextTransport.read(ACTION,{operation,...values},signal,method,options);
  window.CrmNextCalendarData={
    config:signal=>call('config',{},signal),
    /** Items of the days start..end (both included), from the given sources (all when empty). */
    range:({start,end,scope,sources},signal)=>call('range',{start,end,scope,sources:(sources||[]).join(',')},signal),
    event:(id,signal)=>call('event',{id},signal),
    /** Creates (no id, once per request key) or saves an event over the version read. */
    save:(event,{id=0,version='',requestKey=''}={})=>call('save',{id,version,request_key:requestKey,payload:JSON.stringify(event)},undefined,'POST',{write:true}),
    remove:(id,version)=>call('delete',{id,version},undefined,'POST',{write:true}),
  };
})();
