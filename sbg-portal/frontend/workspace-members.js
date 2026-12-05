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

