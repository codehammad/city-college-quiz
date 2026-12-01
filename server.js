// Starts the app and connects the browser pages to the database API.
require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const helmet = require("helmet");

const app = express();
const sessionStore = new MySQLStore({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "city_college_quiz",
  createDatabaseTable: true,
});

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "6mb" }));
app.use(express.urlencoded({ extended: false, limit: "40kb" }));
app.use(
  session({
    name: "cityquiz.sid",
    secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 8 * 60 * 60 * 1000,
    },
  }),
);
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", require("./routes/api"));
app.get("*", (req, res) =>
  res.sendFile(path.join(__dirname, "public", "index.html")),
);
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res
    .status(500)
    .json({
      error:
        process.env.NODE_ENV === "production"
          ? "Something went wrong. Please try again."
          : err.message,
    });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () =>
  console.log("City College Quiz System running at http://localhost:" + port),
);
