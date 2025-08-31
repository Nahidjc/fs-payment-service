const variables = require("../variables");
const config = {
  headers: {
    "Content-Type": "application/json"
  }
};

exports.getCurrencyId = (appCtx, code) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/currencies/${code}`).then(
    result => result.data.data.id
  );
};

exports.getMerchantByPartner = async (
  appCtx,
  partnerId,
  { paymentMethod, paymentType, currencyId }
) => {
  let queryString = `paymentMethod=${paymentMethod}&paymentType=${paymentType}`;

  if (currencyId) queryString = `${queryString}&currencyId=${currencyId}`;

  return await appCtx.API.get(
    `${variables.crmAdapterUrl}/wirecards/merchant/${partnerId}?${queryString}`
  ).then(result => result.data.data);
};

exports.getPartnerDetails = (appCtx, id) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/memberships/${id}`).then(
    result => result.data.data
  );
};

exports.getPlanDetails = (appCtx, id) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/plans/${id}`).then(
    result => result.data.data
  );
};

exports.getUserDetails = (appCtx, id) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/user/${id}`).then(
    result => result.data.data
  );
};

exports.getPlanId = async (appCtx, contactId) => {
  const response = await appCtx.API.get(
    `${variables.crmAdapterUrl}/subscription-plans/${contactId}`
  )
    .then(response => response.data)
    .catch(error => {
      if (error.response) {
        throw error.response;
      } else {
        throw {
          status: 503,
          source: "Membership Plan Adapter",
          title: "Membership Plan Adapter response unavailable",
          data: error
        };
      }
    });
  if (response.data.id !== undefined) {
    return response.data;
  } else {
    throw {
      status: 400,
      errors: {
        title: "PlanId not found for this contact.",
        invalidParams: { contactId: contactId }
      }
    };
  }
};
exports.getAllFees = (appCtx, planId) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/fees/${planId}`).then(
    response => response.data.data
  );
};

exports.createRemittanceRecord = (appCtx, data) => {
  return appCtx.API.post(
    `${variables.crmAdapterUrl}/transaction/remittance`,
    data
  ).then(response => response.data.data);
};
exports.updateRemittanceRecord = (appCtx, id, data) => {
  return appCtx.API.put(
    `${variables.crmAdapterUrl}/transaction/remittance/${id}`,
    data
  ).then(response => response.data);
};
exports.getPaymentDetails = (appCtx, id) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/transaction/remittance/${id}`
  ).then(response => response.data.data);
};
exports.getAccountNo = (appCtx, id) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/accounts/${id}`).then(
    result => result.data.data.accountNo
  );
};

exports.getAccountId = (appCtx, accountNo) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/accounts/idByAccountNo/${accountNo}`
  ).then(result => result.data.data.accountId);
};

exports.createBankTx = async (appCtx, data) => {
  const response = await appCtx.API.post(
    `${variables.crmAdapterUrl}/transaction/top-up`,
    data,
    config
  );
  return response.data;
};
exports.getWirecardTxList = (appCtx, contactId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/wirecards/transaction/${contactId}`
  ).then(result => result.data.data);
};

exports.getFxRate = (appCtx, { from, to }) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/rate/${from}/${to}`).then(
    result => result.data.data
  );
};

exports.getSavedCardInfo = (appCtx, id) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/wirecards/cards/${id}/details`
  ).then(result => result.data.data);
};

exports.getPaymentProcessors = (
  appCtx,
  partnerId,
  paymentType,
  paymentChannel,
  paymentProcessor
) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/payment-processor?partnerId=${partnerId}&paymentType=${paymentType}&paymentChannel=${paymentChannel}&paymentProcessor=${paymentProcessor}`
  ).then(result => result.data.data);
};

exports.createPaymentTransactionRecord = (appCtx, reqData) => {
  return appCtx.API.post(
    `${variables.crmAdapterUrl}/payment-processors/transactions`,
    reqData
  ).then(response => response.data.data);
};

exports.updatePaymentTransactionRecord = (
  appCtx,
  transactionId,
  requestData
) => {
  return appCtx.API.put(
    `${variables.crmAdapterUrl}/payment-processors/transactions/${transactionId}`,
    requestData,
    config
  ).then(response => response.data.data);
};

exports.getPaymentTransactionRecord = (appCtx, transactionId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/payment-processors/transactions/${transactionId}`
  ).then(response => response.data.data);
};

exports.createPaymentTokenRecord = (appCtx, requestData) => {
  return appCtx.API.post(
    `${variables.crmAdapterUrl}/payment-processors/tokens`,
    requestData,
    config
  ).then(response => response.data.data);
};

exports.getPaymentProcessorToken = (appCtx, { tokenId }) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/payment-processors/tokens/${tokenId}`,
    config
  )
    .then(response => response.data.data)
    .catch(() => {
      return false;
    });
};

exports.getPaymentRequests = (appCtx, contactId, accountId) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/transactions/remittance?contactId=${contactId}&accountId=${accountId}`)
  .then(response => response.data.data);
};

exports.getPaymentTokenRecords = (appCtx, contactId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/contacts/${contactId}/payment-processors/tokens`
  ).then(result => result.data.data);
};

exports.getAccountDetails = (appCtx, accountId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/accounts/${accountId}`
  ).then(response => response.data.data);
}

exports.getPaymentProcessorDetails = (appCtx, paymentProcessorId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/payment-processors/${paymentProcessorId}`
  ).then(response => response.data.data)
  .catch(() => {
    return {};
  });
}

exports.getEuCountries = (appCtx) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/countries/eu`).then(
    (response) => {
      return response.data.data.map((country) => country.iso2);
    }
  );
};

exports.createGPSTxRequest = (appCtx, data)=> {
  return appCtx.API.post(`${variables.crmAdapterUrl}/banktransfers`, data)
    .then(result => result.data.data);
};

exports.createPartnerInvoiceTransactionRecord = (appCtx, reqData) => {
  return appCtx.API.post(
    `${variables.crmAdapterUrl}/partner-invoice/transaction`,
    reqData
  ).then(response => response.data.data);
};

exports.createPartnerInvoice = (appCtx, requestData) => {
  return appCtx.API.post(
    `${variables.crmAdapterUrl}/partner/invoice`,
    requestData
  ).then(response => response.data.data);
};

exports.getPartnerInvoiceTransactionRecord = (appCtx, transactionId) => {
  return appCtx.API.get(
    `${variables.crmAdapterUrl}/partner-invoice/transaction/${transactionId}`
  ).then(response => response.data.data);
};

exports.updatePartnerInvoiceTransactionRecord = (
  appCtx,
  transactionId,
  data
) => {
  return appCtx.API.put(
    `${variables.crmAdapterUrl}/partner-invoice/transaction/${transactionId}`,
    data
  ).then(response => response.data.data);
};

exports.updatePartnerInvoice = (appCtx, invoiceId, data) => {
  return appCtx.API.put(
    `${variables.crmAdapterUrl}/partner/invoice/${invoiceId}`,
    data
  ).then(response => response.data.data);
};

exports.getPartnerInvoice = (appCtx, invoiceId) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/invoice/${invoiceId}`).then(
    (result) => result.data.data
  );
};

exports.getInvoiceDetails = (appCtx, invoiceId) => {
  return appCtx.API.get(`${variables.crmAdapterUrl}/partner/invoice/${invoiceId}`).then(
    (response) => response.data.data
  );
};

exports.updateInvoiceDetails = (appCtx, invoiceId, requestData) => {
  return appCtx.API.put(
    `${variables.crmAdapterUrl}/partner/invoice/${invoiceId}`,
    requestData,
    config
  ).then((response) => response.data.data);
};
 
