const { DatabaseSync } = require("node:sqlite");

const db = new DatabaseSync("tamilcinema.db");

const tables = db.prepare(
  "SELECT name, sql FROM sqlite_master WHERE type = 'table'"
).all();

console.log(JSON.stringify(tables, null, 2));

db.close();
