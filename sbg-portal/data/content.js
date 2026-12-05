const universityEvents = "https://www.daiict.ac.in/index.php/events";
const universityCalendar = "https://www.daiict.ac.in/academic-calendar";
const studentHandbook = "https://www.daiict.ac.in/sites/default/files/other-files/Student_Handbook_2026.pdf";
const electionCommission = "https://elections.daiict.ac.in/";
const sbgLinkedIn = "https://www.linkedin.com/company/student-government-dau/";
const sbgGovernance = "https://www.daiict.ac.in/sites/default/files/other-files/05/5.3.2_1675206228_9387.pdf";
const campusMap = "https://www.daiict.ac.in/sites/default/files/other-files/Software_Systems_2022.pdf#page=12";

const annualReport2022 = "https://www.daiict.ac.in/sites/default/files/other-files/Annual-Report_2022-23.pdf";
const annualReport2023 = "https://www.daiict.ac.in/sites/default/files/other-files/DA-IICT_Annual-Report_2023-24_Final_2025.pdf";
const annualReport2024 = "https://www.daiict.ac.in/sites/default/files/other-files/DAU-Annual-Report_2024-25.pdf";
const synapseInstagram = "https://www.instagram.com/synapsedaiict/";
const synapseRunListings = "https://allevents.in/org/synapse-daiict/25058862";

const studentFestivalLinks = {
  "annual-festival-committee": { instagram: synapseInstagram },
  "ieee-student-branch": { website: "https://www.ifest26.in/" },
  "sports-committee": { website: "https://concours-26.vercel.app/" },
  "film-club": { instagram: "https://www.instagram.com/filmclub_daiict/" }
};

const festivalFeatures = ["synapse-2026", "concours-2026", "ifest-2026"];

const publishedEvents = [
  { id: "irses-2027", name: "IEEE IRSES 2027", category: "Conference", date: "2027-02-19", through: "2027-02-21",
    description: "A research conference on resilient and sustainable energy systems, including smart grids, AI applications and circular energy technologies.",
    source: "https://daiict.ac.in/events/7160" },
  { id: "sustainable-smart-electronics-2026", name: "Sustainable Smart Electronics and Intelligent Systems", category: "Workshop", date: "2026-12-09", through: "2026-12-11",
    description: "Three days of expert talks and practical demonstrations on sustainable electronics, flexible devices and intelligent sensing.",
    source: "https://daiict.ac.in/index.php/events/7215" },
  { id: "ai-in-basic-sciences-2026", name: "AI in Basic Sciences", category: "Workshop", date: "2026-12-05", through: "2026-12-06",
    description: "A two-day workshop on AI applications in healthcare and drug discovery, with hands-on sessions in medical imaging and modelling.",
    source: "https://daiict.ac.in/events/7208" },
  { id: "youthrun-2026", name: "YouthRun ’26", category: "Community", date: "2026-11-01",
    group: "annual-festival-committee", time: "6 am IST", description: "The Synapse team’s 7 km run brought runners to DAU to support a cleaner Gujarat and a more sustainable future.",
    source: synapseRunListings },
  { id: "concours-2026", name: "Concours ’26", category: "Sports", date: "2026-10-29", through: "2026-11-01",
    group: "sports-committee", description: "DAU’s inter-collegiate sports festival combined four days of competition with recreational events and evening entertainment.",
    source: "https://www.daiict.ac.in/events/7199", programme: "https://concours-26.vercel.app/" },
  { id: "ifest-2026", name: "iFest ’26", category: "Technology", date: "2026-10-23", through: "2026-10-25",
    group: "ieee-student-branch", description: "The IEEE Student Branch’s Astral Continuum edition brought together robotics, coding competitions, workshops and student-led showcases.",
    source: "https://www.ifest26.in/" },
  { id: "hackout-2026", name: "HackOut ’26", category: "Technology", date: "2026-09-11", through: "2026-09-13",
    group: "annual-festival-committee", description: "Shortlisted teams came to campus to develop prototypes and present their work through several rounds of evaluation.",
    source: "https://unstop.com/hackathons/hackout26-dhirubhai-ambani-institute-of-information-and-communication-technology-da-iict-gandhinagar-1729614/amp" },
  { id: "synapse-2026", name: "Synapse ’26", category: "Culture", date: "2026-02-26", through: "2026-03-01",
    group: "annual-festival-committee", description: "The Joker’s Realm edition paired four days of student competitions and creative events with evening performances.",
    source: synapseInstagram, programme: "https://synapse.neelkhatri.tech/" },
  { id: "synapse-nexus-night-2026", name: "Synapse Nexus Night", category: "Culture", date: "2026-01-10", through: "2026-01-11", time: "8 pm start (IST)",
    group: "annual-festival-committee", description: "Aditya Gadhvi performed at DAU to open the 2026 pre-Synapse programme.", source: "https://all.events/go/80002457636794" },
  { id: "youthrun-2025", name: "YouthRun ’25", category: "Community", date: "2025-11-09", time: "6 am IST",
    group: "annual-festival-committee", description: "The Synapse team’s community run focused on a greener future and youth safety.", source: synapseRunListings },
  { id: "hackout-2025", name: "HackOut ’25", category: "Technology", date: "2025-08-29", through: "2025-08-31",
    group: "annual-festival-committee", description: "A 72-hour hackathon where students worked on ideas around blue carbon ecosystems and green hydrogen.", source: "https://www.daiict.ac.in/news/6895" },
  { id: "synapse-2025", name: "Synapse ’25", category: "Culture", date: "2025-02-20", through: "2025-02-23",
    group: "annual-festival-committee", description: "DAU’s flagship techno-cultural festival brought student competitions, creative work and live performances to campus.", source: `${annualReport2024}#page=72` },
  { id: "raaga-rhyme-2025", name: "Raaga & Rhyme", category: "Culture", date: "2025-01-28",
    group: "cultural-committee", description: "The Cultural Committee brought together student performances in music and poetry.", source: `${annualReport2024}#page=72` },
  { id: "youthrun-2024", name: "YouthRun ’24", category: "Community", date: "2024-11-17", time: "6 am IST",
    group: "annual-festival-committee", description: "A campus community run organised by the Synapse team around the theme of sustainability.", source: synapseRunListings },
  { id: "hackout-2024", name: "HackOut ’24", category: "Technology", date: "2024-08-09", through: "2024-08-11",
    group: "annual-festival-committee", description: "Students worked in teams to turn ideas into prototypes over three days.", source: `${annualReport2023}#page=96` },
  { id: "synapse-2024", name: "Synapse ’24", category: "Culture", date: "2024-02-22", through: "2024-02-25",
    group: "annual-festival-committee", description: "Four days of cultural exchange, competitions and live performances at DA-IICT.", source: `${annualReport2023}#page=96` },
  { id: "youthrun-2023", name: "YouthRun ’23", category: "Community", date: "2023-10-29",
    group: "annual-festival-committee", description: "The pre-Synapse 7 km run drew participants from Gandhinagar and Ahmedabad to raise awareness of road safety.", source: `${annualReport2023}#page=96` },
  { id: "synapse-2023", name: "Synapse ’23", category: "Culture", date: "2023-03-16", through: "2023-03-19",
    group: "annual-festival-committee", description: "Student artists, designers and performers came together for the annual cultural festival.", source: `${annualReport2022}#page=70` },
  { id: "concours-2022", name: "Concours ’22", category: "Sports", date: "2022-11-03", through: "2022-11-06",
    group: "sports-committee", description: "The four-day sports festival drew teams from colleges across India.", source: `${annualReport2022}#page=69` }
].map(event => ({ through: event.date, venue: "DAU campus, Gandhinagar", ...event }));

const campusSpaces = [
  { id: "open-air-theatre", name: "Open Air Theatre", category: "Outdoor performance", description: "Campus venue used for performances, screenings and university ceremonies.", source: campusMap },
  { id: "lecture-theatres", name: "Lecture theatres", category: "Indoor teaching spaces", description: "DAU’s published facilities include three lecture theatres. Confirm the room and its capacity with the organiser for a specific event.", source: "https://daiict.ac.in/sites/default/files/other-files/annual-report-2024-25-25326.pdf#page=103" },
  { id: "sports-grounds", name: "Sports grounds and courts", category: "Outdoor recreation", description: "The campus plan shows the main playing ground, basketball court and volleyball court.", source: campusMap }
];

// Add supplied photos here by page or event ID. Store the image under assets/.
// Each record takes src, alt, and optional credit, source and position fields.
const campusPhotos = {};

if (typeof module !== "undefined" && module.exports) {
  module.exports = { publishedEvents, festivalFeatures, studentFestivalLinks, campusSpaces };
}
