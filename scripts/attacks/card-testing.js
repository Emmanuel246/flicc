const { runAttack } = require("./run-all");

runAttack("card_testing").then((passed) => {
  process.exit(passed ? 0 : 1);
});
