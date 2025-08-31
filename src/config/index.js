const awsConfigs = {
  default: {
    dynamodb: {
      region: process.env.AWS_REGION
    },
    lambda: {
      region: process.env.AWS_REGION
    }
  }
};

if (process.env.DYNAMO_ENDPOINT) {
  awsConfigs.default.dynamodb["endpoint"] = process.env.DYNAMO_ENDPOINT;
}
if (process.env.LAMBDA_ENDPOINT) {
  awsConfigs.default.lambda["endpoint"] = process.env.LAMBDA_ENDPOINT;
}

const aws = awsConfigs.default;

module.exports = {
  aws
};
