function publicEvents(data = demoState()) {
  return data.events.filter(event => event.status === "Approved" && event.audience !== "Closed club").sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

function eventHost(event, data) {
  if (!event.group) return institutionName;
  const groups = event.venues ? data.groups : liveGroups(data);
  return groups.find(group => group.id === event.group)?.name || councilName;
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

function campusCalendarPage(requestedMonth, internal = false, preview = false, shared) {
  const data = shared || demoState();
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
  campusPage(internal ? "Master schedule" : preview ? "Calendar preview" : "Campus calendar", shared ? "Shared workspace" : internal || preview ? "Workspace · preview" : "Campus programme",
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
      <p class="campus-note">For event availability and reservations, check with SBG through the <a href="https://sbg.dau.ac.in/">official portal</a>.</p>`, action("Booking guidelines", "#/policy") + (location.protocol === "file:" ? "" : action("Bookable venues", "#/venues?view=shared")) + action("Try the booking preview", "#/venues?view=preview"));
  }
  const data = demoState();
  campusPage("Venue preview", "Workspace · preview", "Choose a sample venue to try the booking form.", `<div class="campus-grid">${data.venues.filter(venue => venue.active).map(venue => `<article class="campus-card">
    <p class="campus-meta">${esc(venue.category)}${venue.capacity ? ` · ${venue.capacity} capacity` : ""}</p><h2>${esc(venue.name)}</h2><p>${esc(venue.location)}</p>
    ${action("Request this venue", `#/booking?view=preview&venue=${encodeURIComponent(venue.id)}`)}</article>`).join("") || emptyState("No bookable venues are listed.")}</div>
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
