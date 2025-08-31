const variables = require("../variables/index");

exports.remittancePayment = (appCtx, data) => {
  return appCtx.API.post(`${variables.txServiceUrl}/payment/remittance`, data)
    .then((response) => response.data.data);
};

exports.creditAccount = async (appCtx, request) => {
  return await appCtx.API.post(
    `${variables.txServiceUrl}/transactions/credit`,
    request
  ).then(result => result.data.data);
};

exports.debitRecurring = async (appCtx, request) => {
  return await appCtx.API.post(
    `${variables.txServiceUrl}/payment/recurring`,
    request
  ).then(result => result.data.data);
};

exports.createRemittanceDraft = (appCtx, data) => {
  return appCtx.API.post(
    `${variables.txServiceUrl}/payment/remittance-draft`,
    data
  ).then((response) => response.data.data);
};

exports.debit = (appCtx, request) => {
  return appCtx.API.post(
    `${variables.txServiceUrl}/transactions/debit`,
    request
  ).then(result => result.data.data);
};