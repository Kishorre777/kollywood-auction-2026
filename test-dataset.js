
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");

const db = new DatabaseSync("tamilcinema.db");

const csv = fs.readFileSync(
  "supabase/seed/kollywood_auction_300_reconciled.csv",
  "utf8"
);

function parseLine(line) {
  return line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)
    .filter(x => x !== ",")
    .map(x => x.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"'));
}

const rows = csv.trim().split(/\r?\n/);
const headers = parseLine(rows[0]);

const ourMovies = rows.slice(1).map(line => {
  const values = parseLine(line);
  return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
});

const databaseMovies = db.prepare(
  "SELECT title, release_year, poster_url FROM movie WHERE poster_url IS NOT NULL"
).all();

const normalize = title =>
  title.toLowerCase().replace(/[^a-z0-9]/g, "");

const matches = [];

for (const movie of ourMovies) {
  const found = databaseMovies.find(item =>
    normalize(item.title) === normalize(movie.title) &&
    Number(item.release_year) === Number(movie.year)
  );

  if (found) {
    matches.push({
      id: movie.id,
      our_title: movie.title,
      database_title: found.title,
      year: found.release_year,
      poster_url: found.poster_url
    });
  }
}

fs.writeFileSync(
  "poster-matches.json",
  JSON.stringify(matches, null, 2)
);

console.log("Verified-title candidates exported:", matches.length);
console.log("File: poster-matches.json");

db.close();
