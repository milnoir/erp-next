/* Destination PDF export (#644): the classic generator (vendor/destination-pdf.js, copied from destination-expo.js)
   runs on the classic PDF markup of one destination. One export per destination at a time. */
(() => {
  'use strict';
  const running=new Set();
  let ready=null;
  // The generator copies this stylesheet into its capture frame; it must apply here first (frame position, Lato).
  function stylesheet(name){
    window.CrmNextWorkspace.style(name);
    const link=document.querySelector('link[data-next-style="'+name+'"]');
    if(!link||link.sheet)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      link.addEventListener('load',resolve,{once:true});
      link.addEventListener('error',()=>{link.remove();reject(Error('Styles du PDF indisponibles. Réessayez.'));},{once:true});
    });
  }
  const load=()=>ready||=Promise.all([stylesheet('vendor/destination-expo.css'),window.CrmNextWorkspace.script('vendor/destination-pdf.js')]).catch(error=>{ready=null;throw error;});
  // Resolves once the download has started; false when this destination's PDF is already being generated.
  async function download(id){
    id=Number(id);if(running.has(id))return false;
    running.add(id);
    try{
      const [html]=await Promise.all([window.TriplanNextDestinations.pdf(id),load()]);
      // An inert template, as in the classic catalogue: images load only in the generator's frame, as data URLs.
      const template=document.createElement('template');template.innerHTML=html;
      if(!template.content.querySelector('[data-destination-pdf-source]'))throw Error('Le contenu PDF de cette destination est indisponible.');
      await window.TriplanDestinationPdf.generate(template);
      return true;
    }finally{running.delete(id);}
  }
  window.TriplanNextDestinationPdf={download,busy:id=>running.has(Number(id))};
})();
