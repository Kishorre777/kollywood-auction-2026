
const fs = require("fs");
const path = require("path");

const CSV_PATH = path.join(__dirname, "supabase", "seed", "kollywood_auction_300_reconciled.csv");
const POSTER_DIR = path.join(__dirname, "public", "posters");
const OUTPUT_PATH = path.join(__dirname, "poster-matches.json");
const REVIEW_PATH = path.join(__dirname, "poster-review.json");

const DATASET = "ROSCOSMOS/Movie-Poster-WebURL-Dataset-1874-2025";
const REQUEST_DELAY = 4000;
const MAX_RETRIES = 5;

const ALIASES = {
  "Dasavathaaram": ["Dasavatharam"],
  "Arai En 305-il Kadavul": ["Arai Enn 305-Il Kadavul"],
  "Padikkadavan": ["Padikathavan"],
  "Kandasamy": ["Kanthaswamy"],
  "Velaiilla Pattadhari (VIP)": ["Velai Illa Pattadhari"],
  "Yaavarum Nalam": ["Yavarum Nalam"],
  "Boss Engira Bhaskaran": ["Boss Engira Baskaran"],
  "Nadodigal": ["Naadodigal"],
  "Engeyum Eppothum": ["Engaeyum Eppothum"],
  "Aasal": ["Asal"],
  "Singam II": ["Singam 2"],
  "Massu Engira Masilamani": ["Massu Engira Maasilamani"],
  "Manmadan Ambu": ["Manmadhan Ambu"],
  "OK Kanmani": ["O Kadhal Kanmani"],
  "Ponniyin Selvan: I": ["Ponniyin Selvan: Part I"],
  "Ponniyin Selvan: II": ["Ponniyin Selvan: Part II"]
};

// Actor + movie searches are discovery queries only.
// They do NOT bypass exact title/year/language verification.
const HERO_QUERIES = {
  "Veerasamy": ["T Rajendar Veerasamy"],
  "Bheemaa": ["Vikram Bheemaa"],
  "Kanagavel Kaaka": ["Karan Kanagavel Kaaka"],
  "Ko": ["Jiiva Ko"],
  "Neram": ["Nivin Pauly Neram"],
  "Velaiilla Pattadhari (VIP)": ["Dhanush Velai Illa Pattadhari"],
  "I": ["Vikram Shankar I"],
  "Remo": ["Sivakarthikeyan Remo"],
  "Kashmora": ["Karthi Kashmora"],
  "Si3": ["Suriya Singam 3"],
  "VIP 2": ["Dhanush Velai Illa Pattadhari 2"],
  "2.0": ["Rajinikanth Shankar 2.0"],
  "Sarkar": ["Vijay Sarkar"],
  "96": ["Vijay Sethupathi 96"],
  "Saamy Square": ["Vikram Saamy Square"],
  "Seema Raja": ["Sivakarthikeyan Seema Raja"],
  "Game Over": ["Taapsee Game Over"],
  "KD (A) Karuppudurai": ["Mu Ramasamy KD Karuppudurai"],
  "Dev": ["Karthi Dev"],
  "Action": ["Vishal Action"],
  "Mafia: Chapter 1": ["Arun Vijay Mafia Chapter 1"],
  "Doctor": ["Sivakarthikeyan Doctor"],
  "Rocky": ["Vasanth Ravi Rocky"],
  "Vikram": ["Kamal Haasan Vikram"],
  "Love Today": ["Pradeep Ranganathan Love Today"],
  "Beast": ["Vijay Beast"],
  "Cobra": ["Vikram Cobra"],
  "The Legend": ["Legend Saravanan The Legend"],
  "Viduthalai Part 1": ["Soori Viduthalai"],
  "Chithha": ["Siddharth Chithha"],
  "Good Night": ["Manikandan Good Night"],
  "Japan": ["Karthi Japan"],
  "The Greatest of All Time (GOAT)": ["Vijay The Greatest of All Time"],
  "Kottukkaali": ["Soori Kottukkaali"],
  "Lover": ["Manikandan Lover 2024"],
  "Indian 2": ["Kamal Haasan Indian 2"],
  "Dragon": ["Pradeep Ranganathan Dragon 2025"],
  "Dude": ["Pradeep Ranganathan Dude 2025"],
  "Kuberaa": ["Dhanush Kuberaa"],
  "Bison": ["Dhruv Vikram Bison"],
  "Eleven": ["Naveen Chandra Eleven 2025"],
  "Test": ["R Madhavan Test 2025"],
  "Thug Life": ["Kamal Haasan Thug Life"],
  "Retro": ["Suriya Retro"]
};

const DIRECTOR_QUERIES = {
  "Master": ["Lokesh Kanagaraj Master"],
  "Leo": ["Lokesh Kanagaraj Leo"],
  "Nadodigal": ["Samuthirakani Nadodigal"],
  "Pizza": ["Karthik Subbaraj Pizza"],
  "3": ["Aishwarya R Dhanush 3"],
  "OK Kanmani": ["Mani Ratnam OK Kanmani"]
};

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

function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getSearchQueries(movie) {
  return [...new Set([
    movie.title,
    ...(ALIASES[movie.title] || []),
    ...(HERO_QUERIES[movie.title] || []),
    ...(DIRECTOR_QUERIES[movie.title] || [])
  ].filter(Boolean))];
}

function getAllowedTitles(movie) {
  return new Set(
    [movie.title, ...(ALIASES[movie.title] || [])]
      .map(normalizeTitle)
  );
}

function getExistingMatches() {
  if (!fs.existsSync(OUTPUT_PATH)) return [];

  try {
    const data = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function searchDataset(query) {
  const params = new URLSearchParams({
    dataset: DATASET,
    config: "default",
    split: "train",
    query
  });

  const url = `https://datasets-server.huggingface.co/search?${params}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      return data.rows || [];
    } catch (error) {
      if (attempt === MAX_RETRIES) throw error;

      const waitTime = Math.min(10000 * attempt, 60000);
      console.log(`    Retry ${attempt}/${MAX_RETRIES} after ${waitTime / 1000}s: ${error.message}`);
      await sleep(waitTime);
    }
  }

  return [];
}

async function searchMovie(movie) {
  const queries = getSearchQueries(movie);
  const allowedTitles = getAllowedTitles(movie);
  const candidateMap = new Map();
  const errors = [];

  for (const query of queries) {
    try {
      console.log(`    Query: ${query}`);

      const rows = await searchDataset(query);

      for (const item of rows) {
        const candidate = item.row;

        if (
          Number(candidate.release_year) !== movie.year ||
          candidate.original_language !== "ta" ||
          !candidate.web_url
        ) continue;

        const candidateTitle = normalizeTitle(candidate.title);

        if (!allowedTitles.has(candidateTitle)) continue;

        const key = String(candidate.tmdb_id || candidate.web_url);

        candidateMap.set(key, {
          dataset_title: candidate.title,
          year: candidate.release_year,
          language: candidate.original_language,
          poster: candidate.web_url,
          tmdb_id: candidate.tmdb_id
        });
      }
    } catch (error) {
      errors.push(`${query}: ${error.message}`);
      console.log(`    Search failed: ${error.message}`);
    }

    await sleep(REQUEST_DELAY);
  }

  return {
    matches: [...candidateMap.values()],
    errors
  };
}

async function main() {
  if (!fs.existsSync(CSV_PATH)) {
    throw new Error("Movie CSV file not found.");
  }

  if (!fs.existsSync(POSTER_DIR)) {
    fs.mkdirSync(POSTER_DIR, { recursive: true });
  }

  const lines = fs.readFileSync(CSV_PATH, "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter(line => line.trim());

  const headers = parseCSVLine(lines[0]);
  const idIndex = headers.indexOf("id");
  const titleIndex = headers.indexOf("title");
  const yearIndex = headers.indexOf("year");

  if ([idIndex, titleIndex, yearIndex].includes(-1)) {
    throw new Error("CSV is missing id, title, or year column.");
  }

  const movies = lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    return {
      id: values[idIndex],
      title: values[titleIndex],
      year: Number(values[yearIndex])
    };
  }).filter(movie =>
    movie.id && movie.title && Number.isFinite(movie.year)
  );

  const existingMatches = getExistingMatches();
  const existingIds = new Set(existingMatches.map(movie => movie.id));

  const verified = [...existingMatches];
  const review = [];

  const pendingMovies = movies.filter(movie => {
    const posterPath = path.join(POSTER_DIR, `${movie.id}.jpg`);
    return !existingIds.has(movie.id) && !fs.existsSync(posterPath);
  });

  console.log(`Total catalogue: ${movies.length}`);
  console.log(`Existing matches preserved: ${existingMatches.length}`);
  console.log(`Movies to search: ${pendingMovies.length}`);
  console.log("\nStarting hero-name poster matching...\n");

  for (let i = 0; i < pendingMovies.length; i++) {
    const movie = pendingMovies[i];

    console.log(`\n[${i + 1}/${pendingMovies.length}] ${movie.title} (${movie.year})`);

    // Dataset coverage ends in 2025. Do not waste searches on 2026 films.
    if (movie.year > 2025) {
      review.push({
        id: movie.id,
        title: movie.title,
        year: movie.year,
        candidates: [],
        error: null,
        reason: "Outside dataset coverage (dataset ends in 2025)"
      });

      console.log("  SKIPPED: Outside dataset coverage");
      continue;
    }

    const result = await searchMovie(movie);

    if (result.matches.length === 1) {
      const match = result.matches[0];

      verified.push({
        id: movie.id,
        title: movie.title,
        year: movie.year,
        poster: match.poster,
        tmdb_id: match.tmdb_id
      });

      console.log(`  VERIFIED TITLE MATCH: ${match.dataset_title}`);
    } else {
      review.push({
        id: movie.id,
        title: movie.title,
        year: movie.year,
        candidates: result.matches,
        error: result.errors.length ? result.errors.join(" | ") : null,
        reason: result.matches.length === 0
          ? "No verified title match"
          : "Multiple verified title matches"
      });

      console.log(
        result.matches.length
          ? "  NEEDS MANUAL REVIEW"
          : "  NO VERIFIED MATCH"
      );
    }
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(verified, null, 2));
  fs.writeFileSync(REVIEW_PATH, JSON.stringify(review, null, 2));

  console.log("\n========== SUMMARY ==========");
  console.log("Catalogue:", movies.length);
  console.log("Preserved existing matches:", existingMatches.length);
  console.log("New matches:", verified.length - existingMatches.length);
  console.log("Needs review:", review.length);
  console.log("Saved:", OUTPUT_PATH);
  console.log("Review:", REVIEW_PATH);
}

main().catch(error => {
  console.error("\nMatching failed:", error);
});
