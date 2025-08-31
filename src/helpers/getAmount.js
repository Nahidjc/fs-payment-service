exports.roundedBasedOnCurrency = (amount, currency) => {
  return currency.toUpperCase() === "JPY" ? Math.round(amount) : Number(amount);
};
exports.amountMinusFee = (amount, fee) => {
  return fee ? Number(amount) - Number(fee) : amount;
};
