"use strict";

const { stripeAdapterUrl } = require("../variables");

exports.getCardInfo = (appCtx, token) => {
  return appCtx.API.get(`${stripeAdapterUrl}/card/${token}`).then(
    response => response.data.data.card
  );
};

exports.addCustomer = (appCtx, body) => {
  return appCtx.API.post(`${stripeAdapterUrl}/customer`, body).then(
    response => response.data.data
  );
};

exports.associateCustomerAndCard = (appCtx, body) => {
  return appCtx.API.post(`${stripeAdapterUrl}/customer/card`, body).then(
    response => response.data.data
  );
};

exports.createPaymentIntent = (appCtx, body) => {
  return appCtx.API.post(`${stripeAdapterUrl}/payment-intent`, body).then(
    response => response.data.data
  );
};

exports.createPartnerInvoicePaymentIntent = (appCtx, body) => {
  return appCtx.API.post(
    `${stripeAdapterUrl}/partner-invoice/payment-intent`,
    body
  ).then((response) => response.data.data);
};

exports.offSessionPayment = (appCtx, body) => {
  return appCtx.API.post(
    `${stripeAdapterUrl}/payment-intent/off-session`,
    body
  ).then((response) => response.data.data);
};
