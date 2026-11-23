const reasonCodes = require("./reason-codes");
const types = require("./types");
const idl = require("./idl/flicc.json");
const devnetDeployment = require("./deployment/devnet.json");

module.exports = {
  ...reasonCodes,
  ...types,
  idl,
  devnetDeployment
};
