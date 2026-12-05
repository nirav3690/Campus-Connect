let memberNotice;
let memberNoticeIsError = false;

function previewMembersPage(params) {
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
    previewMembersPage(params);
  });
  const form = document.getElementById("memberForm");
  form?.addEventListener("submit", event => {
    event.preventDefault();
    const latest = demoState();
    const fields = new FormData(form);
    const existing = latest.members.find(item => item.id === current?.id && item.group === group.id);
    if (current && !existing) return formError(form, "This member was removed from the roster.");
    const item = {
      ...existing,
      id: existing?.id || newDemoId("member"),
      group: group.id,
      status: existing?.status || "Active",
      name: fields.get("name").trim(),
      email: fields.get("email").trim(),
      role: fields.get("role").trim(),
      since: fields.get("since"),
      roll: fields.get("roll").trim(),
      phone: fields.get("phone").trim()
    };
    if (!item.name || !item.role) return formError(form, "Enter the member’s name and designation.");
    if (latest.members.some(member => member.id !== item.id && member.group === group.id && member.email.toLowerCase() === item.email.toLowerCase())) return formError(form, "That email is already in this roster.");
    replaceRecord(latest.members, item);
    saveDemo(latest);
    location.hash = rosterHref;
  });
}

function renderLiveMemberForm(group, rosterHref, current) {
  campusPage(current ? "Edit member" : "Add member", "Shared roster", group.name, `
    <form class="campus-card campus-form" id="liveMemberForm">
      <label>Full name<input name="name" maxlength="100" required value="${esc(current?.name)}"></label>
      <label>Designation<input name="role" maxlength="80" required value="${esc(current?.role || "Member")}"></label>
      <label>Institutional email<input type="email" name="email" placeholder="student@dau.ac.in" required value="${esc(current?.email)}"></label>
      <label>Roll number <small>Optional</small><input name="roll" maxlength="40" value="${esc(current?.roll)}"></label>
      <label>Tenure start<input name="since" type="date" min="1900-01-01" max="2099-12-31" required value="${esc(current?.since || campusToday())}"></label>
      <label>Phone <small>Optional</small><input name="phone" type="tel" maxlength="32" value="${esc(current?.phone)}"></label>
      <div class="wide">${feedback()}${submitButton(current ? "Save changes" : "Add to roster")}</div>
    </form>`, action("Back to members", rosterHref));

  const form = document.getElementById("liveMemberForm");
  bindPublishingForm(form, async values => {
    const payload = {
      groupId: group.id,
      name: values.name,
      role: values.role,
      email: values.email,
      roll: values.roll,
      since: values.since,
      phone: values.phone,
      ...(current ? { version: current.version } : {})
    };
    const saved = await publicationRequest(
      current ? `/api/members/${encodeURIComponent(current.id)}` : "/api/members",
      current ? "PATCH" : "POST",
      payload
    );
    if (!form.isConnected) return;
    authSessionCache = undefined;
    memberNotice = `${saved.name} (${saved.email}) ${current ? "updated" : "added to roster"}.`;
    memberNoticeIsError = false;
    location.hash = rosterHref;
  });
}

function renderLiveImportForm(group, rosterHref) {
  campusPage("Import roster CSV", "Shared roster", group.name, `
    <form class="campus-card campus-form" id="liveImportForm">
      <label class="wide">Upload CSV file <small>Optional — or paste rows below</small><input type="file" id="csvFileInput" accept=".csv,text/csv"></label>
      <label class="wide">CSV data <small>Header required: name,email,role,roll</small><textarea name="csv" id="csvTextInput" rows="8" placeholder="name,email,role,roll&#10;Aarav Mehta,202401001@dau.ac.in,Member,202401001" required></textarea></label>
      <label class="wide"><input type="checkbox" name="updateExisting" style="width:auto;min-height:0;margin-right:8px"> Update existing roster entries when email already exists</label>
      <div class="wide">${feedback()}${submitButton("Import members")}</div>
    </form>
    <div id="importSummary"></div>`, action("Back to members", rosterHref));

  document.getElementById("csvFileInput")?.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    document.getElementById("csvTextInput").value = await file.text();
  });

  const form = document.getElementById("liveImportForm");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    formError(form, "");
    const summaryEl = document.getElementById("importSummary");
    summaryEl.innerHTML = "";
    try {
      const fields = new FormData(form);
      const result = await publicationRequest("/api/members/import", "POST", {
        groupId: group.id,
        csv: fields.get("csv"),
        updateExisting: fields.get("updateExisting") === "on"
      });
      if (!form.isConnected) return;
      authSessionCache = undefined;
      const errorsMarkup = result.errors.length
        ? `<ul class="campus-resource-links">${result.errors.map(err => `<li>Row ${esc(err.row)}${err.email ? ` (${esc(err.email)})` : ""}: ${esc(err.reason)}</li>`).join("")}</ul>`
        : "<p>All rows imported cleanly with no errors.</p>";
      summaryEl.innerHTML = `<article class="campus-card campus-spaced">
        <p class="campus-meta">Import summary</p>
        <h2>Added ${result.added} · Updated ${result.updated} · Skipped ${result.skipped}</h2>
        ${errorsMarkup}
        <div class="campus-actions">${action("View roster", rosterHref, true)}</div>
      </article>`;
    } catch (error) {
      if (form.isConnected) formError(form, error.message);
    } finally {
      submit.disabled = false;
    }
  });
}

async function liveMembersPage(params, session) {
  const routeHash = location.hash;
  if (!session) {
    const href = `#/login?${new URLSearchParams({ next: location.hash })}`;
    return campusPage("Members", "Shared roster", "Sign in with your university account to manage club rosters.", `<div class="campus-card"><h2>Sign in required</h2><p>Club conveners, deputy conveners, and administrators can manage rosters here.</p>${action("Sign in", href, true)}</div>`);
  }
  if (session.role === "student") {
    return campusPage("Access denied", "Shared roster", "Students cannot view or modify club rosters directly.", `<div class="campus-card"><p class="campus-feedback" role="alert">Access denied: Only club conveners, deputy conveners, or platform administrators can manage rosters. Membership cannot be self-claimed.</p>${action("Back to workspace", "#/workspace", true)}</div>`);
  }

  const allGroups = liveGroups(demoState());
  const admin = session.role === "admin";
  const selectableGroups = admin ? allGroups : allGroups.filter(g => (session.managedGroups || []).includes(g.id));
  const requestedId = params.get("group") || session.group || selectableGroups[0]?.id || "";
  const group = allGroups.find(g => g.id === requestedId) || { id: requestedId, name: requestedId || "Selected group" };
  const rosterHref = `#/members?group=${encodeURIComponent(group.id)}`;

  campusPage("Members", "Shared roster", `Loading roster for ${group.name}…`, "");
  let payload;
  try {
    payload = await publicationRequest(`/api/members?group=${encodeURIComponent(group.id)}`);
  } catch (error) {
    if (location.hash !== routeHash) return;
    const fallbackGroup = selectableGroups[0]?.id;
    const backHref = fallbackGroup ? `#/members?group=${encodeURIComponent(fallbackGroup)}` : "#/workspace";
    return campusPage(error.status === 403 ? "Access denied" : "Roster unavailable", "Shared roster", group.name, `
      <p class="campus-feedback" role="alert">${esc(error.message)}</p>
      <div class="campus-actions">${action(fallbackGroup ? "Open my roster" : "Workspace", backHref, true)}</div>`);
  }
  if (location.hash !== routeHash) return;

  const members = payload.members || [];
  const current = members.find(item => item.id === params.get("edit"));
  if (params.has("new") || params.has("edit")) {
    if (params.has("edit") && !current) {
      return campusPage("Member unavailable", "Shared roster", group.name, `<p class="campus-feedback" role="alert">This member was removed or does not exist in this roster.</p>`, action("Back to members", rosterHref, true));
    }
    return renderLiveMemberForm(group, rosterHref, current);
  }
  if (params.has("import")) {
    return renderLiveImportForm(group, rosterHref);
  }

  const notice = memberNotice || "";
  const isError = memberNoticeIsError;
  memberNotice = undefined;
  memberNoticeIsError = false;

  const groupSelect = selectableGroups.length > 1
    ? `<label class="campus-picker">Group <select id="rosterGroup">${selectOptions(selectableGroups.map(item => [item.id, item.name]), group.id)}</select></label>`
    : "";

  const renderRows = filtered => filtered.map(member => `<article class="campus-record">
    <div><p class="campus-meta">${esc(member.role)}</p><h3>${esc(member.name)}</h3>
    <p>${esc(member.email)}${member.roll ? ` · ${esc(member.roll)}` : ""}</p>
    <p>Joined ${esc(shortDate(member.since))}${member.left ? ` · Left ${esc(shortDate(member.left))}` : ""}</p>
    ${member.reason ? `<p>${esc(member.reason)}</p>` : ""}</div>
    <div class="campus-record-actions">
      ${action("Edit", `${rosterHref}&edit=${encodeURIComponent(member.id)}`)}
      ${member.status === "Active"
        ? `<button class="campus-button" data-resign="${esc(member.id)}" data-version="${member.version}" type="button">Mark resigned</button>`
        : `<button class="campus-button" data-reactivate="${esc(member.id)}" data-version="${member.version}" type="button">Reactivate</button>`}
      <button class="campus-button" data-remove-member="${esc(member.id)}" type="button">Remove</button>
    </div></article>`).join("") || emptyState("No members in this roster.");

  campusPage("Members", "Shared roster", group.name, `
    ${groupSelect}
    <form class="campus-filters" id="rosterFilters"><label>Search <input name="query" type="search" placeholder="Name, email, or roll"></label><output aria-live="polite"></output></form>
    <p class="campus-feedback" id="memberMessage" role="${isError ? "alert" : "status"}" tabindex="-1"${notice ? "" : " hidden"}>${esc(notice)}</p>
    <div id="memberRows"></div>`,
    action("Workspace", "#/workspace") + action("Add member", `${rosterHref}&new=1`, true) + action("Import CSV", `${rosterHref}&import=1`) + `<button class="campus-button" type="button" id="exportLiveMembers">Export CSV</button>`);

  const refresh = bindFilters("rosterFilters", "memberRows", fields => {
    const query = fields.get("query").trim().toLowerCase();
    const filtered = members.filter(m => `${m.name} ${m.email} ${m.role} ${m.roll}`.toLowerCase().includes(query));
    return {
      results: filtered.length,
      markup: `<h2 class="campus-heading">Active members</h2><div class="campus-list">${renderRows(filtered.filter(item => item.status === "Active"))}</div>
        <h2 class="campus-heading campus-spaced">Past members</h2><div class="campus-list">${renderRows(filtered.filter(item => item.status !== "Active"))}</div>`
    };
  });

  document.getElementById("rosterGroup")?.addEventListener("change", event => {
    location.hash = `#/members?group=${encodeURIComponent(event.target.value)}`;
  });

  const messageEl = document.getElementById("memberMessage");
  document.getElementById("exportLiveMembers")?.addEventListener("click", async () => {
    try {
      const response = await fetch(`/api/members/export?group=${encodeURIComponent(group.id)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || "Could not export roster.");
      }
      const csv = await response.text();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${group.id}-roster.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      messageEl.setAttribute("role", "alert");
      focusFeedback(messageEl, error.message);
    }
  });

  document.getElementById("memberRows")?.addEventListener("click", async click => {
    const button = click.target.closest("[data-resign], [data-reactivate], [data-remove-member]");
    if (!button) return;
    const id = button.dataset.resign || button.dataset.reactivate || button.dataset.removeMember;
    const index = members.findIndex(m => m.id === id);
    const member = members[index];
    if (!member) return;

    button.disabled = true;
    try {
      if (button.dataset.resign) {
        const reason = window.prompt(`Record why ${member.name} left (optional).`);
        if (reason === null) { button.disabled = false; return; }
        members[index] = await publicationRequest(`/api/members/${encodeURIComponent(id)}`, "PATCH", {
          version: member.version,
          status: "Resigned",
          reason: reason.trim()
        });
        authSessionCache = undefined;
        refresh();
        messageEl.setAttribute("role", "status");
        focusFeedback(messageEl, `${member.name} marked as resigned.`);
      } else if (button.dataset.reactivate) {
        members[index] = await publicationRequest(`/api/members/${encodeURIComponent(id)}`, "PATCH", {
          version: member.version,
          status: "Active"
        });
        authSessionCache = undefined;
        refresh();
        messageEl.setAttribute("role", "status");
        focusFeedback(messageEl, `${member.name} reactivated.`);
      } else {
        if (!window.confirm(`Remove “${member.name}” from ${group.name}?`)) { button.disabled = false; return; }
        await publicationRequest(`/api/members/${encodeURIComponent(id)}`, "DELETE", {});
        members.splice(index, 1);
        authSessionCache = undefined;
        refresh();
        messageEl.setAttribute("role", "status");
        focusFeedback(messageEl, `${member.name} removed from roster.`);
      }
    } catch (error) {
      button.disabled = false;
      messageEl.setAttribute("role", "alert");
      focusFeedback(messageEl, error.message);
    }
  });
}

function membersPage(params) {
  if (params.get("view") === "preview" || demoRole() || !isServerAvailable()) {
    return previewMembersPage(params);
  }
  const routeHash = location.hash;
  if (authSessionCache !== undefined) {
    void liveMembersPage(params, authSessionCache);
    return;
  }
  campusPage("Members", "Shared roster", "Loading roster…", "");
  void loadAuthSession(true).then(session => {
    if (location.hash === routeHash) void liveMembersPage(params, session);
  });
}
