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

