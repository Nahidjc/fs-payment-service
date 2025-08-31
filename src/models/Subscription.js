const variables = require("../variables");

const config = {
  headers: {
    "Content-Type": "application/json"
  }
};

exports.getContactSubscription = async (appCtx, contactId) => {
  return await appCtx.API.get(
    `${variables.lsMembershipServiceUrl}/subscriptions/${contactId}`
  ).then(response => response.data.data);
};

exports.storeSubscriptionHistory = async (appCtx, requestData) => {
  return await appCtx.API.post(
    `${variables.lsMembershipServiceUrl}/subscriptions/histories`,
    requestData
  ).then(response => response.data.data);
};

exports.updateMembershipSubscription = (appCtx, postData) => {
  config.headers.contactid = postData.contactId;

  return appCtx.API.put(
    `${variables.lsMembershipServiceUrl}/subscriptions`,
    postData,
    config
  ).then(response => response.data.data);
};

exports.create = (appCtx, { contactId, ...postData }) => {
  config.headers.contactid = contactId;
  return appCtx.API.post(
    `${variables.lsMembershipServiceUrl}/subscriptions`,
    postData,
    config
  ).then(response => response.data.data);
};

exports.update = (appCtx, { contactId, ...postData }) => {
  config.headers.contactid = contactId;

  return appCtx.API.put(
    `${variables.lsMembershipServiceUrl}/v2/subscriptions`,
    postData,
    config
  ).then(response => response.data.data);
};

exports.discountCodeSearch = async (appCtx, data) => {
  const { contactId, partnerId, ...requestData } = data;
  const configuration = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${variables.lsMembershipServiceUrl}/private/discount-codes/search`,
    requestData,
    configuration
  )
    .then(response => response.data.data)
    .catch(error => {
      throw error.response && error.response.data && error.response.data.error
        ? Object.assign(new Error(), {
            status: error.response.status,
            error: {
              code: error.response.data.error.code
            }
          })
        : error;
    });
};

exports.searchCardPurchaseDiscountCode = async (appCtx, data) => {
  const { contactId, partnerId, ...requestData } = data;
  const configuration = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${variables.lsPrivateApiGW}/discount-code/card-purchase/search`,
    requestData,
    configuration
  )
    .then(response => response.data.data);
};

exports.upgradeSubscriptionByDiscountCode = async (appCtx, data) => {
  const { contactId, partnerId, ...requestData } = data;
  return appCtx.API.post(
    `${variables.lsMembershipServiceUrl}/private/subscriptions/upgrade/discount-code`,
    requestData,
    {
      headers: {
        contactId,
        partnerId,
        "Content-Type": "application/json"
      }
    }
  )
    .then(response => response.data.data)
    .catch(err => {
      throw err.response && err.response.data && err.response.data.error
        ? Object.assign(new Error(), {
            status: err.response.status,
            error: {
              code: err.response.data.error.code
            }
          })
        : err;
    });
};

exports.updateCardDetailsInUserSubscription = async (
  appCtx,
  { contactId, partnerId, subscriptionId, ...data }
) => {
  return appCtx.API.put(
    `${variables.lsPrivateApiGW}/subscription/${subscriptionId}`,
    data,
    {
      headers: {
        "Content-Type": "application/json",
        contactId,
        partnerId
      }
    }
  ).then(response => response.data.data);
};

exports.handleUsedDiscountCode = (appCtx, { contactId, partnerId, ...data }) => {
  return appCtx.API.post(
    `${variables.lsMembershipServiceUrl}/private/discount-code/used`,
    data,
    {
      headers: {
        contactId,
        partnerId
      }
    }
  )
    .then(response => response.data.data);
};

exports.createHistoryRecord = async (
  appCtx,
  { contactId, partnerId, ...data }
) => {
  return appCtx.API.post(
    `${variables.lsPrivateApiGW}/subscription/history`,
    data,
    {
      headers: {
        "Content-Type": "application/json",
        contactId,
        partnerId
      }
    }
  ).then(response => response.data.data);
};
