const config = require("../config");
const mockClient = require("./mock-client");
const realClient = require("./real-client");

function getChainClient() {
  if (config.CHAIN_MODE === "real") {
    return realClient;
  }
  return mockClient;
}

module.exports = {
  getChainClient,
  mockClient,
  realClient
};
