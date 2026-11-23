const { runAttack } = require("./run-all");

runAttack("burst").then((passed) => {
  process.exit(passed ? 0 : 1);
});
