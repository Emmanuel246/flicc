const config = require("../config");
const mockClient = require("./mock-client");

let realClient = null;

function getRealClient() {
  if (!realClient) {
    realClient = require("./real-client");
  }
  return realClient;
}

function getChainClient() {
  if (config.CHAIN_MODE === "real") {
    return getRealClient();
  }
  return mockClient;
}

module.exports = {
  getChainClient,
  mockClient,
  get realClient() {
    return getRealClient();
  }
};
