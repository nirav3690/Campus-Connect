function directoryPage(type) {
  const title = type ? `${type}s` : "Clubs & committees";
  const data = demoState();
  const groups = liveGroups(data).filter(group => !type || group.type === type);
  const categories = [...new Set(groups.map(group => group.category))].sort();
  campusPage(title, "Student directory", "Find a community, meet the people who run it and get in touch.", `
    <div class="campus-actions directory-nav" aria-label="Directory views">
      ${action("All groups", "#/clubs-committees")}${action("Clubs", "#/clubs")}${action("Committees", "#/committees")}
    </div>
    <form class="campus-filters" id="directoryFilters"><label>Search <input type="search" name="query" placeholder="Name or interest"></label>
      <label>Category <select name="category"><option value="">All categories</option>${selectOptions(categories)}</select></label>
      <output aria-live="polite"></output></form><div class="campus-grid" id="directoryRows"></div>
    <p class="campus-note">Student group details from the <a href="${universityDirectory}">university directory</a>.</p>`);
  bindFilters("directoryFilters", "directoryRows", filters => {
    const query = filters.get("query").trim().toLowerCase();
    const category = filters.get("category");
    const matches = groups.filter(group => (!category || group.category === category) &&
      `${group.name} ${group.category} ${group.description}`.toLowerCase().includes(query));
    return {
      results: matches.length,
      markup: matches.map(group => `<a class="campus-card campus-directory-card${photoCard(group.id)}" href="#/${group.type === "Club" ? "clubs" : "committees"}/${esc(group.id)}">
      ${campusPhoto(group.id, false)}<div class="campus-card-content"><span class="campus-meta">${esc(group.type)} · ${esc(group.category)}</span><h2>${esc(group.name)}</h2><p>${esc(group.description)}</p><span class="campus-card-arrow" aria-hidden="true">↗</span></div></a>`).join("") || emptyState("No groups match your filters.")
    };
  });
}

function groupPage(type, id) {
  if (id === "sports-committee") type = "Committee";
  const data = demoState();
  const group = liveGroups(data).find(item => item.id === (clubAliases[id] || id) && (item.type === type || item.previousType === type));
  const back = action(type === "Club" ? "All clubs" : "All committees", type === "Club" ? "#/clubs" : "#/committees");
  if (!group) return campusPage("Group unavailable", "Student directory", "This profile could not be found.", back);
  const programme = programmeOrder(liveProgramme().filter(event => event.group === group.id), campusToday());
  const [convenor, deputy] = publicationSnapshot ? [group.convenor, group.deputy] : campusLeadership[group.id] || [];
  const links = publicationSnapshot ? group : { ...studentFestivalLinks[group.id], ...Object.fromEntries(groupLinks.filter(([key]) => safeWebUrl(group[key])).map(([key]) => [key, group[key]])) };
  campusPage(group.name, `${group.type} · ${group.category}`, group.description, `${campusPhoto(group.id)}<div class="campus-split">
    <div><h2 class="campus-heading">Events</h2>${programme.length ? eventRows(programme, data) : `<div class="campus-card"><p>Contact the group to ask about its meetings and upcoming activities.</p>${action("Browse campus events", "#/events")}</div>`}</div>
    <aside class="campus-card"><h2>Get in touch</h2>${group.email ? `<p><a href="mailto:${esc(group.email)}">${esc(group.email)}</a></p>` : ""}
    ${convenor || deputy ? `<dl class="campus-facts">${convenor ? `<div><dt>Convenor</dt><dd>${esc(convenor)}</dd></div>` : ""}${deputy ? `<div><dt>Deputy convenor</dt><dd>${esc(deputy)}</dd></div>` : ""}</dl>` : ""}
    ${group.activities ? `<h3>Activities</h3><p class="campus-lines">${esc(group.activities)}</p>` : ""}
    <p class="campus-document-links">${groupLinks.map(([key, label]) => safeWebUrl(links[key]) ? `<a href="${esc(safeWebUrl(links[key]))}">${label}</a>` : "").join("")}</p></aside></div>`, back);
}

function aboutCampusPage(shared) {
  const leads = [
    ["Convenor", "Yash Judal", "convener_student_government"],
    ["Deputy Convenor", "Dev Sanghani", "dy_convener_student_government"],
    ["Treasurer", "Madhav Bhatt", "treasurer_student_government"],
    ["Secretary", "Siddh Shah", "secretary_student_government"]
  ];
  const { settings } = shared || demoState();
  campusPage("About SBG", "Student Body Government", "The elected student government represents students, supports campus groups and coordinates student activities at DAU.", `
    ${campusPhoto("sbg-core-team")}
    <h2 class="campus-heading">Core team</h2><div class="campus-grid campus-team">${leads.map(([role, name, email]) => `<article class="campus-card">
      <p class="campus-meta">${role}</p><h3>${name}</h3><a href="mailto:${email}@dau.ac.in">Email the ${role.toLowerCase()}</a></article>`).join("")}</div>
    <section class="campus-spaced"><h2 class="campus-heading">How SBG works</h2><div class="campus-grid">
      <article class="campus-card"><h3>Student representation</h3><p>Committees bring student concerns about academics, hostels, the cafeteria and other parts of campus life to the university.</p>${action("Meet the committees", "#/committees")}</article>
      <article class="campus-card"><h3>Clubs and campus life</h3><p>DAU’s Dean (Students) directory lists 22 clubs and eight committees. They organise everything from club workshops to Synapse and Concours.</p>${action("Explore the clubs", "#/clubs")}</article>
      <article class="campus-card"><h3>Student elections</h3><p>The independent student Election Commission runs SBG elections and reports to the Dean (Students).</p>${action("Election Commission", electionCommission)}</article>
    </div></section><section class="campus-split campus-spaced"><article class="campus-card"><h2>Student resources</h2><ul class="campus-resource-links">
      <li><a href="${esc(studentHandbook)}">Student Handbook 2026–27 (PDF)</a></li><li><a href="${esc(universityCalendar)}">Academic calendar</a></li>
      <li><a href="${esc(settings.constitution || sbgGovernance)}">${settings.constitution ? "SBG constitution" : "SBG structure and responsibilities (PDF)"}</a></li></ul></article>
    <article class="campus-card"><h2>Contact SBG</h2><p><a href="mailto:sbg@dau.ac.in">sbg@dau.ac.in</a></p>
      <p><a href="${esc(settings.linkedin || sbgLinkedIn)}">SBG on LinkedIn</a></p><p><a href="${esc(universityDirectory)}">Dean (Students) directory</a></p></article></section>`, action("Explore the directory", "#/clubs-committees", true));
}
