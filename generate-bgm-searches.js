
const fs = require("fs");
const path = require("path");

const CSV_PATH = path.join(
  __dirname,
  "supabase",
  "seed",
  "kollywood_auction_300_reconciled.csv"
);

const OUTPUT_PATH = path.join(
  __dirname,
  "bgm-searches.json"
);

function parseCSVLine(line) {
  const values = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      values.push(value.trim());
      value = "";
    } else {
      value += char;
    }
  }

  values.push(value.trim());
  return values;
}

function makeSearchLinks(title, year) {
  const searches = [
    {
      type: "Movie BGM",
      query: `${title} ${year} movie BGM`,
    },
    {
      type: "Theme Music",
      query: `${title} ${year} theme music`,
    },
    {
      type: "Hero Entry BGM",
      query: `${title} ${year} hero entry BGM`,
    },
  ];

  return searches.map((search) => ({
    type: search.type,
    query: search.query,
    url:
      "https://www.youtube.com/results?search_query=" +
      encodeURIComponent(search.query),
  }));
}

function main() {
  if (!fs.existsSync(CSV_PATH)) {
    throw new Error("Movie CSV file not found.");
  }

  const lines = fs
    .readFileSync(CSV_PATH, "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());

  const headers = parseCSVLine(lines[0]);

  const idIndex = headers.indexOf("id");
  const titleIndex = headers.indexOf("title");
  const yearIndex = headers.indexOf("year");
  const activeIndex = headers.indexOf("is_active");

  if ([idIndex, titleIndex, yearIndex, activeIndex].includes(-1)) {
    throw new Error("Required CSV columns are missing.");
  }

  const movies = lines.slice(1).map((line) => {
    const values = parseCSVLine(line);

    return {
      id: values[idIndex],
      title: values[titleIndex],
      year: Number(values[yearIndex]),
      is_active: values[activeIndex]?.toLowerCase() === "true",
    };
  });

  const activeMovies = movies.filter(
    (movie) => movie.is_active && movie.title && movie.year
  );

  const results = activeMovies.map((movie) => ({
    movie_id: movie.id,
    movie_title: movie.title,
    year: movie.year,
    status: "pending",
    candidates: makeSearchLinks(movie.title, movie.year),
  }));

  fs.writeFileSync(
    OUTPUT_PATH,
    JSON.stringify(results, null, 2),
    "utf8"
  );

  console.log("BGM search generation completed.");
  console.log(`Active movies: ${results.length}`);
  console.log(`Search links: ${results.length * 3}`);
  console.log(`Output: ${OUTPUT_PATH}`);
}

main();
