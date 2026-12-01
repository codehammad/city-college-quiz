// The app's data routes. The browser sends simple requests here; this file reads and saves MySQL data.
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const db = require("../config/db");
const router = express.Router();
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

function clean(value) {
  return String(value || "").trim();
}
function signedIn(req, res, next) {
  if (!req.session.user)
    return res.status(401).json({ error: "Please sign in again." });
  next();
}
function adminOnly(req, res, next) {
  if (!req.session.user)
    return res.status(401).json({ error: "Please sign in again." });
  if (req.session.user.role !== "admin")
    return res.status(403).json({ error: "Admin access required." });
  next();
}
function teamOnly(req, res, next) {
  if (!req.session.user)
    return res.status(401).json({ error: "Please sign in again." });
  if (req.session.user.role !== "team")
    return res.status(403).json({ error: "Team access required." });
  next();
}
function fail(res, error) {
  const message =
    error.code === "ER_DUP_ENTRY"
      ? "That name, username, or campus is already being used."
      : error.message;
  res
    .status(400)
    .json({ error: message || "Please check the information and try again." });
}
function list(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

router.get("/me", (req, res) => res.json({ user: req.session.user || null }));
router.post("/login", loginLimit, async (req, res, next) => {
  try {
    const username = clean(req.body.username),
      password = String(req.body.password || ""),
      role = req.body.role === "team" ? "team" : "admin";
    if (!username || !password)
      return res
        .status(400)
        .json({ error: "Enter your username and password." });
    let rows;
    if (role === "admin") {
      [rows] = await db.execute(
        "SELECT id,username,password_hash AS hash,full_name AS name,profile_photo FROM admins WHERE username=? AND is_active=1",
        [username],
      );
    } else {
      [rows] = await db.execute(
        "SELECT t.id,t.username,t.password_hash AS hash,t.team_name AS name,t.campus_id,t.profile_photo,c.name AS campus FROM teams t JOIN campuses c ON c.id=t.campus_id WHERE t.username=? AND t.is_active=1 AND c.is_active=1",
        [username],
      );
    }
    if (!rows.length || !(await bcrypt.compare(password, rows[0].hash)))
      return res.status(401).json({ error: "Incorrect username or password." });
    const account = rows[0];
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.user = {
        id: account.id,
        name: account.name,
        username,
        role,
        campusId: account.campus_id,
        campus: account.campus,
        profilePhoto: account.profile_photo,
      };
      req.session.save((saveError) =>
        saveError ? next(saveError) : res.json({ user: req.session.user }),
      );
    });
  } catch (error) {
    next(error);
  }
});
router.post("/logout", signedIn, (req, res) =>
  req.session.destroy((error) =>
    error
      ? res.status(500).json({ error: "Could not sign out." })
      : res.json({ ok: true }),
  ),
);
router.get("/settings", signedIn, async (req, res, next) => {
  try {
    const user = req.session.user;
    if (user.role === "admin") {
      const [[account]] = await db.execute(
        "SELECT username,full_name AS name,profile_photo FROM admins WHERE id=?",
        [user.id],
      );
      return res.json({ account: { ...account, role: user.role } });
    }
    const [[account]] = await db.execute(
      "SELECT t.username,t.team_name AS name,t.profile_photo,c.name AS campus FROM teams t JOIN campuses c ON c.id=t.campus_id WHERE t.id=?",
      [user.id],
    );
    res.json({ account: { ...account, role: user.role } });
  } catch (error) {
    next(error);
  }
});
router.post("/settings/profile", adminOnly, async (req, res) => {
  try {
    const name = clean(req.body.name);
    if (name.length < 2 || name.length > 120)
      throw new Error("Name must be between 2 and 120 characters.");
    await db.execute("UPDATE admins SET full_name=? WHERE id=?", [
      name,
      req.session.user.id,
    ]);
    req.session.user.name = name;
    res.json({ message: "Profile updated." });
  } catch (error) {
    fail(res, error);
  }
});
router.post("/settings/photo", signedIn, async (req, res) => {
  try {
    const match = String(req.body.photoData || "").match(
      /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/,
    );
    if (!match) throw new Error("Choose a JPG, PNG, or WebP image.");
    const image = Buffer.from(match[2], "base64");
    if (!image.length || image.length > 4 * 1024 * 1024)
      throw new Error("Image must be smaller than 4 MB.");
    const type = match[1];
    const validImage =
      (type === "jpeg" && image[0] === 0xff && image[1] === 0xd8) ||
      (type === "png" && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (type === "webp" && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP");
    if (!validImage) throw new Error("That file is not a valid image.");
    const extension = type === "jpeg" ? "jpg" : type;
    const filename = `${crypto.randomUUID()}.${extension}`;
    const folder = path.join(__dirname, "..", "public", "uploads", "profiles");
    await fs.promises.mkdir(folder, { recursive: true });
    await fs.promises.writeFile(path.join(folder, filename), image);
    const photoUrl = `/uploads/profiles/${filename}`;
    const table = req.session.user.role === "admin" ? "admins" : "teams";
    await db.execute(`UPDATE ${table} SET profile_photo=? WHERE id=?`, [
      photoUrl,
      req.session.user.id,
    ]);
    const oldPhoto = req.session.user.profilePhoto;
    req.session.user.profilePhoto = photoUrl;
    if (oldPhoto && oldPhoto.startsWith("/uploads/profiles/")) {
      await fs.promises
        .unlink(path.join(folder, path.basename(oldPhoto)))
        .catch(() => {});
    }
    res.json({ message: "Profile photo saved.", profilePhoto: photoUrl });
  } catch (error) {
    fail(res, error);
  }
});
router.get("/dashboard", signedIn, async (req, res, next) => {
  try {
    if (req.session.user.role === "team") {
      const [competitions] = await db.execute(
        "SELECT c.id,c.title,c.category,c.start_at,c.duration_minutes,c.status,qa.submitted_at FROM competition_teams ct JOIN competitions c ON c.id=ct.competition_id LEFT JOIN quiz_attempts qa ON qa.competition_id=c.id AND qa.team_id=? WHERE ct.team_id=? ORDER BY c.start_at",
        [req.session.user.id, req.session.user.id],
      );
      return res.json({ competitions });
    }
    const [[campuses]] = await db.query(
      "SELECT COUNT(*) total FROM campuses WHERE is_active=1",
    );
    const [[teams]] = await db.query(
      "SELECT COUNT(*) total FROM teams WHERE is_active=1",
    );
    const [[competitions]] = await db.query(
      "SELECT COUNT(*) total FROM competitions",
    );
    const [[questions]] = await db.query(
      "SELECT COUNT(*) total FROM questions",
    );
    const [recent] = await db.query(
      "SELECT id,title,start_at,status FROM competitions ORDER BY start_at DESC LIMIT 5",
    );
    res.json({
      stats: {
        campuses: campuses.total,
        teams: teams.total,
        competitions: competitions.total,
        questions: questions.total,
      },
      recent,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/campuses", adminOnly, async (req, res, next) => {
  try {
    const [rows] = await db.query(
      "SELECT c.*,COUNT(t.id) teams FROM campuses c LEFT JOIN teams t ON t.campus_id=c.id GROUP BY c.id ORDER BY c.id",
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});
router.post("/campuses", adminOnly, async (req, res) => {
  try {
    const name = clean(req.body.name),
      location = clean(req.body.location);
    if (!name || !location) throw new Error("Enter campus name and location.");
    await db.execute("INSERT INTO campuses (name,location) VALUES (?,?)", [
      name,
      location,
    ]);
    res.json({ message: "Campus added." });
  } catch (error) {
    fail(res, error);
  }
});
router.put("/campuses/:id", adminOnly, async (req, res) => {
  try {
    const name = clean(req.body.name),
      location = clean(req.body.location);
    if (!name || !location) throw new Error("Enter campus name and location.");
    await db.execute("UPDATE campuses SET name=?,location=? WHERE id=?", [
      name,
      location,
      Number(req.params.id),
    ]);
    res.json({ message: "Campus updated." });
  } catch (error) {
    fail(res, error);
  }
});
router.post("/campuses/:id/status", adminOnly, async (req, res) => {
  try {
    await db.execute(
      "UPDATE campuses SET is_active=IF(is_active=1,0,1) WHERE id=?",
      [Number(req.params.id)],
    );
    res.json({ message: "Campus status changed." });
  } catch (error) {
    fail(res, error);
  }
});
router.delete("/campuses/:id", adminOnly, async (req, res) => {
  try {
    const [[row]] = await db.execute(
      "SELECT COUNT(t.id) teams FROM campuses c LEFT JOIN teams t ON t.campus_id=c.id WHERE c.id=? GROUP BY c.id",
      [Number(req.params.id)],
    );
    if (!row) throw new Error("Campus not found.");
    if (row.teams)
      throw new Error(
        "Move or delete this campus's team before deleting the campus.",
      );
    await db.execute("DELETE FROM campuses WHERE id=?", [
      Number(req.params.id),
    ]);
    res.json({ message: "Campus deleted." });
  } catch (error) {
    fail(res, error);
  }
});

router.get("/teams", adminOnly, async (req, res, next) => {
  try {
    const [teams] = await db.query(
      "SELECT t.id,t.campus_id,t.team_name,t.username,t.is_active,c.name campus FROM teams t JOIN campuses c ON c.id=t.campus_id ORDER BY c.id",
    );
    const [campuses] = await db.query(
      "SELECT c.id,c.name FROM campuses c WHERE c.is_active=1 AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.campus_id=c.id) ORDER BY c.name",
    );
    const [allCampuses] = await db.query(
      "SELECT c.id,c.name,MIN(t.id) team_id FROM campuses c LEFT JOIN teams t ON t.campus_id=c.id WHERE c.is_active=1 GROUP BY c.id ORDER BY c.name",
    );
    res.json({ teams, campuses, allCampuses });
  } catch (error) {
    next(error);
  }
});
router.post("/teams", adminOnly, async (req, res) => {
  try {
    const name = clean(req.body.team_name),
      username = clean(req.body.username),
      campusId = Number(req.body.campus_id),
      password =
        req.body.password || process.env.DEFAULT_TEAM_PASSWORD || "cityteam123";
    if (!name || !username || !campusId || password.length < 8)
      throw new Error(
        "Enter a team name, username, campus, and a password of at least 8 characters.",
      );
    const hash = await bcrypt.hash(password, 10);
    await db.execute(
      "INSERT INTO teams (campus_id,team_name,username,password_hash) VALUES (?,?,?,?)",
      [campusId, name, username, hash],
    );
    res.json({ message: "Team added." });
  } catch (error) {
    fail(res, error);
  }
});
router.put("/teams/:id", adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id),
      name = clean(req.body.team_name),
      username = clean(req.body.username),
      campusId = Number(req.body.campus_id),
      password = String(req.body.password || "");
    if (!name || !username || !campusId || (password && password.length < 8))
      throw new Error(
        "Enter valid team details. Password must have at least 8 characters.",
      );
    if (password)
      await db.execute(
        "UPDATE teams SET team_name=?,username=?,campus_id=?,password_hash=? WHERE id=?",
        [name, username, campusId, await bcrypt.hash(password, 10), id],
      );
    else
      await db.execute(
        "UPDATE teams SET team_name=?,username=?,campus_id=? WHERE id=?",
        [name, username, campusId, id],
      );
    res.json({ message: "Team updated." });
  } catch (error) {
    fail(res, error);
  }
});
router.post("/teams/:id/status", adminOnly, async (req, res) => {
  try {
    await db.execute(
      "UPDATE teams SET is_active=IF(is_active=1,0,1) WHERE id=?",
      [Number(req.params.id)],
    );
    res.json({ message: "Team status changed." });
  } catch (error) {
    fail(res, error);
  }
});
router.delete("/teams/:id", adminOnly, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const teamId = Number(req.params.id);
    await conn.beginTransaction();
    const [[team]] = await conn.execute(
      "SELECT id FROM teams WHERE id=? FOR UPDATE",
      [teamId],
    );
    if (!team) throw new Error("Team not found.");
    // Remove saved quiz rows first because older databases may not cascade these links.
    await conn.execute("DELETE FROM results WHERE team_id=?", [teamId]);
    await conn.execute(
      "DELETE FROM team_answers WHERE attempt_id IN (SELECT id FROM quiz_attempts WHERE team_id=?)",
      [teamId],
    );
    await conn.execute("DELETE FROM quiz_attempts WHERE team_id=?", [teamId]);
    await conn.execute("DELETE FROM competition_teams WHERE team_id=?", [
      teamId,
    ]);
    await conn.execute("DELETE FROM teams WHERE id=?", [teamId]);
    await conn.commit();
    res.json({ message: "Team and its saved quiz records deleted." });
  } catch (error) {
    await conn.rollback();
    fail(res, error);
  } finally {
    conn.release();
  }
});

router.get("/competitions", adminOnly, async (req, res, next) => {
  try {
    const [competitions] = await db.query(
      "SELECT id,title,category,start_at,duration_minutes,status,results_release FROM competitions ORDER BY start_at DESC",
    );
    const [teams] = await db.query(
      "SELECT t.id,t.team_name,c.name campus FROM teams t JOIN campuses c ON c.id=t.campus_id WHERE t.is_active=1 ORDER BY c.name",
    );
    res.json({ competitions, teams });
  } catch (error) {
    next(error);
  }
});
router.post("/competitions", adminOnly, async (req, res) => {
  try {
    const title = clean(req.body.title),
      category = clean(req.body.category),
      start = new Date(req.body.start_at),
      duration = Number(req.body.duration_minutes),
      marks = Number(req.body.marks_per_question || 1);
    if (
      !title ||
      !category ||
      Number.isNaN(start.getTime()) ||
      duration < 1 ||
      duration > 180
    )
      throw new Error(
        "Enter a title, category, valid start time, and duration (1–180 minutes).",
      );
    const [result] = await db.execute(
      "INSERT INTO competitions (title,description,category,start_at,duration_minutes,marks_per_question,status,results_release) VALUES (?,?,?,?,?,?,?,?)",
      [
        title,
        clean(req.body.description),
        category,
        start,
        duration,
        marks,
        "Scheduled",
        req.body.results_release === "after_competition"
          ? "after_competition"
          : "immediate",
      ],
    );
    for (const teamId of list(req.body.team_ids))
      await db.execute(
        "INSERT IGNORE INTO competition_teams (competition_id,team_id) VALUES (?,?)",
        [result.insertId, Number(teamId)],
      );
    res.json({ message: "Competition created." });
  } catch (error) {
    fail(res, error);
  }
});
router.get("/competitions/:id", adminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[competition]] = await db.execute(
      "SELECT * FROM competitions WHERE id=?",
      [id],
    );
    if (!competition) return res.status(404).json({ error: "Competition not found." });
    const [teams] = await db.execute(
      "SELECT t.id,t.team_name,c.name campus,IF(ct.team_id IS NULL,0,1) selected FROM teams t JOIN campuses c ON c.id=t.campus_id LEFT JOIN competition_teams ct ON ct.team_id=t.id AND ct.competition_id=? WHERE t.is_active=1 ORDER BY c.name,t.team_name",
      [id],
    );
    res.json({ competition, teams });
  } catch (error) {
    next(error);
  }
});
router.put("/competitions/:id", adminOnly, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const id = Number(req.params.id);
    const title = clean(req.body.title);
    const category = clean(req.body.category);
    const start = new Date(req.body.start_at);
    const duration = Number(req.body.duration_minutes);
    const marks = Number(req.body.marks_per_question || 1);
    if (!title || !category || Number.isNaN(start.getTime()) || duration < 1 || duration > 180)
      throw new Error("Enter a title, category, valid start time, and duration (1–180 minutes).");
    await conn.beginTransaction();
    const [[attempts]] = await conn.execute(
      "SELECT COUNT(*) total FROM quiz_attempts WHERE competition_id=?",
      [id],
    );
    if (attempts.total) throw new Error("Competition details cannot be changed after a team starts the quiz.");
    await conn.execute(
      "UPDATE competitions SET title=?,description=?,category=?,start_at=?,duration_minutes=?,marks_per_question=?,results_release=? WHERE id=?",
      [title, clean(req.body.description), category, start, duration, marks, req.body.results_release === "after_competition" ? "after_competition" : "immediate", id],
    );
    await conn.execute("DELETE FROM competition_teams WHERE competition_id=?", [id]);
    for (const teamId of list(req.body.team_ids)) {
      await conn.execute("INSERT IGNORE INTO competition_teams (competition_id,team_id) VALUES (?,?)", [id, Number(teamId)]);
    }
    await conn.commit();
    res.json({ message: "Competition updated." });
  } catch (error) {
    await conn.rollback();
    fail(res, error);
  } finally {
    conn.release();
  }
});
router.post("/competitions/:id/status", adminOnly, async (req, res) => {
  try {
    const status = clean(req.body.status);
    if (!["Draft", "Scheduled", "Live", "Completed"].includes(status))
      throw new Error("Choose a competition status.");
    await db.execute("UPDATE competitions SET status=? WHERE id=?", [
      status,
      Number(req.params.id),
    ]);
    res.json({ message: "Competition status updated." });
  } catch (error) {
    fail(res, error);
  }
});
router.delete("/competitions/:id", adminOnly, async (req, res) => {
  try {
    const [[attempt]] = await db.execute(
      "SELECT COUNT(*) total FROM quiz_attempts WHERE competition_id=?",
      [Number(req.params.id)],
    );
    if (attempt.total)
      throw new Error(
        "This competition has quiz attempts. Mark it Completed instead.",
      );
    await db.execute("DELETE FROM competitions WHERE id=?", [
      Number(req.params.id),
    ]);
    res.json({ message: "Competition deleted." });
  } catch (error) {
    fail(res, error);
  }
});

router.get("/questions", adminOnly, async (req, res, next) => {
  try {
    const [competitions] = await db.query(
      "SELECT id,title FROM competitions ORDER BY start_at DESC",
    );
    const [questions] = await db.query(
      "SELECT q.id,q.question_text,q.competition_id,c.title competition,(SELECT COUNT(*) FROM options o WHERE o.question_id=q.id) option_count FROM questions q JOIN competitions c ON c.id=q.competition_id ORDER BY q.id DESC",
    );
    res.json({ competitions, questions });
  } catch (error) {
    next(error);
  }
});
router.get("/questions/:id", adminOnly, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [[question]] = await db.execute(
      "SELECT id,competition_id,question_text FROM questions WHERE id=?",
      [id],
    );
    if (!question) return res.status(404).json({ error: "Question not found." });
    const [options] = await db.execute(
      "SELECT id,option_text,is_correct FROM options WHERE question_id=? ORDER BY id",
      [id],
    );
    res.json({ question, options });
  } catch (error) {
    next(error);
  }
});
router.post("/questions", adminOnly, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const text = clean(req.body.question_text),
      answers = [req.body.a, req.body.b, req.body.c, req.body.d].map(clean),
      correct = Number(req.body.correct),
      competitionId = Number(req.body.competition_id);
    if (
      !text ||
      answers.some((answer) => !answer) ||
      ![1, 2, 3, 4].includes(correct) ||
      !competitionId
    )
      throw new Error(
        "Enter a question, four options, and choose the correct option.",
      );
    const [[attempts]] = await conn.execute(
      "SELECT COUNT(*) total FROM quiz_attempts WHERE competition_id=?",
      [competitionId],
    );
    if (attempts.total)
      throw new Error("Questions are locked after a team starts the quiz.");
    await conn.beginTransaction();
    const [insert] = await conn.execute(
      "INSERT INTO questions (competition_id,question_text) VALUES (?,?)",
      [competitionId, text],
    );
    for (let i = 0; i < 4; i++)
      await conn.execute(
        "INSERT INTO options (question_id,option_text,is_correct) VALUES (?,?,?)",
        [insert.insertId, answers[i], i + 1 === correct],
      );
    await conn.commit();
    res.json({ message: "Question added." });
  } catch (error) {
    await conn.rollback();
    fail(res, error);
  } finally {
    conn.release();
  }
});
router.put("/questions/:id", adminOnly, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const id = Number(req.params.id);
    const text = clean(req.body.question_text);
    const answers = [req.body.a, req.body.b, req.body.c, req.body.d].map(clean);
    const correct = Number(req.body.correct);
    if (!text || answers.some((answer) => !answer) || ![1, 2, 3, 4].includes(correct))
      throw new Error("Enter a question, four options, and choose the correct option.");
    await conn.beginTransaction();
    const [[question]] = await conn.execute("SELECT competition_id FROM questions WHERE id=? FOR UPDATE", [id]);
    if (!question) throw new Error("Question not found.");
    const [[attempts]] = await conn.execute("SELECT COUNT(*) total FROM quiz_attempts WHERE competition_id=?", [question.competition_id]);
    if (attempts.total) throw new Error("Questions are locked after a team starts the quiz.");
    await conn.execute("UPDATE questions SET question_text=? WHERE id=?", [text, id]);
    const [options] = await conn.execute("SELECT id FROM options WHERE question_id=? ORDER BY id", [id]);
    for (let index = 0; index < Math.min(options.length, answers.length); index++) {
      await conn.execute("UPDATE options SET option_text=?,is_correct=? WHERE id=?", [answers[index], index + 1 === correct, options[index].id]);
    }
    await conn.commit();
    res.json({ message: "Question updated." });
  } catch (error) {
    await conn.rollback();
    fail(res, error);
  } finally {
    conn.release();
  }
});
router.delete("/questions/:id", adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [[question]] = await db.execute(
      "SELECT competition_id,created_at FROM questions WHERE id=?",
      [id],
    );
    if (!question) throw new Error("Question not found.");
    const [[answers]] = await db.execute(
      "SELECT COUNT(*) total FROM team_answers WHERE question_id=?",
      [id],
    );
    const [[attempts]] = await db.execute(
      "SELECT COUNT(*) total FROM quiz_attempts WHERE competition_id=? AND started_at>=?",
      [question.competition_id, question.created_at],
    );
    if (answers.total || attempts.total)
      throw new Error(
        "This question is part of saved quiz history and cannot be deleted.",
      );
    await db.execute("DELETE FROM questions WHERE id=?", [id]);
    res.json({ message: "Question deleted." });
  } catch (error) {
    fail(res, error);
  }
});

router.get("/results", signedIn, async (req, res, next) => {
  try {
    if (req.session.user.role === "team") {
      const [results] = await db.execute(
        "SELECT c.id competition_id,c.title,c.category,c.status,c.results_release,r.score,r.correct_count,r.submitted_at,(SELECT COUNT(*) FROM questions q WHERE q.competition_id=c.id) question_count,(SELECT COUNT(*)+1 FROM results r2 WHERE r2.competition_id=r.competition_id AND (r2.score>r.score OR (r2.score=r.score AND r2.submitted_at<r.submitted_at))) team_rank FROM results r JOIN competitions c ON c.id=r.competition_id WHERE r.team_id=? AND (c.results_release='immediate' OR c.status='Completed') ORDER BY r.submitted_at DESC",
        [req.session.user.id],
      );
      const [[pending]] = await db.execute(
        "SELECT COUNT(*) total FROM results r JOIN competitions c ON c.id=r.competition_id WHERE r.team_id=? AND c.results_release='after_competition' AND c.status<>'Completed'",
        [req.session.user.id],
      );
      return res.json({ results, pending: pending.total });
    }
    const [competitions] = await db.query(
      "SELECT id,title,status FROM competitions ORDER BY start_at DESC",
    );
    const competitionId = Number(req.query.competition_id) || 0;
    const where = competitionId ? "WHERE c.id=?" : "";
    const [results] = await db.execute(
      `SELECT c.id competition_id,c.title,c.status,t.team_name,ca.name campus,r.score,r.correct_count,r.submitted_at,(SELECT COUNT(*)+1 FROM results r2 WHERE r2.competition_id=r.competition_id AND r2.score>r.score) team_rank FROM results r JOIN competitions c ON c.id=r.competition_id JOIN teams t ON t.id=r.team_id JOIN campuses ca ON ca.id=t.campus_id ${where} ORDER BY c.id,r.score DESC,r.submitted_at ASC`,
      competitionId ? [competitionId] : [],
    );
    const [campuses] = await db.execute(
      "SELECT ca.name campus,COUNT(r.id) submissions,COALESCE(SUM(r.score),0) total_score FROM campuses ca LEFT JOIN teams t ON t.campus_id=ca.id LEFT JOIN results r ON r.team_id=t.id AND (?=0 OR r.competition_id=?) GROUP BY ca.id ORDER BY total_score DESC",
      [competitionId, competitionId],
    );
    res.json({ results, competitions, campuses });
  } catch (error) {
    next(error);
  }
});
router.get("/quiz/:id", teamOnly, async (req, res) => {
  try {
    const competitionId = Number(req.params.id),
      teamId = req.session.user.id;
    const [[competition]] = await db.execute(
      "SELECT c.* FROM competitions c JOIN competition_teams ct ON ct.competition_id=c.id WHERE c.id=? AND ct.team_id=?",
      [competitionId, teamId],
    );
    if (!competition)
      throw new Error("This competition is not assigned to your team.");
    if (
      new Date() < new Date(competition.start_at) ||
      ["Draft", "Completed"].includes(competition.status)
    )
      throw new Error("This quiz is not open yet.");
    const [[attempt]] = await db.execute(
      "SELECT id,started_at,submitted_at FROM quiz_attempts WHERE competition_id=? AND team_id=?",
      [competitionId, teamId],
    );
    if (attempt && attempt.submitted_at)
      throw new Error("You already submitted this quiz.");
    let attemptId = attempt && attempt.id;
    if (!attemptId) {
      const [insert] = await db.execute(
        "INSERT INTO quiz_attempts (competition_id,team_id,started_at) VALUES (?,?,NOW())",
        [competitionId, teamId],
      );
      attemptId = insert.insertId;
    }
    const [rows] = await db.execute(
      "SELECT q.id,q.question_text,o.id option_id,o.option_text,ta.option_id selected_option_id FROM questions q JOIN options o ON o.question_id=q.id LEFT JOIN team_answers ta ON ta.question_id=q.id AND ta.attempt_id=? WHERE q.competition_id=? ORDER BY q.id,o.id",
      [attemptId, competitionId],
    );
    const questions = [];
    for (const row of rows) {
      let question = questions.find((item) => item.id === row.id);
      if (!question) {
        question = { id: row.id, text: row.question_text, options: [] };
        questions.push(question);
      }
      question.options.push({
        id: row.option_id,
        text: row.option_text,
        selected: row.option_id === row.selected_option_id,
      });
    }
    if (!questions.length) throw new Error("No questions have been added yet.");
    res.json({
      competition,
      attemptId,
      questions,
      startedAt: attempt ? attempt.started_at : new Date(),
    });
  } catch (error) {
    fail(res, error);
  }
});
router.post("/quiz/:id/answer", teamOnly, async (req, res) => {
  try {
    const competitionId = Number(req.params.id),
      teamId = req.session.user.id,
      attemptId = Number(req.body.attempt_id),
      questionId = Number(req.body.question_id),
      optionId = Number(req.body.option_id);
    const [[attempt]] = await db.execute(
      "SELECT id,started_at,submitted_at FROM quiz_attempts WHERE id=? AND competition_id=? AND team_id=?",
      [attemptId, competitionId, teamId],
    );
    if (!attempt || attempt.submitted_at)
      throw new Error("Quiz is already submitted.");
    const [[option]] = await db.execute(
      "SELECT o.id FROM options o JOIN questions q ON q.id=o.question_id WHERE o.id=? AND q.id=? AND q.competition_id=?",
      [optionId, questionId, competitionId],
    );
    if (!option)
      throw new Error("This answer does not belong to the question.");
    const [[competition]] = await db.execute(
      "SELECT duration_minutes FROM competitions WHERE id=?",
      [competitionId],
    );
    if (
      Date.now() >
      new Date(attempt.started_at).getTime() +
        competition.duration_minutes * 60000
    )
      throw new Error("Quiz time has ended.");
    await db.execute(
      "INSERT INTO team_answers (attempt_id,question_id,option_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE option_id=VALUES(option_id)",
      [attemptId, questionId, optionId],
    );
    res.json({ message: "Answer saved." });
  } catch (error) {
    fail(res, error);
  }
});
router.post("/quiz/:id/submit", teamOnly, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const competitionId = Number(req.params.id),
      teamId = req.session.user.id,
      attemptId = Number(req.body.attempt_id);
    await conn.beginTransaction();
    const [[attempt]] = await conn.execute(
      "SELECT id,submitted_at FROM quiz_attempts WHERE id=? AND competition_id=? AND team_id=? FOR UPDATE",
      [attemptId, competitionId, teamId],
    );
    if (!attempt) throw new Error("Quiz attempt not found.");
    if (attempt.submitted_at) {
      await conn.commit();
      return res.json({ message: "Quiz was already submitted." });
    }
    const [[competition]] = await conn.execute(
      "SELECT marks_per_question FROM competitions WHERE id=?",
      [competitionId],
    );
    const [[score]] = await conn.execute(
      "SELECT COUNT(*) correct FROM team_answers a JOIN options o ON o.id=a.option_id WHERE a.attempt_id=? AND o.is_correct=1",
      [attemptId],
    );
    await conn.execute(
      "UPDATE quiz_attempts SET submitted_at=NOW() WHERE id=?",
      [attemptId],
    );
    await conn.execute(
      "INSERT INTO results (attempt_id,competition_id,team_id,score,correct_count,submitted_at) VALUES (?,?,?,?,?,NOW())",
      [
        attemptId,
        competitionId,
        teamId,
        score.correct * competition.marks_per_question,
        score.correct,
      ],
    );
    await conn.commit();
    res.json({ message: "Quiz submitted and result saved." });
  } catch (error) {
    await conn.rollback();
    fail(res, error);
  } finally {
    conn.release();
  }
});
router.get("/review/:id", teamOnly, async (req, res) => {
  try {
    const competitionId = Number(req.params.id);
    const [[result]] = await db.execute(
      "SELECT r.attempt_id,r.score,r.correct_count,c.title,c.category,c.status,c.results_release FROM results r JOIN competitions c ON c.id=r.competition_id WHERE r.team_id=? AND c.id=?",
      [req.session.user.id, competitionId],
    );
    if (!result) throw new Error("Submitted result not found.");
    if (
      result.results_release === "after_competition" &&
      result.status !== "Completed"
    )
      throw new Error("Answer review opens when the competition is completed.");
    const [rows] = await db.execute(
      "SELECT q.id,q.question_text,o.id option_id,o.option_text,o.is_correct,ta.option_id selected_option_id FROM questions q JOIN options o ON o.question_id=q.id LEFT JOIN team_answers ta ON ta.attempt_id=? AND ta.question_id=q.id WHERE q.competition_id=? ORDER BY q.id,o.id",
      [result.attempt_id, competitionId],
    );
    const questions = [];
    for (const row of rows) {
      let question = questions.find((item) => item.id === row.id);
      if (!question) {
        question = { id: row.id, text: row.question_text, options: [] };
        questions.push(question);
      }
      question.options.push({
        id: row.option_id,
        text: row.option_text,
        correct: Boolean(row.is_correct),
        selected: row.option_id === row.selected_option_id,
      });
    }
    res.json({ result, questions });
  } catch (error) {
    fail(res, error);
  }
});
router.get("/health", async (req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    res.status(503).json({ status: "database unavailable" });
  }
});

module.exports = router;
