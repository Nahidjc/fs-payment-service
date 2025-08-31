"use strict";

const { txServiceUrl } = require("../variables");

exports.topUpPayment = (appCtx, data, { contactId, partnerId }) => {
  return appCtx.API.post(`${txServiceUrl}/payment/top-up`, data, {
    headers: {
      contactid: contactId,
      partnerid: partnerId
    }
  }).then(
    (response) => response.data.data
  );
};
