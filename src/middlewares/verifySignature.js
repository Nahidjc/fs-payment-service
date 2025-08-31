const { stringifySafe } = require("au-helpers");
const crypto = require("crypto");
const variables = require("../variables");

exports.verifySignature = ctx => {
  const stripeSignature = ctx.request.headers["stripe-signature"];

  if (!stripeSignature) {
    return false;
  }
  const { t: timeStamp, v1: signature } = stripeSignature
    .split(",")
    .reduce((accum, value) => {
      const [k, v] = value.split("=");
      return { ...accum, [k]: v };
    }, {});

  if (!timeStamp || !signature) {
    return false;
  }

  const payload = String(timeStamp).concat(
    ".",
    String(ctx.request.body[variables.unparsedBody])
  );

  const hmacSignature = crypto
    .createHmac("SHA256", variables.stripeWebhookSigningSecret)
    .update(payload)
    .digest("hex");
  return hmacSignature === signature;
};

exports.verifyStripeWebhookSignature = async (ctx, next) => {
  if (this.verifySignature(ctx)) {
    return next();
  }
  ctx.log.info(
    "Invalid webhook signature",
    stringifySafe(
      {
        headers: ctx.request.headers["stripe-signature"],
        body: ctx.request.body[variables.unparsedBody]
      },
      null,
      2
    )
  );
  ctx.response.ok({}, "Callback not processed");
};
