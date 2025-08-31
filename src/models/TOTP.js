"use strict";

const AWS = require("aws-sdk");
const { aws } = require("../config");
const logger = require("../logger");

const lambda = new AWS.Lambda(aws.lambda);

const invoke = async (arn, body) => {
  const params = {
    FunctionName: arn,
    Payload: JSON.stringify(body)
  };
  return lambda.invoke(params).promise();
};

exports.main = async (request, arn) => {
  const result = await invoke(arn, request);
  logger.info(result);
  let response = {};
  if (result.Payload) {
    response = JSON.parse(result.Payload);
    logger.info(response);
    if (result.FunctionError) {
      throw Object.assign(new Error(), {
        status: 400,
        message: response.errorMessage
      });
    }
  }
  return response;
};
