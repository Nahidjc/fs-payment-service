const variables = require("../variables");

exports.getFees = async (appCtx, planId, code) => {
  return appCtx.API.get(
    `${variables.feeServiceUrl}/fee/${planId}/${code}`
  ).then((response) => response.data.data);
};

exports.getCalculatedFee = async (appCtx, planId, data) => {
  const response = await appCtx.API.post(
    `${variables.feeServiceUrl}/fee/${planId}`,
    data
  );
  return Number(response.data.data.fee);
};

exports.getAllFees = async (appCtx, planId) => {
  return appCtx.API.post(`${variables.feeServiceUrl}/fees/${planId}`).then(
    response => response.data.data
  );
};

exports.calculateFee = async (appCtx, planId, amount) => {
  let txFeePercent = 0;
  const txFee = await this.getCalculatedFee(appCtx, planId, {
    amount,
    code: variables.txCodes.topUp
  });
  const fees = await this.getAllFees(appCtx, planId);
  fees.forEach(fee => {
    if (fee.code === variables.txCodes.topUp) {
      txFeePercent = fee.amount;
    }
  });
  return { txFee, txFeePercent };
};
