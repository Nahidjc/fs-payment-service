const { fsCardServiceUrl } = require("../variables");

exports.activateVirtualCard = async (appCtx, { contactId, partnerId, ...data }) => {
  const config = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${fsCardServiceUrl}/private/account/virtual-card/activate`,
    data,
    config
  ).then(response => response.data.data);
};

exports.createVirtualCard = async (appCtx, { contactId, partnerId, ...data }) => {
  const config = {
    headers: {
      "Content-Type": "application/json",
      contactId,
      partnerId
    }
  };
  return appCtx.API.post(
    `${fsCardServiceUrl}/private/account/virtual-card`,
    data,
    config
  ).then(response => response.data.data);
};
