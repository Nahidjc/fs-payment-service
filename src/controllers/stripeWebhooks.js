const variables = require("../variables");
const recurring = require("./recurring");
const DDB = require("../models/DDB");
const { stringifySafe } = require("au-helpers");
const topUpCallbacks = require("./topupCallbacks");
const membershipCallbacks = require("./membershipCallbacks");
const cardPurchaseCallbacks = require("./cardPurchaseCallbacks");
const virtualCardCallbacks = require("./virtualCardCallbacks");
const { successResponse } = require("../helpers");
const { getPartnerInvoiceTransactionRecord } = require("../models/CRM");
const {
  processStripePartnerInvoiceCallback
} = require("../controllers/partnerInvoiceCallbacks");

const membershipUpgradeCallbacksController = require("./membershipUpgradeCallbacks");

exports.process = async (ctx) => {
  try {
    const { type, data } = ctx.request.body;
    const { metadata = {} } = data.object;
    const { transactionType, transactionId } = metadata;
    let paymentDetails = {};

    if (
      transactionId &&
      transactionType !== variables.paymentTypes.PARTNER_INVOICE
    ) {
      paymentDetails = await DDB.getPaymentItemByPaymentId(
        ctx.appCtx,
        transactionId
      );
    }

    if (
      transactionId &&
      transactionType === variables.paymentTypes.PARTNER_INVOICE
    ) {
      paymentDetails = await getPartnerInvoiceTransactionRecord(
        ctx.appCtx,
        transactionId
      );
    }
    if (!Object.keys(paymentDetails).length) {
      ctx.log.info("No Transaction found", transactionId);
      return successResponse(ctx);
    }
    ctx.request.body.paymentDetails = paymentDetails;

    switch (transactionType) {
      case variables.paymentProcessorTransactionTypes.RE_SUBSCRIPTION:
        await recurring.processStripeRecurringSubsCallback(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.LOAD:
        await topUpCallbacks.processStripeTopup(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.SUBSCRIPTION:
        await membershipCallbacks.processStripeSubscription(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.CREATE_CARD:
      case variables.paymentProcessorTransactionTypes.UPGRADE_CARD:
        await cardPurchaseCallbacks.processStripeCardPurchaseCallbacks(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.CREATE_VIRTUAL_CARD:
        await virtualCardCallbacks.processStripeVirtualCardCreateCallbacks(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.PARTNER_INVOICE:
        await processStripePartnerInvoiceCallback(ctx);
        break;
      case variables.paymentProcessorTransactionTypes.SUBSCRIPTION_UPGRADE:
        await membershipUpgradeCallbacksController.processStripeMembershipUpgrade(ctx);
        break;
      default:
        ctx.log.info(
          stringifySafe({ type, data }, null, variables.stringifySpace)
        );
    }

    ctx.response.ok({}, "Webhook successfully processed");
  } catch (error) {
    ctx.log.info(stringifySafe(error, null, variables.stringifySpace));
    ctx.response.ok({}, "");
  }
};
