function entityAdminPage(kind, params, shared) {
  if (!shared && !requirePreview()) return;
  const admin = shared ? shared.admin : kind !== "profile";
  if (!shared && admin && !requirePreview(true)) return;
  const venues = kind === "venues";
  const key = venues ? "venues" : "groups";
  const data = shared || demoState();
  const entries = data[key];
  const id = admin ? params.get("edit") : defaultDemoGroup;
  const current = entries.find(entry => entry.id === id);
  const entity = venues ? "venue" : "group";
  const base = `#/admin/${venues ? "venues" : "clubs"}`;
  if (!admin || params.has("new") || current) {
    if (!admin && !current) return campusPage("Group unavailable", workspaceLabel(shared), "This group profile is unavailable.", action("Workspace", "#/workspace"));
    return entityForm({ admin, venues, key, current, entity, base, shared });
  }
  campusPage(venues ? "Manage venues" : "Manage groups", workspaceLabel(shared), venues ? "Maintain venue details and booking availability." : "Maintain the groups in the public directory.", `
    <form class="campus-filters" id="entityFilters"><label>Search <input name="query" type="search" placeholder="Name or category"></label><output aria-live="polite"></output></form>
    <p class="campus-feedback" role="status" tabindex="-1" id="entityMessage" hidden></p><div class="campus-list" id="entityRows"></div>`, action("Workspace", "#/workspace") + action(`Add ${entity}`, `${base}?new=1`, true));
  const refresh = bindFilters("entityFilters", "entityRows", fields => {
    const query = fields.get("query").trim().toLowerCase();
    const matches = (shared ? data[key] : demoState()[key]).filter(entry => `${entry.name} ${entry.category}`.toLowerCase().includes(query));
    const rows = matches.map(entry => `<article class="campus-record"><div><p class="campus-meta">${esc(venues ? entry.category : `${entry.type} · ${entry.category}`)}</p><h2>${esc(entry.name)}</h2>
      <p>${venues ? `${entry.capacity || "Unspecified"} capacity · ${esc(entry.location)}` : esc(entry.description)}</p></div><div class="campus-record-actions">
      ${venues ? badge(entry.active ? "Active" : "Inactive") : action("Roster", `#/members?group=${encodeURIComponent(entry.id)}`)}
      ${action(`Edit ${entity}`, `${base}?edit=${encodeURIComponent(entry.id)}`)}${venues ? `<button class="campus-button" data-entity="${esc(entry.id)}" data-operation="toggle" type="button">${entry.active ? "Deactivate" : "Activate"}</button>` : ""}
      ${shared ? "" : `<button class="campus-button" data-entity="${esc(entry.id)}" data-operation="remove" type="button">Remove ${entity}</button>`}</div></article>`).join("");
    return { results: matches.length, markup: rows || emptyState(`No ${entity}s match your search.`) };
  });
  const message = document.getElementById("entityMessage");
  document.getElementById("entityRows").addEventListener("click", event => {
    const button = event.target.closest("[data-entity]");
    if (!button) return;
    if (shared) {
      const item = data[key].find(entry => entry.id === button.dataset.entity);
      if (!item || button.dataset.operation !== "toggle") return;
      return sharedDecision(button, "venues/" + encodeURIComponent(item.id), "PATCH", { active: !item.active, version: item.version }, message);
    }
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

function entityForm({ admin, venues, key, current, entity, base, shared }) {
  const back = admin ? base : "#/workspace";
  const textInput = (name, label, type = "text", required = true) => `<label>${label}<input name="${name}" type="${type}" maxlength="150" value="${esc(current?.[name])}"${required ? " required" : ""}></label>`;
  campusPage(admin ? `${current ? "Edit" : "Add"} ${entity}` : "Group profile", workspaceLabel(shared), current?.name || `Create a ${entity} for the campus directory.`, `
    <form class="campus-card campus-form" id="entityForm">${admin ? textInput("name", "Name") + textInput("category", "Category") : ""}
    ${venues ? `<label>Capacity<input name="capacity" type="number" min="0" max="100000" value="${esc(current?.capacity)}" required></label>
      ${textInput("location", "Location")}<label>Approval<select name="approval">${selectOptions(["Manual", "Automatic"], current?.approval)}</select></label>
      <label>Availability<select name="active">${selectOptions([["yes", "Active"], ["no", "Inactive"]], current?.active === false ? "no" : "yes")}</select></label>` : `
      ${admin ? `<label>Group type<select name="type">${selectOptions(["Club", "Committee"], current?.type)}</select></label>` : ""}
      ${textInput("email", "Public contact email", "email", false)}${groupLinks.map(([linkKey, label]) => textInput(linkKey, `${label} URL`, "url", false)).join("")}
      <label class="wide">Description<textarea name="description" maxlength="1500" required>${esc(current?.description)}</textarea></label>
      <label class="wide">Activities <small>Optional</small><textarea name="activities" maxlength="1000">${esc(current?.activities)}</textarea></label>`}
    <div class="wide">${feedback()}${submitButton(`Save ${entity}`)}</div></form>`, action(admin ? `Back to ${entity}s` : "Workspace", back));
  const form = document.getElementById("entityForm");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(form);
    if (shared && venues) {
      return saveSharedForm(form, "venues", current, {
        name: fields.get("name").trim(),
        category: fields.get("category").trim(),
        capacity: Number(fields.get("capacity")),
        location: fields.get("location").trim(),
        approvalMode: fields.get("approval"),
        active: fields.get("active") === "yes"
      }, back);
    }
    const latest = demoState();
    const existing = latest[key].find(entry => entry.id === current?.id);
    if (current && !existing) return formError(form, `This ${entity} has been removed.`);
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
      for (const [linkKey, label] of groupLinks) {
        const value = fields.get(linkKey);
        item[linkKey] = safeWebUrl(value);
        if (value && !item[linkKey]) return formError(form, `${label} URL must begin with HTTP or HTTPS.`);
      }
    }
    replaceRecord(latest[key], item);
    saveDemo(latest);
    location.hash = back;
  });
}

function workspaceArchivePage(shared) {
  if (!shared && !requirePreview()) return;
  const data = shared || demoState();
  const admin = shared ? shared.admin : demoRole() === "admin";
  const past = shared
    ? data.events.filter(event => (event.through || event.date) < campusToday() && event.status === "Published")
    : data.events.filter(event => event.through < campusToday() && event.status === "Approved" && (admin || event.group === defaultDemoGroup));
  campusPage("Event records", workspaceLabel(shared), "Browse and manage completed events.", `<form class="campus-filters" id="archiveFilters">
    <label>Year <select name="year"><option value="">All years</option>${selectOptions([...new Set(past.map(event => event.date.slice(0, 4)))].sort().reverse())}</select></label>
    <label>Status <select name="status"><option value="">All records</option>${selectOptions(["Archived", "Completed"])}</select></label><output aria-live="polite"></output></form>
    <p class="campus-feedback" role="status" tabindex="-1" id="archiveMessage" hidden></p>
    <div class="campus-list" id="workspaceArchives"></div>`, action("Workspace", "#/workspace") + action(shared ? "Public archive" : "Archive preview", shared ? "#/archive" : "#/archive?view=preview"));
  const refresh = bindFilters("archiveFilters", "workspaceArchives", fields => {
    const archived = shared ? data.archived : demoState().archived;
    const matches = past.filter(event => (!fields.get("year") || event.date.startsWith(`${fields.get("year")}-`)) && (!fields.get("status") || (archived.includes(event.id) ? "Archived" : "Completed") === fields.get("status")));
    return {
      results: matches.length,
      markup: matches.map(event => `<article class="campus-record"><div><p class="campus-meta">${esc(dateSpan(event))} · ${esc(groupNames(event.group, data))}</p><h2>${esc(event.name)}</h2></div>
      <div class="campus-record-actions">${badge(archived.includes(event.id) ? "Archived" : "Completed")}${admin ? `<button class="campus-button" type="button" data-archive-event="${esc(event.id)}">${archived.includes(event.id) ? "Restore event" : "Archive event"}</button>` : ""}</div></article>`).join("") || emptyState("No completed events match these filters.")
    };
  });
  if (!admin) return;
  document.getElementById("workspaceArchives").addEventListener("click", event => {
    const button = event.target.closest("[data-archive-event]");
    if (!button) return;
    const id = button.dataset.archiveEvent;
    if (shared) {
      const record = past.find(entry => entry.id === id);
      if (!record) return;
      return sharedDecision(button, "archives/" + encodeURIComponent(id), "PATCH", { archived: !record.archived, version: record.version }, document.getElementById("archiveMessage"));
    }
    const latest = demoState();
    latest.archived = latest.archived.includes(id) ? latest.archived.filter(value => value !== id) : [...latest.archived, id];
    saveDemo(latest);
    refresh();
    app.querySelector(`#workspaceArchives [data-archive-event="${CSS.escape(id)}"]`)?.focus();
  });
}

function workspaceSettingsPage(shared) {
  if (!shared && !requirePreview(true)) return;
  const { settings } = shared || demoState();
  const fields = [["constitution", "SBG constitution URL"], ["linkedin", "SBG LinkedIn URL"], ["reportTemplate", "Report template URL"], ["awardsTemplate", "Awards template URL"]];
  campusPage("Portal settings", workspaceLabel(shared), "Manage links shown on the About and event report pages.", `<form class="campus-card campus-form" id="workspaceSettings">
    ${fields.map(([name, label]) => `<label>${label}<input type="url" name="${name}" value="${esc(settings[name])}" placeholder="https://"></label>`).join("")}
    <div class="wide">${feedback()}<p class="campus-feedback" id="settingsStatus" role="status" hidden tabindex="-1"></p>${submitButton("Save settings")}</div></form>`, action("Workspace", "#/workspace"));
  const form = document.getElementById("workspaceSettings");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(form);
    if (shared) {
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      formError(form, "");
      try {
        const saved = await publicationRequest("/api/settings", "PATCH", {
          version: settings.version,
          constitutionUrl: values.get("constitution").trim(),
          linkedinUrl: values.get("linkedin").trim(),
          reportTemplateUrl: values.get("reportTemplate").trim(),
          awardsTemplateUrl: values.get("awardsTemplate").trim()
        });
        settings.version = saved.version;
        focusFeedback(document.getElementById("settingsStatus"), "Settings saved.");
      } catch (error) {
        formError(form, error.message);
      } finally {
        submit.disabled = false;
      }
      return;
    }
    const latest = demoState();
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

