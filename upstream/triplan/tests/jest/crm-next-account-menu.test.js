const fs=require('fs');
const path=require('path');

beforeAll(()=>{
  document.body.innerHTML='<button class="profile">NS</button><button class="header-profile">NS</button><nav class="mobile-dock"><button data-action="about">Compte</button></nav>';
  window.TriplanNextConfig={user:{name:'Nora Test',initials:'NT',roleLabel:'Responsable'},baseUrl:location.origin+'/CRM/',account:{profileUrl:location.origin+'/CRM/profile',calendarUrl:location.origin+'/CRM/calendar'},logoutUrl:location.origin+'/logout?nonce=test'};
  localStorage.setItem('triplan-next-theme','dark');
  window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next/account-menu.js'),'utf8'));
});
afterEach(()=>{window.TriplanAccountMenu.close();window.TriplanTheme.set('light');});

test('restores the saved theme and presents the real account links without a legacy design switch',()=>{
  expect(document.documentElement.dataset.theme).toBe('dark');
  document.querySelector('.header-profile').click();
  const panel=document.querySelector('#crm-account-menu');expect(panel.classList.contains('is-open')).toBe(true);
  expect(panel.textContent).toContain('Nora Test');expect(panel.textContent).toContain('Responsable');
  expect([...panel.querySelectorAll('a')].map(link=>[link.textContent,new URL(link.href).pathname])).toEqual([['Mon profil','/CRM/profile'],['Mon calendrier','/CRM/calendar'],['Se déconnecter','/logout']]);
  expect(panel.textContent).not.toMatch(/classique|ancienne|prototype/i);
});

test('all avatar placements open the same menu with keyboard navigation and focus return',()=>{
  for(const trigger of document.querySelectorAll('.profile,.header-profile,.mobile-dock button')){
    trigger.focus();trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(document.activeElement.textContent).toBe('Mon profil');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));expect(document.activeElement.textContent).toBe('Se déconnecter');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(document.activeElement).toBe(trigger);expect(trigger.getAttribute('aria-expanded')).toBe('false');
  }
});

test('the reusable theme switch persists, synchronizes peers, and remains in the account menu',()=>{
  document.querySelector('.header-profile').click();
  const toggle=document.querySelector('.account-theme input');toggle.checked=true;toggle.dispatchEvent(new Event('change',{bubbles:true}));
  expect(document.documentElement.dataset.theme).toBe('dark');expect(localStorage.getItem('triplan-next-theme')).toBe('dark');expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(document.querySelector('#crm-account-menu').classList.contains('is-open')).toBe(true);
  const peer=document.createElement('input');peer.type='checkbox';peer.dataset.themeToggle='';document.body.append(peer);window.TriplanTheme.set('dark');expect(peer.checked).toBe(true);
  window.dispatchEvent(new StorageEvent('storage',{key:'triplan-next-theme',newValue:'light'}));expect(toggle.checked).toBe(false);expect(peer.checked).toBe(false);peer.remove();
});

test('pointer interaction outside dismisses the account menu',()=>{
  document.querySelector('.profile').click();document.body.dispatchEvent(new Event('pointerdown',{bubbles:true}));
  expect(document.querySelector('#crm-account-menu').classList.contains('is-open')).toBe(false);expect(document.querySelector('.profile').getAttribute('aria-expanded')).toBe('false');
});
