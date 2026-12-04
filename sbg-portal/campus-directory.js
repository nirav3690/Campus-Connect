function slug(x){return x.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"")}

// Public names and role inboxes from the university's Dean (Students) directory.
const campusGroups = [
  ["AI Club", "Technology", "ai_club", "Projects, workshops and peer learning in artificial intelligence."],
  ["Business Club", "Professional", "business_club", "Explore entrepreneurship, business strategy and case competitions."],
  ["Chess Club", "Games", "chess_club", "Learn the game, meet other players and compete together."],
  ["Cubing Club", "Games", "cubing_club", "Solve puzzles, practise speedcubing and share techniques."],
  ["Cyber Information and Network Security Club", "Technology", "cins_club", "Learn about cybersecurity and digital safety through student workshops."],
  ["Dance Club (DADC)", "Arts", "danceclub", "Train, choreograph and perform with other student dancers."],
  ["DAU Theatres Group", "Arts", "theatres", "Explore acting through stage plays, street plays, mime and solo performance."],
  ["Electronics Hobby Club", "Technology", "ehc", "Build and experiment with electronics in collaborative projects."],
  ["Film Club", "Arts", "film_club", "Discover film through campus screenings and discussions."],
  ["Google Developer Group", "Technology", "dsc", "Learn software development through talks, workshops and student projects."],
  ["Headrush: Quizzing Club", "Games", "quizzing", "Write and play quizzes with fellow trivia enthusiasts."],
  ["IEEE Student Branch", "Technology", "ieee", "Meet peers through engineering talks, projects and technical events."],
  ["Khelaiya Club", "Culture", "khelaiya_club", "Keep folk dance traditions active through practice and performances."],
  ["Microsoft Student Technical Club", "Technology", "microsoftclub", "Build software and learn through coding contests and open-source projects."],
  ["Muse — The Designing Club", "Arts", "muse", "Share design ideas, practise creative skills and learn with other designers."],
  ["Music Club", "Arts", "music_club", "Find musicians, join jam sessions and perform on campus."],
  ["Photography and Movie Making Club", "Arts", "pmmc", "Learn photography and filmmaking through workshops and photo walks."],
  ["Press Club", "Arts", "pressclub", "Write, edit and publish student stories through campus journalism."],
  ["Programming Club", "Technology", "programming-club", "Practise algorithms and competitive programming with peers."],
  ["Research Club", "Technology", "research_club", "Work on research ideas and learn from talks and interdisciplinary projects."],
  ["The Debating Society", "Culture", "debate_club", "Develop public speaking through debates, Model UN and competitions."],
  ["The Radio Club", "Arts", "radio", "Create audio programming and share student voices across campus."],
  ["Academic Committee", "Student services", "sbg_academics", "Represents students on academic matters and works with university administration."],
  ["Annual Festival Committee", "Events", "synapse", "Organises Synapse and initiatives including HackOut and YouthRun."],
  ["Cafeteria Management Committee", "Student services", "cmc", "Brings student cafeteria feedback to the university."],
  ["Cultural Committee", "Culture", "cultural", "Coordinates cultural activity and campus celebrations."],
  ["Hostel Management Committee", "Student services", "hmc", "Represents residents and coordinates feedback on hostel facilities."],
  ["Sports Committee", "Sports", "sports", "Organises campus leagues, inter-wing competitions and Concours."],
  ["Student Placement Cell", "Professional", "spc", "Helps coordinate placements and student career preparation."],
  ["TechSupport Committee", "Technology", "tech_support", "Represents student technology needs and supports the technical side of campus events."]
].map(([name, category, email, description], index) => ({
  id: slug(name), name, category, email: `${email}@dau.ac.in`, description, type: index < 22 ? "Club" : "Committee"
}));

const campusLeadership = {
  "ai-club": ["Jash Shah", "Sharvil Oza"], "business-club": ["Gaurav Meena", "Arav Vaitha"],
  "chess-club": ["Aarya Shah", "Kalp Shah"], "cubing-club": ["Het Dadhania", "Dhruvil Mehta"],
  "cyber-information-and-network-security-club": ["Hemal Ravrani", "Vidhan Chavda"], "dance-club-dadc": ["Shambhavi Singh", "Anushka Rawat"],
  "dau-theatres-group": ["Rishank Dudhat", "Gantavya Mayal"], "electronics-hobby-club": ["Kaushik Prajapati", "Parjanya Rajput"],
  "film-club": ["Ayushi Jani", "Ayush Popshetwar"], "google-developer-group": ["Abhishek Abbi", "Parth Vadodaria"],
  "headrush-quizzing-club": ["Shashwat Menon", "Ayush Popshetwar"], "ieee-student-branch": ["Rishi Shah", "Shrestha Thakkar"],
  "khelaiya-club": ["Yash Tarpara", "Malay Sidapara"], "microsoft-student-technical-club": ["Zeel Dadhaniya", "Brinda Sorathiya"],
  "muse-the-designing-club": ["Preksha Shah", "Rutvi Chauhan"], "music-club": ["Harsh Popatiya", "Varnika Chhawcharia"],
  "photography-and-movie-making-club": ["Ayush Gandhi", "Jeet Patel"], "press-club": ["Sharnam Shah", "Hemal Chavda"],
  "programming-club": ["Vraj K. Dobariya", "Devang S. Vaghani"], "research-club": ["Gulafsha Bhatti", "Dev Joshi"],
  "the-debating-society": ["Kkavy Dave", "Het Panchotiya"], "the-radio-club": ["Maulik Khoyani", "Nandini Gadhvi"],
  "academic-committee": ["Zeel Ghori", "Jas Mehta"], "annual-festival-committee": ["Rishabh Jain", "Devamm Patel"],
  "cafeteria-management-committee": ["Yug Tejani", "Prince Sojitra"], "cultural-committee": ["Ansh Garg", "Kavan Patel"],
  "hostel-management-committee": ["Dweep Kotecha", "Anushka Prajapati"], "sports-committee": ["Ishan Thakkar", "Ved Mungra"],
  "student-placement-cell": ["Rishit Unadkat", "Kartavya Akabari"], "techsupport-committee": ["Parshwa Modi", "Jainil Jagtap"]
};

if (typeof module !== "undefined" && module.exports) module.exports = { campusGroups, campusLeadership };
