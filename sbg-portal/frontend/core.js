const institutionName = "Dhirubhai Ambani University";
const councilName = "SBG";
const portalName = "SBG DAU";
const universityDirectory = "https://www.daiict.ac.in/dean-students";
const campusTimezone = "Asia/Kolkata";

const app = document.getElementById("app");
const menu = document.getElementById("menuOverlay");
const header = document.querySelector(".site-header");

// Preserve destination aliases emitted by the landing page.
const clubAliases = {
  "computing-technology": "programming-club",
  "acm-student-chapter": "programming-club",
  "performance-culture": "music-club",
  "visual-arts-stories": "photography-and-movie-making-club",
  "photography-club": "photography-and-movie-making-club",
  "engineering-making": "electronics-hobby-club",
  "robotics-club": "electronics-hobby-club",
  "theatre-performance": "dau-theatres-group",
  "drama-club": "dau-theatres-group"
};

const groupLinks = [
  ["website", "Website"],
  ["instagram", "Instagram"],
  ["linkedin", "LinkedIn"],
  ["youtube", "YouTube"]
];

const campusVenues = [
  ["Auditorium", "Performance", 300],
  ["Seminar Hall", "Indoor", 80],
  ["Amphitheatre", "Outdoor", 450],
  ["Student Activity Room", "Indoor", 40],
  ["Open Lawn", "Outdoor", 800]
].map(([name, category, capacity]) => ({
  id: slug(name),
  name,
  category,
  capacity,
  location: "DAU campus",
  active: true
}));

const campusEvents = [
  ["Design Thinking Workshop", "Workshop", "2026-09-24", "15:00", "17:00", "Seminar Hall", "Muse — The Designing Club", "Try observation, prototyping and testing in a hands-on design session."],
  ["Campus Open Mic", "Culture", "2026-09-29", "18:00", "20:00", "Amphitheatre", "Music Club", "Students share live music, poetry and spoken word."],
  ["Inter-College Hackathon", "Technology", "2026-10-03", "09:00", "18:00", "Auditorium", "Google Developer Group", "Team up to prototype a solution to a campus problem."],
  ["Photography Walk", "Arts", "2026-10-11", "16:00", "18:00", "Open Lawn", "Photography and Movie Making Club", "Practise composition and natural light on a campus photo walk."]
].map(([name, category, date, start, end, venue, group, description]) => ({
  id: slug(name),
  name,
  category,
  date,
  through: date,
  start,
  end,
  venues: [slug(venue)],
  group: slug(group),
  description,
  audience: "Open for all",
  status: "Approved"
}));

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function shortDate(date, options = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function campusToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: campusTimezone }).format(new Date());
}

function programmeEnded(event, today, clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: campusTimezone }).format(new Date())) {
  return event.through < today || (event.through === today && Boolean(event.end) && event.end < clock);
}

function dateSpan(item) {
  return item.date === item.through ? shortDate(item.date) : `${shortDate(item.date)} – ${shortDate(item.through)}`;
}

function timeSpan(item) {
  return `${item.start}–${item.end} IST`;
}

function action(label, href, primary = false) {
  return `<a class="campus-button${primary ? " primary" : ""}" href="${esc(href)}">${esc(label)} <span aria-hidden="true">→</span></a>`;
}

function selectOptions(values, selected) {
  return values.map(option => {
    const [value, label] = Array.isArray(option) ? option : [option, option];
    return `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;
  }).join("");
}

function emptyState(message) {
  return `<p class="campus-empty">${esc(message)}</p>`;
}

function safeWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function campusPhoto(id, withCredit = true) {
  const photo = campusPhotos[id];
  if (!photo?.src || !photo.alt) return "";
  const source = safeWebUrl(photo.source);
  return `<figure class="campus-photo"><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy" decoding="async"${photo.position ? ` style="object-position:${esc(photo.position)}"` : ""}>
    ${withCredit && (source || photo.credit) ? `<figcaption>${source ? `<a href="${esc(source)}">${esc(photo.credit || "Photo source")}</a>` : esc(photo.credit)}</figcaption>` : ""}</figure>`;
}

function photoCard(id) {
  return campusPhotos[id]?.src && campusPhotos[id]?.alt ? " has-photo" : "";
}

function campusPage(title, kicker, intro, markup, actions = "") {
  document.title = `${title} | ${portalName}`;
  layout(`<div class="campus-ui"><section class="campus-hero"><div class="campus-width">
    <p class="section-kicker">${esc(kicker)}</p><h1>${esc(title)}</h1><p class="campus-intro">${esc(intro)}</p>
    ${actions ? `<div class="campus-actions">${actions}</div>` : ""}
  </div></section><section class="campus-body campus-width">${markup}</section></div>`);
}

function bindFilters(formId, rowsId, render) {
  const form = document.getElementById(formId);
  const rows = document.getElementById(rowsId);
  const refresh = () => {
    const { results, markup } = render(new FormData(form));
    rows.innerHTML = markup;
    form.querySelector("output").textContent = `${results} ${results === 1 ? "result" : "results"}`;
  };
  form.addEventListener("input", refresh);
  form.addEventListener("submit", event => event.preventDefault());
  refresh();
  return refresh;
}

function focusFeedback(element, message) {
  element.textContent = message;
  element.hidden = !message;
  if (message) element.focus();
}

function formError(form, message) {
  const el = form.querySelector("[data-form-error]");
  if (!el) return;
  el.setAttribute("role", "alert");
  focusFeedback(el, message);
}

function feedback() {
  return `<p class="campus-feedback" data-form-error role="alert" tabindex="-1" hidden></p>`;
}

function submitButton(label) {
  return `<button class="campus-button primary" type="submit">${esc(label)} <span aria-hidden="true">→</span></button>`;
}

function badge(status) {
  return `<span class="campus-status status-${esc(slug(status))}">${esc(status)}</span>`;
}

function downloadCsv(filename, columns, rows) {
  const encodeCell = value => {
    const cell = String(value ?? "");
    const guarded = /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
    return `"${guarded.replaceAll('"', '""')}"`;
  };
  const file = new Blob([[columns, ...rows].map(row => row.map(encodeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

