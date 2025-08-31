const variables = require("../variables");

exports.cryptoDebitDraft = async (
  appCtx,
  { contactId, partnerId, ...requestData }
) => {
  const configuration = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${variables.bcPrivateApiGW}/crypto/debit/draft`,
    requestData,
    configuration
  ).then(response => response.data.data);
};

exports.cryptoDebit = async (
  appCtx,
  { contactId, partnerId, ...requestData }
) => {
  const configuration = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${variables.bcPrivateApiGW}/crypto/debit`,
    requestData,
    configuration
  ).then(response => response.data.data);
};
