/* Portland Pages — static month listings MVP
   - Reads events.json
   - Filters by month, category, free-text search
   - Groups by day; UK-friendly date/time
   - Zero dependencies
*/

const state = {
  events: [],
  filtered: [],
  categories: new Set(),
};

const els = {
  month: document.getElementById('monthSelect'),
  cat: document.getElementById('categorySelect'),
  search: document.getElementById('searchInput'),
  results: document.getElementById('results'),
  year: document.getElementById('year'),
};

document.addEventListener('DOMContentLoaded', init);

async function init() {
  els.year.textContent = new Date().getFullYear();

  // Month selector: current and next 5 months
  buildMonthOptions();

  try {
    const res = await fetch('events.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load events.json');
    const data = await res.json();
    state.events = normalize(data);
    state.events.forEach(ev => ev.category && state.categories.add(ev.category));
    populateCategories();
    applyFilters();
  } catch (err) {
    console.error(err);
    els.results.innerHTML = `<div class="day-group"><div class="day-head"><h3>Error</h3></div><div class="event"><p class="desc">Couldn’t load events. Make sure <code>events.json</code> is present next to this page.</p></div></div>`;
  }

  els.month.addEventListener('change', applyFilters);
  els.cat.addEventListener('change', applyFilters);
  els.search.addEventListener('input', applyFilters);
}

function buildMonthOptions() {
  const urlMonth = new URL(location.href).searchParams.get('month'); // e.g., 2025-08
  const start = urlMonth ? new Date(urlMonth + '-01T00:00:00') : startOfMonth(new Date());
  const months = [];
  for (let i = -1; i <= 5; i++) {
    const d = new Date(start);
    d.setMonth(d.getMonth() + i);
    const value = fmtMonthValue(d);
    const label = d.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    months.push({ value, label });
  }
  els.month.innerHTML = months.map(m => `<option value="${m.value}">${m.label}</option>`).join('');
  // Select URL month if present else current
  if (urlMonth) els.month.value = urlMonth;
  else els.month.value = fmtMonthValue(new Date());
}

function populateCategories() {
  const options = ['<option value="">All</option>']
    .concat([...state.categories].sort().map(c => `<option>${escapeHtml(c)}</option>`));
  els.cat.innerHTML = options.join('');
}

function applyFilters() {
  const m = els.month.value; // "YYYY-MM"
  const cat = (els.cat.value || '').trim().toLowerCase();
  const q = (els.search.value || '').trim().toLowerCase();

  const [y, mo] = m.split('-').map(Number);
  const rangeStart = new Date(Date.UTC(y, mo - 1, 1, 0, 0, 0));
  const rangeEnd = new Date(Date.UTC(y, mo, 0, 23, 59, 59)); // end of month

  const inMonth = ev => {
    // treat event if any portion overlaps the month
    return ev.end >= rangeStart && ev.start <= rangeEnd;
  };

  state.filtered = state.events.filter(ev => {
    if (!inMonth(ev)) return false;
    if (cat && (ev.category || '').toLowerCase() !== cat) return false;
    if (q) {
      const hay = [
        ev.title, ev.venue, ev.address, ev.description,
        (ev.tags || []).join(' '), ev.organiser, ev.category
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => a.start - b.start);

  render(state.filtered, y, mo);
}

function render(list, year, month) {
  if (!list.length) {
    els.results.innerHTML = `<div class="day-group">
      <div class="day-head"><h3>No events found</h3><span class="count">Try a different search.</span></div>
      <div class="event"><p class="desc">No listings match your filters for ${monthName(month)} ${year}.</p></div>
    </div>`;
    return;
  }

  // group by YYYY-MM-DD (Europe/London)
  const groups = {};
  for (const ev of list) {
    const d = toLocalDate(ev.start);
    groups[d] = groups[d] || [];
    groups[d].push(ev);
  }

  const html = Object.keys(groups).sort().map(day => {
    const dayEvents = groups[day];
    const head = `<div class="day-head">
      <h3>${humanDate(day)}</h3>
      <span class="count">${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}</span>
    </div>`;

    const items = dayEvents.map(ev => {
      const timeLabel = formatTimeRange(ev.start, ev.end);
      const price = ev.price ? `• ${escapeHtml(ev.price)}` : '';
      const venue = ev.venue ? `• ${escapeHtml(ev.venue)}` : '';
      const url = ev.url ? `<a href="${ev.url}" target="_blank" rel="noopener">More info</a>` : '';
      const chips = [].concat(ev.tags || []).map(t => `<span class="chip">${escapeHtml(t)}</span>`).join('');
      const access = (ev.accessibility || []).map(a => `<span class="chip">${escapeHtml(a)}</span>`).join('');

      return `<article class="event">
        <div>
          <h4>${escapeHtml(ev.title)}</h4>
          <div class="meta">${timeLabel} ${price} ${venue}</div>
          ${ev.description ? `<p class="desc">${escapeHtml(ev.description)}</p>` : ''}
          <div class="chips">${chips}${access}</div>
        </div>
        <div>
          ${url}
        </div>
      </article>`;
    }).join('');

    return `<div class="day-group">${head}${items}</div>`;
  }).join('');

  els.results.innerHTML = html;
}

/* -------- helpers -------- */

function normalize(arr) {
  return (arr || []).map(e => {
    const start = new Date(e.start); // expect ISO 8601 with timezone or local
    const end = new Date(e.end || e.start);
    return {
      id: e.id || cryptoRandomId(),
      title: e.title?.trim() || 'Untitled event',
      start,
      end,
      venue: e.venue || '',
      address: e.address || '',
      price: e.price || '',
      description: e.description || '',
      url: e.url || '',
      organiser: e.organiser || '',
      category: e.category || '',
      tags: Array.isArray(e.tags) ? e.tags : [],
      accessibility: Array.isArray(e.accessibility) ? e.accessibility : [],
    };
  });
}

function fmtMonthValue(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
function monthName(m) {
  return new Date(2000, m - 1, 1).toLocaleString('en-GB', { month: 'long' });
}
function startOfMonth(d) {
  const x = new Date(d);
  x.setDate(1); x.setHours(0,0,0,0);
  return x;
}
function toLocalDate(d) {
  const dd = new Date(d);
  // Format YYYY-MM-DD in Europe/London
  return dd.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }); // en-CA = ISO-like yyyy-mm-dd
}
function humanDate(isoDay) {
  const [y, m, d] = isoDay.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
}
function formatTimeRange(start, end) {
  const s = new Date(start), e = new Date(end);
  const sameDay = s.toDateString() === e.toDateString();
  const sTime = s.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/London' });
  const eTime = e.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/London' });
  if (sameDay) return `${sTime}–${eTime}`;
  const sDay = s.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  const eDay = e.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  return `${sDay} ${sTime} → ${eDay} ${eTime}`;
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[s]));
}
function cryptoRandomId() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2, 10);
}
