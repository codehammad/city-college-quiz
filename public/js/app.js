// Simple browser code: show a page, ask the server for data, then update the screen.
const root = document.getElementById("app");
let currentUser = null;
let loginRole = "admin";
let quiz = null;
let quizIndex = 0;
let quizTimer = null;
let pendingNotice = null;

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character],
  );
}
function dateText(value) {
  return value ? new Date(value).toLocaleString() : "—";
}
function button(text, action, kind = "primary") {
  if (text === "Edit")
    return `<button class="icon-btn edit-record" title="Edit" data-action="${action}"><i class="fa-solid fa-pen"></i></button>`;
  if (text === "Delete")
    return `<button class="icon-btn danger" title="Delete" data-action="${action}"><i class="fa-regular fa-trash-can"></i></button>`;
  return `<button class="btn btn-${kind} btn-sm" data-action="${action}">${text}</button>`;
}
function pageTable(headers, rows) {
  return `<div class="table-responsive"><table class="table align-middle"><thead><tr>${headers.map((head) => `<th>${head}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td class="empty" colspan="${headers.length}">No records yet.</td></tr>`}</tbody></table></div>`;
}
async function api(url, options = {}) {
  const response = await fetch("/api" + url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && url !== "/login") {
    currentUser = null;
    showLogin();
    throw new Error(data.error || "Please sign in again.");
  }
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
async function notifyWork(work) {
  showNotice("Saving…");
  try {
    const result = await work();
    pendingNotice = result.message || "Saved.";
    return result;
  } catch (error) {
    showNotice(error.message, "error");
    throw error;
  }
}
function showNotice(message, kind = "") {
  let box = document.getElementById("notice");
  if (!box) {
    box = document.createElement("div");
    box.id = "notice";
    root.prepend(box);
  }
  box.className =
    "alert " +
    (kind === "error"
      ? "alert-danger"
      : kind === "success"
        ? "alert-success"
        : "alert-info") +
    " py-2";
  box.textContent = message;
  if (kind === "success") setTimeout(() => box.remove(), 3000);
}
function showLogin() {
  if (quizTimer) clearInterval(quizTimer);
  root.innerHTML = `<main class="login-shell"><section class="login-art"><a class="brand light" href="/"><span class="brand-logo"><img src="/images/logo.jpg" alt="City College"></span><span><b>City College</b><small>Quiz System</small></span></a><div class="art-copy"><div class="eyebrow">KNOWLEDGE · TEAMWORK · EXCELLENCE</div><h1>Connect Campuses.<br><span>Compete as One.</span></h1><p>The college-wide quiz platform built to bring bright minds together.</p><ul><li><i class="fa-solid fa-building-columns"></i> Campuses across your college</li><li><i class="fa-solid fa-people-group"></i> Teams competing together</li><li><i class="fa-solid fa-trophy"></i> Live competitions and results</li></ul></div><div class="art-orb orb-one"></div><div class="art-orb orb-two"></div></section><section class="login-side"><form id="login-form" class="login-card"><div class="login-icon"><i class="fa-solid fa-shield-halved"></i></div><h2>${loginRole === "admin" ? "Admin Login" : "Team Login"}</h2><p class="muted">Access your City College quiz dashboard</p><div class="role-tabs"><a href="#" class="${loginRole === "admin" ? "on" : ""}" data-role="admin">Admin</a><a href="#" class="${loginRole === "team" ? "on" : ""}" data-role="team">Team</a></div><div id="login-error"></div><div class="mb-3"><label class="form-label">Username</label><div class="input-icon"><i class="fa-regular fa-user"></i><input class="form-control" name="username" placeholder="Enter your username" autocomplete="username" required></div></div><div class="mb-3"><label class="form-label">Password</label><div class="input-icon"><i class="fa-solid fa-lock"></i><input class="form-control" name="password" type="password" placeholder="Enter password" autocomplete="current-password" required></div></div><button class="btn btn-primary w-100 py-2">Sign in <i class="fa-solid fa-arrow-right ms-2"></i></button><div class="login-foot">Secure access for City College participants</div></form></section></main>`;
}
function shell(title, active, body) {
  const adminLinks = [
    ["Dashboard", "#dashboard", "fa-chart-line"],
    ["Campuses", "#campuses", "fa-building-columns"],
    ["Teams", "#teams", "fa-people-group"],
    ["Competitions", "#competitions", "fa-trophy"],
    ["Questions", "#questions", "fa-circle-question"],
    ["Results", "#results", "fa-chart-simple"],
  ];
  const teamLinks = [
    ["Dashboard", "#dashboard", "fa-chart-line"],
    ["My Results", "#results", "fa-chart-simple"],
  ];
  const links = currentUser.role === "admin" ? adminLinks : teamLinks;
  const avatar = currentUser.profilePhoto
    ? `<img src="${escapeHtml(currentUser.profilePhoto)}" alt="">`
    : escapeHtml((currentUser.name || "A").slice(0, 1).toUpperCase());
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="#dashboard">
          <span class="brand-logo"><img src="/images/logo.jpg" alt="City College"></span>
          <span><b>City College</b><small>Quiz System</small></span>
        </a>
        <nav>${links
          .map(
            ([label, href, icon]) =>
              `<a class="nav-link ${active === label ? "selected" : ""}" href="${href}"><i class="fa-solid ${icon}"></i>${label}</a>`,
          )
          .join("")}</nav>
        <div class="side-bottom">
          <a class="side-setting ${active === "Settings" ? "selected" : ""}" href="#settings"><i class="fa-solid fa-gear"></i> Settings</a>
          <button class="logout" data-action="logout"><i class="fa-solid fa-arrow-right-from-bracket"></i> Logout</button>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="mobile-brand">City College <span>Quiz System</span></div>
          <span class="top-spacer"></span>
          <div class="profile-control">
            <button class="profile-trigger" data-action="profile-toggle" aria-expanded="false">
              <span class="avatar">${avatar}</span>
              <span class="admin-label"><b>${escapeHtml(currentUser.name)}</b><small>${escapeHtml(currentUser.role === "admin" ? "Administrator" : currentUser.campus || "Team")}</small></span>
              <i class="profile-arrow fa-solid fa-chevron-down"></i>
            </button>
            <div class="profile-dropdown" id="profile-dropdown" hidden>
              <a href="#settings"><i class="fa-regular fa-user"></i> Profile settings</a>
              <a href="#" data-action="logout"><i class="fa-solid fa-arrow-right-from-bracket"></i> Logout</a>
            </div>
          </div>
        </header>
        <div class="content">
          <div class="page-heading"><div><h1>${title}</h1><p>${currentUser.role === "team" ? escapeHtml(currentUser.campus || "Your team") : "City College Quiz System"}</p></div></div>
          <div id="notice"></div>${body}
        </div>
      </main>
    </div>`;
  if (pendingNotice) {
    const message = pendingNotice;
    pendingNotice = null;
    showNotice(message, "success");
  }
}
function statCard(label, value, color, icon) {
  return `<div class="stat-card ${color}"><div class="stat-icon"><i class="fa-solid ${icon}"></i></div><span>${label}</span><strong>${value}</strong><small>Across City College</small></div>`;
}

async function loadDashboard() {
  const data = await api("/dashboard");
  if (currentUser.role === "team") {
    const rows = data.competitions
      .map(
        (item) =>
          `<tr><td><b>${escapeHtml(item.title)}</b></td><td>${escapeHtml(item.category)}</td><td>${dateText(item.start_at)}</td><td>${item.duration_minutes} minutes</td><td>${item.submitted_at ? "Submitted" : `<button class="btn btn-primary btn-sm" data-quiz="${item.id}">Open quiz</button>`}</td></tr>`,
      )
      .join("");
    shell(
      "Team Dashboard",
      "Dashboard",
      `<section class="panel"><div class="panel-head"><div><h3>Competitions</h3><small>Quizzes assigned to your team</small></div></div>${pageTable(["Competition", "Category", "Start", "Duration", "Action"], rows)}</section>`,
    );
    return;
  }
  const stats = data.stats;
  const rows = data.recent
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.title)}</td><td>${dateText(item.start_at)}</td><td>${escapeHtml(item.status)}</td></tr>`,
    )
    .join("");
  shell(
    "Dashboard",
    "Dashboard",
    `<div class="stat-grid">${statCard("Campuses", stats.campuses, "blue", "fa-building-columns")}${statCard("Total Teams", stats.teams, "green", "fa-people-group")}${statCard("Competitions", stats.competitions, "purple", "fa-trophy")}${statCard("Total Questions", stats.questions, "orange", "fa-circle-question")}</div><section class="panel mt-4"><div class="panel-head"><div><h3>Recent competitions</h3><small>Your latest quiz activity</small></div><a href="#competitions">View all</a></div>${pageTable(["Competition", "Start date", "Status"], rows)}</section>`,
  );
}
async function loadCampuses() {
  const campuses = await api("/campuses");
  const rows = campuses
    .map(
      (campus, index) =>
        `<tr><td>${index + 1}</td><td><b><i class="fa-solid fa-building-columns campus-icon me-2"></i>${escapeHtml(campus.name)}</b></td><td>${escapeHtml(campus.location)}</td><td><span class="badge-status ${campus.is_active ? "live" : "draft"}">${campus.is_active ? "Active" : "Inactive"}</span></td><td>${campus.teams}</td><td><button class="icon-btn" title="Edit campus" data-action="edit-campus:${campus.id}" data-name="${escapeHtml(campus.name)}" data-location="${escapeHtml(campus.location)}"><i class="fa-solid fa-pen"></i></button> ${button(campus.is_active ? "Deactivate" : "Activate", `campus-status:${campus.id}`, "outline-primary")} ${campus.teams ? "" : button("Delete", `delete-campus:${campus.id}`, "outline-danger")}</td></tr>`,
    )
    .join("");
  shell(
    "Campuses",
    "Campuses",
    `<section class="panel"><div class="panel-head"><div><h3>Campuses</h3><small>Manage college campuses. Add as many as needed.</small></div><button class="btn btn-primary" data-action="show-add-campus"><i class="fa-solid fa-plus me-2"></i>Add campus</button></div><form id="campus-form" class="row g-3 d-none"><div class="col-md-5"><label class="form-label">Campus name</label><input name="name" class="form-control" required></div><div class="col-md-5"><label class="form-label">Location</label><input name="location" class="form-control" required></div><div class="col-md-2 d-flex align-items-end"><button class="btn btn-primary">Save campus</button></div></form><div class="table-responsive"><table class="table align-middle"><thead><tr><th>#</th><th>Campus name</th><th>Location</th><th>Status</th><th>Teams</th><th>Actions</th></tr></thead><tbody>${rows || `<tr><td class="empty" colspan="6">No campuses added yet.</td></tr>`}</tbody></table></div></section>`,
  );
}
async function loadTeams() {
  const data = await api("/teams");
  const campusOptions = data.campuses
    .map(
      (campus) =>
        `<option value="${campus.id}">${escapeHtml(campus.name)}</option>`,
    )
    .join("");
  const rows = data.teams
    .map(
      (team) =>
        `<tr><td><b>${escapeHtml(team.team_name)}</b></td><td>${escapeHtml(team.campus)}</td><td>${escapeHtml(team.username)}</td><td><span class="badge-status ${team.is_active ? "live" : "draft"}">${team.is_active ? "Active" : "Inactive"}</span></td><td><button class="icon-btn me-1" title="Edit team" data-action="edit-team:${team.id}" data-name="${escapeHtml(team.team_name)}" data-username="${escapeHtml(team.username)}" data-campus-id="${team.campus_id}"><i class="fa-solid fa-pen"></i></button> ${button(team.is_active ? "Deactivate" : "Activate", `team-status:${team.id}`, "outline-primary")} ${button("Delete", `delete-team:${team.id}`, "outline-danger")}</td></tr>`,
    )
    .join("");
  shell(
    "Teams",
    "Teams",
    `<section class="panel"><div class="panel-head"><div><h3>Teams</h3><small>One team is allowed per campus</small></div><button class="btn btn-primary" data-action="show-add-team" ${campusOptions ? "" : "disabled"}><i class="fa-solid fa-plus me-2"></i>Add team</button></div>${campusOptions ? `<form id="team-form" class="row g-3 d-none"><div class="col-md-6"><label class="form-label">Team name</label><input name="team_name" class="form-control" required></div><div class="col-md-6"><label class="form-label">Campus</label><select name="campus_id" class="form-select" required>${campusOptions}</select></div><div class="col-md-6"><label class="form-label">Login username</label><input name="username" class="form-control" required></div><div class="col-md-6"><label class="form-label">Team password (default: cityteam123)</label><input name="password" class="form-control" placeholder="Leave empty for default"></div><div class="col-12"><button class="btn btn-primary">Register team</button></div></form>` : `<p>All active campuses already have a team. Add another campus first if needed.</p>`}<div class="table-responsive"><table class="table align-middle"><thead><tr><th>Team</th><th>Campus</th><th>Username</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows || `<tr><td class="empty" colspan="5">No teams registered. Add a team to get started.</td></tr>`}</tbody></table></div></section>`,
  );
}
async function loadSettings() {
  const data = await api("/settings");
  const account = data.account;
  const preview = account.profile_photo
    ? `<img src="${escapeHtml(account.profile_photo)}" alt="Current profile photo">`
    : `<span><i class="fa-regular fa-user"></i></span>`;
  const details =
    account.role === "admin"
      ? `<form id="admin-profile-form"><label class="form-label" for="full_name">Display name</label><input id="full_name" class="form-control" name="name" value="${escapeHtml(account.name)}" minlength="2" maxlength="120" required><button class="btn btn-primary mt-3">Save profile</button></form>`
      : `<div><span>Team name</span><b>${escapeHtml(account.name)}</b></div><div><span>Campus</span><b>${escapeHtml(account.campus)}</b></div>`;
  shell(
    "Settings",
    "Settings",
    `<div class="settings-grid"><section class="panel settings-card"><div class="settings-heading"><span class="settings-icon"><i class="fa-regular fa-user"></i></span><div><h3>Account profile</h3><small>Your account details</small></div></div><div class="profile-photo-section"><div class="profile-photo-preview" id="photo-preview">${preview}</div><form id="profile-photo-form"><label class="form-label" for="profile_photo">Profile photo</label><input id="profile_photo" class="form-control" type="file" name="profile_photo" accept="image/jpeg,image/png,image/webp" required><small class="settings-help">JPG, PNG, or WebP. Maximum size: 4 MB.</small><div id="photo-message" class="profile-photo-message" aria-live="polite"></div><button class="btn btn-primary mt-2"><i class="fa-solid fa-upload me-2"></i>Upload photo</button></form></div><div class="account-details"><div><span>Username</span><b>${escapeHtml(account.username)}</b></div>${details}</div></section></div>`,
  );
}
async function loadCompetitions() {
  const data = await api("/competitions");
  const teams = data.teams
    .map(
      (team) =>
        `<label class="team-choice"><input type="checkbox" name="team_ids" value="${team.id}"><span><b>${escapeHtml(team.team_name)}</b><small>${escapeHtml(team.campus)}</small></span></label>`,
    )
    .join("");
  const rows = data.competitions
    .map(
      (item) =>
        `<tr><td><b>${escapeHtml(item.title)}</b><br><small>${escapeHtml(item.category)}</small></td><td>${dateText(item.start_at)}</td><td>${item.duration_minutes} min</td><td><select class="form-select form-select-sm d-inline-block w-auto" data-status="${item.id}">${["Draft", "Scheduled", "Live", "Completed"].map((status) => `<option ${item.status === status ? "selected" : ""}>${status}</option>`).join("")}</select> <button class="btn btn-primary btn-sm" data-action="save-status:${item.id}">Save</button></td><td><button class="icon-btn me-1" title="Edit competition" data-action="edit-competition:${item.id}"><i class="fa-solid fa-pen"></i></button> ${button("Delete", `delete-competition:${item.id}`, "outline-danger")}</td></tr>`,
    )
    .join("");
  shell(
    "Competitions",
    "Competitions",
    `<section class="panel"><div class="panel-head"><h3>Create competition</h3><small>Set the quiz time, then select participating teams.</small></div><form id="competition-form"><div class="row g-3"><div class="col-md-6"><label class="form-label">Competition title</label><input class="form-control" name="title" required></div><div class="col-md-6"><label class="form-label">Subject / category</label><input class="form-control" name="category" required></div><div class="col-md-6"><label class="form-label">Start date and time</label><input class="form-control" name="start_at" type="datetime-local" required></div><div class="col-md-6"><label class="form-label">Duration (minutes)</label><input class="form-control" name="duration_minutes" type="number" min="1" max="180" value="20" required></div><div class="col-md-6"><label class="form-label">Marks per correct answer</label><input class="form-control" name="marks_per_question" type="number" min="1" value="1"></div><div class="col-md-6"><label class="form-label">Results release</label><select class="form-select" name="results_release"><option value="immediate">Immediately</option><option value="after_competition">After competition is completed</option></select></div><div class="col-12"><label class="form-label">Description</label><textarea class="form-control" name="description"></textarea></div><div class="col-12"><label class="form-label">Participating teams</label><div class="team-select">${teams || "No active teams available."}</div></div><div class="col-12"><button class="btn btn-primary">Create competition</button></div></div></form></section><section class="panel">${pageTable(["Competition", "Start", "Duration", "Status", "Actions"], rows)}</section>`,
  );
}
async function loadQuestions() {
  const data = await api("/questions");
  const competitionOptions = data.competitions
    .map(
      (item) => `<option value="${item.id}">${escapeHtml(item.title)}</option>`,
    )
    .join("");
  const rows = data.questions
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.question_text)}</td><td>${escapeHtml(item.competition)}</td><td>${item.option_count}</td><td><button class="icon-btn me-1" title="Edit question" data-action="edit-question:${item.id}"><i class="fa-solid fa-pen"></i></button> ${button("Delete", `delete-question:${item.id}`, "outline-danger")}</td></tr>`,
    )
    .join("");
  shell(
    "Questions",
    "Questions",
    `<section class="panel"><div class="panel-head"><div><h3>Add a question</h3><small>Questions lock after a team starts the quiz.</small></div></div>${competitionOptions ? `<form id="question-form"><div class="row g-3"><div class="col-12"><label class="form-label">Competition</label><select class="form-select" name="competition_id" required>${competitionOptions}</select></div><div class="col-12"><label class="form-label">Question</label><textarea class="form-control" name="question_text" required></textarea></div>${["a", "b", "c", "d"].map((letter, index) => `<div class="col-md-6"><label class="form-label">Option ${index + 1}</label><input class="form-control" name="${letter}" required></div>`).join("")}<div class="col-md-6"><label class="form-label">Correct option</label><select class="form-select" name="correct"><option value="1">Option 1</option><option value="2">Option 2</option><option value="3">Option 3</option><option value="4">Option 4</option></select></div><div class="col-12"><button class="btn btn-primary">Add question</button></div></div></form>` : "Create a competition first."}</section><section class="panel">${pageTable(["Question", "Competition", "Options", "Action"], rows)}</section>`,
  );
}
async function loadResults(competitionId = "") {
  const data = await api(
    "/results" + (competitionId ? `?competition_id=${competitionId}` : ""),
  );
  if (currentUser.role === "team") {
    const rows = data.results
      .map(
        (item) =>
        `<tr><td><b>${escapeHtml(item.title)}</b></td><td>${item.score}</td><td>${item.correct_count}/${item.question_count}</td><td>#${item.team_rank}</td><td>${dateText(item.submitted_at)}</td><td><button class="btn btn-primary btn-sm" data-review="${item.competition_id}">Review answers</button></td></tr>`,
      )
      .join("");
    shell(
      "My Results",
      "My Results",
      `<section class="panel"><div class="panel-head"><h3>Quiz results</h3><small>${data.pending ? `${data.pending} result(s) will show after completion.` : "Your submitted quizzes"}</small></div>${pageTable(["Competition", "Score", "Correct", "Rank", "Submitted", "Review"], rows)}</section>`,
    );
    return;
  }
  const options = data.competitions
    .map(
      (item) =>
        `<option value="${item.id}" ${String(item.id) === competitionId ? "selected" : ""}>${escapeHtml(item.title)}</option>`,
    )
    .join("");
  const rows = data.results
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.campus)}</td><td>${escapeHtml(item.team_name)}</td><td>#${item.team_rank}</td><td>${item.score}</td><td>${item.correct_count}</td><td>${dateText(item.submitted_at)}</td></tr>`,
    )
    .join("");
  const campusRows = data.campuses
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.campus)}</td><td>${item.submissions}</td><td>${item.total_score}</td></tr>`,
    )
    .join("");
  shell(
    "Results & Leaderboard",
    "Results",
    `<section class="panel"><div class="panel-head"><h3>Competition results</h3><select id="result-filter"><option value="">All competitions</option>${options}</select></div>${pageTable(["Competition", "Campus", "Team", "Rank", "Score", "Correct", "Submitted"], rows)}</section><section class="panel"><div class="panel-head"><h3>Campus totals</h3></div>${pageTable(["Campus", "Submissions", "Total score"], campusRows)}</section>`,
  );
}
function quizScreen() {
  const q = quiz.questions[quizIndex];
  const answered = quiz.questions.filter((question) =>
    question.options.some((option) => option.selected),
  ).length;
  root.innerHTML = `<main class="quiz-wrap"><header class="quiz-top"><a class="brand" href="#dashboard"><span class="brand-logo"><img src="/images/logo.jpg" alt="City College"></span><span><b>City College</b><small>Quiz System</small></span></a><span class="top-spacer"></span><span class="quiz-user"><span class="avatar">${escapeHtml(currentUser.name.slice(0, 1))}</span><b>${escapeHtml(currentUser.name)}</b></span></header><div class="quiz-layout"><section class="quiz-card"><div class="quiz-title"><div><small>${escapeHtml(quiz.competition.category)} COMPETITION</small><h1>${escapeHtml(quiz.competition.title)}</h1></div><div class="timer" id="timer"><i class="fa-regular fa-clock"></i> <span>--:--</span></div></div><div class="quiz-progress"><span>Question ${quizIndex + 1} of ${quiz.questions.length} · ${answered} answered</span><div class="progress"><div class="progress-bar" style="width:${Math.round(((quizIndex + 1) / quiz.questions.length) * 100)}%"></div></div></div><div class="question-box"><h2>${escapeHtml(q.text)}</h2>${q.options.map((option, i) => `<label class="answer-option ${option.selected ? "chosen" : ""}"><input type="radio" name="answer" value="${option.id}" ${option.selected ? "checked" : ""}> ${String.fromCharCode(65 + i)}. ${escapeHtml(option.text)}</label>`).join("")}</div><div class="quiz-controls"><button class="btn btn-light border" data-action="previous-question" ${quizIndex === 0 ? "disabled" : ""}>Previous</button><span>Answer saves automatically</span><button class="btn btn-primary" data-action="next-question">${quizIndex + 1 === quiz.questions.length ? "Finish" : "Next question"} <i class="fa-solid fa-arrow-right ms-2"></i></button></div></section><aside class="quiz-card question-nav"><h3>Question panel</h3><p>Choose a number to jump to a question</p><div id="questionNumbers">${quiz.questions.map((question, index) => `<button class="q-number ${index === quizIndex ? "current" : question.options.some((option) => option.selected) ? "answered" : ""}" data-question-index="${index}">${index + 1}</button>`).join("")}</div><div class="legend"><span><i class="answered"></i> Answered</span><span><i class="current"></i> Current</span><span><i class="unanswered"></i> Not answered</span></div><button class="btn btn-danger w-100" data-action="submit-quiz">Submit quiz</button></aside></div></main>`;
  startTimer();
}
function startTimer() {
  if (quizTimer) clearInterval(quizTimer);
  const end =
    new Date(quiz.startedAt).getTime() +
    quiz.competition.duration_minutes * 60000;
  quizTimer = setInterval(async () => {
    const left = Math.max(0, Math.floor((end - Date.now()) / 1000));
    const display = document.querySelector("#timer span");
    if (display)
      display.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (!left) {
      clearInterval(quizTimer);
      await submitQuiz(true);
    }
  }, 1000);
}
async function submitQuiz(timeExpired = false) {
  if (
    !timeExpired &&
    !confirm(
      "Submit this quiz now? You cannot change answers after submitting.",
    )
  )
    return;
  await api(`/quiz/${quiz.competition.id}/submit`, {
    method: "POST",
    body: JSON.stringify({ attempt_id: quiz.attemptId }),
  });
  quiz = null;
  location.hash = "#results";
  await loadResults();
}
async function loadReview(id) {
  const data = await api(`/review/${id}`);
  const correct = Number(data.result.correct_count),
    total = data.questions.length;
  const questions = data.questions
    .map((question, index) => {
      const selected = question.options.find((option) => option.selected),
        wasCorrect = Boolean(selected && selected.correct);
      return `<article class="review-question"><div class="review-question-heading"><span class="question-index">Q${index + 1}</span><h2>${escapeHtml(question.text)}</h2><span class="answer-status ${wasCorrect ? "status-correct" : selected ? "status-wrong" : "status-empty"}">${wasCorrect ? "Correct" : selected ? "Incorrect" : "Not answered"}</span></div><div class="review-options">${question.options.map((option, optionIndex) => `<div class="review-option ${option.correct ? "is-correct" : option.selected ? "is-wrong" : ""}"><span class="option-letter">${String.fromCharCode(65 + optionIndex)}</span><span>${escapeHtml(option.text)}</span>${option.correct ? `<b class="option-note"><i class="fa-solid fa-check"></i> Correct answer</b>` : option.selected ? `<b class="option-note"><i class="fa-solid fa-xmark"></i> Your answer</b>` : ""}</div>`).join("")}</div>${selected ? "" : `<div class="unanswered-note"><i class="fa-regular fa-circle"></i> No answer was selected for this question.</div>`}</article>`;
    })
    .join("");
  shell(
    "Answer Review",
    "My Results",
    `<div class="page-heading"><div><span class="result-category">${escapeHtml(data.result.category || "Competition")}</span><h1>${escapeHtml(data.result.title)} · Answer review</h1><p>See your selected answers alongside the correct answers</p></div><button class="btn btn-light border" data-action="back-results">Back to results</button></div><div class="review-summary"><div class="review-total"><span>Your score</span><b>${data.result.score}</b><small>points</small></div><div class="review-summary-stat"><span class="review-dot right"></span><div><b>${correct}</b><small>Correct</small></div></div><div class="review-summary-stat"><span class="review-dot wrong"></span><div><b>${total - correct}</b><small>Wrong or unanswered</small></div></div><div class="review-summary-stat"><span class="review-dot neutral"></span><div><b>${total}</b><small>Total questions</small></div></div></div><section class="review-list">${questions}</section>`,
  );
}
async function navigate() {
  if (!currentUser) return showLogin();
  const pageName = location.hash.slice(1) || "dashboard";
  if (pageName === "campuses" && currentUser.role === "admin")
    return loadCampuses();
  if (pageName === "teams" && currentUser.role === "admin") return loadTeams();
  if (pageName === "competitions" && currentUser.role === "admin")
    return loadCompetitions();
  if (pageName === "questions" && currentUser.role === "admin")
    return loadQuestions();
  if (pageName === "settings") return loadSettings();
  if (pageName === "results") return loadResults();
  return loadDashboard();
}
function formObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}
function openEditModal(title, id, type, fields) {
  document.getElementById("edit-modal")?.remove();
  root.insertAdjacentHTML(
    "beforeend",
    `<div class="modal fade" id="edit-modal" tabindex="-1"><div class="modal-dialog"><form id="edit-record-form" class="modal-content" data-id="${id}" data-type="${type}"><div class="modal-header"><h5 class="modal-title">${title}</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div><div class="modal-body">${fields}</div><div class="modal-footer"><button type="button" class="btn btn-light border" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary">Save changes</button></div></form></div></div>`,
  );
  bootstrap.Modal.getOrCreateInstance(
    document.getElementById("edit-modal"),
  ).show();
}
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image file."));
    reader.readAsDataURL(file);
  });
}

root.addEventListener("click", async (event) => {
  const roleButton = event.target.closest("[data-role]");
  if (roleButton) {
    event.preventDefault();
    loginRole = roleButton.dataset.role;
    return showLogin();
  }
  const questionButton = event.target.closest("[data-question-index]");
  if (questionButton && quiz) {
    quizIndex = Number(questionButton.dataset.questionIndex);
    quizScreen();
    return;
  }
  const quizButton = event.target.closest("[data-quiz]");
  if (quizButton) {
    try {
      quiz = await api(`/quiz/${quizButton.dataset.quiz}`);
      quizIndex = 0;
      quizScreen();
    } catch (error) {
      showNotice(error.message, "error");
    }
    return;
  }
  const reviewButton = event.target.closest("[data-review]");
  if (reviewButton) {
    try {
      await loadReview(reviewButton.dataset.review);
    } catch (error) {
      showNotice(error.message, "error");
    }
    return;
  }
  const buttonEl = event.target.closest("[data-action]");
  if (!buttonEl) return;
  const action = buttonEl.dataset.action;
  try {
    if (action === "profile-toggle") {
      const menu = document.getElementById("profile-dropdown");
      const isOpen = !menu.hidden;
      menu.hidden = isOpen;
      buttonEl.setAttribute("aria-expanded", String(!isOpen));
      event.preventDefault();
      return;
    }
    if (action === "logout") {
      event.preventDefault();
      await api("/logout", { method: "POST" });
      currentUser = null;
      showLogin();
      return;
    }
    if (action === "previous-question") {
      quizIndex = Math.max(0, quizIndex - 1);
      quizScreen();
      return;
    }
    if (action === "next-question") {
      quizIndex = Math.min(quiz.questions.length - 1, quizIndex + 1);
      quizScreen();
      return;
    }
    if (action === "submit-quiz") return submitQuiz();
    if (action === "back-results") {
      location.hash = "#results";
      return loadResults();
    }
    if (action === "show-add-campus" || action === "show-add-team") {
      const form = document.getElementById(
        action === "show-add-campus" ? "campus-form" : "team-form",
      );
      if (form) {
        form.classList.toggle("d-none");
        form.querySelector("input,select")?.focus();
      }
      return;
    }
    if (action.startsWith("campus-status:")) {
      await notifyWork(() =>
        api(`/campuses/${action.split(":")[1]}/status`, { method: "POST" }),
      );
      return loadCampuses();
    }
    if (action.startsWith("team-status:")) {
      await notifyWork(() =>
        api(`/teams/${action.split(":")[1]}/status`, { method: "POST" }),
      );
      return loadTeams();
    }
    if (action.startsWith("delete-campus:")) {
      if (confirm("Delete this campus?")) {
        await notifyWork(() =>
          api(`/campuses/${action.split(":")[1]}`, { method: "DELETE" }),
        );
        return loadCampuses();
      }
    }
    if (action.startsWith("delete-team:")) {
      if (confirm("Delete this team and its saved quiz records?")) {
        await notifyWork(() =>
          api(`/teams/${action.split(":")[1]}`, { method: "DELETE" }),
        );
        return loadTeams();
      }
    }
    if (action.startsWith("delete-question:")) {
      if (confirm("Delete this question?")) {
        await notifyWork(() =>
          api(`/questions/${action.split(":")[1]}`, { method: "DELETE" }),
        );
        return loadQuestions();
      }
    }
    if (action.startsWith("delete-competition:")) {
      if (confirm("Delete this competition?")) {
        await notifyWork(() =>
          api(`/competitions/${action.split(":")[1]}`, { method: "DELETE" }),
        );
        return loadCompetitions();
      }
    }
    if (action.startsWith("edit-campus:")) {
      const id = action.split(":")[1];
      openEditModal(
        "Edit campus",
        id,
        "campus",
        `<label class="form-label">Campus name</label><input class="form-control mb-3" name="name" value="${buttonEl.dataset.name}" required><label class="form-label">Location</label><input class="form-control" name="location" value="${buttonEl.dataset.location}" required>`,
      );
      return;
    }
    if (action.startsWith("edit-team:")) {
      const id = action.split(":")[1];
      const data = await api("/teams");
      const campusOptions = data.allCampuses
        .filter((campus) => !campus.team_id || Number(campus.team_id) === Number(id))
        .map((campus) => `<option value="${campus.id}" ${Number(campus.id) === Number(buttonEl.dataset.campusId) ? "selected" : ""}>${escapeHtml(campus.name)}</option>`)
        .join("");
      openEditModal(
        "Edit team",
        id,
        "team",
        `<label class="form-label">Team name</label><input class="form-control mb-3" name="team_name" value="${buttonEl.dataset.name}" required><label class="form-label">Campus</label><select class="form-select mb-3" name="campus_id" required>${campusOptions}</select><label class="form-label">Login username</label><input class="form-control mb-3" name="username" value="${buttonEl.dataset.username}" required><label class="form-label">New password (leave empty to keep current)</label><input class="form-control" name="password" minlength="8">`,
      );
      return;
    }
    if (action.startsWith("edit-competition:")) {
      const id = action.split(":")[1];
      const data = await api(`/competitions/${id}`);
      const competition = data.competition;
      const teamChoices = data.teams
        .map((team) => `<label class="team-choice"><input type="checkbox" name="team_ids" value="${team.id}" ${team.selected ? "checked" : ""}><span><b>${escapeHtml(team.team_name)}</b><small>${escapeHtml(team.campus)}</small></span></label>`)
        .join("");
      openEditModal(
        "Edit competition",
        id,
        "competition",
        `<div class="row g-3"><div class="col-md-6"><label class="form-label">Title</label><input class="form-control" name="title" value="${escapeHtml(competition.title)}" required></div><div class="col-md-6"><label class="form-label">Subject / category</label><input class="form-control" name="category" value="${escapeHtml(competition.category)}" required></div><div class="col-md-6"><label class="form-label">Start date and time</label><input class="form-control" name="start_at" type="datetime-local" value="${String(competition.start_at).replace(" ", "T").slice(0, 16)}" required></div><div class="col-md-6"><label class="form-label">Duration (minutes)</label><input class="form-control" name="duration_minutes" type="number" min="1" max="180" value="${competition.duration_minutes}" required></div><div class="col-md-6"><label class="form-label">Marks per correct answer</label><input class="form-control" name="marks_per_question" type="number" min="1" value="${competition.marks_per_question}"></div><div class="col-md-6"><label class="form-label">Results release</label><select class="form-select" name="results_release"><option value="immediate" ${competition.results_release === "immediate" ? "selected" : ""}>Immediately</option><option value="after_competition" ${competition.results_release === "after_competition" ? "selected" : ""}>After competition is completed</option></select></div><div class="col-12"><label class="form-label">Description</label><textarea class="form-control" name="description">${escapeHtml(competition.description || "")}</textarea></div><div class="col-12"><label class="form-label">Participating teams</label><div class="team-select">${teamChoices || "No active teams available."}</div></div></div>`,
      );
      return;
    }
    if (action.startsWith("edit-question:")) {
      const id = action.split(":")[1];
      const data = await api(`/questions/${id}`);
      const correct = data.options.findIndex((option) => option.is_correct) + 1;
      const optionFields = ["a", "b", "c", "d"]
        .map((letter, index) => `<div class="mb-3"><label class="form-label">Option ${index + 1}</label><input class="form-control" name="${letter}" value="${escapeHtml(data.options[index]?.option_text || "")}" required></div>`)
        .join("");
      openEditModal(
        "Edit question",
        id,
        "question",
        `<label class="form-label">Question</label><textarea class="form-control mb-3" name="question_text" required>${escapeHtml(data.question.question_text)}</textarea>${optionFields}<label class="form-label">Correct option</label><select class="form-select" name="correct">${[1, 2, 3, 4].map((number) => `<option value="${number}" ${correct === number ? "selected" : ""}>Option ${number}</option>`).join("")}</select>`,
      );
      return;
    }
    if (action.startsWith("save-status:")) {
      const id = action.split(":")[1],
        status = document.querySelector(`[data-status="${id}"]`).value;
      await notifyWork(() =>
        api(`/competitions/${id}/status`, {
          method: "POST",
          body: JSON.stringify({ status }),
        }),
      );
      return loadCompetitions();
    }
  } catch (error) {
    if (!document.getElementById("notice")) showNotice(error.message, "error");
  }
});
root.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  try {
    if (form.id === "edit-record-form") {
      const id = form.dataset.id;
      const type = form.dataset.type;
      const values = formObject(form);
      if (type === "competition") {
        values.team_ids = [
          ...form.querySelectorAll('[name="team_ids"]:checked'),
        ].map((input) => input.value);
      }
      const result = await api(`/${type === "campus" ? "campuses" : type === "team" ? "teams" : type === "competition" ? "competitions" : "questions"}/${id}`, {
        method: "PUT",
        body: JSON.stringify(values),
      });
      pendingNotice = result.message;
      const modal = document.getElementById("edit-modal");
      modal.addEventListener("hidden.bs.modal", () => {
        if (type === "campus") loadCampuses();
        else if (type === "team") loadTeams();
        else if (type === "competition") loadCompetitions();
        else loadQuestions();
      }, { once: true });
      bootstrap.Modal.getInstance(modal).hide();
      return;
    }
    if (form.id === "login-form") {
      const data = await api("/login", {
        method: "POST",
        body: JSON.stringify({ ...formObject(form), role: loginRole }),
      });
      currentUser = data.user;
      location.hash = "#dashboard";
      return navigate();
    }
    if (form.id === "campus-form") {
      await notifyWork(() =>
        api("/campuses", {
          method: "POST",
          body: JSON.stringify(formObject(form)),
        }),
      );
      return loadCampuses();
    }
    if (form.id === "team-form") {
      await notifyWork(() =>
        api("/teams", {
          method: "POST",
          body: JSON.stringify(formObject(form)),
        }),
      );
      return loadTeams();
    }
    if (form.id === "competition-form") {
      const values = formObject(form);
      values.team_ids = [
        ...form.querySelectorAll('[name="team_ids"]:checked'),
      ].map((input) => input.value);
      await notifyWork(() =>
        api("/competitions", { method: "POST", body: JSON.stringify(values) }),
      );
      return loadCompetitions();
    }
    if (form.id === "question-form") {
      await notifyWork(() =>
        api("/questions", {
          method: "POST",
          body: JSON.stringify(formObject(form)),
        }),
      );
      return loadQuestions();
    }
    if (form.id === "admin-profile-form") {
      const result = await api("/settings/profile", {
        method: "POST",
        body: JSON.stringify(formObject(form)),
      });
      currentUser.name = form.elements.name.value;
      pendingNotice = result.message;
      return loadSettings();
    }
    if (form.id === "profile-photo-form") {
      const file = form.elements.profile_photo.files[0];
      if (!file) throw new Error("Choose an image first.");
      if (file.size > 4 * 1024 * 1024)
        throw new Error("Image must be smaller than 4 MB.");
      showNotice("Uploading photo…");
      const result = await api("/settings/photo", {
        method: "POST",
        body: JSON.stringify({ photoData: await readFile(file) }),
      });
      currentUser.profilePhoto = result.profilePhoto;
      pendingNotice = result.message;
      return loadSettings();
    }
  } catch (error) {
    if (form.id === "edit-record-form") {
      form.querySelector(".modal-body").insertAdjacentHTML(
        "afterbegin",
        `<div class="alert alert-danger">${escapeHtml(error.message)}</div>`,
      );
      return;
    }
    if (!document.getElementById("login-error"))
      showNotice(error.message, "error");
    else
      document.getElementById("login-error").innerHTML =
        `<div class="alert alert-danger">${escapeHtml(error.message)}</div>`;
  }
});
root.addEventListener("change", async (event) => {
  if (event.target.id === "result-filter")
    return loadResults(event.target.value);
  if (event.target.id === "profile_photo") {
    const file = event.target.files[0];
    if (file) {
      const preview = document.getElementById("photo-preview");
      preview.innerHTML = `<img src="${await readFile(file)}" alt="Selected profile photo">`;
    }
    return;
  }
  if (event.target.name === "answer" && quiz) {
    const question = quiz.questions[quizIndex],
      optionId = Number(event.target.value);
    try {
      question.options.forEach(
        (option) => (option.selected = option.id === optionId),
      );
      await api(`/quiz/${quiz.competition.id}/answer`, {
        method: "POST",
        body: JSON.stringify({
          attempt_id: quiz.attemptId,
          question_id: question.id,
          option_id: optionId,
        }),
      });
      quizScreen();
    } catch (error) {
      showNotice(error.message, "error");
    }
  }
});
window.addEventListener("hashchange", () => {
  if (currentUser && !quiz)
    navigate().catch((error) => showNotice(error.message, "error"));
});
(async function start() {
  try {
    const data = await api("/me");
    currentUser = data.user;
    if (currentUser) await navigate();
    else showLogin();
  } catch (error) {
    root.innerHTML = `<div class="alert alert-danger">${escapeHtml(error.message)} Check that MySQL is running and the database is set up.</div>`;
  }
})();
