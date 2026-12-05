// Live data lives only for the current route. Preview records never enter API requests.
let sharedNavigation = 0;
const workspaceLabel = data => data?.live ? "Shared workspace" : "Workspace · preview";
const sharedGet = path => publicationRequest("/api/" + path);

function routeShared(page, detail, params) {
  const ticket = ++sharedNavigation;
  if (params.get("view") === "shared") setDemoRole("");
  if (location.protocol === "file:" || params.get("view") === "preview" || demoRole()) return false;
  const key = page === "admin" ? page + "/" + detail : page;
  const views = {
    shared: sharedDashboard, workspace: sharedDashboard,
    about: aboutCampusPage, "about-sbg": aboutCampusPage,
    notifications: data => notificationPage(data, detail, params),
    schedule: data => campusCalendarPage(detail, true, false, data),
    booking: data => bookingFormPage(params, data),
    book: data => bookingFormPage(params, data),
    "my-bookings": data => requestListPage("bookings", false, data),
    "admin/requests": data => requestListPage("bookings", true, data),
    "admin/venues": data => entityAdminPage("venues", params, data),
    reports: data => reportPage(params, data.admin, data),
    "event-reports": data => reportPage(params, data.admin, data),
    "admin/event-reports": data => reportPage(params, true, data),
    archives: workspaceArchivePage,
    "admin/settings": workspaceSettingsPage
  };
  if (key === "venues" && params.get("view") === "shared") views.venues = sharedVenues;
  if (!Object.hasOwn(views, key)) return false;
  const current = () => ticket === sharedNavigation;
  campusPage("Campus Connect", "Shared workspace", "Loading…", "");
  loadShared(key, detail).then(data => {
    if (current()) views[key](data);
  }).catch(error => {
    if (!current()) return;
    if (key.startsWith("about")) return aboutCampusPage({ settings: {} });
    campusPage(error.status === 401 ? "Sign in to continue" : "Workspace unavailable", "Campus Connect",
      error.message, "", action("Workspace access", "#/login") + action("Organiser sign-in", "#/publishing"));
  });
  return true;
}

async function loadShared(key, detail) {
  const data = { live: true };
  if (key !== "venues" && !key.startsWith("about")) {
    data.me = await sharedGet("auth/me");
    data.admin = data.me.role === "admin";
    if (key.startsWith("admin/") && !data.admin) throw new Error("Administrator access required.");
    data.groups = (publicationSnapshot || await sharedGet("publication")).groups;
  }
  if (key === "notifications" && detail === "edit") {
    data.notifications = (await sharedGet("notifications?includeExpired=true")).notifications;
  }
  const booking = ["schedule", "my-bookings", "admin/requests", "booking", "book"].includes(key);
  const report = key.endsWith("reports");
  if (booking || key.endsWith("venues")) {
    data.venues = (await sharedGet("venues")).venues.map(v => ({ ...v, approval: v.approvalMode }));
  }
  if (booking) {
    const scope = key === "schedule" ? "schedule" : data.admin && key !== "my-bookings" ? "queue" : "mine";
    const params = new URLSearchParams({scope});
    if (scope === "schedule") params.set("month", detail || campusToday().slice(0, 7));
    data.bookings = (await sharedGet("bookings?" + params)).bookings.map(b => ({
      ...b, group: b.groupId, start: b.startTime, end: b.endTime, permission: b.permissionUrl,
      requestedVenues: b.requestedVenues?.some(id => !b.venues.includes(id)) ? b.requestedVenues : null
    }));
  }
  if (["archives", "book", "booking"].includes(key)) {
    const workspace = await sharedGet("publishing/workspace");
    data.events = workspace.events;
    data.managed = workspace.groups.filter(g => g.isActive);
    data.archived = data.events.filter(e => e.archived).map(e => e.id);
  }
  if (report || key.startsWith("about") || key === "admin/settings") {
    const s = await sharedGet("settings");
    data.settings = { version: s.version, constitution: s.constitutionUrl, linkedin: s.linkedinUrl,
      reportTemplate: s.reportTemplateUrl, awardsTemplate: s.awardsTemplateUrl };
  }
  if (report) {
    const result = await sharedGet("reports");
    data.events = result.events;
    data.exemptions = result.exemptions.map(r => r.eventId);
    data.reports = result.reports.map(r => ({
      ...r, document: r.documentUrl, photos: r.photosUrl, participants: r.participantsUrl, awards: r.awardsUrl
    }));
  }
  return data;
}

function sharedDashboard({ me, admin }) {
  const links = [["Campus notices", "notifications"], ["Members only", "notifications/members"],
    ["Master schedule", "schedule"], ["Bookable venues", "venues?view=shared"]];
  if (me.role !== "student") links.push(["Shared rosters", "members"], ["Publish events and profiles", "publishing"], ["Book a venue", "booking"],
    admin ? ["Booking requests", "admin/requests"] : ["My bookings", "my-bookings"],
    ["Event reports", "reports"], ["Event records", "archives"]);
  if (admin) links.push(["Manage venues", "admin/venues"], ["Portal settings", "admin/settings"]);
  campusPage("Shared workspace", "Campus Connect", "Signed in as " + (me.email || me.id),
    `<div class="campus-grid">${links.map(([label, href]) => action(label, "#/" + href)).join("")}</div>`,
    '<button class="campus-button" id="sharedSignOut">Sign out</button>');
  document.getElementById("sharedSignOut").onclick = async () => {
    try {
      await publicationRequest("/api/auth/sign-out", "POST", {});
      if (typeof authSessionCache !== "undefined") authSessionCache = null;
      location.hash = "#/login";
    } catch (error) { alert(error.message); }
  };
}

function sharedVenues(data) {
  const cards = data.venues.filter(v => v.active).map(v => `<article class="campus-card">
    <p class="campus-meta">${esc(v.category)} · ${v.capacity} capacity</p><h2>${esc(v.name)}</h2>
    <p>${esc(v.location)} · ${esc(v.approval)} approval</p>
    ${action("Request this venue", "#/booking?venue=" + encodeURIComponent(v.id))}</article>`);
  campusPage("Bookable venues", "Campus spaces", "Check the master schedule before requesting a venue.",
    `<div class="campus-grid">${cards.join("") || emptyState("No active venues.")}</div>`, action("Master schedule", "#/schedule"));
}

async function saveSharedForm(form, kind, item, values, back, method) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await publicationRequest("/api/" + kind + (item ? "/" + encodeURIComponent(item.id) : ""),
      method || (item ? "PATCH" : "POST"), { version: item?.version, ...values });
    if (form.isConnected) location.hash = back;
  } catch (error) { formError(form, error.message); }
  finally { button.disabled = false; }
}

async function sharedDecision(button, path, method, body, message) {
  button.disabled = true;
  try {
    await publicationRequest("/api/" + path, method, body);
    if (button.isConnected) route();
  } catch (error) {
    button.disabled = false;
    focusFeedback(message, error.message);
  }
}
