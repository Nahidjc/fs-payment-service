exports.recurringMockData = {
  amount: 7.5,
  currency: "EUR",
  recurringSequence: "recurring",
  planId: "ee8133f7-22f1-ec11-bb3c-6045bd0e7696",
  planName: "Standard",
  contactId: "826a6175-1fbc-4f84-8ccc-e3e41c6949d9",
  payThroughCorpWallet: true
};

exports.recurringPartnerMock = {
  legalName: "ArduPay",
  configurationEnabled: false,
  corporateContactId: "dee8aff2-77e1-487f-b8fb-395466e1ae90",
  partnerId: "6f88bf18-d62b-40d1-bebb-a0b94dd03fe5",
  corporateAccountId: "4d61592e-19f2-ec11-bb3c-6045bd0e7988",
  configuration: {
    services: {
      partnerSubsPaymentCorpWallet: false,
      subsPaymentCorpWallet: true,
      subsRecurringPaymentCorpWallet: true
    }
  }
};

exports.partnerDetails = {
  corporateContactId: "dee8aff2-77e1-487f-b8fb-395466e1ae90",
  partnerId: "6f88bf18-d62b-40d1-bebb-a0b94dd03fe5",
  corporateAccountId: "4d61592e-19f2-ec11-bb3c-6045bd0e7988",
  configuration: {
    services: {
      subsRecurringPaymentCorpWallet: false
    }
  }
};