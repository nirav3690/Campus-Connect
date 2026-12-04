const app = document.getElementById("app");
const menu = document.getElementById("menuOverlay");
const header = document.querySelector(".site-header");

const clubs = [
  ["01","ACM Student Chapter","Computing & technology"],
  ["02","Music Club","Performance & culture"],
  ["03","Photography Club","Visual arts & stories"],
  ["04","Robotics Club","Engineering & making"],
  ["05","Drama Club","Theatre & performance"],
  ["06","Sports Committee","Competition & community"]
];

function layout(content){ app.innerHTML = content; window.scrollTo({top:0,behavior:"instant"}); bindReveal(); }

function home(){
  layout(`
  <section class="hero">
    <div class="hero-media"></div>
    <div class="hero-content">
      <div class="eyebrow">Student Body Government · DAU</div>
      <h1>A campus<br>in <em>motion.</em></h1>
      <div class="hero-meta">
        <p>The people, ideas, clubs and moments that make life at Dhirubhai Ambani University more than a timetable.</p>
        <a class="arrow-link" href="#/about">Explore SBG <span class="arrow">→</span></a>
      </div>
    </div>
    <div class="scroll-cue">Scroll to explore ↓</div>
  </section>

  <section class="section blue reveal">
    <div class="manifesto">
      <div>
        <div class="section-kicker">01 — The idea</div>
        <h2 class="editorial-title">Campus is more than a <em>place.</em></h2>
      </div>
      <p class="lead">SBG is the student-facing layer of campus life: a place to discover communities, find events, shape experiences and keep the university moving.</p>
    </div>
    <div class="stat-grid">
      <div class="stat"><b>20+</b><span>Clubs & communities</span></div>
      <div class="stat"><b>10+</b><span>Committees</span></div>
      <div class="stat"><b>100+</b><span>Campus moments</span></div>
    </div>
  </section>

  <section class="section reveal">
    <div class="section-head"><div><div class="section-kicker">02 — Explore</div><h2 class="editorial-title">Find your <em>people.</em></h2></div><p class="lead">Move through the student ecosystem — from clubs and committees to events, spaces and stories.</p></div>
    <div class="explore-grid">
      <a class="explore-card" href="#/clubs"><span class="num">01</span><div><h3>Clubs</h3><p>Communities built around curiosity, craft and connection.</p></div><span class="card-arrow">↗</span></a>
      <a class="explore-card" href="#/events"><span class="num">02</span><div><h3>Events</h3><p>What is happening next — and what you missed.</p></div><span class="card-arrow">↗</span></a>
      <a class="explore-card" href="#/committees"><span class="num">03</span><div><h3>Committees</h3><p>The people behind the systems that make campus life happen.</p></div><span class="card-arrow">↗</span></a>
    </div>
  </section>

  <section class="section dark reveal">
    <div class="section-head"><div><div class="section-kicker">03 — Next up</div><h2 class="editorial-title">Something is <em>happening.</em></h2></div><a class="arrow-link" href="#/events">All events <span class="arrow">→</span></a></div>
    <div class="event-feature">
      <div class="event-image"><div class="event-placeholder">24</div></div>
      <div class="event-info"><div><div class="date">24 September 2026 · Workshop</div><h3>Design<br>Thinking</h3><p>A hands-on campus session exploring how observation, experimentation and iteration turn ideas into useful things.</p></div><a class="arrow-link" href="#/events/design-thinking">View event <span class="arrow">→</span></a></div>
    </div>
  </section>

  <section class="section reveal">
    <div class="section-head"><div><div class="section-kicker">04 — Communities</div><h2 class="editorial-title">Make something <em>yours.</em></h2></div><a class="arrow-link" href="#/clubs">Browse clubs <span class="arrow">→</span></a></div>
    <div class="horizontal">${clubs.slice(0,5).map(c=>`<a class="club-tile" href="#/clubs/${slug(c[2])}"><span class="club-no">${c[0]}</span><div><h3>${c[1]}</h3><p>${c[2]}</p></div><span class="arrow">→</span></a>`).join("")}</div>
  </section>

  <section class="section blue reveal">
    <div class="quote-section"><div class="section-kicker">05 — Student voice</div><div><p class="quote">“The best part of campus is the part <em>we create ourselves.</em>”</p><div class="quote-by">Student community · DAU</div></div></div>
  </section>

  <section class="section reveal">
    <div class="section-head"><div><div class="section-kicker">06 — Memory</div><h2 class="editorial-title">The <em>archive.</em></h2></div><a class="arrow-link" href="#/archive">Enter archive <span class="arrow">→</span></a></div>
    <div class="archive-list">${[2026,2025,2024,2023].map((y,i)=>`<a class="archive-row" href="#/archive/${y}"><span class="archive-year">${y}</span><span class="archive-name">${["New beginnings & new traditions","A year of ideas","Campus after dark","The stories that started it"][i]}</span><span class="archive-arrow">↗</span></a>`).join("")}</div>
  </section>

  <section class="section dark reveal"><h2 class="editorial-title">Make something<br><em>happen.</em></h2><br><a class="arrow-link" href="#/events">Start exploring <span class="arrow">→</span></a></section>
  `);
}

const routes = new Map([
  ["about", () => aboutCampusPage()], ["about-sbg", () => aboutCampusPage()],
  ["clubs", id => id ? groupPage("Club", id) : directoryPage("Club")],
  ["committees", id => id ? groupPage("Committee", id) : directoryPage("Committee")],
  ["clubs-committees", () => directoryPage()],
  ["events", (id, params) => id ? campusEventPage(id) : campusEventsPage(params)],
  ["calendar", (month, params) => campusCalendarPage(month, false, params.get("view") === "preview")], ["venues", (_, params) => campusVenuesPage(params)],
  ["booking", (_, params) => bookingFormPage(params)], ["book", (_, params) => bookingFormPage(params)],
  ["archive", (year, params) => campusArchivePage(year, params.get("view") === "preview")], ["login", (_, params) => signInPreview(params)],
  ["publishing", (view, params) => openPublishing(view, params)],
  ["workspace", () => workspacePage()], ["policy", () => bookingPolicyPage()],
  ["schedule", month => { if (requirePreview()) campusCalendarPage(month, true); }],
  ["my-bookings", () => requestListPage("bookings")], ["manage-events", () => requestListPage("events")],
  ["event-registration", (_, params) => eventFormPage(params)], ["reports", (_, params) => reportPage(params)],
  ["event-reports", (_, params) => reportPage(params)], ["archives", () => workspaceArchivePage()],
  ["members", (_, params) => membersPage(params)], ["committee", (_, params) => entityAdminPage("profile", params)],
  ["admin", (page, params) => {
    switch (page) {
      case "requests": return requestListPage("bookings", true);
      case "event-requests": return requestListPage("events", true);
      case "event-edit": return eventFormPage(params, true);
      case "event-reports": return reportPage(params, true);
      case "clubs": return entityAdminPage("groups", params);
      case "venues": return entityAdminPage("venues", params);
      case "settings": return workspaceSettingsPage();
      default: if (requirePreview(true)) workspacePage();
    }
  }]
]);

function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  const split = hash.indexOf("?");
  const path = split === -1 ? hash : hash.slice(0, split);
  const params = new URLSearchParams(split === -1 ? "" : hash.slice(split + 1));
  const [page, detail] = path.split("/").filter(Boolean);
  const render = routes.get(page);
  if (render) render(detail, params);
  else if (!page) { document.title = "SBG — DAU"; home(); }
  else campusPage("Page unavailable", "SBG portal", "This page could not be found.", action("Back to the homepage", "#/"));
}

let revealObserver;
function bindReveal() {
  revealObserver?.disconnect();
  const sections = document.querySelectorAll(".reveal");
  if (!sections.length) return;
  revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("visible");
      revealObserver.unobserve(entry.target);
    }
  }), { threshold: .08 });
  sections.forEach(section => revealObserver.observe(section));
}

const menuButton = document.getElementById("menuBtn");
const closeMenuButton = document.getElementById("closeMenu");
menuButton.setAttribute("aria-controls", menu.id);

function setMenu(open) {
  menu.classList.toggle("open", open);
  menu.setAttribute("aria-hidden", String(!open));
  menuButton.setAttribute("aria-expanded", String(open));
  menu.inert = !open;
  document.body.classList.toggle("menu-open", open);
}

setMenu(false);
menuButton.addEventListener("click", () => { setMenu(true); closeMenuButton.focus(); });
closeMenuButton.addEventListener("click", () => { setMenu(false); menuButton.focus(); });
menu.addEventListener("click", event => {
  if (event.target.closest("a")) { setMenu(false); menuButton.focus(); }
});
menu.addEventListener("keydown", event => {
  if (event.key === "Escape") { setMenu(false); menuButton.focus(); return; }
  if (event.key !== "Tab") return;
  const lastLink = [...menu.querySelectorAll("a")].at(-1);
  if (event.shiftKey && document.activeElement === closeMenuButton) { event.preventDefault(); lastLink.focus(); }
  else if (!event.shiftKey && document.activeElement === lastLink) { event.preventDefault(); closeMenuButton.focus(); }
});

window.addEventListener("hashchange", () => {
  if (menu.classList.contains("open")) setMenu(false);
  route();
  const heading = app.querySelector("h1");
  if (heading && app.querySelector(".campus-ui")) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
});
window.addEventListener("scroll", () => header.classList.toggle("scrolled", scrollY > 35));
document.addEventListener("DOMContentLoaded", () => { route(); void connectPublication(); }, { once: true });
