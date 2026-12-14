
const fs = require("fs");
const path = require("path");

const matches = require("./poster-matches.json");

const POSTER_DIR = path.join(__dirname, "public", "posters");

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

async function downloadPoster(movie) {
  const filePath = path.join(POSTER_DIR, `${movie.id}.jpg`);

  if (fs.existsSync(filePath)) {
    console.log(`SKIPPED (already exists): ${movie.title}`);
    return "skipped";
  }

  try {
    const response = await fetch(movie.poster);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("image/jpeg")) {
      throw new Error(`Unexpected content type: ${contentType}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    // Verify JPEG file signature.
    if (
      buffer.length < 4 ||
      buffer[0] !== 0xff ||
      buffer[1] !== 0xd8 ||
      buffer[2] !== 0xff
    ) {
      throw new Error("Invalid JPEG image");
    }

    if (buffer.length < 5000) {
      throw new Error("Image file is unexpectedly small");
    }

    fs.writeFileSync(filePath, buffer);

    console.log(
      `DOWNLOADED: ${movie.title} (${(buffer.length / 1024).toFixed(1)} KB)`
    );

    return "downloaded";
  } catch (error) {
    console.log(`FAILED: ${movie.title} — ${error.message}`);
    return "failed";
  }
}

async function main() {
  if (!fs.existsSync(POSTER_DIR)) {
    fs.mkdirSync(POSTER_DIR, { recursive: true });
  }

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  console.log(`Starting download of ${matches.length} posters...\n`);

  for (let i = 0; i < matches.length; i++) {
    const movie = matches[i];

    console.log(`[${i + 1}/${matches.length}] ${movie.title}`);

    const result = await downloadPoster(movie);

    if (result === "downloaded") downloaded++;
    if (result === "skipped") skipped++;
    if (result === "failed") failed++;

    await sleep(300);
  }

  console.log("\n========== DOWNLOAD SUMMARY ==========");
  console.log("Total candidates:", matches.length);
  console.log("Downloaded:", downloaded);
  console.log("Already existed:", skipped);
  console.log("Failed:", failed);
  console.log("Folder:", POSTER_DIR);
}

main().catch(console.error);
