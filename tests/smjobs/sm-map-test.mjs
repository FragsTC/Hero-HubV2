// Unit tests for the ServiceMinder appointment mapper (docs/edge-functions/hub-sm-sync/sm-map.js).
// Run: node tests/smjobs/sm-map-test.mjs   Made-up data only.
import { startLocal, mapAppointment, mapContact, lineDesc, mapNotes } from '../../docs/edge-functions/hub-sm-sync/sm-map.js';

let fails = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS ' + name);
  else { fails++; console.log('FAIL ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}

// Real appointments carry their ID as AppointmentId (the probe found no Id key on them); Id is a fallback.
const base = () => ({
  AppointmentId: 910000001, ContactId: 910100001, ServiceId: 910200001, ServiceName: 'Zz Window Cleaning',
  Status: 1, DateTime: '3/9/2027 1:05:00 PM', Duration: 90, Total: 412.5,
  ProposalId: null, ReworkForAppointmentId: null,
  ServiceAgentId: 910300001, ServiceAgentName: 'Zz Truck 1',
  AdditionalServiceAgents: [], AddOnParts: [],
});

// start_local_parses
check('start_local_parses example', startLocal('3/9/2027 1:05:00 PM') === '2027-03-09 13:05:00', startLocal('3/9/2027 1:05:00 PM'));
check('start_local_parses midnight', startLocal('3/9/2027 12:00:00 AM') === '2027-03-09 00:00:00', startLocal('3/9/2027 12:00:00 AM'));
check('start_local_parses noon', startLocal('3/9/2027 12:30:00 PM') === '2027-03-09 12:30:00', startLocal('3/9/2027 12:30:00 PM'));
check('start_local_parses late night', startLocal('11/13/2027 11:30:00 PM') === '2027-11-13 23:30:00', startLocal('11/13/2027 11:30:00 PM'));

// bad_date_is_null
for (const bad of ['', null, undefined, 'soon', '13/40/2027 1:00:00 PM', '3/9/2027 13:00:00 PM', '2/30/2027 1:00:00 PM', 42]) {
  check('bad_date_is_null ' + JSON.stringify(bad), startLocal(bad) === null, startLocal(bad));
}

// names_trimmed
{
  const a = base();
  a.ServiceAgentName = ' Zz Truck 1 ';
  a.ServiceName = 'Zz Window Cleaning   ';
  a.AdditionalServiceAgents = [{ ServiceAgent: { Id: 910300002, Name: '  Zz Tech A ' } }];
  a.AddOnParts = [{ PartId: 910400001, Name: ' Zz Screens  ', UnitPrice: 20, Quantity: 1 }];
  const m = mapAppointment(a);
  check('names_trimmed agent', m.agents[0].name === 'Zz Truck 1', m.agents);
  check('names_trimmed additional agent', m.agents[1].name === 'Zz Tech A', m.agents);
  check('names_trimmed service', m.service === 'Zz Window Cleaning', m.service);
  check('names_trimmed part', m.lines[0].name === 'Zz Screens', m.lines);
}

// agents_primary_plus_additional_deduped
{
  const a = base();
  a.AdditionalServiceAgents = [
    { ServiceAgent: { Id: 910300002, Name: 'Zz Tech A' } },
    { ServiceAgent: { Id: 910300001, Name: 'Zz Truck 1' } },
    { ServiceAgent: { Id: 910300003, Name: 'Zz Tech B' } },
    { ServiceAgent: { Id: 910300002, Name: 'Zz Tech A' } },
  ];
  const m = mapAppointment(a);
  check('agents_primary_plus_additional_deduped', JSON.stringify(m.agents.map((x) => x.id)) === JSON.stringify([910300001, 910300002, 910300003]), m.agents);
  check('agents_primary_first', m.agents[0].name === 'Zz Truck 1', m.agents);
}

// no_agents_gives_empty_array
{
  const a = base();
  a.ServiceAgentId = null; a.ServiceAgentName = null; a.AdditionalServiceAgents = null;
  const m = mapAppointment(a);
  check('no_agents_gives_empty_array', Array.isArray(m.agents) && m.agents.length === 0, m.agents);
  const b = base();
  delete b.ServiceAgentId; delete b.ServiceAgentName; delete b.AdditionalServiceAgents;
  check('no_agents_gives_empty_array missing fields', mapAppointment(b).agents.length === 0, mapAppointment(b).agents);
}

// lines_keep_unit_price_not_quantity
{
  const a = base();
  a.AddOnParts = [{ Id: 1, PartId: 910400002, Name: 'Zz Exterior', Quantity: 2400, UnitPrice: 245 }];
  const m = mapAppointment(a);
  check('lines_keep_unit_price_not_quantity', m.lines.length === 1 && m.lines[0].price === 245 && m.lines[0].part_id === 910400002, m.lines);
}

// negative_line_kept
{
  const a = base();
  a.AddOnParts = [
    { PartId: 910400002, Name: 'Zz Exterior', Quantity: 1, UnitPrice: 245 },
    { PartId: 910400003, Name: 'Zz Discount', Quantity: 1, UnitPrice: -25 },
  ];
  const m = mapAppointment(a);
  check('negative_line_kept', m.lines.length === 2 && m.lines[1].price === -25 && m.lines[1].name === 'Zz Discount', m.lines);
}

// total_is_total
{
  const a = base();
  a.Total = 220;
  a.AddOnParts = [
    { PartId: 910400002, Name: 'Zz Exterior', Quantity: 2400, UnitPrice: 245 },
    { PartId: 910400003, Name: 'Zz Discount', Quantity: 1, UnitPrice: -25 },
    { PartId: 910400004, Name: 'Surcharge', Quantity: 1, UnitPrice: 6.6 },
  ];
  const m = mapAppointment(a);
  check('total_is_total', m.total === 220, m.total);
}

// missing_id_is_null
{
  const a = base(); delete a.AppointmentId;
  check('missing_id_is_null', mapAppointment(a) === null);
  const c = base(); delete c.AppointmentId; c.Id = 910000009;
  check('id_fallback', mapAppointment(c) && mapAppointment(c).id === 910000009);
  const b = base(); b.DateTime = 'not a date';
  check('missing_start_is_null', mapAppointment(b) === null);
  check('null_appointment_is_null', mapAppointment(null) === null);
}

// full element shape (what hub_sm_srv_apply reads)
{
  const a = base();
  a.ProposalId = 910500001; a.ReworkForAppointmentId = 910000000;
  const m = mapAppointment(a);
  check('element_shape', m.id === 910000001 && m.contact_id === 910100001 && m.service_id === 910200001 && m.status === 1 &&
    m.start_local === '2027-03-09 13:05:00' && m.duration_min === 90 && m.proposal_id === 910500001 && m.rework_of === 910000000 &&
    m.cust === null, m);
}

// blank_contact_is_null: a contact with every mapped field empty must not wipe a stored customer.
{
  check('blank_contact_is_null', mapContact({ Name: ' ', Company: '', Address1: '', Address2: null, City: '', Zip: '',
    Phone: '', AltPhone: '  ' }) === null, mapContact({ Name: ' ' }));
  check('blank_contact_is_null empty object', mapContact({}) === null);
  const a = base(); a.Contact = { Name: '', City: '' };
  check('blank_contact_is_null on appointment', mapAppointment(a).cust === null, mapAppointment(a).cust);
  check('contact_with_only_phone_kept', mapContact({ Phone: '555-0100' }) && mapContact({ Phone: '555-0100' }).phone === '555-0100');
}

// agent_id_zero_is_missing: ids of 0 or below, or no id, are not agents.
{
  const a = base();
  a.ServiceAgentId = 0; a.ServiceAgentName = '';
  a.AdditionalServiceAgents = [{ ServiceAgent: { Id: -1, Name: 'Zz Ghost' } }, { ServiceAgent: { Name: 'Zz No Id' } },
    { ServiceAgent: { Id: 910300002, Name: 'Zz Tech A' } }];
  const m = mapAppointment(a);
  check('agent_id_zero_is_missing', JSON.stringify(m.agents.map((x) => x.id)) === JSON.stringify([910300002]), m.agents);
  const b = base(); b.ServiceAgentId = 0; b.AdditionalServiceAgents = [];
  check('agent_id_zero_only gives empty array', mapAppointment(b).agents.length === 0, mapAppointment(b).agents);
}

// mapContact basics
check('map_contact_null', mapContact(null) === null && mapContact(undefined) === null);

// contact_shape: the key names the probe found on Contact (Name, Address1, Address2, City, State, Zip, Phone, AltPhone)
{
  const contact = { Id: 910100001, Name: ' Zz Customer One ', Company: 'Zz Co', Address1: ' 1 Zz Street ', Address2: 'Unit 2 ',
    City: ' Zzville ', State: 'NC', Zip: ' 27000 ', Phone: ' 555-0100 ', AltPhone: '555-0199', Email: 'zz@example.test' };
  const c = mapContact(contact);
  check('contact_shape', JSON.stringify(c) === JSON.stringify({ name: 'Zz Customer One', street: '1 Zz Street, Unit 2',
    city: 'Zzville', zip: '27000', phone: '555-0100' }), c);
  const c2 = mapContact({ Name: '', Company: ' Zz Co ', Address1: '1 Zz Street', Address2: null, City: 'Zzville', Zip: '27000',
    Phone: '', AltPhone: ' 555-0199 ' });
  check('contact_shape fallbacks', c2.name === 'Zz Co' && c2.street === '1 Zz Street' && c2.phone === '555-0199', c2);
  const a = base(); a.Contact = contact;
  check('contact_shape on appointment', mapAppointment(a).cust.name === 'Zz Customer One', mapAppointment(a).cust);
  check('contact_shape no extra fields', Object.keys(mapAppointment(a).cust).join() === 'name,street,city,zip,phone');
}

// line_ids_and_root_proposal
{
  const a = base(); a.RootProposalId = 910500002; a.ProposalId = 910500001;
  a.AddOnParts = [{ Id: 910600001, PartId: 910700001, Name: ' Zz Misc ', Quantity: 1, UnitPrice: 0 }];
  const m = mapAppointment(a);
  check('line_ids_and_root_proposal', m.lines[0].id === 910600001 && m.lines[0].name === 'Zz Misc' && m.root_proposal_id === 910500002 && m.proposal_id === 910500001, m);
  check('root_proposal null when missing', mapAppointment(base()).root_proposal_id === null);
}

// line_desc: the part's standard wording is taken out, what was typed stays
{
  const STD = 'Zz standard wording for the part. Second sentence.';
  check('line_desc standard only', lineDesc(STD, STD) === '', lineDesc(STD, STD));
  check('line_desc standard spacing differs', lineDesc(' Zz standard wording  for the part.\r\nSecond sentence. ', STD) === '');
  check('line_desc typed before standard', lineDesc('**Zz driveway only**\n\n' + STD, STD) === '**Zz driveway only**', lineDesc('**Zz driveway only**\n\n' + STD, STD));
  check('line_desc typed after standard', lineDesc(STD + '\n\nZz gate code on file', STD) === 'Zz gate code on file');
  check('line_desc typed both sides', lineDesc('Zz front\n' + STD + '\nZz back', STD) === 'Zz front\n\nZz back', lineDesc('Zz front\n' + STD + '\nZz back', STD));
  check('line_desc fully typed', lineDesc('Zz snake the drain. ', STD) === 'Zz snake the drain.');
  check('line_desc no standard', lineDesc('Zz anything', '') === 'Zz anything' && lineDesc('Zz anything', null) === 'Zz anything');
  check('line_desc blank', lineDesc('', STD) === '' && lineDesc(null, STD) === '' && lineDesc('   ', '') === '');
  check('line_desc leftover punctuation only', lineDesc('** **\n' + STD, STD) === '');
  check('line_desc regex characters in standard', lineDesc('Zz note (a+b)? [x] $5.00', '(a+b)? [x] $5.00') === 'Zz note');
  check('line_desc is capped', lineDesc('z'.repeat(5000), STD).length === 2000);
}

// map_notes
{
  const STD = 'Zz standard wording.';
  const own = { CustomerNotes: '', ProposalNotes: [{ Note: 'Zz own internal', CreatedAt: '2027-03-02T10:00:00' }], ProposalLines: [
    { Id: 910600001, LineDescription: 'Zz snake the drain', Notes: null, Part: { Description: STD } },
    { Id: 910600002, LineDescription: STD, Notes: ' Zz bring the tall ladder ', Part: { Description: STD } },
    { Id: 910600003, LineDescription: STD, Notes: '', Part: { Description: STD } },
    { LineDescription: 'Zz no id', Part: null }, null ] };
  const root = { CustomerNotes: ' Zz please knock first ', ProposalNotes: [
    { Note: 'Zz second', CreatedAt: '2027-03-01T10:00:00' }, { Note: 'Zz first', CreatedAt: '2027-02-01T10:00:00' }, { Note: '  ' }, null ] };
  const n = mapNotes(own, root);
  check('map_notes lines', JSON.stringify(n.lines) === JSON.stringify({ 910600001: { desc: 'Zz snake the drain' }, 910600002: { notes: 'Zz bring the tall ladder' } }), n.lines);
  check('map_notes customer notes from accepted proposal', n.cust === 'Zz please knock first', n.cust);
  check('map_notes internal notes oldest first, accepted proposal first', JSON.stringify(n.internal) === JSON.stringify(['Zz first', 'Zz second', 'Zz own internal']), n.internal);
  check('map_notes same proposal twice has no repeats', mapNotes(root, root).internal.length === 2);
  check('map_notes customer notes fall back to own', mapNotes({ CustomerNotes: 'Zz own' }, null).cust === 'Zz own');
  check('map_notes nothing', JSON.stringify(mapNotes(null, null)) === '{"lines":{}}' && JSON.stringify(mapNotes({}, {})) === '{"lines":{}}');
  check('map_notes reads nothing else', Object.keys(mapNotes({ ...own, DeliveryUri: 'zz@example.test', Contact: { Name: 'Zz' } }, root)).join() === 'lines,cust,internal');
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
