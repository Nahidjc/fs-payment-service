const variables = require("../variables");

exports.privateCreateCard = async (
  appCtx,
  { contactId, partnerId, ...data }
) => {
  return appCtx.API.post(
    `${variables.fsCardServiceUrl}/private/account/card`,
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
