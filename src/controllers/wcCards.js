const { statusCodes } = require("au-helpers");

exports.addToCache = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

exports.details = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

exports.list = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

exports.update = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};

exports.delete = ctx => {
  ctx.response.forbidden(statusCodes.FORBIDDEN, "Forbidden access");
};
