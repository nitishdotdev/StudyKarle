const { checkRelease } = require("../src/db/releaseCheck");
const db = require("knex")(require("../knexfile")[process.env.NODE_ENV || "development"]);

checkRelease(db).then(issues => {
  if (issues.length) {
    console.error("Release blocked", issues);
    process.exitCode = 1;
  } else console.log("Migration ledger and resource schema match");
}).catch(() => {
  console.error("Release check failed. Verify database availability and ledger permissions.");
  process.exitCode = 1;
}).finally(() => db.destroy());
