require("dotenv").config();

const Koa = require("koa");
const variables = require("../../variables");
const logMiddleware = require("au-helpers").logger;
const logger = require("../../logger");
const responseHandler = require("au-helpers").responseHandler;
const router = require("../../routes");
const koaBody = require("koa-body");
const context = require("au-helpers").context;

const app = new Koa();

app.use(context.contextMiddleware());
app.use(koaBody());
app.use(logMiddleware({ logger }));
app.use(responseHandler());
app.use(router.routes());
app.use(router.allowedMethods());

const server = app.listen(variables.appPort, () => {
  logger.info(
    `Mock server listening on ${variables.host}:${variables.appPort}`
  );
});

module.exports = server;
