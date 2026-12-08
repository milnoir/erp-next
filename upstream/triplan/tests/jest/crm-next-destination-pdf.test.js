// #644: « Exporter PDF » in CRM Next runs the classic generator on the classic markup of one destination.
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-pdf.js'),'utf8');
const markup='<div class="tp-destination-pdf-source" data-destination-pdf-source data-pdf-filename="triplan-atlas.pdf"><section class="tp-destination-pdf-page"><img src="https://staging.triplan.ma/wp-content/uploads/atlas.jpg" alt=""></section></div>';
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const link=()=>document.querySelector('link[data-next-style="vendor/destination-expo.css"]');
let workspace,generate,pdfSource,api;
beforeEach(()=>{
  document.head.innerHTML='';
  generate=jest.fn(async()=>{});pdfSource=jest.fn(async()=>markup);
  workspace={style:jest.fn(name=>{if(!document.querySelector('link[data-next-style="'+name+'"]')){const node=document.createElement('link');node.rel='stylesheet';node.dataset.nextStyle=name;document.head.append(node);}}),
    script:jest.fn(async()=>{window.TriplanDestinationPdf={generate};})};
  window.CrmNextWorkspace=workspace;window.TriplanNextDestinations={pdf:pdfSource};
  window.eval(source);api=window.TriplanNextDestinationPdf;
});
afterEach(()=>{for(const name of ['CrmNextWorkspace','TriplanNextDestinations','TriplanNextDestinationPdf','TriplanDestinationPdf'])delete window[name];});

test('waits for the PDF stylesheet, then generates from an inert template of the classic markup',async()=>{
  const run=api.download('7');await flush();
  expect(api.busy(7)).toBe(true);expect(generate).not.toHaveBeenCalled();
  expect(workspace.style).toHaveBeenCalledWith('vendor/destination-expo.css');expect(workspace.script).toHaveBeenCalledWith('vendor/destination-pdf.js');expect(pdfSource).toHaveBeenCalledWith(7);
  link().dispatchEvent(new Event('load'));
  expect(await run).toBe(true);expect(api.busy(7)).toBe(false);
  const [template]=generate.mock.calls[0];
  expect(template).toBeInstanceOf(HTMLTemplateElement);expect(template.isConnected).toBe(false);
  expect(template.content.querySelector('[data-destination-pdf-source]').dataset.pdfFilename).toBe('triplan-atlas.pdf');
  // The generator and its stylesheet load once; each export reads the destination again.
  expect(await api.download(8)).toBe(true);
  expect(workspace.script).toHaveBeenCalledTimes(1);expect(document.querySelectorAll('link[data-next-style]')).toHaveLength(1);expect(pdfSource).toHaveBeenLastCalledWith(8);
});

test('runs one export per destination at a time and always clears its busy state',async()=>{
  link()||workspace.style('vendor/destination-expo.css');
  let finish;generate.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const first=api.download(7);await flush();link().dispatchEvent(new Event('load'));await flush();
  expect(generate).toHaveBeenCalledTimes(1);expect(await api.download(7)).toBe(false);expect(generate).toHaveBeenCalledTimes(1);
  finish();expect(await first).toBe(true);expect(api.busy(7)).toBe(false);
  pdfSource.mockResolvedValueOnce('<div>Sans source PDF</div>');
  await expect(api.download(7)).rejects.toThrow('Le contenu PDF de cette destination est indisponible.');expect(api.busy(7)).toBe(false);
  generate.mockRejectedValueOnce(Error('canvas'));await expect(api.download(7)).rejects.toThrow('canvas');expect(api.busy(7)).toBe(false);
  pdfSource.mockRejectedValueOnce(Object.assign(Error('Export PDF indisponible pour cette destination.'),{status:403}));
  await expect(api.download(7)).rejects.toMatchObject({status:403});expect(generate).toHaveBeenCalledTimes(2);
});

test('a stylesheet that fails to load is retried on the next export',async()=>{
  const failed=api.download(7);await flush();
  link().dispatchEvent(new Event('error'));
  await expect(failed).rejects.toThrow('Styles du PDF indisponibles. Réessayez.');
  expect(link()).toBeNull();expect(generate).not.toHaveBeenCalled();expect(api.busy(7)).toBe(false);
  const retry=api.download(7);await flush();
  expect(workspace.style).toHaveBeenCalledTimes(2);link().dispatchEvent(new Event('load'));
  expect(await retry).toBe(true);expect(generate).toHaveBeenCalledTimes(1);
});
