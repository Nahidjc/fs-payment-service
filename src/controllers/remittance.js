const { statusCodes } = require("au-helpers");

const createRequest = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const createDraft = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const verify = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const process = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const getDetails = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const webhook = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const getFee = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const resendCode = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

const list = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const cancel = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const receive = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
const updateStatus = (ctx) => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

module.exports = {
  createDraft,
  createRequest,
  verify,
  process,
  getDetails,
  webhook,
  getFee,
  resendCode,
  list,
  cancel,
  receive,
  updateStatus
};
