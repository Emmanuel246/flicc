const { runAttack } = require("./run-all");

runAttack("drain").then((passed) => {
  process.exit(passed ? 0 : 1);
});
