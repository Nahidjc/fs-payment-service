const variables = require("../variables");

exports.getKycByContactId = (appCtx, { contactId, partnerId }) => {
  return appCtx.API.get(`${variables.cxPvtApiGw}/kyc/${contactId}`, {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  }).then(response => response.data.data);
};
