const noticeTags = ["Recruitment", "Workshop", "Meeting", "Competition", "General Update"];
const noticeScopes = [["PUBLIC", "Campus-wide"], ["MEMBERS_ONLY", "Members only"]];
let refreshNotices;

function notificationPage(data, detail, params) {
  const groups = data.groups.filter(group => data.admin || data.me.managedGroups.includes(group.id));
  const manages = notice => groups.some(group => group.id === notice.groupId);
  const members = detail === "members";
  const scope = members ? "MEMBERS_ONLY" : "PUBLIC";
  if (detail === "new" || detail === "edit") {
    const item = data.notifications?.find(n => n.id === params.get("id") && manages(n));
    if (!groups.length || (detail === "edit" && !item)) throw new Error("This notice is unavailable for editing.");
    return noticeEditor(groups, item, params.get("scope"));
  }
  campusPage(members ? "Members-only notices" : "Campus notices", "Campus Connect",
    members ? "Internal announcements from the groups you can access." : "Announcements open to everyone signed in on campus.", `
    <form class="campus-filters" id="noticeFilters">
      <label>Search<input name="q" type="search" placeholder="Title, group or keyword"></label>
      <label>Group<select name="group"><option value="">All groups</option>${selectOptions(data.groups.map(g => [g.id, g.name]))}</select></label>
      <label>Category<select name="tag"><option value="">All categories</option>${selectOptions(noticeTags)}</select></label>
      <label>From<input name="from" type="date"></label><label>Through<input name="to" type="date"></label>
      <label>Expiry<select name="includeExpired">${selectOptions([["false", "Active only"], ["true", "Include expired"]])}</select></label>
      <output aria-live="polite"></output>
    </form>
    <p class="campus-meta">Dates filter by event date, or publication date when no event date is listed.</p>
    <p class="campus-feedback" role="status" tabindex="-1" hidden id="noticeError"></p>
    <div class="campus-list" id="noticeRows"></div>`,
    action("Campus-wide", "#/notifications", !members) + action("Members only", "#/notifications/members", members) +
    (groups.length ? action("Compose notice", "#/notifications/new?scope=" + scope) : "") + action("Workspace", "#/shared"));

  const form = document.getElementById("noticeFilters");
  const rows = document.getElementById("noticeRows");
  const output = form.querySelector("output");
  const message = document.getElementById("noticeError");
  let sequence = 0;
  let timer;
  async function refresh() {
    clearTimeout(timer);
    if (!rows.isConnected) return;
    const ticket = ++sequence;
    const filters = new URLSearchParams(new FormData(form));
    filters.set("scope", scope);
    try {
      const [me, { notifications }] = await Promise.all([
        publicationRequest("/api/auth/me"), publicationRequest("/api/notifications?" + filters)
      ]);
      if (ticket !== sequence || !rows.isConnected) return;
      if (me.id !== data.me.id || me.role !== data.me.role ||
          JSON.stringify(me.managedGroups) !== JSON.stringify(data.me.managedGroups)) return route();
      data.me = me;
      output.textContent = `${notifications.length} notices`;
      let delay = 60000;
      rows.innerHTML = notifications.map(n => {
        const remaining = Date.parse(n.expiresAt) - Date.now();
        if (remaining > 0) delay = Math.min(delay, remaining + 50);
        const published = new Date(n.publishedAt.replace(" ", "T") + "Z").toLocaleDateString("en-IN", {timeZone:"Asia/Kolkata"});
        return `<article class="campus-record"><div><p class="campus-meta">${esc(groupNames(n.groupId, data))} · ${esc(n.categoryTag)} · ${esc(published)}</p>
          <h2>${esc(n.title)}</h2><p>${esc(n.summary)}</p>
          ${n.bodyMarkdown ? `<p class="campus-lines">${esc(n.bodyMarkdown)}</p>` : ""}
          <p>${esc([n.eventDate && shortDate(n.eventDate), n.venue].filter(Boolean).join(" · "))}</p>
          ${n.expiresAt ? `<small>${remaining <= 0 ? "Expired" : "Expires"} ${esc(new Date(n.expiresAt).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"}))} IST</small>` : ""}
          </div><div class="campus-record-actions">${n.externalLinkUrl ? action("Open announcement", n.externalLinkUrl, true) : ""}
          ${manages(n) ? action("Edit", "#/notifications/edit?id=" + encodeURIComponent(n.id)) +
            `<button class="campus-button" data-id="${esc(n.id)}" data-version="${n.version}">Archive</button>` : ""}</div></article>`;
      }).join("") || emptyState("No notices match this view.");
      timer = setTimeout(refresh, delay);
    } catch (error) {
      if (ticket !== sequence || !rows.isConnected) return;
      rows.replaceChildren();
      output.textContent = error.message;
      if (error.status === 401) route();
    }
  }
  rows.addEventListener("click", async event => {
    const button = event.target.closest("button[data-id]");
    if (!button || !confirm("Archive this notice and remove it from the feed?")) return;
    try {
      await publicationRequest("/api/notifications/" + button.dataset.id, "PATCH", { archived: true, version: Number(button.dataset.version) });
      message.hidden = true;
      refresh();
    } catch (error) { focusFeedback(message, error.message); }
  });
  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("input", () => {
    sequence++;
    clearTimeout(timer);
    timer = setTimeout(refresh, 160);
  });
  refreshNotices = refresh;
  refresh();
}

function noticeEditor(groups, item, scope) {
  const audience = item?.audienceScope || scope || "PUBLIC";
  const path = value => value === "MEMBERS_ONLY" ? "#/notifications/members" : "#/notifications";
  const expiry = item?.expiresAt ? new Date(Date.parse(item.expiresAt) + 330 * 60000).toISOString().slice(0, 16) : "";
  campusPage(item ? "Edit notice" : "Compose notice", "Campus Connect", "Choose who can read the notice and link to the original announcement.", `
    <form class="campus-card campus-form" id="noticeEditor">
    <label>Group<select name="groupId"${item ? " disabled" : ""}>${selectOptions(groups.map(g => [g.id, g.name]), item?.groupId)}</select></label>
    <label>Audience<select name="audienceScope">${selectOptions(noticeScopes, audience)}</select></label>
    <label class="wide">Title<input name="title" maxlength="160" required value="${esc(item?.title)}"></label>
    <label class="wide">Summary<textarea name="summary" maxlength="500" required>${esc(item?.summary)}</textarea></label>
    <label>Category<select name="categoryTag">${selectOptions(noticeTags, item?.categoryTag)}</select></label>
    <label>Expires (IST)<input name="expiresAt" type="datetime-local" value="${expiry}"></label>
    <label>Event date<input name="eventDate" type="date" value="${esc(item?.eventDate)}"></label>
    <label>Venue<input name="venue" maxlength="150" value="${esc(item?.venue)}"></label>
    <label class="wide">Announcement or registration URL<input type="url" name="externalLinkUrl" value="${esc(item?.externalLinkUrl)}"></label>
    <label class="wide">Additional details<textarea name="bodyMarkdown" maxlength="2000">${esc(item?.bodyMarkdown)}</textarea></label>
    <div class="wide">${feedback()}${submitButton(item ? "Save changes" : "Publish notice")}</div></form>`, action("Back to feed", path(audience)));
  const form = document.getElementById("noticeEditor");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    values.expiresAt = values.expiresAt === expiry ? item?.expiresAt : values.expiresAt ? values.expiresAt + "+05:30" : null;
    saveSharedForm(form, "notifications", item, values, path(values.audienceScope));
  });
}
