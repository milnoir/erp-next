const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/live-data.js'), 'utf8');
// The shared transport captures fetch when it loads, like on the page.
const transportSource = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/transport.js'), 'utf8');

const response = (data, revisions = {}) => ({ok: true, status: 200, headers: {get: key => key === 'X-Triplan-Record-Revisions' ? JSON.stringify(revisions) : null}, json: async () => ({success: true, data})});
const fullLead = () => ({id: 42, contact_id: 8, first_name: 'Test', last_name: 'Lead', item_type: 'group_trip',
    short_title: 'Test trip', date: '24/11/2026', unformatted_date: '20261124', edition: 99,
    lieu_depart: 'Test pickup', single_status: 'requested', status: {slug: 'pending', name: 'En cours'},
    payment_status: 'refunded', payment: {payment_status: 'refunded', net_amount: 0, transactions: []},
    blacklist: true, blacklist_reason: 'Existing reason', cancelation_reason: 'Existing cancellation', inside_notes: 'Existing note',
    lead_data: {table: {payment_status: 'refunded'}, values: {first_name: 'Test', last_name: 'Lead', explicit_source: 'Existing source', first_hike: 'yes'}}});
const fullContact = () => ({id: 8, first_name: 'Test', last_name: 'Contact', email: 'test@example.test',
    phone: '+212600000000', phone_national: '600000000', phone_country_code: '+212', country_code: '+212',
    gender: 'Mme.', birthday: '01/01/1990', city: 'Test city', adress: 'Test address', cin: 'TEST123', zip_code: '10000',
    status: 'client', notes: 'Existing client note', inside_notes: 'Existing sales note', blacklist: true,
    blacklist_reason: 'Existing reason', contact_types: ['entreprise', 'prestataire'], company: 'Test company', position: 'Test role',
    marketing_consent: true, email_verified: true});
const claims = {42: {token: 'test-token', revision: 4}, 8: {token: 'test-token', revision: 7}};

test('channel edits send both canonical collections and their fingerprint, retaining explicit empty arrays',async()=>{
    const raw={...fullContact(),contact_phones:[{id:'p1',country_code:'+212',number:'600000000',label:'Personnel',whatsapp:true}],contact_emails:[{id:'e1',email:'test@example.test',label:'Personnel',primary:true}],channels_version:'channels-v1'};
    transport.mockResolvedValue(response({contact:{...raw,contact_emails:[]}}, {8:8}));
    const record=window.TriplanNextData.mapContact(raw);
    expect(record.contactPhones[0].whatsapp).toBe(true);
    await window.TriplanNextData.updateContact(record,{contactEmails:[]},{claims});
    const sent=Object.fromEntries(transport.mock.calls[0][1].body);
    expect(JSON.parse(sent.contact_phones)).toEqual(raw.contact_phones);
    expect(JSON.parse(sent.contact_emails)).toEqual([]);expect(sent.channels_version).toBe('channels-v1');
});

test('channel edits without a fingerprint do not issue an unguarded legacy save',async()=>{
    await expect(window.TriplanNextData.updateContact(window.TriplanNextData.mapContact(fullContact()),{contactPhones:[]},{claims})).rejects.toThrow('Rechargez le contact');
    expect(transport).not.toHaveBeenCalled();
});

test('contact relinking requires the previous contact and target claims',async()=>{
    const record={id:42,contactId:8};
    await expect(window.TriplanNextData.relinkContact(record,9,{claims})).rejects.toThrow('Reprenez');
    expect(transport).not.toHaveBeenCalled();transport.mockResolvedValue(response({contact_id:9}));
    await window.TriplanNextData.relinkContact(record,9,{claims:{...claims,9:{token:'test-token',revision:2}}});
    const sent=Object.fromEntries(transport.mock.calls[0][1].body);
    expect(sent).toMatchObject({action:'triplan_next_lead_contact',expected_contact_id:'8',contact_id:'9',lead_id:'42'});
    expect(Object.keys(JSON.parse(sent._crm_presence))).toEqual(['8','9','42']);
});

describe.each(['save_contact', 'relink_contact'])('%s write outcome safety', action => {
    const write = () => action === 'save_contact'
        ? window.TriplanNextData.updateContact(window.TriplanNextData.mapContact(fullContact()), {preferredNote: 'Changed'}, {claims})
        : window.TriplanNextData.relinkContact({id: 42, contactId: 8}, 9, {claims: {...claims, 9: {token: 'test-token', revision: 2}}});
    const rejected = (status, data) => ({ok: status < 400, status, json: async () => ({success: false, data})});

    test.each([
        ['lost connection', () => Promise.reject(new TypeError('Network connection lost'))],
        ['unparseable response', () => Promise.resolve({ok: true, status: 200, json: async () => {throw new SyntaxError('Unexpected token');}})],
        ['malformed envelope', () => Promise.resolve({ok: true, status: 200, json: async () => ({message: 'proxy response'})})],
        ['server failure', () => Promise.resolve(rejected(500, {message: 'Mutation failed', code: 'write_failed'}))],
        ['server uncertainty', () => Promise.resolve(rejected(409, {message: 'Verify persisted state', code: 'mutation_uncertain', uncertain: true}))],
    ])('%s locks the editor until a read reconciles persisted state', async (_label, result) => {
        transport.mockImplementationOnce(result);
        await expect(write()).rejects.toMatchObject({uncertain: true});
        // Recovery belongs to the shared record editor; transport must never repeat a mutation.
        expect(transport).toHaveBeenCalledTimes(1);
    });

    test('confirmed validation rejection retains status and code without claiming an unknown write', async () => {
        transport.mockResolvedValueOnce(rejected(422, {message: 'Invalid selection', code: 'invalid_contact'}));
        const error = await write().catch(failure => failure);
        expect(error).toMatchObject({message: 'Invalid selection', status: 422, code: 'invalid_contact'});
        expect(error.uncertain).not.toBe(true);
        expect(transport).toHaveBeenCalledTimes(1);
    });
});
let transport;

beforeEach(() => {
    transport = jest.fn();
    window.fetch = transport;
    window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'next-test-nonce'};
    window.eval(transportSource);
    window.eval(source);
});

afterEach(() => {
    delete window.TriplanNextData;
    delete window.TriplanNextConfig;
});

test('list preserves server pagination and maps local filter and sorting contracts', async () => {
    transport.mockResolvedValue(response({recordsTotal: 1250, recordsFiltered: 63, data: [{
        id: 42, contact_id: 8, first_name: 'Amina', last_name: 'Test', item_type: 'group_trip',
        date_key: '20261124', reservation_date_key: '2026-11-16', departure: 'Rabat',
        status: 'confirmed', payment_status: 'paid', paid: true, sex: 'F', single_status: 'requested',
        family: {root_id: 42, size: 3, root_available: true},
    }]}));
    const filters = {
        status: {type: 'multi-select', values: ['Confirmé', 'En cours']},
        payment: {type: 'multi-select', values: ['Payé']},
        gender: {type: 'multi-select', values: ['Femme']},
        room: {type: 'multi-select', values: ['Annulée']},
        date: {type: 'date-range', start: '2026-11-01', end: '2026-11-30'},
    };
    const result = await window.TriplanNextData.list({
        draw: 6, start: 40, length: 20, search: 'Amina', pipeline: 'group',
        status: 'Confirmé', payment: 'Payé', sort: {col: 'name', dir: 'asc'}, filters,
    });
    const [url, options] = transport.mock.calls[0];
    expect(url).toBe(location.origin + '/wp-admin/admin-ajax.php');
    expect(options).toMatchObject({method: 'POST', credentials: 'same-origin', cache: 'no-store'});
    expect(Object.fromEntries(options.body)).toMatchObject({
        action: 'get_leads', nonce: 'next-test-nonce', lead_type: 'group_trip', datatable_mode: '1',
        draw: '6', start: '40', length: '20', search: 'Amina', status: 'confirmed',
        payment_status: 'paid', paiment: 'paid', order_col: 'full_name', order_dir: 'ASC',
    });
    expect(JSON.parse(options.body.get('col_filter_status')).values).toEqual(['confirmed', 'pending']);
    expect(JSON.parse(options.body.get('col_filter_paid')).values).toEqual(['paid']);
    expect(JSON.parse(options.body.get('col_filter_sex')).values).toEqual(['F']);
    expect(JSON.parse(options.body.get('col_filter_single_status')).values).toEqual(['cancelled']);
    expect(JSON.parse(options.body.get('col_filter_date'))).toEqual(filters.date);
    expect(filters.status.values).toEqual(['Confirmé', 'En cours']);
    expect(result).toMatchObject({total: 1250, filtered: 63, rows: [{
        id: 42, contactId: 8, name: 'Amina Test', date: '2026-11-24', departure: 'Rabat',
        status: 'Confirmé', payment: 'Payé', paymentLabel: 'Payé', gender: 'Femme', room: 'Demandée',
        familySize: 3, total: null, paid: null, messagesLoaded: false, transactionsLoaded: false,
    }]});
});

test('family counts remain authoritative across pagination without invented members', async () => {
    transport.mockResolvedValue(response({recordsTotal: 7, recordsFiltered: 7, data: [
        {id: 52, first_name: 'Child', related_root_id: 50, family: {root_id: 50, size: 7, primary_name: 'Root', root_available: false}},
        {id: 53, first_name: 'Sibling', family: {root_id: 50, size: 7}},
    ]}));
    const {rows} = await window.TriplanNextData.list();
    expect(rows[0].familySize).toBe(7);
    expect(rows[0].familyRootAvailable).toBe(false);
    expect(rows[0].familyMembers).toEqual([{id: 50, name: 'Root'}, {id: 52, name: 'Child'}, {id: 53, name: 'Sibling'}]);
    expect(rows[1].familySize).toBe(7);
});

test('a lead\'s linked travellers keep their first name and say when they are in the trash (#1687)', () => {
    const lead = window.TriplanNextData.mapLead({id: 42, first_name: 'Omar', last_name: 'Alami', family: {root_id: 41, size: 3}, related_records: [
        {id: 41, first_name: 'Sara', last_name: 'Alami', post_status: 'publish'}, {id: 43, first_name: 'Lina', last_name: 'Alami', post_status: 'trash'}]});
    expect(lead.familyMembers).toEqual([{id: 42, name: 'Omar Alami', firstName: 'Omar'}, {id: 41, name: 'Sara Alami', firstName: 'Sara', trashed: false}, {id: 43, name: 'Lina Alami', firstName: 'Lina', trashed: true}]);
});

test('all production table projections preserve server values and unknown amounts stay unknown',()=>{
    window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/format.js'),'utf8'));
    const row={id:73,first_name:'Test',item_type:'group_trip',age:29,age_segment:'25-34',sex:'Mme.',
        reservation_date:'06 novembre 2026',reservation_time:'09:04',date:'24 novembre 2026',
        first_payment_method:'transfer',real_payment_method:'transfer_automatic',explicit_source:'Association',utm_source:'newsletter',last_ad:'Meta · IMSFRANE | LEADGEN',first_touch_at:'14 December 2026 10:05',last_ad_at:'16 December 2026 13:00',
        first_time:'no',first_hike:'yes',custom_options:'Repas : végétarien\nTaille : M',client_note:'Note du client',sales_note:'Note équipe',cancelation_reason:'Date incompatible',
        whatsapp_group:{state:'joined',label:'Présence confirmée manuellement',ok:true},
        organisation:'Test entreprise',activity_type:'Randonnée',duration:'2 jours',requested_date:'06/12/2026'};
    const mapped=window.TriplanNextData.mapLead(row);
    expect(mapped).toMatchObject({gender:'Femme',age:29,ageSegment:'25-34',reserved:'2026-11-06',date:'2026-11-24',reservationTime:'09:04',requested_date:'2026-12-06',total:null,paid:null,count:null,ca:null});
    for(const key of ['first_payment_method','real_payment_method','explicit_source','utm_source','last_ad','first_touch_at','last_ad_at','first_time','first_hike','custom_options','client_note','sales_note','cancelation_reason','whatsapp_group','organisation','activity_type','duration'])expect(mapped[key]).toEqual(row[key]);
    expect(mapped.raw).toEqual(row);expect(mapped.whatsapp_group).not.toBe(row.whatsapp_group);
    const product=window.TriplanNextData.mapLead({id:74,item_type:'product',count:2,ca:280,voyage:'Atlas',voyage_date:'24 novembre 2026',voyage_edition_id:90});
    expect(product).toMatchObject({pipeline:'product',count:2,ca:280,voyage:'Atlas',voyage_date:'2026-11-24',voyage_edition_id:90,total:null});
    delete window.TriplanNextFormat;
});

test('« À rappeler » and the sort by score reach the server under the names it reads (#992)',async()=>{
    transport.mockResolvedValue(response({data:[{id:9,item_type:'group_trip',score:{base:50,value:72,level:'high',priority:true,amount:2400,reasons:[{label:'Voyage à plusieurs',points:10}]}},{id:8,item_type:'group_trip',score:null}],recordsTotal:2,recordsFiltered:2}));
    const {rows}=await window.TriplanNextData.list({priority:true,sort:{col:'score',dir:'asc'}}),sent=transport.mock.calls.at(-1)[1].body;
    expect(['score_priority','order_col','order_dir','lead_type'].map(key=>sent.get(key))).toEqual(['1','score','ASC','group_trip']);
    expect(rows.map(row=>row.score)).toEqual([{base:50,value:72,level:'high',priority:true,amount:2400,reasons:[{label:'Voyage à plusieurs',points:10}]},null]);
    await window.TriplanNextData.list();expect(transport.mock.calls.at(-1)[1].body.has('score_priority')).toBe(false);
    expect(window.TriplanNextData.mapLead({id:9,item_type:'group_trip',lead_data:{score:{base:50,value:40,level:'medium',reasons:[]}}}).score).toMatchObject({value:40,level:'medium',priority:false,amount:0});
});

test('export request preserves the exact server filters and catalogs cannot silently hide an error',async()=>{
    transport.mockResolvedValueOnce(response({data:[],recordsTotal:250,recordsFiltered:18}));
    const result=await window.TriplanNextData.list({pipeline:'business',start:20,search:'test',sort:{col:'requested_date',dir:'asc'},filters:{reservationTime:{type:'time-range',start:'09:00',end:'10:00'},first_payment_method:{type:'multi-select',values:['transfer']},organisation:{type:'text-multi',values:['Test']}}});
    expect(new URLSearchParams(result.requestPayload).toString()).toBe(transport.mock.calls[0][1].body.toString());
    expect(new URLSearchParams(result.requestPayload).get('col_filter_reservation_time')).toContain('09:00');
    transport.mockResolvedValueOnce(response({departures:['Rabat','Fès','Rabat']}));
    expect(await window.TriplanNextData.filterOptions('departures')).toEqual([{value:'Rabat',label:'Rabat'},{value:'Fès',label:'Fès'}]);
    expect(transport.mock.calls[1][1].body.get('action')).toBe('get_lead_departure_options');
    transport.mockResolvedValueOnce(response({utm_sources:['email']}));await window.TriplanNextData.filterOptions('utm',{pipeline:'business'});
    expect(transport.mock.calls[2][1].body.get('lead_type')).toBe('team_building');
    transport.mockResolvedValueOnce(response({}));await expect(window.TriplanNextData.filterOptions('utm')).rejects.toThrow('Options de filtre invalides');
});

test.each([
    ['M.', 'Homme'], ['Mme.', 'Femme'], [' Mr. ', 'Homme'], ['Mlle.', 'Femme'],
    ['Monsieur', 'Homme'], ['Madame', 'Femme'], ['Homme', 'Homme'], ['Femme', 'Femme'],
    ['', ''], ['Non renseigné', 'Non renseigné'],
])('normalizes explicit salutation %j consistently in leads and contacts', (source, expected) => {
    expect(window.TriplanNextData.mapLead({id: 1, sex: source}).gender).toBe(expected);
    expect(window.TriplanNextData.mapContact({id: 2, sex: source}).gender).toBe(expected);
    expect(window.TriplanNextData.mapLead({id: 1, gender: source}).gender).toBe(expected);
    expect(window.TriplanNextData.mapContact({id: 2, gender: source}).gender).toBe(expected);
});

test('detail exposes only real payment, message and reservation data', async () => {
    transport.mockResolvedValue(response({lead: {
        id: 42, contact_id: 8, first_name: 'Amina', last_name: 'Test', item_type: 'group_trip',
        status: {slug: 'past_trip', name: 'Voyage termine'}, unformatted_date: '20261124', edition: 99,
        payment: {payment_status: 'paid', net_amount: 450, transactions: [{
            id: 23, amount: '450', currency: 'MAD', payment_method: 'transfer', target_account: 'triplan',
            transaction_ref: 'REAL-42', executer: 'Agent Test', created_at: '2026-11-16 09:00:00',
            status: 'confirmed', raw_payload: '<legacy markup>',
        }]},
        manual_seat_block: {active: false, can_block: false}, inside_notes: 'Existing note',
        related_email_logs: [{id: 2, subject: 'Confirmation', created_at: '2026-11-15 09:00:00', status_label: 'Envoyé', delivery_label: 'Ouvert'}],
        whatsapp_history: {total: 12, rows: [{id: 4, template_name: 'Reservation', created_at: '2026-11-16 09:00:00', status: 'delivered'}]},
        lead_data: {values: {first_time: 'yes'}}, loyalty_html: '<div>Old UI</div>',
    }}));
    const result = await window.TriplanNextData.lead(42);
    expect(result).toMatchObject({
        id: 42, total: null, paid: 450, date: '2026-11-24', editionId: 99, hold: false, canBlock: false,
        detailsLoaded: true, messageTotal: 13, note: 'Existing note', additional: {first_time: 'yes'}, readOnly: false,
    });
    expect(result.transactions[0]).toMatchObject({
        amount: 450, method: 'transfer', methodLabel: 'Virement', target: 'triplan',
        targetLabel: 'Triplan', reference: 'REAL-42', author: 'Agent Test',
    });
    expect(result.transactions[0]).not.toHaveProperty('raw_payload');
    expect(result.messages.map(message => message.channel)).toEqual(['WhatsApp', 'Email']);
    // What the sending service reported (#971) replaces « Envoyé » once known.
    expect(result.messages.find(message => message.channel === 'Email').status).toBe('Ouvert');
    expect(result).not.toHaveProperty('loyalty_html');
    expect(window.TriplanNextData.mapLead({id: 1})).toMatchObject({
        contactId: null, total: null, paid: null, hold: null, transactions: [], messages: [],
        messagesLoaded: false, transactionsLoaded: false, internalComments: [], commentsLoaded: false,
    });
    expect(window.TriplanNextData.mapLead({id: 2, status: 'interested'}).status).toBe('En cours');
});

test('the Messages card reads the unified journal once its takeover is done (#962)', () => {
    const logs = {
        related_email_logs: [{id: 2, subject: 'Confirmation', created_at: '2026-11-15 09:00:00', status_label: 'Envoyé'}],
        whatsapp_history: {total: 1, rows: [{id: 4, template_name: 'Reservation', created_at: '2026-11-16 09:00:00', status: 'delivered'}]},
    };
    const journal = {total: 40, ready: true, rows: [
        {id: 9, channel: 'whatsapp', direction: 'in', title: 'Message', text: 'Bonjour,\nje confirme', created_at: '2026-11-17 10:00:00', source_label: 'Message reçu', status: 'received', status_label: 'Reçu'},
        {id: 8, channel: 'whatsapp', direction: 'out', title: 'rappel_paiement', text: '', created_at: '2026-11-16 09:00:00', source_label: 'Automatisation', status: 'replied', status_label: 'Répondu'},
        {id: 7, channel: 'email', direction: 'out', title: 'Confirmation', text: '', created_at: '2026-11-15 09:00:00', source_label: 'Automatisation', status: 'opened', status_label: 'Ouvert'},
    ]};
    const lead = window.TriplanNextData.mapLead({id: 3, ...logs, message_journal: journal});
    expect(lead.messagesLoaded).toBe(true);
    expect(lead.messageTotal).toBe(40);
    expect(lead.messages).toEqual([
        {id: 'message-9', messageId: 9, channel: 'WhatsApp', incoming: true, title: 'Bonjour,\nje confirme', date: '2026-11-17 10:00:00', source: 'Message reçu', status: 'Reçu'},
        {id: 'message-8', messageId: 8, channel: 'WhatsApp', incoming: false, title: 'rappel_paiement', date: '2026-11-16 09:00:00', source: 'Automatisation', status: 'Répondu'},
        {id: 'message-7', messageId: 7, channel: 'Email', incoming: false, title: 'Confirmation', date: '2026-11-15 09:00:00', source: 'Automatisation', status: 'Ouvert'},
    ]);
    // A received email is its subject here: its whole text comes with its steps (#978).
    const email = {id: 10, channel: 'email', direction: 'in', title: 'Voyage à Zanzibar', text: 'Bonjour,\n> cité', created_at: '2026-12-23 10:00:00', source_label: 'Message reçu', status_label: 'Reçu'};
    const received = window.TriplanNextData.mapLead({id: 3, message_journal: {total: 2, ready: true, rows: [email, {...email, id: 11, title: ''}]}}).messages;
    expect(received.map(message => [message.channel, message.incoming, message.title])).toEqual([['Email', true, 'Voyage à Zanzibar'], ['Email', true, 'Email']]);
    // Until the old logs are taken over, the card keeps reading them.
    const before = window.TriplanNextData.mapLead({id: 3, ...logs, message_journal: {...journal, ready: false}});
    expect(before.messages.map(message => message.id)).toEqual(['whatsapp-4', 'email-2']);
    expect(before.messageTotal).toBe(2);
});

test('the lead maps its shop order link and server coupon state (#632)', () => {
    const mapped = window.TriplanNextData.mapLead({id: 42, item_type: 'group_trip', related_product_lead_id: '77', related_product_count: 2,
        loyalty: {contact_id: 901, nonce: 'n-1', can_apply: true, coupons: [{id: 5, label: '100 Dhs'}, {id: 0, label: 'Ignoré'}], applied: null}});
    expect(mapped).toMatchObject({relatedProductLeadId: 77, relatedProductCount: 2,
        loyalty: {contactId: 901, nonce: 'n-1', canApply: true, coupons: [{id: 5, label: '100 Dhs'}], applied: null}});
    const used = window.TriplanNextData.mapLead({id: 43, loyalty: {contact_id: 901, can_apply: false, coupons: [],
        applied: {label: '100 Dhs', redeemed_at: '2026-11-20 14:05:00', gross: '1290', discount: 100, total: 1190, points: {before: 1290, after: 1190}}}});
    expect(used.loyalty.applied).toEqual({label: '100 Dhs', redeemedAt: '2026-11-20 14:05:00', gross: 1290, discount: 100, total: 1190, points: {before: 1290, after: 1190}});
    expect(window.TriplanNextData.mapLead({id: 44, loyalty: null})).toMatchObject({loyalty: null, relatedProductLeadId: null});
});

test('authentication, invalid responses and canceled requests never become empty success', async () => {
    transport.mockResolvedValueOnce({ok: false, status: 403, json: async () => ({success: false, data: {message: 'Accès refusé.'}})});
    await expect(window.TriplanNextData.list()).rejects.toThrow('Accès refusé.');
    transport.mockResolvedValueOnce({ok: true, status: 200, json: async () => {throw new Error('HTML');}});
    await expect(window.TriplanNextData.list()).rejects.toThrow('Réponse invalide ou session expirée');
    transport.mockResolvedValueOnce(response({data: [], recordsTotal: -1, recordsFiltered: 0}));
    await expect(window.TriplanNextData.list()).rejects.toThrow('Réponse de la liste invalide');
    const abort = new DOMException('Canceled', 'AbortError');
    transport.mockRejectedValueOnce(abort);
    await expect(window.TriplanNextData.list()).rejects.toBe(abort);
});

test('writes, unsupported operations and cross-environment URLs fail before a request', async () => {
    await expect(window.TriplanNextData.mutate('save', {id: 1})).rejects.toMatchObject({code: 'NEXT_WRITE_UNAVAILABLE'});
    await expect(window.TriplanNextData.list({pipeline: 'newsletter'})).rejects.toThrow('pas encore raccordé');
    await expect(window.TriplanNextData.list({sort: {col: 'total', dir: 'asc'}})).rejects.toThrow('Tri indisponible');
    await expect(window.TriplanNextData.list({filters: {total: '100'}})).rejects.toThrow('Filtre indisponible');
    await expect(window.TriplanNextData.lead(0)).rejects.toThrow('Identifiant invalide');
    window.TriplanNextConfig.ajaxUrl = 'https://another-environment.test/wp-admin/admin-ajax.php';
    await expect(window.TriplanNextData.list()).rejects.toThrow('cet environnement');
    expect(transport).not.toHaveBeenCalled();
});

test('contact reads preserve real identity and history while discarding old presentation', async () => {
    transport.mockResolvedValueOnce(response({contact: {
        id: 8, first_name: 'Amina', last_name: 'Test', phone_national: '612345678', phone_country_code: '+212',
        birthday: '17/04/1995', reward_points: 75, lead_count: 3, marketing_consent: '1', blacklist: false,
    }})).mockResolvedValueOnce(response({
        leads: [{id: 42, designation: 'Test trip', date: '16/11/2026', status: 'confirmed', lead_type: 'group_trip'}], duplicates: [], reward_log: [{points: 75, source: 'reservation'}],
        lead_count: 3, loyalty_html: '<div>Old UI</div>',
    }));
    expect(await window.TriplanNextData.contact(8)).toMatchObject({
        id: 8, name: 'Amina Test', birthday: '1995-04-17', phone_national: '612345678',
        phone_country_code: '+212', rewardPoints: 75, leadCount: 3, marketing: true,
    });
    const history = await window.TriplanNextData.contactHistory(8);
    expect(history).toEqual({leads: [{id: 42, trip: 'Test trip', date: '2026-11-16', reserved: '2026-11-16', dateKind: 'reservation', status: 'Confirmé', statusSlug: 'confirmed', pipeline: 'group', paid: null}], duplicates: [], wallet: null, consents: null, identities: null, messageJournal: null, rewardLog: [{points: 75, source: 'reservation'}], leadCount: 3, lastLeadDate: '', duplicatesCount: null});
    expect(window.TriplanNextData.mapContact({id: 9}).rewardPoints).toBeNull();
    // The consent register of the contact (#960) comes with the history, as data.
    transport.mockResolvedValueOnce(response({leads: [], consents: {addresses: [], suppressions: [], history: []}}));
    expect((await window.TriplanNextData.contactHistory(8)).consents).toEqual({addresses: [], suppressions: [], history: []});
    // The contact's « Messages » (#962): the journal rows, mapped like the lead's.
    transport.mockResolvedValueOnce(response({leads: [], messages: {total: 140, ready: true, rows: [
        {id: 5, channel: 'email', direction: 'out', title: 'Confirmation', created_at: '2026-11-15 09:00:00', source_label: 'CRM manuel', status: 'opened', status_label: 'Ouvert', lead_id: 42}]}}));
    expect((await window.TriplanNextData.contactHistory(8)).messageJournal).toEqual({total: 140, ready: true, rows: [
        {id: 'message-5', messageId: 5, channel: 'Email', incoming: false, title: 'Confirmation', date: '2026-11-15 09:00:00', source: 'CRM manuel', status: 'Ouvert'}]});
    // The loyalty wallet comes as data for the CRM Next card (#637), never the classic panel HTML.
    expect(Object.fromEntries(transport.mock.calls[2][1].body)).toMatchObject({action: 'get_single_contact_tables', contact_id: '8', loyalty_view: 'data'});
    const wallet = {contact_id: 8, balance: 75, offers: [], coupons: [], events: []};
    transport.mockResolvedValueOnce(response({leads: [], duplicates: [], loyalty: wallet}));
    expect((await window.TriplanNextData.contactHistory(8)).wallet).toEqual(wallet);
});

test('edition and pipeline count reads use existing endpoints and preserve source counts', async () => {
    transport.mockResolvedValueOnce(response([{
        id: 99, short_title: 'Test trip', start: '2026-11-24', end: '2026-11-25',
        places: 24, available: 3, available_insite: 2, color: '#23acbd', lifecycle_status: 'upcoming',
        transports: [{id: 6}], transports_str: '<div>Old UI</div>',
    }])).mockResolvedValueOnce(response({matrix: {'': {paid: 110, unpaid: 40}, new: {unpaid: 30}}, trash: 8}));
    const editions = await window.TriplanNextData.editions({start: '2026-11-01', end: '2026-11-30'});
    const [url, options] = transport.mock.calls[0];
    expect(options.method).toBe('GET');
    expect(new URL(url).searchParams.get('action')).toBe('get_editions_by_date_range');
    expect(new URL(url).searchParams.get('start_date')).toBe('2026-11-01');
    expect(editions[0]).toMatchObject({capacity: 24, available: 3, availableForSale: 2, transports: [{id: 6}]});
    expect(editions[0]).not.toHaveProperty('transports_str');
    expect(await window.TriplanNextData.counts()).toEqual({matrix: {'': {paid: 110, unpaid: 40}, new: {unpaid: 30}}, trash: 8});
    expect(transport.mock.calls[1][1].body.get('pipeline_counts')).toBe('1');
    transport.mockResolvedValueOnce(response({matrix: [], trash: 0}));
    expect(await window.TriplanNextData.counts()).toEqual({matrix: {}, trash: 0});
    transport.mockResolvedValueOnce(response({matrix: [], trash: 0, to_call: 5}));
    expect(await window.TriplanNextData.counts()).toEqual({matrix: {}, trash: 0, toCall: 5});
});

test('adapter uses the captured transport instead of later fixture fetch replacements', async () => {
    transport.mockResolvedValue(response({recordsTotal: 0, recordsFiltered: 0, data: []}));
    const replacement = jest.fn();
    window.fetch = replacement;
    expect(await window.TriplanNextData.list({trash: true})).toMatchObject({rows: [], total: 0, filtered: 0});
    expect(transport.mock.calls[0][1].body.get('status')).toBe('trash');
    expect(replacement).not.toHaveBeenCalled();
});

test('lead origin keeps readable rows and same-site viewed pages only (#706)', async () => {
    const raw = fullLead();
    raw.lead_data = {table: {id: 42}, values: {}, origin: {
        rows: [{label: 'Canal d’arrivée', value: 'Recherche (Google, Bing…)'}, {label: 'Appareil', value: ''}, {value: 'Sans libellé'}, null],
        viewed: [{type: 'destination', title: 'Toubkal', url: 'https://triplan.ma/destination/toubkal/'}, {title: 'Script', url: 'javascript:alert(1)'}, {title: '', url: 'https://triplan.ma/x/'}],
    }};
    transport.mockResolvedValue(response({lead: raw}, {42: 1}));
    const result = await window.TriplanNextData.lead(42);
    expect(result.origin).toEqual({
        rows: [{label: 'Canal d’arrivée', value: 'Recherche (Google, Bing…)'}],
        viewed: [{title: 'Toubkal', url: 'https://triplan.ma/destination/toubkal/'}, {title: 'Script', url: ''}],
    });
    raw.lead_data = {table: {id: 42}, values: {}};
    transport.mockResolvedValue(response({lead: raw}, {42: 1}));
    expect((await window.TriplanNextData.lead(42)).origin).toEqual({rows: [], viewed: []});
});

test('actual lead_data wrapper supplies current identity, age, dates, editable values and protected metadata', async () => {
    const raw = fullLead();
    raw.age = 20;
    raw.lead_data = {
        table: {id: 42, contact_id: 8, age: 36, sex: 'F', date_key: '2026-12-15', whatsapp_edition_id: 101,
            departure: 'Current pickup', short_title: 'Current trip', sales_note: 'Current sales note'},
        values: {first_name: 'Current', last_name: 'Identity', phone: '+212611111111', gender: 'F', birthday: '1990-01-01', first_time: 'no'},
        metadata: [{key: 'lead_utm_source', label: 'UTM Source', value: 'Actual campaign'}], is_hike_destination: true,
    };
    transport.mockResolvedValue(response({lead: raw}, {42: 4}));
    const result = await window.TriplanNextData.lead(42);
    expect(result).toMatchObject({name: 'Current Identity', age: 36, gender: 'Femme', genderCode: 'F',
        date: '2026-12-15', editionId: 101, departure: 'Current pickup', trip: 'Current trip', note: 'Current sales note',
        additional: {first_time: 'no'}, metadata: {'UTM Source': 'Actual campaign'}, revisions: {42: 4}});
    expect(result.additional).toEqual({first_time:'no'});
    expect(result.editData).toEqual(raw);
    expect(result.editData).not.toBe(raw);
    expect(result.raw.lead_data.values.first_name).toBe('Current');
});

test('lead save preserves full server state and merges revisions from save and refresh', async () => {
    const raw = fullLead();
    const record = window.TriplanNextData.mapLead(raw);
    transport.mockResolvedValueOnce(response({id: 42, message: 'Saved'}, {42: 5, 8: 8}))
        .mockResolvedValueOnce(response({lead: {...raw, inside_notes: 'Changed note'}}, {42: 5}));
    const saved = await window.TriplanNextData.updateLead(record, {note: 'Changed note'}, {claims});
    const body = transport.mock.calls[0][1].body;
    expect(Object.fromEntries(body)).toMatchObject({action: 'save_lead', lead_id: '42', short_title: 'Test trip', date: '2026-11-24',
        depart: 'Test pickup', edition_id: '99', payment_status: 'refunded', status: 'pending', reason: 'Existing cancellation',
        blacklist: '1', blacklist_reason: 'Existing reason', notes: 'Changed note'});
    expect(JSON.parse(body.get('_crm_presence'))).toEqual(claims);
    expect(body.has('single_status')).toBe(false);
    expect(body.has('lead_data_changes')).toBe(false);
    expect(saved.revisions).toEqual({42: 5, 8: 8});
    expect(saved.note).toBe('Changed note');
    expect(raw.inside_notes).toBe('Existing note');
});

test('lead writes send only changed additional values and the previous single-room status', async () => {
    const raw = fullLead();
    transport.mockResolvedValueOnce(response({id: 42})).mockResolvedValueOnce(response({lead: raw}));
    await window.TriplanNextData.updateLead(window.TriplanNextData.mapLead(raw), {
        additional: {explicit_source: 'Changed source', first_hike: 'yes'}, singleStatus: 'confirmed',
    }, {claims});
    const body = transport.mock.calls[0][1].body;
    expect(JSON.parse(body.get('lead_data_changes'))).toEqual({explicit_source: 'Changed source'});
    expect(body.get('single_status')).toBe('confirmed');
    expect(body.get('previous_single_status')).toBe('requested');
    expect(body.has('notes')).toBe(false);
});

test.each([
    ['pending_validation', 'paid', 'unpaid'],
    ['refunded', 'paid', 'refunded'],
    ['paid', 'unpaid', 'paid'],
    ['unpaid', 'paid', 'unpaid'],
])('unrelated edits preserve stored %s even when the ledger panel presents %s', async (stored, panel, submitted) => {
    const raw = fullLead();
    raw.lead_data.table.payment_status = stored;
    raw.payment.payment_status = panel;
    const record = window.TriplanNextData.mapLead(raw);
    expect(record.paymentSlug).toBe(stored);
    transport.mockResolvedValueOnce(response({id: 42})).mockResolvedValueOnce(response({lead: raw}));
    await window.TriplanNextData.updateLead(record, {note: 'Only this note changes'}, {claims});
    expect(transport.mock.calls[0][1].body.get('payment_status')).toBe(submitted);
});

test('contact save preserves identity, segments and legacy phone/gender on unrelated changes', async () => {
    const raw = fullContact();
    transport.mockResolvedValue(response({contact: {...raw, notes: 'Changed note'}}, {8: 8}));
    const saved = await window.TriplanNextData.updateContact(window.TriplanNextData.mapContact(raw), {preferredNote: 'Changed note'}, {claims});
    const body = transport.mock.calls[0][1].body;
    expect(Object.fromEntries(body)).toMatchObject({action: 'save_contact', contact_id: '8', status: 'client', first_name: 'Test',
        last_name: 'Contact', email: 'test@example.test', notes: 'Changed note', inside_notes: 'Existing sales note',
        blacklist: '1', blacklist_reason: 'Existing reason', birthday: '01/01/1990', company: 'Test company', position: 'Test role'});
    expect(JSON.parse(body.get('contact_types'))).toEqual(['entreprise', 'prestataire']);
    expect(body.has('phone')).toBe(false);
    expect(body.has('country_code')).toBe(false);
    expect(body.has('gender')).toBe(false);
    expect(body.has('marketing_consent')).toBe(false);
    expect(body.has('email_verified')).toBe(false);
    expect(saved.revisions).toEqual({8: 8});
    expect(saved.preferredNote).toBe('Changed note');
});

test('intentional contact phone, gender and boolean edits use the actual save contract', async () => {
    const raw = fullContact();
    transport.mockResolvedValue(response({contact: raw}));
    await window.TriplanNextData.updateContact(window.TriplanNextData.mapContact(raw), {
        phone_national: '611111111', phone_country_code: '+212', genderCode: '', marketing: false, verified: false,
    }, {claims});
    expect(Object.fromEntries(transport.mock.calls[0][1].body)).toMatchObject({phone: '611111111', country_code: '+212', gender: '', clear_gender: '1', marketing_consent: '0', email_verified: '0'});
});

test('presence uses its separate nonce and sends poll arrays and keepalive explicitly', async () => {
    window.TriplanNextConfig.presenceNonce = 'presence-only-nonce';
    transport.mockResolvedValue(response({records: {42: {revision: 4, owned: true}}}));
    const result = await window.TriplanNextData.presence('poll', {token: 'test-token', ids: [42, 8], renew: [42]}, {keepalive: true});
    const options = transport.mock.calls[0][1];
    expect(Object.fromEntries(options.body)).toMatchObject({action: 'triplan_record_presence', nonce: 'presence-only-nonce', operation: 'poll', token: 'test-token', ids: '[42,8]', renew: '[42]'});
    expect(options.keepalive).toBe(true);
    expect(result.records[42].revision).toBe(4);
});

test('unsafe snapshots, missing claims and unsupported fields cannot submit a write', async () => {
    const record = window.TriplanNextData.mapLead(fullLead());
    await expect(window.TriplanNextData.updateLead(record, {note: 'Changed'}, {claims: {42: claims[42]}})).rejects.toMatchObject({code: 'record_presence_conflict'});
    await expect(window.TriplanNextData.updateLead(record, {paymentSlug: 'pending_validation'}, {claims})).rejects.toThrow('calculé');
    await expect(window.TriplanNextData.updateLead(record, {additional: {lead_client_ip_address: 'invalid'}}, {claims})).rejects.toThrow('non modifiable');
    await expect(window.TriplanNextData.updateContact(window.TriplanNextData.mapContact({id: 8}), {firstName: 'Changed'}, {claims})).rejects.toThrow('fiche complète');
    expect(transport).not.toHaveBeenCalled();
});

test('conflicts preserve server details and accepted saves with failed refresh cannot be replayed', async () => {
    const record = window.TriplanNextData.mapLead(fullLead());
    transport.mockResolvedValueOnce({ok: false, status: 409, json: async () => ({success: false, data: {code: 'record_presence_conflict', object_id: 8, message: 'Changed by another user'}})});
    await expect(window.TriplanNextData.updateLead(record, {note: 'Changed'}, {claims})).rejects.toMatchObject({status: 409, code: 'record_presence_conflict', data: {object_id: 8}});
    expect(transport).toHaveBeenCalledTimes(1);
    transport.mockResolvedValueOnce(response({id: 42}, {42: 5, 8: 8})).mockRejectedValueOnce(new Error('Network'));
    await expect(window.TriplanNextData.updateLead(record, {note: 'Changed'}, {claims})).rejects.toMatchObject({saved: true, code: 'NEXT_SAVED_REFRESH_FAILED', revisions: {42: 5, 8: 8}});
    expect(transport.mock.calls.map(([, options]) => options.body.get('action'))).toEqual(['save_lead', 'save_lead', 'get_single_lead']);
});

test('reservation choices use real destination pickup places and retain saved exceptions only for the same trip', async () => {
    const record = window.TriplanNextData.mapLead(fullLead());
    const mockOptions = () => {
        transport.mockResolvedValueOnce(response({short_titles: ['On-sale trip']}))
            .mockResolvedValueOnce(response({dates: [{edition_id: 99, date: '2026-11-24', formated: '24 novembre 2026', places: 4, status: 'available', is_current: true}]}))
            .mockResolvedValueOnce(response({departs: ['Current pickup']}));
    };
    mockOptions();
    const choices = await window.TriplanNextData.reservationOptions(record);
    expect(choices.trips.map(item => item.value)).toEqual(['Test trip', 'On-sale trip']);
    expect(choices.departures.map(item => item.value)).toEqual(['Test pickup', 'Current pickup']);
    expect(choices.editions[0]).toMatchObject({id: 99, date: '2026-11-24', left: 4, onSale: true, published: null});
    expect(transport.mock.calls[1][1].body.get('current_edition_id')).toBe('99');
    expect(transport.mock.calls[2][1].body.get('action')).toBe('get_destination_departs');
    mockOptions();
    const changed = await window.TriplanNextData.reservationOptions(record, {trip: 'On-sale trip'});
    expect(changed.departures.map(item => item.value)).toEqual(['Current pickup']);
    expect(transport.mock.calls[4][1].body.has('current_edition_id')).toBe(false);
    expect(transport.mock.calls[4][1].body.has('current_date')).toBe(false);
});

const activityLead = () => ({...fullLead(), item_type: 'activity', short_title: 'PARAPENTE', edition: 501, option: 'Tandem',
    item_link: 'https://staging.triplan.ma/activite/parapente/', lieu_depart: 'Rabat', single_status: null,
    lead_data: {table: {payment_status: 'paid', date_key: '2026-07-28'}, values: {first_name: 'Test', last_name: 'Lead'}},
    payment_status: 'paid', payment: {payment_status: 'paid', net_amount: 499, transactions: []}});

test('an activity booking (#626) maps its activity, option and page, and saves them through save_lead only when changed', async () => {
    const raw = activityLead(), record = window.TriplanNextData.mapLead(raw);
    expect(record).toMatchObject({pipeline: 'activity', activityId: 501, option: 'Tandem', trip: 'PARAPENTE', date: '2026-07-28', activityUrl: 'https://staging.triplan.ma/activite/parapente/'});
    transport.mockResolvedValueOnce(response({id: 42}, {42: 5})).mockResolvedValueOnce(response({lead: {...raw, edition: 502, option: 'Solo'}}, {42: 5}));
    await window.TriplanNextData.updateLead(record, {activityId: 502, option: 'Solo', date: '2026-08-02'}, {claims});
    const body = transport.mock.calls[0][1].body;
    expect(Object.fromEntries(body)).toMatchObject({action: 'save_lead', lead_id: '42', activity: '502', activity_date: '2026-08-02', option: 'Solo', date: '2026-08-02', payment_status: 'paid', status: 'pending'});
    expect(body.has('edition_id')).toBe(false);expect(body.has('notes')).toBe(false);
    // Status or notes alone keep the existing save, without booking fields.
    transport.mockResolvedValueOnce(response({id: 42}, {42: 6})).mockResolvedValueOnce(response({lead: raw}, {42: 6}));
    await window.TriplanNextData.updateLead(record, {note: 'Rappeler'}, {claims});
    expect(transport.mock.calls[2][1].body.has('activity')).toBe(false);
    await expect(window.TriplanNextData.updateLead(record, {activityId: 0}, {claims})).rejects.toThrow('Choisissez une activité et une date valides.');
    const product = window.TriplanNextData.mapLead({...activityLead(), item_type: 'product'});
    await expect(window.TriplanNextData.updateLead(product, {option: 'Solo'}, {claims})).rejects.toThrow('n’est pas encore modifiable ici');
});

test('activity choices list published activities and the options of the chosen one, keeping the current activity', async () => {
    const record = window.TriplanNextData.mapLead(activityLead());
    transport.mockResolvedValueOnce(response({activities: [{id: 502, title: 'SURF'}]})).mockResolvedValueOnce(response({options: ['Tandem', 'Solo', 'Tandem']}));
    const choices = await window.TriplanNextData.activityOptions(record);
    expect(choices.activities).toEqual([{value: '501', label: 'PARAPENTE'}, {value: '502', label: 'SURF'}]);
    expect(choices.activityOptions.map(row => row.value)).toEqual(['Tandem', 'Solo']);
    expect(transport.mock.calls.map(([, options]) => options.body.get('action'))).toEqual(['get_activities_express', 'get_activity_options']);
    expect(transport.mock.calls[1][1].body.get('activity_id')).toBe('501');
    await expect(window.TriplanNextData.activityOptions(window.TriplanNextData.mapLead(fullLead()))).rejects.toThrow('indisponibles');
});

test('a shop order (#627) maps its server-priced lines, delivery place, trip lead and the « Livré » status', () => {
    const raw = {...fullLead(), item_type: 'product', short_title: '', status: {slug: 'delivered', name: 'Livrés'}, city: 'Rabat', adress: '12 rue Test',
        related_trip_lead_id: 99485, date_and_time: '16/10/2026 10:30:00', products_total: 420,
        product_lines: [{product_id: 5001, title: 'Gourde', url: 'https://staging.triplan.ma/produit/gourde/', image: '', quantity: 2, unit_price: 150, total: 300},
            {product_id: 5002, title: 'Casquette', url: '', image: '', quantity: 1, unit_price: 120, total: 120}],
        lead_data: {table: {payment_status: 'unpaid', city: ''}, values: {first_name: 'Test', last_name: 'Lead'}}};
    const record = window.TriplanNextData.mapLead(raw);
    expect(record).toMatchObject({pipeline: 'product', statusSlug: 'delivered', status: 'Livré', productsTotal: 420, deliveryCity: 'Rabat', deliveryAddress: '12 rue Test', relatedTripLeadId: 99485});
    expect(record.productLines).toEqual([
        {id: 5001, title: 'Gourde', url: 'https://staging.triplan.ma/produit/gourde/', image: '', quantity: 2, unitPrice: 150, total: 300},
        {id: 5002, title: 'Casquette', url: '', image: '', quantity: 1, unitPrice: 120, total: 120}]);
    // « Livré » stays out of the shared status list used by the other pipelines' filters.
    expect(Object.keys(window.TriplanNextData.statuses)).not.toContain('delivered');
    expect(window.TriplanNextData.mapLead(fullLead()).productLines).toEqual([]);
});

test('a YouVIP request (#628) maps its stay context and sends the destination as lead data', async () => {
    const raw = {...fullLead(), item_type: 'youvip', short_title: '', trip_type: 'Nature', subject: 'Séjour au calme',
        lead_data: {table: {payment_status: 'unpaid'}, values: {first_name: 'Test', last_name: 'Lead', city: 'Ouzoud', date_start: '2027-03-10', date_end: '2027-03-14', for: 'Amis', people: '4'}}};
    const record = window.TriplanNextData.mapLead(raw);
    expect(record).toMatchObject({pipeline: 'vip', tripType: 'Nature', subject: 'Séjour au calme'});
    expect(record.additional).toMatchObject({city: 'Ouzoud', date_start: '2027-03-10', date_end: '2027-03-14', for: 'Amis', people: '4'});
    transport.mockResolvedValueOnce(response({id: 42}, {42: 5})).mockResolvedValueOnce(response({lead: raw}, {42: 5}));
    await window.TriplanNextData.updateLead(record, {additional: {...record.additional, city: 'Imlil', date_end: '2027-03-16'}}, {claims});
    expect(JSON.parse(transport.mock.calls[0][1].body.get('lead_data_changes'))).toEqual({city: 'Imlil', date_end: '2027-03-16'});
    expect(transport.mock.calls[0][1].body.get('action')).toBe('save_lead');
});

test('seat blocking sends the server cycle and exposes the actual email outcome', async () => {
    const raw = {...fullLead(), manual_seat_block: {active: true, can_block: false, cycle: 'actual-cycle'}};
    transport.mockResolvedValueOnce(response({message: 'Saved', email_sent: false})).mockResolvedValueOnce(response({lead: raw}));
    const result = await window.TriplanNextData.setSeatBlock(window.TriplanNextData.mapLead(raw), false, {claims});
    expect(Object.fromEntries(transport.mock.calls[0][1].body)).toMatchObject({action: 'set_manual_seat_block', lead_id: '42', blocked: '0', cycle: 'actual-cycle'});
    expect(result.emailSent).toBe(false);
});


test('booking answer writes cannot change contact identity through additional data',async()=>{
    const record=window.TriplanNextData.mapLead(fullLead());
    await expect(window.TriplanNextData.updateLead(record,{additional:{email:'other@example.test'}},{claims})).rejects.toThrow('non modifiable');
    expect(transport).not.toHaveBeenCalled();
});
