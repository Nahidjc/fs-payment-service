const variables = require("../variables");
const defaultDateTimePadding = 2;
const milliSecondsPadding = 3;
exports.getInvoiceNumber = partnerId => {
  const date = new Date();
  const day = String(date.getUTCDate()).padStart(defaultDateTimePadding, "0");
  const month = String(date.getUTCMonth() + 1).padStart(
    defaultDateTimePadding,
    "0"
  );
  const year = date.getUTCFullYear();
  const hours = date
    .getUTCHours()
    .toString()
    .padStart(defaultDateTimePadding, "0");
  const minutes = date
    .getUTCMinutes()
    .toString()
    .padStart(defaultDateTimePadding, "0");
  const seconds = date
    .getUTCSeconds()
    .toString()
    .padStart(defaultDateTimePadding, "0");
  const milliSeconds = date
    .getUTCMilliseconds()
    .toString()
    .padStart(milliSecondsPadding, "0");

  const invoiceNumber = `INV-${variables.partnerPaymentConfigurations[partnerId].
    partnerNameCode}-${year}${month}${day}${hours}${minutes}${seconds}${milliSeconds}`;
  return invoiceNumber;
};
