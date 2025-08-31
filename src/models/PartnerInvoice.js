const { txServiceUrl, invoiceStatus, stringifySpace } = require("../variables");
const SQS = require("../models/SQS");
const { stringifySafe } = require("au-helpers");

exports.partnerInvoiceSettlement = (appCtx, data) => {
  return appCtx.API.post(
    `${txServiceUrl}/private/payment/partner-invoice`,
    data
  ).then((response) => response.data.data);
};

exports.invokePartnerInvoiceWebhook = (appCtx, webhookUrl, data) => {
  return appCtx.API.post(webhookUrl, data).then((response) => response.data);
};

exports.sendNotification = async (ctx, invoiceDetails) => {
  if (invoiceDetails.webhookUrl) {
    await this.invokePartnerInvoiceWebhook(ctx.appCtx, invoiceDetails.webhookUrl, {
      invoiceId: invoiceDetails.invoiceId,
      reference: invoiceDetails.reference,
      amount: invoiceDetails.amount,
      currency: invoiceDetails.currency,
      status:
        String(invoiceDetails.updatedStatus).toUpperCase() === invoiceStatus.DEBITED
          ? "success"
          : "failed"
    }).catch(error => {
      ctx.log.error(stringifySafe(error, null, stringifySpace));
    });
  }
  return SQS.sendPartnerInvoicePaymentNotification(ctx.appCtx, {
    invoiceId: invoiceDetails.invoiceId,
    status:
      String(invoiceDetails.updatedStatus).toUpperCase() === invoiceStatus.DEBITED
        ? "success"
        : "failed"
  });
};