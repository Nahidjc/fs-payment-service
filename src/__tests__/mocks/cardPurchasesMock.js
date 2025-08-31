exports.subscription = {
  nextBillingOn: "2022-03-15",
  modifiedAt: "2022-03-11T00:00:37Z",
  planName: "Chairman",
  skipCardPurchase: false,
  reference: "8d5607c4-f7ec-4157-9205-b2408a9b02dd",
  createdAt: "2019-12-17T04:47:04Z",
  nextBillingAmount: "125",
  lastBilledOn: "2021-09-28",
  planId: "883f2518-7a3d-e811-a8a8-00224801a0fe",
  id: "84f6e98d-2501-451d-99b7-bcd5bb858073",
  currencyId: "d22db4d5-0238-e811-a8a8-0022480173bb",
  planPrice: "2495",
  contactId: "25f2c4ec-0829-4158-8a06-59100b7f85fa",
  skipUpgrade: false,
  subStatusText: "Active",
  subStatus: "827080001",
  preferredCardCardDesign: "13122",
  preferredCardProductRef: "sea_al_nv",
  planFrequency: "Month(s)",
  activatedOn: "2019-12-17",
  planCycle: 1,
  statusText: "Active",
  discountCodeId: true,
  paymentMethod: "Card",
  subscriptionId: "84f6e98d-2501-451d-99b7-bcd5bb858073",
  paymentAccount: "62674fd7-1c83-4021-96c4-a904a8f5801f",
  currencyCode: "USD",
  status: "827080000"
};
exports.plan = {
  currencies: {
    card: {
      config: {
        USD: {
          list: [
            { productRef: "Sea_pl_nv", cardDesign: "13122", cost: 10 },
            { productRef: "sea_al_nv", cardDesign: "13122", cost: 15 },
            { productRef: "sea_st_nv", cardDesign: "13122", cost: 20 }
          ]
        }
      }
    }
  }
};

exports.cryptoPaymentHeader = {
  contactid: "1687e3c6-ff23-4657-b9da-9745a3629159",
  partnerid: "da419b1a-2f8c-44b2-bc40-64174b93a2ed"
};
exports.requestBodyExceptPreferredCardCurrency = {
  walletId: "2fe6a266-72a7-ed11-aad1-6045bd0e7988",
  productRef: "Sea_pl_nv",
  cardDesign: "13122",
  shipping: 5.95,
  paymentType: "CARD_CREATE"
};

exports.requestBody = {
  walletId: "2fe6a266-72a7-ed11-aad1-6045bd0e7988",
  preferredCardCurrency: "USD",
  productRef: "Sea_pl_nv",
  cardDesign: "13122",
  shipping: 5.95,
  paymentType: "CARD_CREATE"
};
exports.cardPurchaseCryptoDraft = {
  walletId: "7f47452b-6a10-4510-97d1-b4e7feaf2fc3",
  cryptoAmount: "0.01",
  cryptoCurrency: "BTC",
  transferId: "...." // if not draft transfer
};
