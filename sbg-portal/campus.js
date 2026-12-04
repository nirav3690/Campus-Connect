const universityDirectory = "https://www.daiict.ac.in/dean-students";
const campusTimezone = "Asia/Kolkata";

// Preserve the destinations already emitted by the landing page.
const clubAliases = {
  "computing-technology": "programming-club", "acm-student-chapter": "programming-club",
  "performance-culture": "music-club", "visual-arts-stories": "photography-and-movie-making-club",
  "photography-club": "photography-and-movie-making-club", "engineering-making": "electronics-hobby-club",
  "robotics-club": "electronics-hobby-club", "theatre-performance": "dau-theatres-group", "drama-club": "dau-theatres-group"
};

const groupLinks = [["website", "Website"], ["instagram", "Instagram"], ["linkedin", "LinkedIn"], ["youtube", "YouTube"]];

const campusVenues = [
  ["Auditorium", "Performance", 300], ["Seminar Hall", "Indoor", 80], ["Amphitheatre", "Outdoor", 450],
  ["Student Activity Room", "Indoor", 40], ["Open Lawn", "Outdoor", 800]
].map(([name, category, capacity]) => ({ id: slug(name), name, category, capacity, location: "DAU campus", active: true }));

const campusEvents = [
  ["Design Thinking Workshop", "Workshop", "2026-09-24", "15:00", "17:00", "Seminar Hall", "Muse — The Designing Club", "Try observation, prototyping and testing in a hands-on design session."],
  ["Campus Open Mic", "Culture", "2026-09-29", "18:00", "20:00", "Amphitheatre", "Music Club", "Students share live music, poetry and spoken word."],
  ["Inter-College Hackathon", "Technology", "2026-10-03", "09:00", "18:00", "Auditorium", "Google Developer Group", "Team up to prototype a solution to a campus problem."],
  ["Photography Walk", "Arts", "2026-10-11", "16:00", "18:00", "Open Lawn", "Photography and Movie Making Club", "Practise composition and natural light on a campus photo walk."]
].map(([name, category, date, start, end, venue, group, description]) => ({
  id: slug(name), name, category, date, through: date, start, end, venues: [slug(venue)], group: slug(group), description,
  audience: "Open for all", status: "Approved"
}));

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function shortDate(date, options = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function campusToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: campusTimezone }).format(new Date());
}

function programmeEnded(event, today, clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: campusTimezone }).format(new Date())) {
  return event.through < today || (event.through === today && Boolean(event.end) && event.end < clock);
}

function dateSpan(item) {
  return item.date === item.through ? shortDate(item.date) : `${shortDate(item.date)} – ${shortDate(item.through)}`;
}

function timeSpan(item) {
  return `${item.start}–${item.end} IST`;
}

function groupNames(id, data = demoState()) {
  return data.groups.find(group => group.id === id)?.name ?? "SBG";
}

function venueNames(ids, data = demoState()) {
  return ids.map(id => data.venues.find(venue => venue.id === id)?.name ?? "Former venue").join(", ");
}

function action(label, href, primary = false) {
  return `<a class="campus-button${primary ? " primary" : ""}" href="${esc(href)}">${esc(label)} <span aria-hidden="true">→</span></a>`;
}

function selectOptions(values, selected) {
  return values.map(option => {
    const [value, label] = Array.isArray(option) ? option : [option, option];
    return `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;
  }).join("");
}

function emptyState(message) {
  return `<p class="campus-empty">${esc(message)}</p>`;
}

function campusPhoto(id, withCredit = true) {
  const photo = campusPhotos[id];
  if (!photo?.src || !photo.alt) return "";
  const source = safeWebUrl(photo.source);
  return `<figure class="campus-photo"><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy" decoding="async"${photo.position ? ` style="object-position:${esc(photo.position)}"` : ""}>
    ${withCredit && (source || photo.credit) ? `<figcaption>${source ? `<a href="${esc(source)}">${esc(photo.credit || "Photo source")}</a>` : esc(photo.credit)}</figcaption>` : ""}</figure>`;
}

function photoCard(id) {
  return campusPhotos[id]?.src && campusPhotos[id]?.alt ? " has-photo" : "";
}

function campusPage(title, kicker, intro, markup, actions = "") {
  document.title = `${title} | SBG DAU`;
  layout(`<div class="campus-ui"><section class="campus-hero"><div class="campus-width">
    <p class="section-kicker">${esc(kicker)}</p><h1>${esc(title)}</h1><p class="campus-intro">${esc(intro)}</p>
    ${actions ? `<div class="campus-actions">${actions}</div>` : ""}
  </div></section><section class="campus-body campus-width">${markup}</section></div>`);
}

function bindFilters(formId, rowsId, render) {
  const form = document.getElementById(formId);
  const rows = document.getElementById(rowsId);
  const refresh = () => {
    const { results, markup } = render(new FormData(form));
    rows.innerHTML = markup;
    form.querySelector("output").textContent = `${results} ${results === 1 ? "result" : "results"}`;
  };
  form.addEventListener("input", refresh);
  form.addEventListener("submit", event => event.preventDefault());
  refresh();
  return refresh;
}

function directoryPage(type) {
  const title = type ? `${type}s` : "Clubs & committees";
  const data = demoState();
  const groups = liveGroups(data).filter(group => !type || group.type === type);
  const categories = [...new Set(groups.map(group => group.category))].sort();
  campusPage(title, "Student directory", "Find a community, meet the people who run it and get in touch.", `
    <div class="campus-actions directory-nav" aria-label="Directory views">
      ${action("All groups", "#/clubs-committees")}${action("Clubs", "#/clubs")}${action("Committees", "#/committees")}
    </div>
    <form class="campus-filters" id="directoryFilters"><label>Search <input type="search" name="query" placeholder="Name or interest"></label>
      <label>Category <select name="category"><option value="">All categories</option>${selectOptions(categories)}</select></label>
      <output aria-live="polite"></output></form><div class="campus-grid" id="directoryRows"></div>
    <p class="campus-note">Student group details from the <a href="${universityDirectory}">university directory</a>.</p>`);
  bindFilters("directoryFilters", "directoryRows", filters => {
    const query = filters.get("query").trim().toLowerCase();
    const category = filters.get("category");
    const matches = groups.filter(group => (!category || group.category === category) &&
      `${group.name} ${group.category} ${group.description}`.toLowerCase().includes(query));
    return { results: matches.length, markup: matches.map(group => `<a class="campus-card campus-directory-card${photoCard(group.id)}" href="#/${group.type === "Club" ? "clubs" : "committees"}/${esc(group.id)}">
      ${campusPhoto(group.id, false)}<div class="campus-card-content"><span class="campus-meta">${esc(group.type)} · ${esc(group.category)}</span><h2>${esc(group.name)}</h2><p>${esc(group.description)}</p><span class="campus-card-arrow" aria-hidden="true">↗</span></div></a>`).join("") || emptyState("No groups match your filters.") };
  });
}

function groupPage(type, id) {
  if (id === "sports-committee") type = "Committee";
  const data = demoState();
  const group = liveGroups(data).find(item => item.id === (clubAliases[id] || id) && (item.type === type || item.previousType === type));
  const back = action(type === "Club" ? "All clubs" : "All committees", type === "Club" ? "#/clubs" : "#/committees");
  if (!group) return campusPage("Group unavailable", "Student directory", "This profile could not be found.", back);
  const programme = programmeOrder(liveProgramme().filter(event => event.group === group.id), campusToday());
  const [convenor, deputy] = publicationSnapshot ? [group.convenor, group.deputy] : campusLeadership[group.id] || [];
  const links = publicationSnapshot ? group : { ...studentFestivalLinks[group.id], ...Object.fromEntries(groupLinks.filter(([key]) => safeWebUrl(group[key])).map(([key]) => [key, group[key]])) };
  campusPage(group.name, `${group.type} · ${group.category}`, group.description, `${campusPhoto(group.id)}<div class="campus-split">
    <div><h2 class="campus-heading">Events</h2>${programme.length ? eventRows(programme, data) : `<div class="campus-card"><p>Contact the group to ask about its meetings and upcoming activities.</p>${action("Browse campus events", "#/events")}</div>`}</div>
    <aside class="campus-card"><h2>Get in touch</h2>${group.email ? `<p><a href="mailto:${esc(group.email)}">${esc(group.email)}</a></p>` : ""}
    ${convenor || deputy ? `<dl class="campus-facts">${convenor ? `<div><dt>Convenor</dt><dd>${esc(convenor)}</dd></div>` : ""}${deputy ? `<div><dt>Deputy convenor</dt><dd>${esc(deputy)}</dd></div>` : ""}</dl>` : ""}
    ${group.activities ? `<h3>Activities</h3><p class="campus-lines">${esc(group.activities)}</p>` : ""}
    <p class="campus-document-links">${groupLinks.map(([key, label]) => safeWebUrl(links[key]) ? `<a href="${esc(safeWebUrl(links[key]))}">${label}</a>` : "").join("")}</p></aside></div>`, back);
}

function aboutCampusPage() {
  const leads = [
    ["Convenor", "Yash Judal", "convener_student_government"], ["Deputy Convenor", "Dev Sanghani", "dy_convener_student_government"],
    ["Treasurer", "Madhav Bhatt", "treasurer_student_government"], ["Secretary", "Siddh Shah", "secretary_student_government"]
  ];
  const { settings } = demoState();
  campusPage("About SBG", "Student Body Government", "The elected student government represents students, supports campus groups and coordinates student activities at DAU.", `
    ${campusPhoto("sbg-core-team")}
    <h2 class="campus-heading">Core team</h2><div class="campus-grid campus-team">${leads.map(([role, name, email]) => `<article class="campus-card">
      <p class="campus-meta">${role}</p><h3>${name}</h3><a href="mailto:${email}@dau.ac.in">Email the ${role.toLowerCase()}</a></article>`).join("")}</div>
    <section class="campus-spaced"><h2 class="campus-heading">How SBG works</h2><div class="campus-grid">
      <article class="campus-card"><h3>Student representation</h3><p>Committees bring student concerns about academics, hostels, the cafeteria and other parts of campus life to the university.</p>${action("Meet the committees", "#/committees")}</article>
      <article class="campus-card"><h3>Clubs and campus life</h3><p>DAU’s Dean (Students) directory lists 22 clubs and eight committees. They organise everything from club workshops to Synapse and Concours.</p>${action("Explore the clubs", "#/clubs")}</article>
      <article class="campus-card"><h3>Student elections</h3><p>The independent student Election Commission runs SBG elections and reports to the Dean (Students).</p>${action("Election Commission", electionCommission)}</article>
    </div></section><section class="campus-split campus-spaced"><article class="campus-card"><h2>Student resources</h2><ul class="campus-resource-links">
      <li><a href="${esc(studentHandbook)}">Student Handbook 2026–27 (PDF)</a></li><li><a href="${esc(universityCalendar)}">Academic calendar</a></li>
      <li><a href="${esc(settings.constitution || sbgGovernance)}">${settings.constitution ? "SBG constitution" : "SBG structure and responsibilities (PDF)"}</a></li></ul></article>
    <article class="campus-card"><h2>Contact SBG</h2><p><a href="mailto:sbg@dau.ac.in">sbg@dau.ac.in</a></p>
      <p><a href="${esc(settings.linkedin || sbgLinkedIn)}">SBG on LinkedIn</a></p><p><a href="${esc(universityDirectory)}">Dean (Students) directory</a></p></article></section>`, action("Explore the directory", "#/clubs-committees", true));
}

function publicEvents(data = demoState()) {
  return data.events.filter(event => event.status === "Approved" && event.audience !== "Closed club").sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

function eventHost(event, data) {
  if (!event.group) return "Dhirubhai Ambani University";
  const groups = event.venues ? data.groups : liveGroups(data);
  return groups.find(group => group.id === event.group)?.name || "SBG";
}

function programmeOrder(events, today) {
  const byStart = (a, b) => a.date.localeCompare(b.date) || (a.start || "").localeCompare(b.start || "") || a.name.localeCompare(b.name);
  const upcoming = events.filter(event => !programmeEnded(event, today)).sort(byStart);
  const past = events.filter(event => programmeEnded(event, today)).sort((a, b) => byStart(b, a));
  return [...upcoming, ...past];
}

function eventRows(items, data = demoState(), empty = "No events to show.") {
  return items.length ? `<div class="campus-list">${items.map(event => `<a class="campus-row" href="#/events/${esc(event.id)}">
    <span class="campus-meta">${esc(dateSpan(event))}</span><span><strong>${esc(event.name)}</strong><small>${esc(eventHost(event, data))} · ${esc(event.category)}</small></span><span aria-hidden="true">↗</span></a>`).join("")}</div>` : emptyState(empty);
}

function campusEventsPage(params) {
  const preview = params.get("view") === "preview";
  const data = demoState();
  const today = campusToday();
  const schedule = programmeOrder(preview ? publicEvents(data).filter(event => !data.archived.includes(event.id)) : liveProgramme(), today);
  const categories = [...new Set(schedule.map(event => event.category))].sort();
  const features = featuredProgramme(schedule, today);
  const upcomingDefault = !preview && Boolean(publicationSnapshot);
  campusPage(preview ? "Events preview" : "Events", preview ? "Workspace · preview" : "Campus programme",
    preview ? "See the sample programme and public events approved in this browser." : "Find student-led festivals and workshops, plus selected events announced by DAU.", `
    ${preview || !features.length ? "" : `<section class="campus-festivals"><h2 class="campus-heading">${publicationSnapshot ? "Featured events" : "Student festivals"}</h2><div class="campus-grid">
      ${features.map(event => `<a class="campus-card campus-feature-card${photoCard(event.id)}" href="#/events/${esc(event.id)}">${campusPhoto(event.id, false)}
        <div class="campus-card-content"><span class="campus-meta">${esc(event.category)} · ${esc(dateSpan(event))}</span><h3>${esc(event.name)}</h3><p>${esc(event.description)}</p><span class="campus-card-arrow" aria-hidden="true">↗</span></div></a>`).join("")}
      </div>${today <= "2027-02-26" ? `<p class="campus-note">DAU’s academic calendar marks 26 February 2027 as a non-instructional day for Synapse. <a href="${esc(universityCalendar)}">View the academic calendar</a>.</p>` : ""}</section>`}
    ${preview ? "" : `<h2 class="campus-heading" id="programmeHeading">${upcomingDefault ? "Upcoming events" : "Campus programme"}</h2>`}
    <form class="campus-filters" id="eventFilters"><label>Search <input type="search" name="query" placeholder="Event or organiser"></label>
      <label>Category <select name="category"><option value="">All categories</option>${selectOptions(categories)}</select></label>
      <label>When <select name="when"><option value="">All dates</option><option value="upcoming"${upcomingDefault ? " selected" : ""}>Upcoming</option><option value="past">Past</option></select></label>
      <output aria-live="polite"></output></form><div id="eventRows"></div>
      ${preview ? `<p class="campus-note">Preview changes are visible in this browser.</p>` : `<p class="campus-note">${publicationSnapshot ? "This programme refreshes as SBG publishes updates." : "Event details include the university or organiser announcement."} See also the <a href="${esc(universityEvents)}">DAU events page</a>.</p>`}`,
    action("Campus calendar", `#/calendar${preview ? "?view=preview" : ""}`, true) + action(preview ? "Published events" : "Event archive", preview ? "#/events" : "#/archive"));
  bindFilters("eventFilters", "eventRows", filters => {
    const query = filters.get("query").trim().toLowerCase();
    const category = filters.get("category");
    const when = filters.get("when");
    const heading = document.getElementById("programmeHeading");
    if (heading) heading.textContent = when === "upcoming" ? "Upcoming events" : when === "past" ? "Past events" : "Campus programme";
    const matches = schedule.filter(event => (!category || event.category === category) &&
      (!when || (when === "upcoming" ? !programmeEnded(event, today) : programmeEnded(event, today))) &&
      `${event.name} ${eventHost(event, data)} ${event.description}`.toLowerCase().includes(query));
    return { results: matches.length, markup: eventRows(matches, data, "No events match your filters.") };
  });
}

function campusEventPage(id) {
  const data = demoState();
  const published = liveProgramme().find(item => item.id === id);
  const event = published || publicEvents(data).find(item => item.id === (id === "design-thinking" ? "design-thinking-workshop" : id));
  if (!event) return campusPage("Event unavailable", "Campus programme", "This event could not be found on the public programme.", action("All events", "#/events"));
  const group = (published ? liveGroups(data) : data.groups).find(item => item.id === event.group);
  const time = published ? event.start ? `${event.start}${event.end ? `–${event.end}` : ""} IST` : event.time : timeSpan(event);
  const venue = published ? event.venue : venueNames(event.venues, data) || "To be announced";
  const query = published ? "" : "?view=preview";
  campusPage(event.name, published ? event.category : `${event.category} · preview`, event.description, `${campusPhoto(event.id)}<div class="campus-split"><article class="campus-card">
    <h2>Event details</h2><dl class="campus-facts"><div><dt>Date</dt><dd>${esc(dateSpan(event))}</dd></div>${time ? `<div><dt>Time</dt><dd>${esc(time)}</dd></div>` : ""}
    <div><dt>Venue</dt><dd>${esc(venue)}</dd></div>${event.audience ? `<div><dt>Audience</dt><dd>${esc(event.audience)}</dd></div>` : ""}</dl>
    ${published && (event.source || event.programme) ? `<div class="campus-actions campus-detail-actions">${event.source ? action("Event announcement", event.source, true) : ""}${event.programme ? action("Event programme", event.programme) : ""}</div>` : ""}</article>
    <aside class="campus-card"><h2>${published && !group ? "Announced by" : "Organised by"}</h2><p>${esc(eventHost(event, data))}</p>
    ${group ? action("Group profile", `#/${group.type === "Club" ? "clubs" : "committees"}/${group.id}`) : ""}</aside></div>`, action(published ? "All events" : "Preview events", `#/events${query}`) + action("View month", `#/calendar/${event.date.slice(0, 7)}${query}`));
}

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function campusCalendarPage(requestedMonth, internal = false, preview = false) {
  const data = demoState();
  const today = campusToday();
  const key = /^20\d\d-(0[1-9]|1[0-2])$/.test(requestedMonth || "") ? requestedMonth : today.slice(0, 7);
  const [year, month] = key.split("-").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const routeBase = internal ? "#/schedule" : "#/calendar";
  const view = preview ? "?view=preview" : "";
  const previous = monthKey(new Date(Date.UTC(year, month - 2, 1)));
  const next = monthKey(new Date(Date.UTC(year, month, 1)));
  const visible = internal ? data.bookings.filter(booking => booking.status === "Approved") : preview ? publicEvents(data) : liveProgramme();
  const filterType = internal || preview ? "venue" : "category";
  const choices = filterType === "venue" ? data.venues.filter(venue => internal || venue.active).map(venue => [venue.id, venue.name]) : [...new Set(visible.map(item => item.category))].sort();
  campusPage(internal ? "Master schedule" : preview ? "Calendar preview" : "Campus calendar", internal || preview ? "Workspace · preview" : "Campus programme",
    internal ? "See approved venue bookings across campus." : preview ? "Browse the sample programme by date and venue." : "Browse published campus events by month and category.", `
    <div class="campus-calendar-bar"><h2 class="campus-heading">${shortDate(`${key}-01`, { month: "long", year: "numeric" })}</h2>
    <nav aria-label="Calendar months">${action("Previous month", `${routeBase}/${previous}${view}`)}${key !== today.slice(0, 7) ? action("This month", `${routeBase}${view}`) : ""}${action("Next month", `${routeBase}/${next}${view}`)}</nav></div>
    <form class="campus-filters" id="calendarFilters"><label>${filterType === "venue" ? "Venue" : "Category"}<select name="filter"><option value="">${filterType === "venue" ? "All venues" : "All categories"}</option>${selectOptions(choices)}</select></label><output aria-live="polite"></output></form>
    <div id="calendarRows"></div>`, action(internal ? "Workspace" : "All events", internal ? "#/workspace" : `#/events${view}`));
  bindFilters("calendarFilters", "calendarRows", filters => {
    const filter = filters.get("filter");
    const items = visible.filter(item => item.date <= `${key}-${days}` && item.through >= `${key}-01` &&
      (!filter || (filterType === "venue" ? item.venues.includes(filter) : item.category === filter))).sort((a, b) => a.date.localeCompare(b.date) || (a.start || "").localeCompare(b.start || ""));
    const cells = Array.from({ length: days }, (_, index) => {
      const date = `${key}-${String(index + 1).padStart(2, "0")}`;
      const daily = items.filter(item => item.date <= date && date <= item.through);
      return `<div class="campus-day${date === today ? " current-day" : ""}"><time datetime="${date}"${date === today ? ' aria-current="date"' : ""}>${index + 1}</time>${daily.map(item => internal
        ? `<span title="${esc(venueNames(item.venues, data))}">${esc(item.name)} <small>${esc(timeSpan(item))}</small></span>`
        : `<a href="#/events/${esc(item.id)}">${esc(item.name)}</a>`).join("")}</div>`;
    });
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => `<div class="campus-weekday">${day}</div>`).join("");
    const grid = `<div class="campus-calendar-grid">${weekdays}${'<div class="campus-day filler" aria-hidden="true"></div>'.repeat(offset)}${cells.join("")}</div>`;
    const agenda = internal ? items.map(item => `<div class="campus-row"><span class="campus-meta">${esc(dateSpan(item))}</span><span><strong>${esc(item.name)}</strong><small>${esc(timeSpan(item))} · ${esc(venueNames(item.venues, data))}</small></span></div>`).join("") : eventRows(items, data);
    return { results: items.length, markup: items.length ? `${grid}<div class="calendar-agenda">${agenda}</div>` : `${grid}${emptyState("No events match this month and filter.")}` };
  });
}

function campusVenuesPage(params) {
  if (params.get("view") !== "preview") {
    return campusPage("Venues", "Campus spaces", "Explore spaces used for performances, sports and talks at DAU.", `<div class="campus-grid">${campusSpaces.map(space => `<article class="campus-card${photoCard(space.id)}">
      ${campusPhoto(space.id)}<div class="campus-card-content"><p class="campus-meta">${esc(space.category)}</p><h2>${esc(space.name)}</h2><p>${esc(space.description)}</p>${action("Campus reference", space.source)}</div></article>`).join("")}</div>
      <p class="campus-note">For event availability and reservations, check with SBG through the <a href="https://sbg.dau.ac.in/">official portal</a>.</p>`, action("Booking guidelines", "#/policy") + action("Try the booking preview", "#/venues?view=preview"));
  }
  const data = demoState();
  campusPage("Venue preview", "Workspace · preview", "Choose a sample venue to try the booking form.", `<div class="campus-grid">${data.venues.filter(venue => venue.active).map(venue => `<article class="campus-card">
    <p class="campus-meta">${esc(venue.category)}${venue.capacity ? ` · ${venue.capacity} capacity` : ""}</p><h2>${esc(venue.name)}</h2><p>${esc(venue.location)}</p>
    ${action("Request this venue", `#/booking?venue=${encodeURIComponent(venue.id)}`)}</article>`).join("") || emptyState("No bookable venues are listed.")}</div>
    <p class="campus-note">Sample venues and capacities for the frontend preview.</p>`, action("Campus spaces", "#/venues") + action("Booking policy", "#/policy"));
}

function campusArchivePage(year, preview = false) {
  const data = demoState();
  const today = campusToday();
  const past = (preview ? publicEvents(data) : liveProgramme()).filter(event => event.through < today).sort((a, b) => b.date.localeCompare(a.date));
  const years = [...new Set(past.map(event => event.date.slice(0, 4)))];
  const entries = year ? past.filter(event => event.date.startsWith(`${year}-`)) : [];
  const view = preview ? "?view=preview" : "";
  const rows = years.map(value => {
    const count = past.filter(event => event.date.startsWith(`${value}-`)).length;
    return `<a class="campus-row" href="#/archive/${value}${view}"><span class="campus-meta">${count} ${count === 1 ? "event" : "events"}</span><strong>${value}</strong><span aria-hidden="true">↗</span></a>`;
  }).join("");
  campusPage(year ? `Archive ${year}` : preview ? "Archive preview" : "Archive", preview ? "Workspace · preview" : "Campus record",
    preview ? "Browse past sample events from this browser." : "Explore past festivals, competitions and campus events documented by DAU and student organisers.", year
      ? eventRows(entries, data, "No events are listed for this year.") : `<div class="campus-list">${rows || emptyState("No archived events are listed.")}</div>`,
    year ? action("All years", `#/archive${view}`) : action("Campus programme", `#/events${view}`));
}

function safeWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}
