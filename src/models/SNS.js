const { awsRegion, smsType } = require("../variables/index");
const AWS = require("aws-sdk");

AWS.config.update({ region: awsRegion });

const SNS = new AWS.SNS({ apiVersion: "2010-03-31" });

exports.publish = async ({ phoneNumber, message }) => {
  const params = {
    Message: message,
    PhoneNumber: phoneNumber,
    MessageAttributes: {
      "AWS.SNS.SMS.SMSType": {
        DataType: "String",
        StringValue: smsType,
      },
    },
  };
  const snsRequest = SNS.publish(params);
  const snsPromise = snsRequest.promise();
  return snsPromise.then(
    (data) => data,
    (error) => {
      throw error;
    }
  );
};
