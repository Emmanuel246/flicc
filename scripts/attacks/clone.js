const { runAttack } = require("./run-all");

runAttack("clone").then((passed) => {
  process.exit(passed ? 0 : 1);
});
