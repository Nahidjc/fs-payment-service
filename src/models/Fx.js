const variables = require("../variables");
const config = {
  headers: {
    "Content-Type": "application/json"
  }
};

exports.privateMoneycorpRateWithoutFee = (appCtx, baseCurrency, destinationCurrency) => {
  return appCtx.API.get(
    `${variables.fxServiceUrl}/private/moneycorp-rate-no-fee/${baseCurrency}/${destinationCurrency}`,
    config
  ).then(response => response.data.data);
};
