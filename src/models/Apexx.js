"use strict";

const { apexxAdapterUrl, paymentProcessorTransactionTypes } = require("../variables");
const { statusCodes } = require("au-helpers");

exports.initiateHPP = (appCtx, requestData) => {
  let message = "Temporarily, only crypto is being accepted for subscription payment. We’ll update you when the service is back online."
  if(requestData.paymentType === paymentProcessorTransactionTypes.LOAD){
    message = "Temporarily, we are having technical difficulties. We’ll update you when the service is back online."
  }
  throw Object.assign(new Error(), {
    status: statusCodes.FORBIDDEN,
    error: {
      message:message
    }
  });
  return appCtx.API.post(`${apexxAdapterUrl}/hpp`, requestData).then(
    response => response.data.data
  );
};

exports.directPayment = (appCtx, requestData) => {
  let message = "Temporarily, only crypto is being accepted for subscription payment. We’ll update you when the service is back online."
  if(requestData.paymentType === paymentProcessorTransactionTypes.LOAD){
    message = "Temporarily, we are having technical difficulties. We’ll update you when the service is back online."
  }
  throw Object.assign(new Error(), {
    status: statusCodes.FORBIDDEN,
    error: {
      message: message
    }
  });
  return appCtx.API.post(`${apexxAdapterUrl}/direct-payment`, requestData).then(
    response => response.data.data
  );
};

exports.checkBIN = (appCtx, requestData) => {
  return appCtx.API.post(`${apexxAdapterUrl}/check-bin`, requestData).then(
    (response) => response.data.data
  );
};

exports.verify3ds = (appCtx, requestData) => {
  return appCtx.API.post(`${apexxAdapterUrl}/verify-3ds`, requestData)
    .then((response) => response.data.data)
    .catch(e=>e.response.data);
};
exports.getPayment = (appCtx, paymentId, paymentType) => {
  return appCtx.API.get(
    `${apexxAdapterUrl}/payment/${paymentType}/${paymentId}`
  ).then((response) => response.data.data);
};
exports.generateCardinalToken = (appCtx, transactionId) => {
  return appCtx.API.post(`${apexxAdapterUrl}/cardinal/token`, {
    transactionId
  }).then((response) => response.data.data);
};
