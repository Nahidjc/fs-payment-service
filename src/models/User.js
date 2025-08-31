"use strict";
const variables = require("../variables");

exports.getById = async (appCtx, contactId) => {
  return await appCtx.API.get(
    `${variables.cxUserServiceUrl}/private/users/${contactId}`
  ).then(result => result.data.data);
};

exports.updateUser = (appCtx, { contactId, partnerId, ...data }) => {
  return appCtx.API.put(
    `${variables.cxPvtApiGw}/users/${contactId}/preferred-card-currency`,
    data,
    {
      headers: {
        contactId,
        partnerId,
        "Content-Type": "application/json"
      }
    }
  ).then(result => result.data.data);
};