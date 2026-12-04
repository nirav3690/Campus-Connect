const demoKey = "sbg-dau-frontend-preview-v1";
const demoRoleKey = "sbg-dau-preview-role";
const bookingWindows = { "Closed club": 1, "Co-curricular": 14, "Open for all": 20 };
const eventCategories = ["Arts", "Culture", "Professional", "Sports", "Technology", "Workshop", "Other"];
const defaultDemoGroup = "muse-the-designing-club";
const statusOptions = ["Pending", "Approved", "Rejected", "Cancelled"];
let unsavedDemoState;
let temporaryRole;

function dayShift(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function initialDemoState() {
  const sampleDate = dayShift(campusToday(), 24);
  const common = { date: sampleDate, through: sampleDate, group: defaultDemoGroup, audience: "Open for all" };
  return {
    groups: campusGroups,
    venues: campusVenues.map((venue, index) => ({ ...venue, approval: index === 3 || index === 4 ? "Automatic" : "Manual" })),
    events: [...campusEvents,
      { ...common, id: "campus-zine-lab", name: "Campus Zine Lab", category: "Workshop", description: "A hands-on session on writing, illustrating and folding a small campus publication.", start: "14:00", end: "16:00", venues: ["seminar-hall"], status: "Approved" },
      { ...common, id: "design-showcase", name: "Student Design Showcase", category: "Arts", description: "A display of student-led design and illustration projects.", start: "17:00", end: "19:00", venues: ["auditorium"], status: "Pending" }],
    bookings: [
      { ...common, id: "preview-booking-approved", name: "Campus Zine Lab", start: "14:00", end: "16:00", venues: ["seminar-hall"], eventId: "campus-zine-lab", attendees: 35, mode: "daily", status: "Approved" },
      { ...common, id: "preview-booking-pending", name: "Student Design Showcase", start: "17:00", end: "19:00", venues: ["auditorium"], eventId: "design-showcase", attendees: 70, mode: "daily", status: "Pending" }
    ],
    members: [{ id: "preview-member", group: defaultDemoGroup, name: "Demo Convenor", role: "Convenor", email: "convenor@example.invalid", since: "2026-08-01", status: "Active" }],
    reports: [], exemptions: [], archived: [],
    settings: { constitution: "", linkedin: "", reportTemplate: "", awardsTemplate: "" }
  };
}

function demoState() {
  if (unsavedDemoState) return unsavedDemoState;
  try {
    const raw = localStorage.getItem(demoKey);
    if (raw) return JSON.parse(raw);
  } catch { /* The preview also runs with browser storage disabled. */ }
  return initialDemoState();
}

function saveDemo(data) {
  try {
    localStorage.setItem(demoKey, JSON.stringify(data));
    unsavedDemoState = undefined;
  } catch {
    unsavedDemoState = data;
  }
}

function demoRole() {
  if (temporaryRole !== undefined) return temporaryRole;
  try {
    const role = sessionStorage.getItem(demoRoleKey);
    return role === "admin" || role === "club" ? role : "";
  } catch { return ""; }
}

function setDemoRole(role) {
  temporaryRole = role;
  try { sessionStorage.setItem(demoRoleKey, role); } catch { /* Keep the role for this page load. */ }
}

function signInPreview(params) {
  if (params.get("view") === "recover" || params.get("view") === "register") {
    const recovery = params.get("view") === "recover";
    return campusPage(recovery ? "Account recovery" : "Club account registration", "Workspace access", recovery
      ? "To reset an existing account, use the official portal’s email verification flow."
      : "For an operational club or committee account, use the official portal.", `<div class="campus-card">
      <h2>Continue on the SBG portal</h2><p>Account creation and email verification require the university service.</p>${action("Open official portal", "https://sbg.dau.ac.in/login", true)}</div>`, action("Back to login", "#/login"));
  }
  const next = params.get("next");
  campusPage("Workspace access", "SBG portal", publicationSnapshot ? "Open shared publishing or explore the portal with sample data." : "Choose a role to explore the redesigned workspace with sample data.", `<div class="campus-grid">
    ${publicationEntry()}
    <article class="campus-card"><p class="campus-meta">Organisers</p><h2>Club preview</h2><p>Register events, request venues, manage members and file reports.</p><button type="button" class="campus-button primary" data-preview-role="club">Open club preview <span aria-hidden="true">→</span></button></article>
    <article class="campus-card"><p class="campus-meta">Administration</p><h2>Admin preview</h2><p>Review requests, manage spaces and track reporting across campus.</p><button type="button" class="campus-button primary" data-preview-role="admin">Open admin preview <span aria-hidden="true">→</span></button></article>
    <article class="campus-card"><p class="campus-meta">University service</p><h2>Official account</h2><p>Sign in with your university account on the official SBG portal.</p>${action("Open official login", "https://sbg.dau.ac.in/login")} <p><a href="#/login?view=recover">Account recovery</a> · <a href="#/login?view=register">Club account registration</a></p></article>
    </div><p class="campus-note">Preview changes are stored in this browser. Use fictional information when trying a form.</p>`);
  app.querySelectorAll("[data-preview-role]").forEach(button => button.addEventListener("click", () => {
    const role = button.dataset.previewRole;
    setDemoRole(role);
    const allowed = next && /^#\/[a-z0-9/-]+(?:\?[^\s]*)?$/.test(next) && !next.startsWith("#/login") && (role === "admin" || !next.startsWith("#/admin/"));
    location.hash = allowed ? next : "#/workspace";
  }));
}

function requirePreview(admin = false) {
  const role = demoRole();
  if (role && (!admin || role === "admin")) return true;
  const href = `#/login?${new URLSearchParams({ next: location.hash })}`;
  campusPage("Open a workspace preview", "SBG portal", admin ? "This page is part of the administrator workspace." : "Booking and organiser tools are available inside the workspace.", `<div class="campus-card"><h2>${admin ? "Admin preview" : "Club or admin preview"}</h2><p>Explore this workflow using sample data in your browser.</p>${action("Choose a preview role", href, true)}</div>`);
  return false;
}

function focusFeedback(element, message) {
  element.textContent = message;
  element.hidden = !message;
  if (message) element.focus();
}

function formError(form, message) {
  focusFeedback(form.querySelector("[data-form-error]"), message);
}

function feedback() {
  return `<p class="campus-feedback" data-form-error role="alert" tabindex="-1" hidden></p>`;
}

function submitButton(label) {
  return `<button class="campus-button primary" type="submit">${esc(label)} <span aria-hidden="true">→</span></button>`;
}

function badge(status) {
  return `<span class="campus-status status-${esc(slug(status))}">${esc(status)}</span>`;
}

function workspacePage() {
  if (!requirePreview()) return;
  const data = demoState();
  const admin = demoRole() === "admin";
  const scope = items => admin ? items : items.filter(item => item.group === defaultDemoGroup);
  const metrics = [
    [scope(data.bookings).filter(item => item.status === "Pending").length, "Pending bookings"],
    [scope(data.events).filter(item => item.status === "Pending").length, "Pending events"],
    [scope(data.bookings).filter(item => item.status === "Approved" && item.through >= campusToday()).length, "Upcoming bookings"]
  ];
  const areas = admin ? [
    ["Booking requests", "Review venue requests and resolve schedule conflicts.", "admin/requests"],
    ["Event registrations", "Review campus events before publishing them to the calendar.", "admin/event-requests"],
    ["Manage groups", "Maintain public club and committee profiles and their rosters.", "admin/clubs"],
    ["Manage venues", "Edit venue capacity and availability for bookings.", "admin/venues"],
    ["Report tracking", "Track outstanding reports, exemptions and submitted documents.", "admin/event-reports"],
    ["Archive", "Manage past event records.", "archives"],
    ["Portal settings", "Set links to governance documents and report templates.", "admin/settings"]
  ] : [
    ["Book a venue", "Check available spaces and submit a booking request.", "booking"],
    ["My bookings", "Track approvals and change pending requests.", "my-bookings"],
    ["Manage events", "Register your events for SBG approval.", "manage-events"],
    ["Event reports", "File post-event documentation and review your submissions.", "reports"],
    ["Members", "Maintain the active and past roster.", "members"],
    ["Group profile", "Update the public profile for your club or committee.", "committee"],
    ["Booking policy", "Check timelines and venue approval rules.", "policy"]
  ];
  areas.splice(2, 0, ["Master schedule", "See approved bookings and filter by venue.", "schedule"]);
  campusPage(admin ? "Admin workspace" : "Club workspace", "SBG portal · preview", admin ? "Review requests and coordinate the campus schedule." : `Organiser tools for ${groupNames(defaultDemoGroup, data)}.`, `
    <div class="campus-metrics">${metrics.map(([value, label]) => `<div><strong>${value}</strong><span>${label}</span></div>`).join("")}</div>
    <h2 class="campus-heading">Workspace tools</h2><div class="campus-grid">${areas.map(([label, description, routeName]) => `<article class="campus-card"><h3>${label}</h3><p>${description}</p>${action(`Open ${label.toLowerCase()}`, `#/${routeName}`)}</article>`).join("")}</div>`,
    action("View preview events", "#/events?view=preview") + `<button class="campus-button" type="button" id="leavePreview">Leave preview</button>`);
  document.getElementById("leavePreview").addEventListener("click", () => { setDemoRole(""); location.hash = "#/login"; });
}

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
  return { name: formData.get("name").trim(), date, through: formData.get("through") || date,
    start: formData.get("start"), end: formData.get("end"), audience: formData.get("audience"), venues: formData.getAll("venues") };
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

function bookingFormPage(params) {
  if (!requirePreview()) return;
  const data = demoState();
  const id = params.get("edit");
  const admin = demoRole() === "admin";
  const allowed = item => admin || item.group === defaultDemoGroup;
  const booking = data.bookings.find(item => item.id === id && allowed(item) && (item.status === "Pending" || admin));
  const listHref = admin ? "#/admin/requests" : "#/my-bookings";
  if (id && !booking) return campusPage("Booking unavailable", "Workspace · preview", "This booking is unavailable for editing.", action("Back to bookings", listHref));
  const selected = booking?.venues ?? (params.has("venue") ? [params.get("venue")] : []);
  const groupId = booking?.group ?? defaultDemoGroup;
  const options = data.events.filter(event => (admin || event.group === groupId) && (event.id === booking?.eventId || (event.through >= campusToday() && !["Cancelled", "Rejected"].includes(event.status))));
  campusPage(booking ? "Edit booking" : "Book a venue", "Workspace · preview", "Request one or more campus venues and check the schedule for conflicts.", `
    <div class="campus-split"><form class="campus-card campus-form" id="workspaceBooking"><label class="wide">Booking name<input name="name" maxlength="120" value="${esc(booking?.name)}" required></label>
    <label>Linked event <small>Optional</small><select name="eventId"><option value="">No linked event</option>${selectOptions(options.map(event => [event.id, event.name]), booking?.eventId)}</select></label>
    <label>Expected attendees<input name="attendees" type="number" min="1" max="100000" value="${esc(booking?.attendees)}" required></label>
    <label>Audience<select name="audience">${selectOptions(Object.keys(bookingWindows), booking?.audience)}</select></label>
    <label>Multi-day booking<select name="mode">${selectOptions([["daily", "Repeat the same hours daily"], ["continuous", "Continuous from start to end"]], booking?.mode)}</select></label>
    ${datesAndTimes(booking, admin ? "" : campusToday())}${venueChecks(data.venues.filter(venue => venue.active || selected.includes(venue.id)), selected)}
    <label class="wide">Permission document URL <small>Optional</small><input name="permission" type="url" value="${esc(booking?.permission)}" placeholder="https://"></label>
    <label class="wide">Purpose<textarea name="description" maxlength="1000" required>${esc(booking?.description || booking?.name)}</textarea></label>
    <div class="wide">${feedback()}${submitButton(booking ? "Save booking" : "Submit request")}</div></form>
    <aside class="campus-card"><h2>Planning your booking</h2><p>Select multiple venues if the event uses more than one space. A linked event and its venue request are reviewed separately.</p>${action("Booking policy", "#/policy")}</aside></div>`, action("Back to bookings", listHref));
  const form = document.getElementById("workspaceBooking");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const existing = latest.bookings.find(item => item.id === id && allowed(item));
    if (id && (!existing || (!admin && existing.status !== "Pending"))) return formError(form, "This booking changed. Reopen it from the booking list.");
    const fields = new FormData(form);
    const item = { ...existing, ...scheduledFields(fields), id: id || newDemoId("booking"), group: groupId,
      mode: fields.get("mode"), eventId: fields.get("eventId"), attendees: Number(fields.get("attendees")), description: fields.get("description").trim(), permission: safeWebUrl(fields.get("permission")) };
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

function newDemoId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function replaceRecord(records, item) {
  const index = records.findIndex(record => record.id === item.id);
  if (index === -1) records.push(item);
  else records[index] = item;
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
    const item = { ...existing, ...scheduledFields(fields), id: id || newDemoId("event"), category: fields.get("category"),
      group: admin ? fields.get("group") : defaultDemoGroup, description: fields.get("description").trim(), status: existing?.status || "Pending" };
    const error = scheduleError(item) || (!item.description ? "Enter a brief event description." : "");
    if (error) return formError(form, error);
    replaceRecord(latest.events, item);
    saveDemo(latest);
    location.hash = back;
  });
}

function requestListPage(kind, admin = false) {
  if (!requirePreview(admin)) return;
  const booking = kind === "bookings";
  const title = booking ? (admin ? "Booking requests" : "My bookings") : (admin ? "Event registrations" : "Manage events");
  const editBase = booking ? "#/booking" : admin ? "#/admin/event-edit" : "#/event-registration";
  const managesRecord = item => admin || item.group === defaultDemoGroup;
  const data = demoState();
  campusPage(title, "Workspace · preview", admin ? "Review requests and record an approval or rejection." : "Track your submissions and update pending requests.", `
    <form class="campus-filters" id="requestFilters"><label>Search <input name="query" type="search" placeholder="Request or group"></label>
    <label>Status<select name="status"><option value="">All statuses</option>${selectOptions(statusOptions)}</select></label>
    ${admin ? `<label>Venue<select name="venue"><option value="">All venues</option>${selectOptions(data.venues.map(venue => [venue.id, venue.name]))}</select></label>` : ""}
    <output aria-live="polite"></output></form><p id="requestMessage" class="campus-feedback" role="status" tabindex="-1" hidden></p><div class="campus-list" id="requestRows"></div>`,
    action("Workspace", "#/workspace") + action(booking ? "New booking" : "Register an event", editBase, true));
  const refresh = bindFilters("requestFilters", "requestRows", filters => {
    const latest = demoState();
    const query = filters.get("query").trim().toLowerCase();
    const status = filters.get("status");
    const venue = filters.get("venue");
    const records = latest[kind].filter(item => managesRecord(item) && (!status || item.status === status) &&
      (!venue || item.venues.includes(venue)) && `${item.name} ${groupNames(item.group, latest)}`.toLowerCase().includes(query))
      .sort((a, b) => b.date.localeCompare(a.date));
    return { results: records.length, markup: records.map(item => `<article class="campus-record"><div><p class="campus-meta">${esc(groupNames(item.group, latest))} · ${esc(dateSpan(item))}</p>
      <h2>${esc(item.name)}</h2><p>${esc(timeSpan(item))} · ${esc(venueNames(item.venues, latest))}</p>
      ${item.requestedVenues ? `<p>Originally requested ${esc(venueNames(item.requestedVenues, latest))}</p>` : ""}
      ${item.permission ? `<p><a href="${esc(item.permission)}">Permission document</a></p>` : ""}${item.reviewNote ? `<p class="campus-lines">${esc(item.reviewNote)}</p>` : ""}</div><div class="campus-record-actions">${badge(item.status)}
      ${(item.status === "Pending" || (admin && item.status === "Approved")) ? action("Edit", `${editBase}?edit=${encodeURIComponent(item.id)}`) : ""}
      ${booking && admin && item.status === "Pending" && item.venues.length > 1 ? `<fieldset class="campus-review-venues"><legend>Venues to approve</legend>${item.venues.map(venue => `<label><input type="checkbox" data-review-venue value="${esc(venue)}" checked>${esc(venueNames([venue], latest))}</label>`).join("")}</fieldset>` : ""}
      ${admin && item.status === "Pending" ? `<button class="campus-button primary" data-record="${esc(item.id)}" data-decision="Approved">Approve</button><button class="campus-button" data-record="${esc(item.id)}" data-decision="Rejected">Reject</button>` : ""}
      ${(item.status === "Pending" || (admin && item.status === "Approved")) ? `<button class="campus-button" data-record="${esc(item.id)}" data-decision="Cancelled">Cancel ${booking ? "booking" : "event"}</button>` : ""}</div></article>`).join("") || emptyState("No requests match your filters.") };
  });
  const message = document.getElementById("requestMessage");
  document.getElementById("requestRows").addEventListener("click", event => {
    const button = event.target.closest("[data-decision]");
    if (!button) return;
    const latest = demoState();
    const item = latest[kind].find(record => record.id === button.dataset.record && managesRecord(record));
    const decision = button.dataset.decision;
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

function reportPage(params, admin = false) {
  if (!requirePreview(admin)) return;
  const data = demoState();
  const past = data.events.filter(event => event.status === "Approved" && event.through < campusToday() && (admin || event.group === defaultDemoGroup));
  const id = params.get("event");
  const selected = past.find(event => event.id === id && !data.exemptions.includes(id));
  if (id && !selected) return campusPage("Report unavailable", "Workspace · preview", "Choose an eligible past event to open its report.", action("Back to reports", "#/reports"));
  if (selected && !admin) return reportForm(selected, data);
  const reportByEvent = new Map(data.reports.map(report => [report.eventId, report]));
  const state = event => data.exemptions.includes(event.id) ? "Exempt" : reportByEvent.has(event.id) ? "Submitted" : "Outstanding";
  campusPage(admin ? "Report tracking" : "Event reports", "Workspace · preview", "Review post-event records for completed events.", `
    <form class="campus-filters" id="reportFilters"><label>Search <input name="query" type="search" placeholder="Event or group"></label>
    <label>Status<select name="status"><option value="">All statuses</option>${selectOptions(["Outstanding", "Submitted", "Exempt"])}</select></label><output aria-live="polite"></output></form>
    <p id="reportMessage" class="campus-feedback" role="status" tabindex="-1" hidden></p><div class="campus-list" id="reportRows"></div>`, action("Workspace", "#/workspace") + (admin ? `<button class="campus-button primary" type="button" id="exportReports">Export reports</button>` : ""));
  const refresh = bindFilters("reportFilters", "reportRows", filters => {
    const query = filters.get("query").trim().toLowerCase();
    const rows = past.filter(event => (!filters.get("status") || state(event) === filters.get("status")) &&
      `${event.name} ${groupNames(event.group, data)}`.toLowerCase().includes(query));
    return { results: rows.length, markup: rows.map(event => {
      const report = reportByEvent.get(event.id);
      const status = state(event);
      return `<article class="campus-record"><div><p class="campus-meta">${esc(groupNames(event.group, data))} · ${esc(dateSpan(event))}</p><h2>${esc(event.name)}</h2>
        ${report ? `<p>${report.attendance} attendees · ${esc(report.level)}</p><p class="campus-lines">${esc(report.summary)}</p><p class="campus-document-links">${[[report.document, "Report"], [report.photos, "Photos"], [report.participants, "Participants"], [report.awards, "Awards"]].filter(([url]) => url).map(([url, label]) => `<a href="${esc(url)}">${label}</a>`).join("")}</p>` : ""}</div>
        <div class="campus-record-actions">${badge(status)}${!admin && status !== "Exempt" ? action(report ? "Edit report" : "Submit report", `#/reports?event=${encodeURIComponent(event.id)}`, true) : ""}
        ${admin && !report ? `<button type="button" class="campus-button" data-exemption="${esc(event.id)}">${status === "Exempt" ? "Restore requirement" : "Mark exempt"}</button>` : ""}</div></article>`;
    }).join("") || emptyState("No events match your filters.") };
  });
  if (!admin) return;
  document.getElementById("reportRows").addEventListener("click", event => {
    const button = event.target.closest("[data-exemption]");
    if (!button) return;
    const eventId = button.dataset.exemption;
    const latest = demoState();
    if (latest.reports.some(report => report.eventId === eventId)) return focusFeedback(document.getElementById("reportMessage"), "A report was already submitted for this event.");
    const exempt = latest.exemptions.includes(eventId);
    latest.exemptions = exempt ? latest.exemptions.filter(item => item !== eventId) : [...latest.exemptions, eventId];
    saveDemo(latest);
    data.exemptions = latest.exemptions;
    refresh();
    focusFeedback(document.getElementById("reportMessage"), exempt ? "Reporting requirement restored." : "Event marked exempt.");
  });
  document.getElementById("exportReports").addEventListener("click", () => {
    const latest = demoState();
    const rows = latest.reports.map(report => {
      const event = latest.events.find(item => item.id === report.eventId);
      return [event?.name, groupNames(event?.group, latest), event?.date, report.attendance, report.level, report.summary, report.document, report.photos, report.participants, report.awards];
    });
    downloadCsv("sbg-event-reports.csv", ["Event", "Group", "Date", "Attendance", "Level", "Summary", "Report", "Photos", "Participants", "Awards"], rows);
  });
}

function reportForm(event, data) {
  const report = data.reports.find(item => item.eventId === event.id);
  const urls = [["document", "Report document URL", true], ["photos", "Event photos folder URL", true], ["participants", "Participants sheet URL", false], ["awards", "Awards document URL", false]];
  campusPage(report ? "Edit event report" : "Submit event report", "Workspace · preview", event.name, `<form class="campus-card campus-form" id="eventReport">
    <label>Attendance<input type="number" name="attendance" min="0" max="1000000" required value="${esc(report?.attendance)}"></label>
    <label>Event level<select name="level">${selectOptions(["Institute", "Inter-college", "Regional", "National", "International"], report?.level)}</select></label>
    <label class="wide">Summary<textarea name="summary" maxlength="2000" required>${esc(report?.summary)}</textarea></label>
    ${urls.map(([name, label, required]) => `<label>${label}${required ? "" : " <small>Optional</small>"}<input name="${name}" type="url" placeholder="https://" value="${esc(report?.[name])}"${required ? " required" : ""}></label>`).join("")}
    <div class="wide">${feedback()}${submitButton("Save event report")}</div></form>`, action("Back to reports", "#/reports") +
    (data.settings.reportTemplate ? action("Report template", data.settings.reportTemplate) : "") + (data.settings.awardsTemplate ? action("Awards template", data.settings.awardsTemplate) : ""));
  const form = document.getElementById("eventReport");
  form.addEventListener("submit", submission => {
    submission.preventDefault();
    const fields = new FormData(form);
    const latest = demoState();
    if (latest.exemptions.includes(event.id) || !latest.events.some(item => item.id === event.id && item.group === defaultDemoGroup && item.status === "Approved" && item.through < campusToday())) return formError(form, "This event is no longer eligible for a report.");
    const item = { id: event.id, eventId: event.id, attendance: Number(fields.get("attendance")), level: fields.get("level"), summary: fields.get("summary").trim() };
    if (!item.summary) return formError(form, "Enter the event summary.");
    for (const [name, label] of urls) {
      const value = fields.get(name);
      item[name] = safeWebUrl(value);
      if (value && !item[name]) return formError(form, `${label} must begin with HTTP or HTTPS.`);
    }
    replaceRecord(latest.reports, item);
    saveDemo(latest);
    location.hash = "#/reports";
  });
}

function downloadCsv(filename, columns, rows) {
  const encodeCell = value => {
    const cell = String(value ?? "");
    const guarded = /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
    return `"${guarded.replaceAll('"', '""')}"`;
  };
  const file = new Blob([[columns, ...rows].map(row => row.map(encodeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function membersPage(params) {
  if (!requirePreview()) return;
  const data = demoState();
  const admin = demoRole() === "admin";
  const group = admin ? data.groups.find(item => item.id === params.get("group")) || data.groups[0] : data.groups.find(item => item.id === defaultDemoGroup);
  if (!group) return campusPage("Members", "Workspace · preview", "Choose a group to view its roster.", action("Workspace", "#/workspace"));
  const members = data.members.filter(item => item.group === group.id);
  const current = members.find(item => item.id === params.get("edit"));
  const rosterHref = `#/members?group=${encodeURIComponent(group.id)}`;
  const editing = params.has("new") || Boolean(current);
  const groupSelect = admin ? `<label class="campus-picker">Group <select id="rosterGroup">${selectOptions(data.groups.map(item => [item.id, item.name]), group.id)}</select></label>` : "";
  const memberRows = filtered => filtered.map(member => `<article class="campus-record"><div><p class="campus-meta">${esc(member.role)}</p><h3>${esc(member.name)}</h3><p>${esc(member.email)}${member.roll ? ` · ${esc(member.roll)}` : ""}</p>
    <p>Joined ${esc(shortDate(member.since))}${member.left ? ` · Left ${esc(shortDate(member.left))}` : ""}</p>${member.reason ? `<p>${esc(member.reason)}</p>` : ""}</div>
    <div class="campus-record-actions">${action("Edit member", `${rosterHref}&edit=${encodeURIComponent(member.id)}`)}${member.status === "Active" ? `<button class="campus-button" data-resign="${esc(member.id)}" type="button">Mark resigned</button>` : ""}
    <button class="campus-button" data-remove-member="${esc(member.id)}" type="button">Remove member</button></div></article>`).join("") || emptyState("No members in this roster.");
  const memberForm = `<form class="campus-card campus-form" id="memberForm"><label>Full name<input name="name" maxlength="100" required value="${esc(current?.name)}"></label>
    <label>Designation<input name="role" maxlength="80" required value="${esc(current?.role)}"></label><label>Email<input type="email" name="email" required value="${esc(current?.email)}"></label>
    <label>Roll number <small>Optional</small><input name="roll" maxlength="40" value="${esc(current?.roll)}"></label><label>Tenure start<input name="since" type="date" min="1900-01-01" max="2099-12-31" required value="${esc(current?.since || campusToday())}"></label>
    <label>Phone <small>Optional</small><input name="phone" type="tel" maxlength="32" value="${esc(current?.phone)}"></label>
    <div class="wide">${feedback()}${submitButton("Save member")}</div></form>`;
  campusPage(editing ? (current ? "Edit member" : "Add member") : "Members", "Workspace · preview", group.name, editing ? memberForm : `${groupSelect}
    <div class="campus-list" id="memberRows"><h2 class="campus-heading">Active members</h2>${memberRows(members.filter(item => item.status === "Active"))}
    <h2 class="campus-heading campus-spaced">Past members</h2>${memberRows(members.filter(item => item.status !== "Active"))}</div>`,
    editing ? action("Back to members", rosterHref) : action("Workspace", "#/workspace") + action("Add member", `${rosterHref}&new=1`, true) + (admin ? `<button class="campus-button" type="button" id="exportMembers">Export roster</button>` : ""));
  document.getElementById("rosterGroup")?.addEventListener("change", event => { location.hash = `#/members?group=${encodeURIComponent(event.target.value)}`; });
  document.getElementById("exportMembers")?.addEventListener("click", () => downloadCsv("sbg-group-roster.csv", ["Name", "Designation", "Email", "Roll number", "Phone", "Joined", "Status"], members.map(item => [item.name, item.role, item.email, item.roll, item.phone, item.since, item.status])));
  document.getElementById("memberRows")?.addEventListener("click", event => {
    const button = event.target.closest("[data-resign], [data-remove-member]");
    if (!button) return;
    const latest = demoState();
    const item = latest.members.find(member => member.id === (button.dataset.resign || button.dataset.removeMember) && member.group === group.id);
    if (!item) return;
    if (button.dataset.resign) {
      const reason = window.prompt(`Record why ${item.name} left (optional).`);
      if (reason === null) return;
      Object.assign(item, { status: "Resigned", left: campusToday(), reason: reason.trim().slice(0, 300) });
    } else {
      if (!window.confirm(`Remove “${item.name}” from this preview roster?`)) return;
      latest.members = latest.members.filter(member => member.id !== item.id);
    }
    saveDemo(latest);
    membersPage(params);
  });
  const form = document.getElementById("memberForm");
  form?.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const fields = new FormData(form);
    const existing = latest.members.find(item => item.id === current?.id && item.group === group.id);
    if (current && !existing) return formError(form, "This member was removed from the roster.");
    const item = { ...existing, id: existing?.id || newDemoId("member"), group: group.id, status: existing?.status || "Active",
      name: fields.get("name").trim(), email: fields.get("email").trim(), role: fields.get("role").trim(), since: fields.get("since"), roll: fields.get("roll").trim(), phone: fields.get("phone").trim() };
    if (!item.name || !item.role) return formError(form, "Enter the member’s name and designation.");
    if (latest.members.some(member => member.id !== item.id && member.group === group.id && member.email.toLowerCase() === item.email.toLowerCase())) return formError(form, "That email is already in this roster.");
    replaceRecord(latest.members, item);
    saveDemo(latest);
    location.hash = rosterHref;
  });
}

function entityAdminPage(kind, params) {
  if (!requirePreview()) return;
  const admin = kind !== "profile";
  if (admin && !requirePreview(true)) return;
  const venues = kind === "venues";
  const key = venues ? "venues" : "groups";
  const data = demoState();
  const entries = data[key];
  const id = admin ? params.get("edit") : defaultDemoGroup;
  const current = entries.find(entry => entry.id === id);
  const entity = venues ? "venue" : "group";
  const base = `#/admin/${venues ? "venues" : "clubs"}`;
  if (!admin || params.has("new") || current) {
    if (!admin && !current) return campusPage("Group unavailable", "Workspace · preview", "This group profile is unavailable.", action("Workspace", "#/workspace"));
    return entityForm({ admin, venues, key, current, entity, base });
  }
  campusPage(venues ? "Manage venues" : "Manage groups", "Workspace · preview", venues ? "Maintain venue details and booking availability." : "Maintain the groups in the public directory.", `
    <form class="campus-filters" id="entityFilters"><label>Search <input name="query" type="search" placeholder="Name or category"></label><output aria-live="polite"></output></form>
    <p class="campus-feedback" role="status" tabindex="-1" id="entityMessage" hidden></p><div class="campus-list" id="entityRows"></div>`, action("Workspace", "#/workspace") + action(`Add ${entity}`, `${base}?new=1`, true));
  const refresh = bindFilters("entityFilters", "entityRows", fields => {
    const query = fields.get("query").trim().toLowerCase();
    const matches = demoState()[key].filter(entry => `${entry.name} ${entry.category}`.toLowerCase().includes(query));
    const rows = matches.map(entry => `<article class="campus-record"><div><p class="campus-meta">${esc(venues ? entry.category : `${entry.type} · ${entry.category}`)}</p><h2>${esc(entry.name)}</h2>
      <p>${venues ? `${entry.capacity || "Unspecified"} capacity · ${esc(entry.location)}` : esc(entry.description)}</p></div><div class="campus-record-actions">
      ${venues ? badge(entry.active ? "Active" : "Inactive") : action("Roster", `#/members?group=${encodeURIComponent(entry.id)}`)}
      ${action(`Edit ${entity}`, `${base}?edit=${encodeURIComponent(entry.id)}`)}${venues ? `<button class="campus-button" data-entity="${esc(entry.id)}" data-operation="toggle" type="button">${entry.active ? "Deactivate" : "Activate"}</button>` : ""}
      <button class="campus-button" data-entity="${esc(entry.id)}" data-operation="remove" type="button">Remove ${entity}</button></div></article>`).join("");
    return { results: matches.length, markup: rows || emptyState(`No ${entity}s match your search.`) };
  });
  const message = document.getElementById("entityMessage");
  document.getElementById("entityRows").addEventListener("click", event => {
    const button = event.target.closest("[data-entity]");
    if (!button) return;
    const latest = demoState();
    const item = latest[key].find(entry => entry.id === button.dataset.entity);
    if (!item) return;
    const toggle = button.dataset.operation === "toggle";
    if (toggle) item.active = !item.active;
    else {
      const scheduled = [...latest.events, ...latest.bookings];
      const hasReferences = venues ? scheduled.some(record => record.venues.includes(item.id)) :
        item.id === defaultDemoGroup || scheduled.some(record => record.group === item.id) || latest.members.some(member => member.group === item.id);
      if (hasReferences) return focusFeedback(message, `This ${entity} is linked to existing records.${venues ? " You can deactivate it instead." : ""}`);
      if (!window.confirm(`Remove “${item.name}” from this preview?`)) return;
      latest[key] = latest[key].filter(entry => entry.id !== item.id);
    }
    saveDemo(latest);
    refresh();
    focusFeedback(message, `${item.name} · ${toggle ? (item.active ? "Active" : "Inactive") : "Removed"}`);
  });
}

function entityForm({ admin, venues, key, current, entity, base }) {
  const back = admin ? base : "#/workspace";
  const textInput = (name, label, type = "text", required = true) => `<label>${label}<input name="${name}" type="${type}" maxlength="150" value="${esc(current?.[name])}"${required ? " required" : ""}></label>`;
  campusPage(admin ? `${current ? "Edit" : "Add"} ${entity}` : "Group profile", "Workspace · preview", current?.name || `Create a ${entity} for the campus directory.`, `
    <form class="campus-card campus-form" id="entityForm">${admin ? textInput("name", "Name") + textInput("category", "Category") : ""}
    ${venues ? `<label>Capacity<input name="capacity" type="number" min="0" max="100000" value="${esc(current?.capacity)}" required></label>
      ${textInput("location", "Location")}<label>Approval<select name="approval">${selectOptions(["Manual", "Automatic"], current?.approval)}</select></label>
      <label>Availability<select name="active">${selectOptions([["yes", "Active"], ["no", "Inactive"]], current?.active === false ? "no" : "yes")}</select></label>` : `
      ${admin ? `<label>Group type<select name="type">${selectOptions(["Club", "Committee"], current?.type)}</select></label>` : ""}
      ${textInput("email", "Public contact email", "email", false)}${groupLinks.map(([key, label]) => textInput(key, `${label} URL`, "url", false)).join("")}
      <label class="wide">Description<textarea name="description" maxlength="1500" required>${esc(current?.description)}</textarea></label>
      <label class="wide">Activities <small>Optional</small><textarea name="activities" maxlength="1000">${esc(current?.activities)}</textarea></label>`}
    <div class="wide">${feedback()}${submitButton(`Save ${entity}`)}</div></form>`, action(admin ? `Back to ${entity}s` : "Workspace", back));
  const form = document.getElementById("entityForm");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const existing = latest[key].find(entry => entry.id === current?.id);
    if (current && !existing) return formError(form, `This ${entity} has been removed.`);
    const fields = new FormData(form);
    const name = admin ? fields.get("name").trim() : existing.name;
    const category = admin ? fields.get("category").trim() : existing.category;
    if (!name || !category) return formError(form, "Enter a name and category.");
    if (latest[key].some(entry => entry.id !== existing?.id && entry.name.toLowerCase() === name.toLowerCase())) return formError(form, `A ${entity} with this name already exists.`);
    const item = { ...existing, id: existing?.id || newDemoId(entity), name, category };
    if (venues) {
      Object.assign(item, { capacity: Number(fields.get("capacity")), location: fields.get("location").trim(), active: fields.get("active") === "yes", approval: fields.get("approval") });
      if (!item.location) return formError(form, "Enter a venue location.");
    } else {
      Object.assign(item, { type: admin ? fields.get("type") : existing.type, email: fields.get("email").trim(), description: fields.get("description").trim(), activities: fields.get("activities").trim() });
      if (existing && existing.type !== item.type) item.previousType = existing.type;
      if (!item.description) return formError(form, "Enter a description for the group.");
      for (const [key, label] of groupLinks) {
        const value = fields.get(key);
        item[key] = safeWebUrl(value);
        if (value && !item[key]) return formError(form, `${label} URL must begin with HTTP or HTTPS.`);
      }
    }
    replaceRecord(latest[key], item);
    saveDemo(latest);
    location.hash = back;
  });
}

function workspaceArchivePage() {
  if (!requirePreview()) return;
  const data = demoState();
  const admin = demoRole() === "admin";
  const past = data.events.filter(event => event.through < campusToday() && event.status === "Approved" && (admin || event.group === defaultDemoGroup));
  campusPage("Event records", "Workspace · preview", "Browse and manage completed events.", `<form class="campus-filters" id="archiveFilters">
    <label>Year <select name="year"><option value="">All years</option>${selectOptions([...new Set(past.map(event => event.date.slice(0, 4)))].sort().reverse())}</select></label>
    <label>Status <select name="status"><option value="">All records</option>${selectOptions(["Archived", "Completed"])}</select></label><output aria-live="polite"></output></form>
    <div class="campus-list" id="workspaceArchives"></div>`, action("Workspace", "#/workspace") + action("Archive preview", "#/archive?view=preview"));
  const refresh = bindFilters("archiveFilters", "workspaceArchives", fields => {
    const archived = demoState().archived;
    const matches = past.filter(event => (!fields.get("year") || event.date.startsWith(`${fields.get("year")}-`)) && (!fields.get("status") || (archived.includes(event.id) ? "Archived" : "Completed") === fields.get("status")));
    return { results: matches.length, markup: matches.map(event => `<article class="campus-record"><div><p class="campus-meta">${esc(dateSpan(event))} · ${esc(groupNames(event.group, data))}</p><h2>${esc(event.name)}</h2></div>
      <div class="campus-record-actions">${badge(archived.includes(event.id) ? "Archived" : "Completed")}${admin ? `<button class="campus-button" type="button" data-archive-event="${esc(event.id)}">${archived.includes(event.id) ? "Restore event" : "Archive event"}</button>` : ""}</div></article>`).join("") || emptyState("No completed events match these filters.") };
  });
  if (!admin) return;
  document.getElementById("workspaceArchives").addEventListener("click", event => {
    const button = event.target.closest("[data-archive-event]");
    if (!button) return;
    const latest = demoState();
    const id = button.dataset.archiveEvent;
    latest.archived = latest.archived.includes(id) ? latest.archived.filter(value => value !== id) : [...latest.archived, id];
    saveDemo(latest);
    refresh();
    app.querySelector(`#workspaceArchives [data-archive-event="${CSS.escape(id)}"]`)?.focus();
  });
}

function workspaceSettingsPage() {
  if (!requirePreview(true)) return;
  const { settings } = demoState();
  const fields = [["constitution", "SBG constitution URL"], ["linkedin", "SBG LinkedIn URL"], ["reportTemplate", "Report template URL"], ["awardsTemplate", "Awards template URL"]];
  campusPage("Portal settings", "Workspace · preview", "Manage links shown on the About and event report pages.", `<form class="campus-card campus-form" id="workspaceSettings">
    ${fields.map(([name, label]) => `<label>${label}<input type="url" name="${name}" value="${esc(settings[name])}" placeholder="https://"></label>`).join("")}
    <div class="wide">${feedback()}<p class="campus-feedback" id="settingsStatus" role="status" hidden tabindex="-1"></p>${submitButton("Save settings")}</div></form>`, action("Workspace", "#/workspace"));
  const form = document.getElementById("workspaceSettings");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const values = new FormData(form);
    const next = {};
    for (const [name, label] of fields) {
      const value = values.get(name);
      next[name] = safeWebUrl(value);
      if (value && !next[name]) return formError(form, `${label} must begin with HTTP or HTTPS.`);
    }
    latest.settings = next;
    saveDemo(latest);
    formError(form, "");
    focusFeedback(document.getElementById("settingsStatus"), "Settings saved in this preview.");
  });
}
