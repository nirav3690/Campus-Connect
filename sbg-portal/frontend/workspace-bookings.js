function bookingPolicyPage() {
  campusPage("Booking policy", "Campus spaces", "Check the notice period and approval process before requesting a venue.", `
    <div class="campus-grid">${Object.entries(bookingWindows).map(([audience, days]) => `<article class="campus-card"><p class="campus-meta">${audience}</p>
      <h2>${days} ${days === 1 ? "day" : "days"}</h2><p>Minimum advance notice shown in the SBG booking policy.</p></article>`).join("")}</div>
    <div class="campus-grid campus-spaced"><article class="campus-card"><h2>Venue approvals</h2><p>Category A slots can be confirmed automatically when the venue is free and the booking meets the policy. Category B requests go to the SBG Deputy Convenor.</p></article>
    <article class="campus-card"><h2>Parallel events</h2><p>Major events from groups in the same scheduling category cannot overlap under the official policy. Closed club activities are treated separately.</p></article>
    <article class="campus-card"><h2>Using this preview</h2><p>The form checks notice, capacity and approved venue conflicts using sample records. The official portal handles category rules and waiver requests.</p></article></div>`, action("Find a venue", "#/venues") + action("Request a booking", "#/booking", true));
}

function datesAndTimes(item, earliest = "") {
  const date = esc(item?.date || "");
  const through = esc(item?.through || "");
  return `<label>Start date<input name="date" type="date" min="${earliest || "1900-01-01"}" max="2099-12-31" value="${date}" required></label>
    <label>End date <small>Optional for one day</small><input name="through" type="date" min="${earliest || "1900-01-01"}" max="2099-12-31" value="${through}"></label>
    <label>Start time (IST)<input name="start" type="time" value="${esc(item?.start)}" required></label>
    <label>End time (IST)<input name="end" type="time" value="${esc(item?.end)}" required></label>`;
}

function venueChecks(venues, selected) {
  return `<fieldset class="campus-fieldset wide"><legend>Venues</legend>${venues.map(venue => `<label>
    <input type="checkbox" name="venues" value="${esc(venue.id)}"${selected.includes(venue.id) ? " checked" : ""}>
    <span>${esc(venue.name)}<small>${venue.capacity ? `${venue.capacity} capacity` : "Capacity to be confirmed"}${venue.active ? "" : " · Unavailable"}</small></span></label>`).join("") || "No active venues are available."}</fieldset>`;
}

function scheduledFields(formData) {
  const date = formData.get("date");
  return {
    name: formData.get("name").trim(),
    date,
    through: formData.get("through") || date,
    start: formData.get("start"),
    end: formData.get("end"),
    audience: formData.get("audience"),
    venues: formData.getAll("venues")
  };
}

function scheduleError(item, mode = "daily") {
  if (!item.name) return "Enter a name.";
  if (!item.venues.length) return "Select at least one venue.";
  if (item.through < item.date) return "The end date must be on or after the start date.";
  if ((mode === "daily" || item.date === item.through) && item.end <= item.start) return "The end time must be after the start time.";
  return "";
}

function overlaps(a, b) {
  const firstDate = a.date > b.date ? a.date : b.date;
  const lastDate = a.through < b.through ? a.through : b.through;
  if (firstDate > lastDate) return false;
  const boundary = (item, date) => [item.mode !== "continuous" || date === item.date ? item.start : "00:00",
    item.mode !== "continuous" || date === item.through ? item.end : "24:00"];
  const dayOverlaps = date => {
    const [aStart, aEnd] = boundary(a, date);
    const [bStart, bEnd] = boundary(b, date);
    return aStart < bEnd && bStart < aEnd;
  };
  return dayOverlaps(firstDate) || (lastDate > firstDate && dayOverlaps(lastDate)) ||
    (dayShift(firstDate, 1) < lastDate && dayOverlaps(dayShift(firstDate, 1)));
}

function bookingConflict(item, data) {
  return data.bookings.find(booking => booking.id !== item.id && booking.status === "Approved" &&
    booking.venues.some(venue => item.venues.includes(venue)) && overlaps(booking, item));
}

function bookingAvailability(item, data) {
  const venues = item.venues.map(id => data.venues.find(venue => venue.id === id));
  if (venues.some(venue => !venue?.active)) return "One or more selected venues are unavailable.";
  if (venues.every(venue => venue.capacity > 0) && item.attendees > venues.reduce((sum, venue) => sum + venue.capacity, 0)) {
    return "Expected attendance exceeds the combined capacity of the selected venues.";
  }
  const conflict = bookingConflict(item, data);
  return conflict ? `That time overlaps the approved booking “${conflict.name}”. Choose a different time or venue.` : "";
}

function bookingFormPage(params, shared) {
  if (!shared && !requirePreview()) return;
  const data = shared || demoState();
  const id = params.get("edit");
  const admin = shared ? shared.admin : demoRole() === "admin";
  const allowed = item => shared || admin || item.group === defaultDemoGroup;
  const booking = data.bookings.find(item => item.id === id && allowed(item) && (item.status === "Pending" || admin));
  const listHref = admin ? "#/admin/requests" : "#/my-bookings";
  if (id && !booking) return campusPage("Booking unavailable", workspaceLabel(shared), "This booking is unavailable for editing.", action("Back to bookings", listHref));
  const selected = booking?.venues ?? (params.has("venue") ? [params.get("venue")] : []);
  const groupId = booking?.group ?? shared?.managed[0]?.id ?? defaultDemoGroup;
  const eventOptions = group => data.events.filter(event => ((!shared && admin) || event.group === group) && (event.id === booking?.eventId || (event.through >= campusToday() && !["Cancelled", "Rejected"].includes(event.status))));
  campusPage(booking ? "Edit booking" : "Book a venue", workspaceLabel(shared), "Request one or more campus venues and check the schedule for conflicts.", `
    <div class="campus-split"><form class="campus-card campus-form" id="workspaceBooking"><label class="wide">Booking name<input name="name" maxlength="120" value="${esc(booking?.name)}" required></label>
    ${shared ? `<label>Organising group<select name="groupId"${booking ? " disabled" : ""} required>${selectOptions(data.managed.map(g => [g.id, g.name]), groupId)}</select></label>` : ""}
    <label>Linked event <small>Optional</small><select name="eventId"><option value="">No linked event</option>${selectOptions(eventOptions(groupId).map(event => [event.id, event.name]), booking?.eventId)}</select></label>
    <label>Expected attendees<input name="attendees" type="number" min="1" max="100000" value="${esc(booking?.attendees)}" required></label>
    <label>Audience<select name="audience">${selectOptions(Object.keys(bookingWindows), booking?.audience)}</select></label>
    <label>Multi-day booking<select name="mode">${selectOptions([["daily", "Repeat the same hours daily"], ["continuous", "Continuous from start to end"]], booking?.mode)}</select></label>
    ${datesAndTimes(booking, admin ? "" : campusToday())}${venueChecks(data.venues.filter(venue => venue.active || selected.includes(venue.id)), selected)}
    <label class="wide">Permission document URL <small>Optional</small><input name="permission" type="url" value="${esc(booking?.permission)}" placeholder="https://"></label>
    <label class="wide">Purpose<textarea name="description" maxlength="1000" required>${esc(booking?.description || booking?.name)}</textarea></label>
    <div class="wide">${feedback()}${submitButton(booking ? "Save booking" : "Submit request")}</div></form>
    <aside class="campus-card"><h2>Planning your booking</h2><p>Select multiple venues if the event uses more than one space. A linked event and its venue request are reviewed separately.</p>${action("Booking policy", "#/policy")}</aside></div>`, action("Back to bookings", listHref));
  const form = document.getElementById("workspaceBooking");
  if (shared) form.elements.groupId.onchange = () => {
    form.elements.eventId.innerHTML = '<option value="">No linked event</option>' +
      selectOptions(eventOptions(form.elements.groupId.value).map(e => [e.id, e.name]));
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (shared) {
      const fields = new FormData(form);
      const { start, end, ...schedule } = scheduledFields(fields);
      return saveSharedForm(form, "bookings", booking, {
        ...schedule, startTime: start, endTime: end, groupId: form.elements.groupId.value,
        mode: fields.get("mode"), eventId: fields.get("eventId"), attendees: Number(fields.get("attendees")),
        permissionUrl: fields.get("permission"), description: fields.get("description")
      }, listHref);
    }
    const latest = demoState();
    const existing = latest.bookings.find(item => item.id === id && allowed(item));
    if (id && (!existing || (!admin && existing.status !== "Pending"))) return formError(form, "This booking changed. Reopen it from the booking list.");
    const fields = new FormData(form);
    const item = {
      ...existing,
      ...scheduledFields(fields),
      id: id || newDemoId("booking"),
      group: groupId,
      mode: fields.get("mode"),
      eventId: fields.get("eventId"),
      attendees: Number(fields.get("attendees")),
      description: fields.get("description").trim(),
      permission: safeWebUrl(fields.get("permission"))
    };
    const error = scheduleError(item, item.mode) || (!item.description ? "Enter the purpose of the booking." : "") ||
      (fields.get("permission") && !item.permission ? "Enter an HTTP or HTTPS permission link." : "") || (!admin && item.date < dayShift(campusToday(), bookingWindows[item.audience])
        ? `Select a start date at least ${bookingWindows[item.audience]} day${bookingWindows[item.audience] === 1 ? "" : "s"} from today for this audience.` : "") || bookingAvailability(item, latest);
    if (error) return formError(form, error);
    item.status = existing?.status || (item.venues.every(value => latest.venues.find(venue => venue.id === value)?.approval === "Automatic") ? "Approved" : "Pending");
    replaceRecord(latest.bookings, item);
    saveDemo(latest);
    location.hash = listHref;
  });
}

function eventFormPage(params, admin = false) {
  if (!requirePreview(admin)) return;
  const data = demoState();
  const id = params.get("edit");
  const allowed = item => admin || item.group === defaultDemoGroup;
  const current = data.events.find(item => item.id === id && allowed(item) && (admin || item.status === "Pending"));
  const back = admin ? "#/admin/event-requests" : "#/manage-events";
  if (id && !current) return campusPage("Event unavailable", "Workspace · preview", "Only editable registrations can be opened here.", action("Back to events", back));
  campusPage(current ? "Edit event" : "Register an event", "Workspace · preview", "Submit the programme details for review. Venue requests can be linked from the booking form.", `
    <form class="campus-card campus-form" id="workspaceEvent"><label class="wide">Event name<input name="name" maxlength="120" required value="${esc(current?.name)}"></label>
    <label>Category<select name="category">${selectOptions(eventCategories, current?.category)}</select></label>
    <label>Audience<select name="audience">${selectOptions(Object.keys(bookingWindows), current?.audience)}</select></label>
    ${admin ? `<label class="wide">Organising group<select name="group" required>${selectOptions(data.groups.map(group => [group.id, group.name]), current?.group || defaultDemoGroup)}</select></label>` : ""}
    ${datesAndTimes(current, admin ? "" : campusToday())}${venueChecks(data.venues.filter(venue => venue.active || current?.venues.includes(venue.id)), current?.venues || [])}
    <label class="wide">Description<textarea name="description" maxlength="1000" required>${esc(current?.description)}</textarea></label><div class="wide">${feedback()}${submitButton(current ? "Save event" : "Submit registration")}</div></form>`, action("Back to events", back));
  const form = document.getElementById("workspaceEvent");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const existing = latest.events.find(item => item.id === id && allowed(item));
    if (id && (!existing || (!admin && existing.status !== "Pending"))) return formError(form, "This event changed. Reopen it from the event list.");
    const fields = new FormData(form);
    const item = {
      ...existing,
      ...scheduledFields(fields),
      id: id || newDemoId("event"),
      category: fields.get("category"),
      group: admin ? fields.get("group") : defaultDemoGroup,
      description: fields.get("description").trim(),
      status: existing?.status || "Pending"
    };
    const error = scheduleError(item) || (!item.description ? "Enter a brief event description." : "");
    if (error) return formError(form, error);
    replaceRecord(latest.events, item);
    saveDemo(latest);
    location.hash = back;
  });
}

function requestListPage(kind, admin = false, shared) {
  if (!shared && !requirePreview(admin)) return;
  const booking = kind === "bookings";
  const title = booking ? (admin ? "Booking requests" : "My bookings") : (admin ? "Event registrations" : "Manage events");
  const editBase = booking ? "#/booking" : admin ? "#/admin/event-edit" : "#/event-registration";
  const managesRecord = item => shared || admin || item.group === defaultDemoGroup;
  const data = shared || demoState();
  campusPage(title, workspaceLabel(shared), admin ? "Review requests and record an approval or rejection." : "Track your submissions and update pending requests.", `
    <form class="campus-filters" id="requestFilters"><label>Search <input name="query" type="search" placeholder="Request or group"></label>
    <label>Status<select name="status"><option value="">All statuses</option>${selectOptions(statusOptions)}</select></label>
    ${shared ? '<label>Month<input type="month" name="month"></label>' : ""}
    ${admin || shared ? `<label>Venue<select name="venue"><option value="">All venues</option>${selectOptions(data.venues.map(venue => [venue.id, venue.name]))}</select></label>` : ""}
    <output aria-live="polite"></output></form><p id="requestMessage" class="campus-feedback" role="status" tabindex="-1" hidden></p><div class="campus-list" id="requestRows"></div>`,
    action("Workspace", "#/workspace") + action(booking ? "New booking" : "Register an event", editBase, true));
  const refresh = bindFilters("requestFilters", "requestRows", filters => {
    const latest = shared || demoState();
    const query = filters.get("query").trim().toLowerCase();
    const status = filters.get("status");
    const venue = filters.get("venue");
    const month = filters.get("month");
    const records = latest[kind].filter(item => managesRecord(item) && (!status || item.status === status) &&
      (!month || (item.date.slice(0,7) <= month && item.through.slice(0,7) >= month)) &&
      (!venue || item.venues.includes(venue)) && `${item.name} ${groupNames(item.group, latest)}`.toLowerCase().includes(query))
      .sort((a, b) => b.date.localeCompare(a.date));
    return {
      results: records.length,
      markup: records.map(item => `<article class="campus-record"><div><p class="campus-meta">${esc(groupNames(item.group, latest))} · ${esc(dateSpan(item))}</p>
      <h2>${esc(item.name)}</h2>${shared ? `<p>${esc(item.description)} · ${item.attendees} attendees · ${esc(item.audience)} · ${esc(item.mode)}</p>` : ""}<p>${esc(timeSpan(item))} · ${esc(venueNames(item.venues, latest))}</p>
      ${item.requestedVenues ? `<p>Originally requested ${esc(venueNames(item.requestedVenues, latest))}</p>` : ""}
      ${item.permission ? `<p><a href="${esc(item.permission)}">Permission document</a></p>` : ""}${item.reviewNote ? `<p class="campus-lines">${esc(item.reviewNote)}</p>` : ""}</div><div class="campus-record-actions">${badge(item.status)}
      ${(item.status === "Pending" || (admin && item.status === "Approved")) ? action("Edit", `${editBase}?edit=${encodeURIComponent(item.id)}`) : ""}
      ${booking && admin && item.status === "Pending" && item.venues.length > 1 ? `<fieldset class="campus-review-venues"><legend>Venues to approve</legend>${item.venues.map(venue => `<label><input type="checkbox" data-review-venue value="${esc(venue)}" checked>${esc(venueNames([venue], latest))}</label>`).join("")}</fieldset>` : ""}
      ${admin && item.status === "Pending" ? `<button class="campus-button primary" data-record="${esc(item.id)}" data-decision="Approved">Approve</button><button class="campus-button" data-record="${esc(item.id)}" data-decision="Rejected">Reject</button>` : ""}
      ${(item.status === "Pending" || ((admin || shared) && item.status === "Approved")) ? `<button class="campus-button" data-record="${esc(item.id)}" data-decision="Cancelled">Cancel ${booking ? "booking" : "event"}</button>` : ""}</div></article>`).join("") || emptyState("No requests match your filters.")
    };
  });
  const message = document.getElementById("requestMessage");
  document.getElementById("requestRows").addEventListener("click", event => {
    const button = event.target.closest("[data-decision]");
    if (!button) return;
    const latest = shared || demoState();
    const item = latest[kind].find(record => record.id === button.dataset.record && managesRecord(record));
    const decision = button.dataset.decision;
    if (shared) {
      const review = {action: decision, version: item.version};
      if (decision === "Approved") {
        const choices = [...button.closest(".campus-record").querySelectorAll("[data-review-venue]")];
        if (choices.length) review.approvedVenues = choices.filter(c => c.checked).map(c => c.value);
      }
      if (decision === "Rejected") {
        review.note = prompt("Reason for rejection (optional)");
        if (review.note === null) return;
      }
      if (decision === "Cancelled" && !confirm("Cancel this booking?")) return;
      return sharedDecision(button, "bookings/" + item.id + "/review", "POST", review, message);
    }
    const allowed = item && (item.status === "Pending" || (admin && item.status === "Approved" && decision === "Cancelled")) && (admin || decision === "Cancelled");
    if (!allowed) return focusFeedback(message, "That request is no longer available for this action.");
    if (booking && decision === "Approved") {
      const venueChoices = [...button.closest(".campus-record").querySelectorAll("[data-review-venue]")];
      const approvedVenues = venueChoices.length ? venueChoices.filter(choice => choice.checked).map(choice => choice.value).filter(venue => item.venues.includes(venue)) : item.venues;
      if (!approvedVenues.length) return focusFeedback(message, "Select at least one venue to approve.");
      const conflict = bookingAvailability({ ...item, venues: approvedVenues }, latest);
      if (conflict) return focusFeedback(message, conflict);
      if (approvedVenues.length < item.venues.length) {
        item.requestedVenues = item.venues;
        item.venues = approvedVenues;
        item.reviewNote = "Approved for the selected venues.";
      }
    }
    if (decision === "Rejected") {
      const note = window.prompt("Reason for rejection (optional)");
      if (note === null) return;
      item.reviewNote = note.trim().slice(0, 500);
    }
    if (decision === "Cancelled" && !window.confirm(`Cancel “${item.name}”?`)) return;
    item.status = decision;
    saveDemo(latest);
    refresh();
    focusFeedback(message, `${item.name} · ${decision}`);
  });
}
