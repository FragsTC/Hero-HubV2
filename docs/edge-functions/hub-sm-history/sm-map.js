// sm-map.js: turns one ServiceMinder appointment into one element of hub_sm_srv_apply's p_jobs array.
// Pure ES module: no Deno or Node APIs, so the Edge Function and the Node tests import the same file.
// Rules: names are trimmed; a line's price is its UnitPrice (never Quantity times UnitPrice); a job's total is Total.
// A line's id is the AddOnParts Id, which is also the Id of the matching line on the job's own proposal (see mapNotes).

const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
const int = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
};
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const pad = (n) => String(n).padStart(2, '0');

// '3/9/2027 1:05:00 PM' -> '2027-03-09 13:05:00' (local wall time, America/New_York). Null when it cannot be parsed.
export function startLocal(s) {
  if (typeof s !== 'string') return null;
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])\s*$/.exec(s);
  if (!m) return null;
  const mo = +m[1], d = +m[2], y = +m[3], h12 = +m[4], mi = +m[5], se = m[6] === undefined ? 0 : +m[6];
  if (mo < 1 || mo > 12 || d < 1 || h12 < 1 || h12 > 12 || mi > 59 || se > 59) return null;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d > dim) return null;
  const pm = m[7].toUpperCase() === 'PM';
  const h = (h12 % 12) + (pm ? 12 : 0);
  return `${y}-${pad(mo)}-${pad(d)} ${pad(h)}:${pad(mi)}:${pad(se)}`;
}

// ServiceMinder contact -> {name, street, city, zip, phone}, or null when there is no contact or every field is blank
// (a blank contact must not wipe the customer already stored on the job).
// Key names as the probe found them on appointments/query with IncludeContact: Name, Company, Address1, Address2, City,
// Zip, Phone, AltPhone. Nothing else (email, notes, payment fields) is read.
export function mapContact(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {
    name: str(c.Name) || str(c.Company),
    street: [str(c.Address1), str(c.Address2)].filter(Boolean).join(', '),
    city: str(c.City),
    zip: str(c.Zip),
    phone: str(c.Phone) || str(c.AltPhone),
  };
  return Object.values(out).some(Boolean) ? out : null;
}

// An agent ID of 0 or below (or none) means no agent.
function agent(id, name) {
  const i = int(id);
  return i === null || i <= 0 ? null : { id: i, name: str(name) };
}

// An appointment's ID: AppointmentId on real responses, Id as a fallback.
export function appointmentId(a) {
  if (!a || typeof a !== 'object') return null;
  return int(a.AppointmentId ?? a.Id);
}

// One appointment -> one p_jobs element, or null when the ID or the start is missing.
export function mapAppointment(a) {
  if (!a || typeof a !== 'object') return null;
  const id = appointmentId(a);
  const start = startLocal(a.DateTime);
  if (id === null || start === null) return null;

  const agents = [];
  const seen = new Set();
  const add = (x) => { if (x && !seen.has(x.id)) { seen.add(x.id); agents.push(x); } };
  add(agent(a.ServiceAgentId, a.ServiceAgentName));
  for (const extra of Array.isArray(a.AdditionalServiceAgents) ? a.AdditionalServiceAgents : []) {
    const sa = extra && extra.ServiceAgent;
    if (sa) add(agent(sa.Id, sa.Name));
  }

  const lines = (Array.isArray(a.AddOnParts) ? a.AddOnParts : [])
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({ id: int(p.Id), part_id: int(p.PartId), name: str(p.Name), price: num(p.UnitPrice) }));

  return {
    id,
    contact_id: int(a.ContactId),
    service_id: int(a.ServiceId),
    service: str(a.ServiceName),
    status: int(a.Status),
    start_local: start,
    duration_min: int(a.Duration),
    total: num(a.Total),
    lines,
    agents,
    proposal_id: int(a.ProposalId),
    root_proposal_id: int(a.RootProposalId),
    rework_of: int(a.ReworkForAppointmentId),
    cust: mapContact(a.Contact),
  };
}

