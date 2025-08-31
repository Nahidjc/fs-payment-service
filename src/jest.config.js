const path = require("path");
// load env variables from '.env.dev' file
require("dotenv").config({ path: path.resolve(__dirname + `/.env.dev`) });

// missing env vars from '.env.dev' file:
process.env = Object.assign(process.env, {
  CLIENT_SECRET: "pi_a1bcmock12a_mocksec_a1b2c3d4ef45"
});

module.exports = {
  setupFiles: [
    "dotenv/config"
  ],
  modulePathIgnorePatterns: [`${__dirname}/__tests__/mocks`],
  // preset: "ts-jest",
  testEnvironment: "node",
  verbose: true
};
