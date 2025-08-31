const AWS = require("aws-sdk");
const variables = require("../variables");
const { TracedService } = require("au-helpers").tracing;

AWS.config.update({
  region: variables.awsRegion
});
const docClient = new AWS.DynamoDB.DocumentClient();

exports.addWCCardRequest = async (appCtx, contactId, requestId) => {
  const params = {
    TableName: variables.wcCardTable,
    Item: { contactId, id: requestId }
  };
  return await appCtx.tracedAsync(
    TracedService.DDB,
    `save-wc-card-request-to-cache`,
    async () => {
      return await docClient
        .put(params)
        .promise()
        .then(result => result);
    }
  );
};

exports.getWCCardRequest = async (appCtx, id) => {
  const params = {
    TableName: variables.wcCardTable,
    Key: {
      id
    }
  };
  const response = await appCtx.traced(
    TracedService.DDB,
    `get-wc-card-request-from-cache`,
    async () => {
      return await docClient
        .get(params)
        .promise()
        .then(record => {
          return record.Item;
        });
    }
  );
  return response;
};

exports.putCode = async (appCtx, data) => {
  const params = {
    TableName: variables.codesTable,
    Item: data,
  };
  return await appCtx.traced(
    TracedService.DDB,
    `put-code-to-cache`,
    async () => {
      return await docClient.put(params).promise();
    }
  );
};

exports.getCode = async (appCtx, paymentId, contactId) => {
  const params = {
    TableName: variables.codesTable,
    Key: { paymentId, contactId },
  };
  return await appCtx.traced(
    TracedService.DDB,
    `get-code-from-cache`,
    async () => {
      return await docClient
        .get(params)
        .promise()
        .then((record) => (record.Item ? record.Item : null));
    }
  );
};

exports.deleteCode = (appCtx, paymentId, contactId) => {
  const params = {
    TableName: variables.codesTable,
    Key: { paymentId, contactId },
  };
  appCtx.tracedAsync(TracedService.DDB, `delete-code-from-cache`, () => {
    docClient.delete(params).promise();
  });
};

exports.putPaymentRequest = async (appCtx, paymentData) => {
  const params = {
    TableName: variables.paymentsTable,
    Item: paymentData,
  };
  return await appCtx.traced(
    TracedService.DDB,
    `put-payment-to-cache`,
    async () => {
      return await docClient.put(params).promise();
    }
  );
};

exports.getPaymentRequest = async (appCtx, paymentId, contactId) => {
  const params = {
    TableName: variables.paymentsTable,
    Key: { paymentId, contactId },
  };
  return await appCtx.traced(
    TracedService.DDB,
    `get-payment-from-cache`,
    async () => {
      return await docClient
        .get(params)
        .promise()
        .then((record) => (record.Item ? record.Item : null));
    }
  );
};

exports.getPaymentRequests = async (appCtx, contactId, accountId) => {
  const params = {
    TableName: variables.paymentsTable,
    FilterExpression: "#contactId = :contactId and #senderAccountId = :senderAccountId",
    ExpressionAttributeNames: {
      "#contactId": "contactId",
      "#senderAccountId": "senderAccountId"
    },
    ExpressionAttributeValues: {
      ":contactId": contactId,
      ":senderAccountId": accountId
    },
  };

  const returnData = [];
  const getResults = async params => {
    const results = await appCtx.traced(
      TracedService.DDB,
      `get-pending-payments-from-cache`,
      async () => {
        return await docClient.scan(params).promise();
      }
    );
    results.Items.forEach(item => {
      returnData.push(item);
    });
    if (results.LastEvaluatedKey) {
      params.ExclusiveStartKey = results.LastEvaluatedKey;
      await getResults(params);
    }
  };
  await getResults(params);

  return returnData;
};  