
const { DatabaseSync } = require("node:sqlite");

const db = new DatabaseSync("tamilcinema.db");

const movies = db.prepare(`
  SELECT m.title, m.release_year, m.poster_url,
         GROUP_CONCAT(a.name, ', ') AS actors
  FROM movie m
  LEFT JOIN movie_actor a ON a.movie_id = m.id
  WHERE m.release_year = 2007
    AND (
      LOWER(m.title) LIKE '%sivaji%'
      OR LOWER(m.title) LIKE '%pokkiri%'
      OR LOWER(m.title) LIKE '%paruthiveeran%'
      OR LOWER(m.title) LIKE '%billa%'
      OR LOWER(m.title) LIKE '%chennai 600028%'
    )
  GROUP BY m.id
`);

console.log(JSON.stringify(movies.all(), null, 2));

db.close();
