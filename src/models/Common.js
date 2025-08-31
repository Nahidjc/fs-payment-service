const variables = require("../variables");
const { roundedBasedOnCurrency } = require("../helpers/getAmount");
const { statusCodes } = require("au-helpers");
const DDB = require("./DDB");
const SQS = require("./SQS");
const config = {
  headers: {
    "Content-Type": "application/json"
  }
};
const currencyConverter = async (appCtx, fromCur, toCur, amount, contactId) => {
    config.headers.contactid = contactId;
    const response = await appCtx.API.get(
      `${variables.fxServiceUrl}/moneycorp-exchange/${fromCur}/${toCur}/${amount}`,
      config
    )
      .then(result => result.data)
      .catch(error => {
        if (error.response) {
          throw error.response;
        } else {
          throw Object.assign(new Error(), {
            status: statusCodes.SERVICE_UNAVAILABLE,
            source: "FX Service",
            data: error
          });
        }
      });
    return {
      result: Number(response.data.convertedAmount),
      conversionRate: response.data.convertedRate,
      baseRate: response.data.baseRate
    };
};

const feeConversion = async(
    appCtx,
    { planCurrencyCode, senderAccountCurrencyCode, amount, contactId }
  ) => {
  if (
    planCurrencyCode &&
    planCurrencyCode !== senderAccountCurrencyCode &&
    Number(amount) > 0
  ) {
    ({
      result: amount
    } = await currencyConverter(
      appCtx,
      planCurrencyCode,
      senderAccountCurrencyCode,
      amount,
      contactId
    ));
  }
  return roundedBasedOnCurrency(amount, senderAccountCurrencyCode);
};

const updatePaymentItemInDdbAndCrm = async (appCtx, keys, values) => {
  const { contactId, paymentId } = keys;
  await DDB.updatePaymentItem(
    appCtx,
    {
      contactId,
      paymentId
    },
    values
  );
  await SQS.sendMessageCRMUpdateProcessorTransaction(appCtx, {
    ...values,
    transactionId: paymentId
  });
};

module.exports = {
  currencyConverter,
  feeConversion,
  updatePaymentItemInDdbAndCrm
};
