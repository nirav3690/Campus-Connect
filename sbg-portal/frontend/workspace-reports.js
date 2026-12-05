function reportPage(params, admin = false, shared) {
  if (!shared && !requirePreview(admin)) return;
  const data = shared || demoState();
  const past = shared ? data.events : data.events.filter(event => event.status === "Approved" && event.through < campusToday() && (admin || event.group === defaultDemoGroup));
  const id = params.get("event");
  const selected = past.find(event => event.id === id && !data.exemptions.includes(id));
  if (id && !selected) return campusPage("Report unavailable", workspaceLabel(shared), "Choose an eligible past event to open its report.", action("Back to reports", "#/reports"));
  if (selected && !admin) return reportForm(selected, data, shared);
  const reportByEvent = new Map(data.reports.map(report => [report.eventId, report]));
  const state = event => data.exemptions.includes(event.id) ? "Exempt" : reportByEvent.has(event.id) ? "Submitted" : "Outstanding";
  campusPage(admin ? "Report tracking" : "Event reports", workspaceLabel(shared), "Review post-event records for completed events.", `
    <form class="campus-filters" id="reportFilters"><label>Search <input name="query" type="search" placeholder="Event or group"></label>
    <label>Status<select name="status"><option value="">All statuses</option>${selectOptions(["Outstanding", "Submitted", "Exempt"])}</select></label><output aria-live="polite"></output></form>
    <p id="reportMessage" class="campus-feedback" role="status" tabindex="-1" hidden></p><div class="campus-list" id="reportRows"></div>`, action("Workspace", "#/workspace") + (admin ? `<button class="campus-button primary" type="button" id="exportReports">Export reports</button>` : ""));
  const refresh = bindFilters("reportFilters", "reportRows", filters => {
    const query = filters.get("query").trim().toLowerCase();
    const rows = past.filter(event => (!filters.get("status") || state(event) === filters.get("status")) &&
      `${event.name} ${groupNames(event.group, data)}`.toLowerCase().includes(query));
    return {
      results: rows.length,
      markup: rows.map(event => {
        const report = reportByEvent.get(event.id);
        const status = state(event);
        return `<article class="campus-record"><div><p class="campus-meta">${esc(groupNames(event.group, data))} · ${esc(dateSpan(event))}</p><h2>${esc(event.name)}</h2>
        ${report ? `<p>${report.attendance} attendees · ${esc(report.level)}</p><p class="campus-lines">${esc(report.summary)}</p><p class="campus-document-links">${[[report.document, "Report"], [report.photos, "Photos"], [report.participants, "Participants"], [report.awards, "Awards"]].filter(([url]) => url).map(([url, label]) => `<a href="${esc(url)}">${label}</a>`).join("")}</p>` : ""}</div>
        <div class="campus-record-actions">${badge(status)}${!admin && status !== "Exempt" ? action(report ? "Edit report" : "Submit report", `#/reports?event=${encodeURIComponent(event.id)}`, true) : ""}
        ${admin && !report ? `<button type="button" class="campus-button" data-exemption="${esc(event.id)}">${status === "Exempt" ? "Restore requirement" : "Mark exempt"}</button>` : ""}</div></article>`;
      }).join("") || emptyState("No events match your filters.")
    };
  });
  if (!admin) return;
  document.getElementById("reportRows").addEventListener("click", event => {
    const button = event.target.closest("[data-exemption]");
    if (!button) return;
    const eventId = button.dataset.exemption;
    if (shared) {
      if (reportByEvent.has(eventId)) return focusFeedback(document.getElementById("reportMessage"), "A report was already submitted for this event.");
      const exempt = data.exemptions.includes(eventId);
      const reason = exempt ? "" : window.prompt("Reason for exemption (optional)");
      if (!exempt && reason === null) return;
      return sharedDecision(button, "reports/" + encodeURIComponent(eventId) + "/exemption", "POST", { exempt: !exempt, reason: (reason || "").trim() }, document.getElementById("reportMessage"));
    }
    const latest = demoState();
    if (latest.reports.some(report => report.eventId === eventId)) return focusFeedback(document.getElementById("reportMessage"), "A report was already submitted for this event.");
    const exempt = latest.exemptions.includes(eventId);
    latest.exemptions = exempt ? latest.exemptions.filter(item => item !== eventId) : [...latest.exemptions, eventId];
    saveDemo(latest);
    data.exemptions = latest.exemptions;
    refresh();
    focusFeedback(document.getElementById("reportMessage"), exempt ? "Reporting requirement restored." : "Event marked exempt.");
  });
  document.getElementById("exportReports").addEventListener("click", async () => {
    if (shared) {
      try {
        const response = await fetch("/api/reports/export", { credentials: "same-origin", cache: "no-store" });
        if (!response.ok) {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.error || "Could not export reports.");
        }
        const csv = await response.text();
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "sbg-event-reports.csv";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        focusFeedback(document.getElementById("reportMessage"), error.message);
      }
      return;
    }
    const latest = demoState();
    const rows = latest.reports.map(report => {
      const event = latest.events.find(item => item.id === report.eventId);
      return [event?.name, groupNames(event?.group, latest), event?.date, report.attendance, report.level, report.summary, report.document, report.photos, report.participants, report.awards];
    });
    downloadCsv("sbg-event-reports.csv", ["Event", "Group", "Date", "Attendance", "Level", "Summary", "Report", "Photos", "Participants", "Awards"], rows);
  });
}

function reportForm(event, data, shared) {
  const report = data.reports.find(item => item.eventId === event.id);
  const urls = [["document", "Report document URL", true], ["photos", "Event photos folder URL", true], ["participants", "Participants sheet URL", false], ["awards", "Awards document URL", false]];
  campusPage(report ? "Edit event report" : "Submit event report", workspaceLabel(shared), event.name, `<form class="campus-card campus-form" id="eventReport">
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
    if (shared) {
      return saveSharedForm(form, "reports/" + encodeURIComponent(event.id), null, {
        version: report ? report.version : 0,
        attendance: Number(fields.get("attendance")),
        level: fields.get("level"),
        summary: fields.get("summary").trim(),
        documentUrl: fields.get("document").trim(),
        photosUrl: fields.get("photos").trim(),
        participantsUrl: fields.get("participants").trim(),
        awardsUrl: fields.get("awards").trim()
      }, "#/reports", "PUT");
    }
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

