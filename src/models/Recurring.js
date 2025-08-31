const moment = require("moment");

exports.getPeriod = (recurringSequence, subscriptionDetails) => {
  const planFrequency = subscriptionDetails.planFrequency;
  const planCycle = subscriptionDetails.planCycle;
  let nextBillingDate = "";

  switch (planFrequency.toUpperCase()) {
    case "YEAR":
    case "YEAR(S)":
      nextBillingDate = moment()
        .add(planCycle, "years")
        .format("YYYY-MM-DD");
      break;
    case "MONTH":
    case "MONTH(S)":
      nextBillingDate = moment()
        .add(planCycle, "months")
        .format("YYYY-MM-DD");
      break;
    case "WEEKS":
    case "WEEKS(S)":
      nextBillingDate = moment()
        .add(planCycle, "weeks")
        .format("YYYY-MM-DD");
    default:
      nextBillingDate = moment()
        .add(planCycle, "days")
        .format("YYYY-MM-DD");
      break;
  }

  const period =
    recurringSequence === "first"
      ? `${subscriptionDetails.lastBilledOn} - ${moment(
          subscriptionDetails.nextBillingOn
        )
          .subtract(1, "days")
          .format("YYYY-MM-DD")}`
      : `${moment().format("YYYY-MM-DD")} - ${moment(nextBillingDate)
          .subtract(1, "days")
          .format("YYYY-MM-DD")}`;

  return period;
};

exports.nowInUtc = () => {
  const date = new Date();

  return date.toISOString();
};
