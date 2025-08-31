const server = require("./mocks/mockServer");
const request = require("supertest");
const DDB = require("../models/DDB");
const { recurringMockData, recurringPartnerMock, partnerDetails } = require("./mocks/recurringMock");
const accountModel = require("../models/Account");

const BAD_REQUEST = 400;

afterEach(() => {
  jest.clearAllMocks();
  server.close();
});

afterAll(() => {
  server.close();
});


describe("Route: /payments/recurring", () => {
    test("should throws an error when partner subsRecurringPaymentCorpWallet is false", async () => {
      jest.spyOn(DDB, "getPartnerById").mockReturnValue(Promise.resolve(partnerDetails));
      const response = await request(server)
        .post("/payments/recurring")
        .set({
          partnerid: "da419b1a-2f8c-44b2-bc40-64174b93a2ed"
        })
        .send(recurringMockData);
      expect(response.status).toBe(BAD_REQUEST);
    });
  
    test("should returns the correct corporateEwalletID and partnerContactID from partner config", async () => {
      jest
        .spyOn(DDB, "getPartnerById")
        .mockReturnValue(Promise.resolve(recurringPartnerMock));
      const corporateWalletSpy = jest
        .spyOn(accountModel, "getCorpWalletDetails")
        .mockReturnValue(Promise.resolve({}));
  
      await request(server)
        .post("/payments/recurring")
        .set({
          partnerid: "da419b1a-2f8c-44b2-bc40-64174b93a2ed"
        })
        .send(recurringMockData);
      expect(corporateWalletSpy.mock.calls[0][1]).toEqual( //NOSONAR
      recurringPartnerMock.corporateAccountId
      );
      expect(corporateWalletSpy.mock.calls[0][3]).toEqual( //NOSONAR
      recurringPartnerMock.corporateContactId
      );
    });
  });
  