# City College Quiz

A college quiz website. Admins manage campuses, teams, competitions and questions. Teams take quizzes and review their answers and results.

## Run with Laragon

1. Start **MySQL** in Laragon.
2. Open Terminal in this project folder. Set up the database once:

   ```bat
   mysql -u root -p < database/schema.sql
   mysql -u root -p city_college_quiz < database/seed.sql
   ```

   If your MySQL root account has no password, press Enter when asked.

3. Copy `.env.example` and name the copy `.env`. Add your MySQL password if you have one.
4. Run these commands:

   ```bat
   npm install
   npm run create-admin
   npm run dev
   ```

5. Open `http://localhost:3000`.

New teams use `cityteam123` unless a different password is entered. The CSS, Bootstrap, icons and fonts are stored in this project, so the pages work without internet access.

## How the project works

**HTML page → browser JavaScript → Express API → MySQL**

`index.html` is the page structure. `app.js` handles clicks, forms and page updates. It asks the Express server for data. `routes/api.js` checks the request and reads or saves information through `config/db.js`. MySQL stores accounts, campuses, teams, quizzes and results.

Admins can add any number of campuses. Each campus can have one team. Teams only see competitions assigned to them. A submitted result is saved in MySQL, and answer review shows the team's selected answers beside the correct answers.

## Main files

- `server.js` — starts the website and sessions.
- `public/index.html` — the HTML page.
- `public/js/app.js` — browser actions and screen updates.
- `public/css/style.css` — existing page design.
- `routes/api.js` — login, campus, team, quiz and results requests.
- `config/db.js` — MySQL connection.
- `database/schema.sql` — database tables.
- `database/seed.sql` — sample campuses.

## Copy the saved data to another PC

In phpMyAdmin, export the `city_college_quiz` database on the old PC. On the new PC, start MySQL and import that `.sql` file in phpMyAdmin. Then set up the project using the steps above.
