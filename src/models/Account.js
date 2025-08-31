const { accountServiceUrl } = require("../variables");
const { toBoolean } = require("au-helpers").stringHelpers;

exports.accountDetails = (appCtx, accountId, forceRefresh = false) => {
  return appCtx.API.get(
    `${accountServiceUrl}/details/${accountId}?forceRefresh=${toBoolean(
      forceRefresh
    )}`
  )
    .then(response => response.data.data)
    .catch(error => {
      if (error.response) {
        error.source = "Accounts";
        throw error.response;
      } else {
        throw {
          status: 503,
          source: "Accounts",
          title: "Account Adapter Failed",
          data: error
        };
      }
    });
};

exports.createCard = (appCtx, { contactId, ...postData }) => {
  return appCtx.API.post(
    `${accountServiceUrl}/internal/accounts/card`,
    postData,
    {
      headers: {
        "Content-Type": `application/json`,
        contactId
      }
    }
  ).then(response => response.data.data);
};

exports.getCorpWalletDetails = (appCtx, accountId, partnerId, partnerContactId) => {
  return appCtx.API.get(
    `${accountServiceUrl}/private/ewallet/${accountId}`,
    {
      headers: {
        "Content-Type": `application/json`,
        contactId: partnerContactId,
        partnerId
      }
    }
  )
    .then(response => response.data.data)
};

exports.virtualCardList = async (appCtx, { contactId, partnerId }) => {
  return appCtx.API.get(
    `${accountServiceUrl}/private/virtual-cards`,
    {
      headers: {
        "Content-Type": `application/json`,
        contactId,
        partnerId
      }
    }
  ).then(response => response.data.data);
};

exports.getCardList = (
  appCtx,
  { contactId, partnerId }
) => {
  return appCtx.API.get(
    `${accountServiceUrl}/private/card/list`,
    {
      headers: {
        "Content-Type": "application/json",
        contactId,
        partnerId
      }
    }
  ).then(response => response.data.data);
};

exports.getWalletList = (appCtx, contactId, partnerId) => {
  return appCtx.API.get(`${accountServiceUrl}/private/ewallet/list`, {
    headers: {
      contactId,
      partnerId
    }
  }).then(response => response.data.data);
};
