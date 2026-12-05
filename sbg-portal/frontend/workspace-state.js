const demoKey = "sbg-dau-frontend-preview-v1";
const demoRoleKey = "sbg-dau-preview-role";
const bookingWindows = { "Closed club": 1, "Co-curricular": 14, "Open for all": 20 };
const eventCategories = ["Arts", "Culture", "Professional", "Sports", "Technology", "Workshop", "Other"];
const defaultDemoGroup = "muse-the-designing-club";
const statusOptions = ["Pending", "Approved", "Rejected", "Cancelled"];
let unsavedDemoState;
let temporaryRole;

function dayShift(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function initialDemoState() {
  const sampleDate = dayShift(campusToday(), 24);
  const common = { date: sampleDate, through: sampleDate, group: defaultDemoGroup, audience: "Open for all" };
  return {
    groups: campusGroups,
    venues: campusVenues.map((venue, index) => ({ ...venue, approval: index === 3 || index === 4 ? "Automatic" : "Manual" })),
    events: [
      ...campusEvents,
      {
        ...common,
        id: "campus-zine-lab",
        name: "Campus Zine Lab",
        category: "Workshop",
        description: "A hands-on session on writing, illustrating and folding a small campus publication.",
        start: "14:00",
        end: "16:00",
        venues: ["seminar-hall"],
        status: "Approved"
      },
      {
        ...common,
        id: "design-showcase",
        name: "Student Design Showcase",
        category: "Arts",
        description: "A display of student-led design and illustration projects.",
        start: "17:00",
        end: "19:00",
        venues: ["auditorium"],
        status: "Pending"
      }
    ],
    bookings: [
      { ...common, id: "preview-booking-approved", name: "Campus Zine Lab", start: "14:00", end: "16:00", venues: ["seminar-hall"], eventId: "campus-zine-lab", attendees: 35, mode: "daily", status: "Approved" },
      { ...common, id: "preview-booking-pending", name: "Student Design Showcase", start: "17:00", end: "19:00", venues: ["auditorium"], eventId: "design-showcase", attendees: 70, mode: "daily", status: "Pending" }
    ],
    members: [
      { id: "preview-member", group: defaultDemoGroup, name: "Demo Convenor", role: "Convenor", email: "convenor@example.invalid", since: "2026-08-01", status: "Active" }
    ],
    reports: [],
    exemptions: [],
    archived: [],
    settings: { constitution: "", linkedin: "", reportTemplate: "", awardsTemplate: "" }
  };
}

function demoState() {
  if (unsavedDemoState) return unsavedDemoState;
  try {
    const raw = localStorage.getItem(demoKey);
    if (raw) return JSON.parse(raw);
  } catch { /* The preview also runs with browser storage disabled. */ }
  return initialDemoState();
}

function saveDemo(data) {
  try {
    localStorage.setItem(demoKey, JSON.stringify(data));
    unsavedDemoState = undefined;
  } catch {
    unsavedDemoState = data;
  }
}

function demoRole() {
  if (temporaryRole !== undefined) return temporaryRole;
  try {
    const role = sessionStorage.getItem(demoRoleKey);
    return role === "admin" || role === "club" ? role : "";
  } catch {
    return "";
  }
}

function setDemoRole(role) {
  temporaryRole = role;
  try { sessionStorage.setItem(demoRoleKey, role); } catch { /* Keep the role for this page load. */ }
}

function newDemoId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function replaceRecord(records, item) {
  const index = records.findIndex(record => record.id === item.id);
  if (index === -1) records.push(item);
  else records[index] = item;
}

function groupNames(id, data = demoState()) {
  return data.groups.find(group => group.id === id)?.name ?? councilName;
}

function venueNames(ids, data = demoState()) {
  return ids.map(id => data.venues.find(venue => venue.id === id)?.name ?? "Former venue").join(", ");
}

