const variables = require("../variables/index");

exports.validateMobileNumber = (appCtx, data) => {
  return appCtx.API.post(
    `${variables.loqateAdapterUrl}/validate/mobile`,
    data
  ).then(response=>response.data.data)
};
