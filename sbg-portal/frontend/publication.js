let publicationSnapshot;
let publicationLoading;
let publicationRefreshQueued = false;

async function publicationRequest(path, method = "GET", data) {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    ...(data !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {})
  });
  const type = response.headers.get("content-type") || "";
  const result = type.includes("application/json") ? await response.json() : null;
  if (!response.ok || !result) {
    const error = new Error(result?.error || "The publishing service is unavailable. Open the site through the local SBG server.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function refreshPublication() {
  if (publicationLoading) {
    publicationRefreshQueued = true;
    return publicationLoading;
  }
  publicationLoading = (async () => {
    do {
      publicationRefreshQueued = false;
      const snapshot = await publicationRequest("/api/publication");
      if (!Number.isInteger(snapshot.revision) || !Array.isArray(snapshot.events) || !Array.isArray(snapshot.groups)) throw new Error("Invalid publishing data.");
      if (snapshot.revision !== publicationSnapshot?.revision) {
        const firstSync = !publicationSnapshot;
        publicationSnapshot = snapshot;
        refreshPublicView(firstSync);
        refreshNotices?.();
      }
    } while (publicationRefreshQueued);
  })().finally(() => { publicationLoading = undefined; });
  return publicationLoading;
}

async function connectPublication() {
  if (!/^https?:$/.test(location.protocol)) return;
  try { await refreshPublication(); } catch { return; }
  const updates = new EventSource("/api/publication/updates");
  const sync = () => refreshPublication().catch(() => {});
  let retry;
  updates.addEventListener("message", event => {
    if (Number(event.data) === publicationSnapshot?.revision) return;
    clearTimeout(retry);
    refreshPublication().catch(() => { retry = setTimeout(sync, 1500); });
  });
  // Recover a missed refresh when a browser tab returns to the foreground.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { sync(); refreshNotices?.(); } });
}

function refreshPublicView(firstSync) {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  const [page, detail] = path.split("/");
  const params = new URLSearchParams(query);
  if (!["about", "about-sbg", "events", "calendar", "archive", "clubs", "committees", "clubs-committees", "login"].includes(page) || params.get("view") === "preview") return;
  if (page === "login" && document.getElementById("publishingEntry")) return;
  if (page === "events" && detail && !publicationSnapshot.events.some(event => event.id === detail) && app.querySelector(".campus-hero .section-kicker")?.textContent.includes("preview")) return;
  const filters = app.querySelector(".campus-filters");
  const values = filters ? new FormData(filters) : null;
  const active = document.activeElement;
  const focusedField = filters?.contains(active) ? active.name : "";
  const selection = focusedField && active.type === "search" ? [active.selectionStart, active.selectionEnd] : null;
  const focusedLink = app.contains(active) && active.matches("a[href]") ? active.getAttribute("href") : "";
  const top = window.scrollY;
  route();
  const nextFilters = app.querySelector(".campus-filters");
  if (values && nextFilters) {
    for (const [name, value] of values) {
      if (firstSync && page === "events" && name === "when" && !value) continue;
      const field = nextFilters.elements.namedItem(name);
      if (field && (field.tagName !== "SELECT" || [...field.options].some(option => option.value === value))) field.value = value;
    }
    nextFilters.dispatchEvent(new Event("input"));
  }
  const nextFocus = focusedField ? nextFilters?.elements.namedItem(focusedField) : focusedLink ? [...app.querySelectorAll("a[href]")].find(link => link.getAttribute("href") === focusedLink) : null;
  nextFocus?.focus({ preventScroll: true });
  if (selection) nextFocus?.setSelectionRange(...selection);
  window.scrollTo({ top, behavior: "instant" });
}

function liveProgramme() {
  return publicationSnapshot?.events || publishedEvents;
}

function liveGroups(data) {
  return publicationSnapshot?.groups || data.groups;
}

function featuredProgramme(schedule, today) {
  const featured = publicationSnapshot ? schedule.filter(event => event.featured).sort((a, b) => a.featured - b.featured) : festivalFeatures.map(id => schedule.find(event => event.id === id)).filter(Boolean);
  if (featured.length) return featured;
  return schedule.filter(event => !programmeEnded(event, today)).slice(0, 3);
}

function publicationEntry() {
  if (!publicationSnapshot) return "";
  return `<article class="campus-card"><h2>Campus Connect</h2><p>Read campus and members-only notices or open the shared schedule and organiser tools.</p>${action("Campus notices", "#/notifications", true)} ${action("Shared workspace", "#/shared")}</article><article class="campus-card" id="publishingEntry"><h2>Publish campus updates</h2><p>Sign in as an organiser or SBG administrator to update the public programme and group directory.</p>${action("Open publishing workspace", "#/publishing", true)}</article>`;
}

async function publishingPage(view, params, notice = "") {
  const routeHash = location.hash;
  const current = () => location.hash === routeHash;
  campusPage("Publishing workspace", "SBG portal", "Loading shared events and group profiles…", "");
  let workspace;
  try { workspace = await publicationRequest("/api/publishing/workspace"); }
  catch (error) {
    if (!current()) return;
    if (error.status === 401 && /^https?:$/.test(location.protocol)) return publishingSignIn();
    return campusPage("Publishing workspace", "SBG portal", "Open the website through the local SBG server to use shared publishing.", `<p class="campus-note">${esc(error.message)}</p>${action("Return to preview", "#/login")}`);
  }
  if (!current()) return;
  if (view === "groups") return publishingGroups(workspace);
  if (view === "profile") return publishingProfile(workspace, params.get("id"));
  if (view === "new" || view === "edit") return publishingEventForm(workspace, view === "edit" ? params.get("id") : null);
  renderPublishingEvents(workspace, notice);
}

function publishingSignIn() {
  campusPage("Publishing sign-in", "SBG portal", "Use the account and access code issued for your club or SBG administrator.", `<form class="campus-card campus-form" id="publishingLogin">
    <label>Account<input name="account" placeholder="Club ID or admin" autocomplete="username" maxlength="120" required></label>
    <label>Access code<input name="code" type="password" autocomplete="current-password" maxlength="100" required></label>
    <div class="wide">${feedback()}${submitButton("Sign in")}</div></form>`, action("Back to student login", "#/login"));
  const form = document.getElementById("publishingLogin");
  bindPublishingForm(form, async values => {
    await publicationRequest("/api/publishing/sign-in", "POST", values);
    if (typeof authSessionCache !== "undefined") authSessionCache = undefined;
    if (form.isConnected) void publishingPage(...publishingRouteArgs());
  });
}

function publishingRouteArgs() {
  const [path, query = ""] = location.hash.slice(2).split("?");
  return [path.split("/")[1], new URLSearchParams(query)];
}

function bindPublishingForm(form, save) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    formError(form, "");
    try { await save(Object.fromEntries(new FormData(form))); }
    catch (error) { if (form.isConnected) formError(form, error.message); }
    finally { submit.disabled = false; }
  });
}

function publishingNavigation(workspace) {
  const profiles = workspace.account.role === "admin" ? "#/publishing/groups" : `#/publishing/profile?id=${encodeURIComponent(workspace.account.group)}`;
  return action("Shared workspace", "#/shared") + action("Events workspace", "#/publishing") + action("Group profiles", profiles) + action("Public events", "#/events") +
    `<button class="campus-button" id="publishingSignOut" type="button">Sign out</button>`;
}

function bindPublishingSignOut() {
  const button = document.getElementById("publishingSignOut");
  button?.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await publicationRequest("/api/publishing/sign-out", "POST", {});
      if (typeof authSessionCache !== "undefined") authSessionCache = null;
      if (button.isConnected) location.hash = "#/login";
    } catch (error) {
      if (button.isConnected) {
        button.disabled = false;
        const message = document.getElementById("publishingMessage");
        if (message) focusFeedback(message, error.message);
      }
    }
  });
}

function publishingGroupName(workspace, id) {
  return workspace.groups.find(group => group.id === id)?.name || institutionName;
}

function renderPublishingEvents(workspace, notice) {
  const admin = workspace.account.role === "admin";
  const states = ["Pending", "Published", "Rejected", "Unpublished"];
  const events = [...workspace.events].sort((a, b) => states.indexOf(a.status) - states.indexOf(b.status) || b.date.localeCompare(a.date));
  campusPage(admin ? "Event publishing" : "Organiser publishing", "SBG publishing", admin ? "Review submissions, publish the public programme and choose featured events." : `Submit events and maintain the public profile for ${publishingGroupName(workspace, workspace.account.group)}.`, `
    <form class="campus-filters" id="publisherFilters"><label>Search <input type="search" name="query" placeholder="Event or group"></label>
      <label>Status<select name="status"><option value="">All statuses</option>${selectOptions(states)}</select></label><output aria-live="polite"></output></form>
    <p class="campus-feedback" id="publishingMessage" role="status" tabindex="-1"${notice ? "" : " hidden"}>${esc(notice)}</p><div class="campus-list" id="publishedRecords"></div>`,
    action("Register an event", "#/publishing/new", true) + publishingNavigation(workspace));
  const button = (event, label, operation, primary = false) => `<button type="button" class="campus-button${primary ? " primary" : ""}" data-publishing-id="${esc(event.id)}" data-operation="${operation}">${label}</button>`;
  const refresh = bindFilters("publisherFilters", "publishedRecords", fields => {
    const query = fields.get("query").trim().toLowerCase();
    const matches = events.filter(event => (!fields.get("status") || fields.get("status") === event.status) && `${event.name} ${publishingGroupName(workspace, event.group)}`.toLowerCase().includes(query));
    return {
      results: matches.length,
      markup: matches.map(event => {
        const shared = !event.archived && event.status === "Published" && event.audience !== "Club only";
        const edit = admin || event.status !== "Published";
        return `<article class="campus-record"><div><p class="campus-meta">${esc(publishingGroupName(workspace, event.group))} · ${esc(dateSpan(event))}</p><h2>${esc(event.name)}</h2>
          <p>${esc(event.category)} · ${esc(event.audience || "Open for all")} · ${esc(event.venue)}</p><p class="campus-lines">${esc(event.description)}</p>${event.note ? `<p>Review note: ${esc(event.note)}</p>` : ""}</div>
          <div class="campus-record-actions">${badge(event.archived ? "Archived" : event.status)}${event.featured ? badge("Featured") : ""}
          ${edit ? action("Edit", `#/publishing/edit?id=${encodeURIComponent(event.id)}`) : ""}
          ${shared ? action("View event", `#/events/${encodeURIComponent(event.id)}`) : ""}
          ${admin && event.status !== "Published" ? button(event, "Publish", "publish", true) : ""}
          ${admin && event.status === "Pending" ? button(event, "Reject", "reject") : ""}
          ${admin && event.status === "Published" ? button(event, "Unpublish", "unpublish") : ""}
          ${admin && shared ? button(event, event.featured ? "Remove feature" : "Feature event", event.featured ? "unfeature" : "feature") : ""}</div></article>`;
      }).join("") || emptyState("No events match these filters.")
    };
  });
  bindPublishingSignOut();
  const records = document.getElementById("publishedRecords");
  const message = document.getElementById("publishingMessage");
  let reviewing = false;
  const poll = setInterval(async () => {
    if (reviewing || !records.isConnected || document.hidden) return;
    try {
      const fresh = await publicationRequest("/api/publishing/workspace");
      if (reviewing || !records.isConnected) return;
      if (fresh.events.length !== events.length || fresh.events.some(event => !events.some(item => item.id === event.id && item.version === event.version))) {
        events.splice(0, events.length, ...fresh.events);
        events.sort((a, b) => states.indexOf(a.status) - states.indexOf(b.status) || b.date.localeCompare(a.date));
        refresh();
      }
    } catch { /* Preserve the current view while the connection recovers. */ }
  }, 10000);
  window.addEventListener("hashchange", () => clearInterval(poll), { once: true });
  records.addEventListener("click", async click => {
    const control = click.target.closest("[data-publishing-id]");
    if (!control || reviewing) return;
    const index = events.findIndex(event => event.id === control.dataset.publishingId);
    const event = events[index];
    const operation = control.dataset.operation;
    const note = operation === "reject" ? window.prompt("Reason for rejection (optional)") : "";
    if (note === null || (operation === "unpublish" && !window.confirm(`Remove “${event.name}” from the public programme?`))) return;
    reviewing = true;
    control.disabled = true;
    const feedbackByAction = { publish: "published", reject: "rejected", unpublish: "removed from the public programme", feature: "featured", unfeature: "removed from featured events" };
    try {
      events[index] = await publicationRequest(`/api/publishing/events/${event.id}/review`, "POST", { action: operation, note, version: event.version });
      events.sort((a, b) => states.indexOf(a.status) - states.indexOf(b.status) || b.date.localeCompare(a.date));
      if (records.isConnected) { refresh(); focusFeedback(message, `${event.name} was ${feedbackByAction[operation]}.`); }
    } catch (error) {
      if (records.isConnected) focusFeedback(message, error.message);
    } finally {
      control.disabled = false;
      reviewing = false;
    }
  });
}

function publishingEventForm(workspace, id) {
  const event = workspace.events.find(item => item.id === id);
  const admin = workspace.account.role === "admin";
  if (id && (!event || (!admin && event.status === "Published"))) return campusPage("Event unavailable", "SBG publishing", "Open an editable event from the workspace.", action("Event workspace", "#/publishing"));
  const categories = workspace.categories;
  campusPage(event ? "Edit event" : "Register an event", "SBG publishing", admin ? "Saved drafts can be published from the Events workspace." : "Open events need 20 days’ notice and co-curricular events need 14. Shorter notice submissions go to an administrator.", `
    <form class="campus-card campus-form" id="publishingEventForm">
      <label class="wide">Event name<input name="name" maxlength="120" value="${esc(event?.name)}" required></label>
      ${admin ? `<label class="wide">Organising group<select name="group"><option value="">${esc(institutionName)}</option>${selectOptions(workspace.groups.map(group => [group.id, group.name]), event?.group)}</select></label>` : ""}
      <label>Category<select name="category">${selectOptions(categories, event?.category)}</select></label>
      <label>Audience<select name="audience">${selectOptions(workspace.audiences, event?.audience)}</select></label>
      <label>Start date<input name="date" type="date" min="${admin ? "2000-01-01" : campusToday()}" max="2099-12-31" value="${esc(event?.date)}" required></label>
      <label>End date <small>Optional for one day</small><input name="through" type="date" min="2000-01-01" max="2099-12-31" value="${esc(event?.through === event?.date ? "" : event?.through)}"></label>
      <label>Start time (IST) <small>Optional</small><input type="time" name="start" value="${esc(event?.start)}"></label>
      <label>End time (IST) <small>Optional</small><input type="time" name="end" value="${esc(event?.end)}"></label>
      <label class="wide">Venue<input name="venue" maxlength="120" value="${esc(event?.venue)}" required></label>
      <label>Event announcement <small>Optional</small><input type="url" name="source" value="${esc(event?.source)}"></label>
      <label>Programme link <small>Optional</small><input type="url" name="programme" value="${esc(event?.programme)}"></label>
      <label class="wide">Description<textarea name="description" maxlength="1500" required>${esc(event?.description)}</textarea></label>
      <div class="wide">${feedback()}${submitButton(event ? "Save event" : "Submit event")}</div>
    </form>`, action("Back to events workspace", "#/publishing"));
  const form = document.getElementById("publishingEventForm");
  bindPublishingForm(form, async values => {
    const saved = await publicationRequest(event ? `/api/publishing/events/${event.id}` : "/api/publishing/events", event ? "PATCH" : "POST", { ...values, version: event?.version });
    if (form.isConnected) returnToPublishing(`${saved.name} · ${saved.status}`);
  });
}

let publishingNotice;
function returnToPublishing(message) {
  publishingNotice = message;
  location.hash = "#/publishing";
}

function openPublishing(view, params) {
  const notice = publishingNotice || "";
  publishingNotice = undefined;
  void publishingPage(view, params, notice);
}

function publishingGroups(workspace) {
  campusPage("Published group profiles", "SBG publishing", "Edit the contact information and leadership shown in the public directory.", `
    <p class="campus-feedback" id="publishingMessage" role="status" tabindex="-1" hidden></p><div class="campus-list">${workspace.groups.map(group => `<article class="campus-record"><div><p class="campus-meta">${esc(group.type)} · ${esc(group.category)}</p><h2>${esc(group.name)}</h2></div>
      <div class="campus-record-actions">${action("Edit profile", `#/publishing/profile?id=${encodeURIComponent(group.id)}`)}</div></article>`).join("")}</div>`, publishingNavigation(workspace));
  bindPublishingSignOut();
}

function publishingProfile(workspace, id) {
  const group = workspace.groups.find(entry => entry.id === id);
  if (!group) return campusPage("Group unavailable", "SBG publishing", "Choose a group you can edit from the workspace.", action("Workspace", "#/publishing"));
  const publicHref = `#/${group.type === "Club" ? "clubs" : "committees"}/${group.id}`;
  const input = (name, label, type = "text") => `<label>${label}<input name="${name}" type="${type}" maxlength="${type === "url" ? 600 : type === "email" ? 160 : 120}" value="${esc(group[name])}"></label>`;
  campusPage("Edit group profile", "SBG publishing", group.name, `<form class="campus-card campus-form" id="publishingProfileForm">
    ${input("convenor", "Convenor")}${input("deputy", "Deputy convenor")}${input("email", "Public group email", "email")}
    ${groupLinks.map(([key, label]) => input(key, `${label} URL`, "url")).join("")}
    <label class="wide">Public description<textarea name="description" required maxlength="1500">${esc(group.description)}</textarea></label>
    <label class="wide">Activities <small>Optional</small><textarea name="activities" maxlength="1800">${esc(group.activities)}</textarea></label>
    <div class="wide">${feedback()}${submitButton("Publish profile")}</div></form>`, action("Back to workspace", "#/publishing") + action("Public profile", publicHref));
  const form = document.getElementById("publishingProfileForm");
  bindPublishingForm(form, async values => {
    const saved = await publicationRequest(`/api/publishing/groups/${group.id}`, "PATCH", { ...values, version: group.version });
    if (form.isConnected) returnToPublishing(`${saved.name} · Profile published`);
  });
}
